import assert from "node:assert/strict";
import { test } from "node:test";
import type { ToolRenderers } from "@earendil-works/pi-coding-agent";
import { BUILT_INS } from "../../../src/components/display/classify.ts";
import { displayFeature } from "../../../src/components/display/index.ts";
import { CHANNELS, runFeature } from "../../../src/core/index.ts";
import { renderCtx } from "../../support/display.ts";
import { createRig, type Rig } from "../../support/host.ts";
import { ARROW, ARROW_L, PLUG, plain, T } from "../../support/theme.ts";

/** The rows pi's own base renderer draws in these tests, so assertions can name its text. */
const base: ToolRenderers = {
	renderCall: () => ({ render: () => ["pi's own row"], invalidate() {} }),
	renderResult: undefined,
};

/** The display feature wired to the rig's manual timers, so the animation tick never runs on the wall clock. */
const wire = (rig: Rig): void => {
	runFeature(rig.pi, displayFeature({ timers: rig.timers }));
};

/** A session already started with the given settings in the user file: past session_start the feature reads its layers from disk. */
const started = async (t: Parameters<typeof createRig>[0], settings: Record<string, unknown> = {}): Promise<Rig> => {
	const rig = createRig(t);
	if (Object.keys(settings).length > 0) rig.writeUser(settings);
	wire(rig);
	await rig.fire("session_start");
	return rig;
};

test("wiring: every tool gets the compact row by default; compact keeps it to pi's eight built-ins; off hands everything back", async (t) => {
	const every = await started(t, {});
	for (const tool of [...BUILT_INS, "mcp__x__y", "my_tool", "Agent"]) assert.ok(every.resolve(tool), tool);

	const builtin = await started(t, { cael: { display: { tools: "compact" } } });
	for (const tool of BUILT_INS) assert.ok(builtin.resolve(tool), tool);
	assert.equal(builtin.resolve("mcp__x__y"), undefined);
	assert.equal(builtin.resolve("my_tool"), undefined);

	assert.equal((await started(t, { cael: { display: { tools: "off" } } })).resolve("read"), undefined);
});

