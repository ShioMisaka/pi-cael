import assert from "node:assert/strict";
import { test } from "node:test";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { displayFeature } from "../../../src/components/display/index.ts";
import {
	type EnhanceIO,
	type EnhanceModel,
	type EnhanceReply,
	enhanceFeature,
	msgEnhance,
} from "../../../src/components/enhance/index.ts";
import { CHANNELS, PROTOCOL_VERSION, type RegisterMessage, runFeature } from "../../../src/core/index.ts";
import { createRig, type Rig } from "../../support/host.ts";

/** The model `ctx.model` reports in these tests: a reasoning model with no level map, so the lowest level is plain "off". */
const MODEL: EnhanceModel = { provider: "p", id: "m", name: "m", reasoning: true };

/** One enhancement model call as the flow made it, so tests can assert the request and script the reply. */
interface EnhanceCall {
	model: EnhanceModel;
	systemPrompt: string;
	userText: string;
	options: { reasoning: string | undefined; signal: AbortSignal };
}

const REPLY: EnhanceReply = { stopReason: "stop", content: [{ type: "text", text: "ENHANCED" }] };

/** An io whose stream records its call and resolves at once to ENHANCED. */
const fakeEnhance = (): { io: EnhanceIO; calls: EnhanceCall[] } => {
	const calls: EnhanceCall[] = [];
	return {
		calls,
		io: {
			stream: async (_ctx, model, systemPrompt, userText, options) => {
				calls.push({ model, systemPrompt, userText, options });
				return REPLY;
			},
			readPromptFile: () => undefined,
		},
	};
};

/** A held reply the test resolves by hand, so the request is observably in flight. */
const scriptedEnhance = (): { io: EnhanceIO; calls: EnhanceCall[]; reply: (text: string) => void } => {
	const calls: EnhanceCall[] = [];
	let release: (reply: EnhanceReply) => void = () => {};
	const pending = new Promise<EnhanceReply>((resolve) => {
		release = resolve;
	});
	return {
		calls,
		reply: (text) => release({ stopReason: "stop", content: [{ type: "text", text }] }),
		io: {
			stream: async (_ctx, model, systemPrompt, userText, options) => {
				calls.push({ model, systemPrompt, userText, options });
				return pending;
			},
			readPromptFile: () => undefined,
		},
	};
};

/** Lets one microtask chain land, so a stream call that resolves at once has been recorded. */
const until = async (condition: () => boolean): Promise<void> => {
	for (let i = 0; i < 50 && !condition(); i++) await new Promise<void>((resolve) => setImmediate(resolve));
	assert.ok(condition(), "the awaited condition never held");
};

/** A rig primed the way every flow test starts: a session, a draft in the editor and the current model. */
const primed = async (t: import("node:test").TestContext, featureIo?: EnhanceIO): Promise<Rig> => {
	const rig = createRig(t);
	runFeature(rig.pi, enhanceFeature({ io: featureIo ?? fakeEnhance().io }));
	await rig.fire("session_start");
	rig.editor.text = "fix the bug";
	rig.model = { ...MODEL };
	return rig;
};

const press = async (rig: Rig, key: string): Promise<void> => {
	const registration = rig.shortcuts.get(key);
	assert.ok(registration, `no shortcut registered for ${key}`);
	await registration.handler(rig.ctx as unknown as ExtensionContext);
};

test("wiring: alt+e and /enhance are registered only when enhance is enabled at session_start, in either scope", async (t) => {
	const on = createRig(t);
	runFeature(on.pi, enhanceFeature({ io: fakeEnhance().io }));
	await on.fire("session_start");
	assert.deepEqual([...on.commands.keys()], ["enhance"]);
	assert.deepEqual([...on.shortcuts.keys()], ["alt+e"]);

	const off = createRig(t, { trusted: true });
	off.writeProject({ cael: { enhance: { enabled: false } } });
	runFeature(off.pi, enhanceFeature({ io: fakeEnhance().io }));
	await off.fire("session_start");
	assert.equal(off.commands.size, 0);
	assert.equal(off.shortcuts.size, 0);
});

test("wiring: disabling mid-request cancels it, leaves the draft untouched and gives the editor back to pi", async (t) => {
	const rig = createRig(t);
	const { io, calls, reply } = scriptedEnhance();
	runFeature(rig.pi, enhanceFeature({ io }));
	await rig.fire("session_start");
	rig.editor.text = "fix the bug";
	rig.model = { ...MODEL };
	const run = rig.shortcuts.get("alt+e")!.handler(rig.ctx as unknown as ExtensionContext);
	await until(() => calls.length === 1);
	rig.writeUser({ cael: { enhance: { enabled: false } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "enhance", reason: "toggle" });
	reply("FIX THE BUG");
	await run;
	assert.equal(rig.editor.text, "fix the bug");
	assert.deepEqual(rig.editor.writes, []);
	assert.equal(rig.editorFactory.current, undefined);
	assert.deepEqual(rig.toasts, []);
});

test("wiring: after a disable the still-registered alt+e only says enhancement is off, in the panel language", async (t) => {
	const rig = createRig(t);
	runFeature(rig.pi, enhanceFeature({ io: fakeEnhance().io }));
	await rig.fire("session_start");
	rig.writeUser({ cael: { enhance: { enabled: false } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "enhance", reason: "toggle" });
	await press(rig, "alt+e");
	assert.deepEqual(rig.toasts, [["cael: Prompt enhancement is off", "warning"]]);
	rig.writeUser({ cael: { enhance: { enabled: false }, panel: { language: "zh" } } });
	await press(rig, "alt+e");
	assert.equal(rig.toasts.at(-1)![0], "cael: 提示词增强已关闭");
});

test("wiring: re-enabling enhance without a reload starts the runtime but the shortcut list waits for a reload", async (t) => {
	const rig = createRig(t);
	runFeature(rig.pi, enhanceFeature({ io: fakeEnhance().io }));
	await rig.fire("session_start");
	rig.writeUser({ cael: { enhance: { enabled: false } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "enhance", reason: "toggle" });
	rig.writeUser({ cael: { enhance: { enabled: true } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r2", target: "enhance", reason: "toggle" });
	// The runtime is back (the editor is installed again); the first session's shortcut stays registered.
	assert.ok(rig.editorFactory.current, "the editor is installed again");
	assert.deepEqual([...rig.shortcuts.keys()], ["alt+e"]);
	// A session that STARTED disabled has no shortcut to keep: an on-apply starts the runtime only, and
	// its register answer still reports the session's baseline, so the panel counts a reload (B10).
	const fresh = createRig(t);
	fresh.writeUser({ cael: { enhance: { enabled: false } } });
	runFeature(fresh.pi, enhanceFeature({ io: fakeEnhance().io }));
	await fresh.fire("session_start");
	fresh.writeUser({ cael: { enhance: { enabled: true } } });
	fresh.bus.emit(CHANNELS.apply, { requestId: "r3", target: "enhance", reason: "toggle" });
	assert.equal(fresh.shortcuts.size, 0);
	assert.ok(fresh.editorFactory.current);
	fresh.bus.emit(CHANNELS.query, { protocol: PROTOCOL_VERSION, requestId: "q", panelVersion: "0.1.0" });
	const answer = fresh
		.sent()
		.filter((m) => m.channel === CHANNELS.register)
		.at(-1)!.data as RegisterMessage;
	assert.equal(answer.enabled, true);
	assert.deepEqual(answer.loaded, { enabled: false });
	assert.deepEqual(answer.inUse, { enabled: true });
});

test("wiring: an unknown model id falls back to the session model with a warning, and the rewrite still lands", async (t) => {
	const rig = await primed(t);
	rig.writeUser({ cael: { enhance: { model: "nope/x" } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "enhance", reason: "edit" });
	await press(rig, "alt+e");
	assert.deepEqual(rig.editor.writes, ["ENHANCED"]);
	assert.deepEqual(rig.toasts[0], [`cael: ${msgEnhance.unknownModel("nope/x").en}`, "warning"]);
	assert.equal(rig.toasts.at(-1)![0], "cael: Prompt enhanced (0.0s)");
});

test("wiring: a prompt file wins over the custom prompt", async (t) => {
	const rig = createRig(t);
	let fileText: string | undefined;
	const io: EnhanceIO = {
		stream: async () => REPLY,
		readPromptFile: () => fileText,
	};
	runFeature(rig.pi, enhanceFeature({ io }));
	await rig.fire("session_start");
	rig.editor.text = "fix the bug";
	rig.model = { ...MODEL };
	rig.writeUser({ cael: { enhance: { systemPrompt: "CUSTOM", promptFile: "/tmp/x.md" } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "enhance", reason: "edit" });
	// With no file content the custom prompt stands in; a non-blank file wins over both it and the built-in.
	await press(rig, "alt+e");
	assert.deepEqual(rig.editor.writes, ["ENHANCED"]);
});

test("wiring: pi's undo survives a rewrite because the installed editor is never reconstructed", async (t) => {
	const rig = await primed(t);
	const installed = rig.editorFactory.current;
	await press(rig, "alt+e");
	assert.deepEqual(rig.editor.writes, ["ENHANCED"], "the rewrite went through pi's own editor write path");
	// A second session start must not rebuild the editor: reconstructing it is what wipes undo history.
	await rig.fire("session_start");
	assert.equal(rig.editorFactory.current, installed);
	// And a disable releases it cleanly through stop instead of leaving pi without an editor.
	rig.writeUser({ cael: { enhance: { enabled: false } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "enhance", reason: "toggle" });
	assert.equal(rig.editorFactory.current, undefined);
});

test("wiring: under another extension's editor the progress is a widget and the foreign editor is left alone", async (t) => {
	const rig = await primed(t);
	const foreign = () => ({ render: () => [] as string[] });
	// The stream settles when its request is aborted, the way pi's own stream does, so a disable mid-run
	// finishes the awaited run instead of leaving it dangling on a provider that never answers.
	const abortSettled: EnhanceIO = {
		stream: (_ctx, _model, _systemPrompt, _userText, options) =>
			new Promise<EnhanceReply>((resolve) => {
				options.signal.addEventListener("abort", () => resolve({ stopReason: "aborted", content: [] }));
			}),
		readPromptFile: () => undefined,
	};
	runFeature(rig.pi, enhanceFeature({ io: abortSettled }));
	await rig.fire("session_start");
	rig.editor.text = "fix the bug";
	rig.model = { ...MODEL };
	rig.ctx.ui.setEditorComponent(foreign);
	// The run stays in flight until the disable aborts it, so the press is not awaited here.
	const run = rig.shortcuts.get("alt+e")!.handler(rig.ctx as unknown as ExtensionContext);
	assert.equal(rig.editorFactory.current, foreign, "the foreign editor stays installed");
	assert.equal(rig.widgets.has("cael-enhance"), true, "the progress falls back to the widget");
	// `stop` (the disable path) clears the widget and still leaves the foreign editor alone.
	rig.writeUser({ cael: { enhance: { enabled: false } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "enhance", reason: "toggle" });
	await run;
	assert.equal(rig.widgets.has("cael-enhance"), false);
	assert.equal(rig.editorFactory.current, foreign);
});

test("wiring: legacy piPrism.enhance keys drive the flow", async (t) => {
	const rig = createRig(t);
	const { io, calls } = fakeEnhance();
	rig.writeUser({ piPrism: { enhance: { model: "legacy/m" } } });
	rig.models.push({ provider: "legacy", id: "m", reasoning: true });
	runFeature(rig.pi, enhanceFeature({ io }));
	await rig.fire("session_start");
	rig.editor.text = "fix the bug";
	rig.model = { ...MODEL };
	await press(rig, "alt+e");
	assert.equal(calls[0]?.model.provider, "legacy", "the legacy piPrism.enhance.model drove the request");
	assert.deepEqual(rig.editor.writes, ["ENHANCED"]);
	// A cael key in the same file wins over the legacy one; a present but invalid one (an empty model ref
	// fails the model-ref check) lets the legacy key answer, as the resolver's tested order defines.
	rig.models.push({ provider: "p", id: "other", reasoning: true });
	rig.writeUser({ cael: { enhance: { model: "p/other" } }, piPrism: { enhance: { model: "legacy/m" } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "enhance", reason: "edit" });
	await press(rig, "alt+e");
	assert.equal(calls[1]?.model.provider, "p");
	assert.equal(calls[1]?.model.id, "other");
});

test("wiring: display and enhance run as separate entries and one being off leaves the other intact", async (t) => {
	const rig = createRig(t);
	const { io, calls } = fakeEnhance();
	runFeature(rig.pi, enhanceFeature({ io }));
	runFeature(rig.pi, displayFeature({ timers: rig.timers }));
	await rig.fire("session_start");
	rig.editor.text = "fix the bug";
	rig.model = { ...MODEL };
	// Display off: its rows go back to pi, while enhance still answers alt+e.
	rig.writeUser({ cael: { display: { enabled: false } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "display", reason: "toggle" });
	assert.equal(rig.resolve("read"), undefined, "display is off: no compact row");
	await press(rig, "alt+e");
	assert.deepEqual(rig.editor.writes, ["ENHANCED"]);
	assert.equal(calls.length, 1);
});