test("wiring: a mode that stops covering a tool hands its row back to the tool on the row's next render", async (t) => {
	const rig = await started(t, {});
	const row = rig.resolve("mcp__x__y", base)!;
	const ctx = renderCtx({ toolCallId: "c1", args: { q: "x" } });
	// By its name alone the tool is MCP: the pill keeps the tool's own name and the scope names the server.
	assert.ok(plain(row.renderCall!({ q: "x" }, T, ctx).render(80)[0]!).includes("@x"), "drawn compact under all");
	rig.writeUser({ cael: { display: { tools: "compact" } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "display", reason: "toggle" });
	assert.deepEqual(row.renderCall!({ q: "x" }, T, ctx).render(80), ["pi's own row"]);
	// A built-in stays ours through the same apply. Its context is its own: a row's state belongs to one tool call.
	const read = rig.resolve("read", base)!;
	assert.ok(
		plain(read.renderCall!({ path: "a.ts" }, T, renderCtx({ args: { path: "a.ts" } })).render(80)[0]!).includes(
			"read",
		),
	);
});

test("wiring: turning display off through an apply hands existing rows back to pi's rendering on their next render", async (t) => {
	const rig = createRig(t);
	wire(rig);
	await rig.fire("session_start");
	const row = rig.resolve("read", base)!;
	const ctx = renderCtx({ toolCallId: "c1" });
	assert.ok(plain(row.renderCall!({ path: "a.ts" }, T, ctx).render(80)[0]!).includes("read"));
	rig.writeUser({ cael: { display: { enabled: false } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "display", reason: "toggle" });
	assert.deepEqual(row.renderCall!({ path: "a.ts" }, T, ctx).render(80), ["pi's own row"]);
});

test("wiring: before session_start the resolver reads pi.getSettings()", async (t) => {
	const off = createRig(t);
	off.settings = { cael: { display: { tools: "off" } } };
	wire(off);
	assert.equal(off.resolve("read"), undefined, "tools off in pi's merged settings: no compact row");
	const on = createRig(t);
	on.settings = {};
	wire(on);
	assert.ok(on.resolve("read"), "default tools: the compact row answers");
});

test("wiring: pi's registry names the server behind an MCP tool", async (t) => {
	const rig = await started(t, {});
	rig.tools.push({ name: "zread_search_doc", namespace: { name: "mcp__zread" } });
	const row = rig.resolve("zread_search_doc")!;
	const args = { repo_name: "vitejs/vite", query: "plugin API" };
	const line = row.renderCall!(args, T, renderCtx({ args })).render(80)[0]!;
	assert.ok(plain(line).includes(`${ARROW_L} ${PLUG} search_doc ${ARROW} @zread`), line);
});

test("wiring: the animation tick runs for every tool the mode covers, and only while one is in flight", async (t) => {
	const every = await started(t, {});
	await every.fire("agent_start");
	await every.fire("tool_execution_start", { toolCallId: "c1", toolName: "mcp__x__y" });
	assert.equal(every.timers.pending(), 1, "a row of ours is in flight: the clock ticks");
	await every.fire("tool_execution_end", { toolCallId: "c1", toolName: "mcp__x__y", isError: false, result: {} });
	assert.equal(every.timers.pending(), 0, "nothing in flight: no timer idles on");

	const builtin = await started(t, { cael: { display: { tools: "compact" } } });
	await builtin.fire("agent_start");
	await builtin.fire("tool_execution_start", { toolCallId: "c1", toolName: "mcp__x__y" });
	assert.equal(builtin.timers.pending(), 0, "a tool the mode does not cover is pi's to animate");
});

test("wiring: when an agent run ends, every row still waiting for a result is told so and shows the interrupted mark", async (t) => {
	const rig = await started(t, {});
	await rig.fire("agent_start");
	await rig.fire("tool_execution_start", { toolCallId: "c1", toolName: "read" });
	let redraws = 0;
	const row = rig.resolve("read")!;
	const ctx = renderCtx({
		toolCallId: "c1",
		args: { path: "a.ts" },
		executionStarted: true,
		invalidate: () => void redraws++,
	});
	const header = row.renderCall!({ path: "a.ts" }, T, ctx);
	assert.ok(!plain(header.render(80)[0]).includes("\u2298"), "while the run is on the row is running");
	await rig.fire("agent_end", { messages: [] });
	assert.equal(redraws, 1, "the waiting row hears that the run ended");
	assert.ok(plain(header.render(80)[0]).includes("\u2298"));
});

test("wiring: thinking status follows the thinking setting and hands pi's working message back", async (t) => {
	const rig = createRig(t);
	wire(rig);
	await rig.fire("session_start");
	const delta = (): Promise<void> =>
		rig.fire("message_update", {
			message: { role: "assistant" },
			assistantMessageEvent: { type: "thinking_delta", delta: "x" },
		});
	await delta();
	assert.equal(rig.workingMessages.at(-1), "Thinking… 0.0s");
	// A visible delta is pi's cue again: the message goes back once.
	await rig.fire("message_update", {
		message: { role: "assistant" },
		assistantMessageEvent: { type: "text_delta", delta: "x" },
	});
	assert.equal(rig.workingMessages.at(-1), undefined);
	// With the setting off no message is ever set.
	const off = createRig(t);
	off.writeUser({ cael: { display: { thinking: false } } });
	wire(off);
	await off.fire("session_start");
	await off.fire("message_update", {
		message: { role: "assistant" },
		assistantMessageEvent: { type: "thinking_delta", delta: "x" },
	});
	assert.deepEqual(off.workingMessages, []);
});

test("wiring: display icons follow display.icons, independently of a legacy piPrism.icons", async (t) => {
	const rig = createRig(t);
	rig.writeUser({ cael: { display: { icons: "ascii" } }, piPrism: { icons: "nerd" } });
	wire(rig);
	await rig.fire("session_start");
	const row = rig.resolve("read")!;
	const line = plain(row.renderCall!({ path: "a.ts" }, T, renderCtx()).render(80)[0]!);
	// Under ascii icons there is no glyph and no pill: the bold name leads the row after the mark.
	assert.ok(!line.includes("\u{F15C}"), "the nerd glyph for read must be absent");
	assert.ok(!line.includes(ARROW_L), "no pill caps without a Nerd Font");
	assert.ok(line.includes("read"), "the tool name still leads the row");
});

test("wiring: a re-enable through an apply restores compact rows", async (t) => {
	const rig = createRig(t);
	wire(rig);
	await rig.fire("session_start");
	rig.writeUser({ cael: { display: { enabled: false } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "display", reason: "toggle" });
	assert.equal(rig.resolve("read", base), base, "off: pi's own pair comes back from the resolver");
	rig.writeUser({ cael: { display: { enabled: true, tools: "compact" } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r2", target: "display", reason: "toggle" });
	const row = rig.resolve("read", base)!;
	assert.ok(plain(row.renderCall!({ path: "a.ts" }, T, renderCtx()).render(80)[0]!).includes("read"));
});

test("wiring: non-tui sessions never touch the working message", async (t) => {
	const rig = createRig(t, { mode: "rpc" });
	wire(rig);
	await rig.fire("session_start");
	await rig.fire("message_update", {
		message: { role: "assistant" },
		assistantMessageEvent: { type: "thinking_delta", delta: "x" },
	});
	assert.deepEqual(rig.workingMessages, []);
});
