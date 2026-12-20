import assert from "node:assert/strict";
import { test } from "node:test";
import type { ToolRenderers } from "@earendil-works/pi-coding-agent";
import { displayFeature } from "../../../src/components/display/index.ts";
import { CHANNELS, runFeature } from "../../../src/core/index.ts";
import { renderCtx } from "../../support/display.ts";
import { createRig } from "../../support/host.ts";
import { plain, T } from "../../support/theme.ts";

/** The rows pi's own base renderer draws in these tests, so assertions can name its text. */
const base: ToolRenderers = {
	renderCall: () => ({ render: () => ["pi's own row"], invalidate() {} }),
	renderResult: undefined,
};

/** The display feature wired to the rig's manual timers, so the animation tick never runs on the wall clock. */
const wire = (rig: ReturnType<typeof createRig>): void => {
	runFeature(rig.pi, displayFeature({ timers: rig.timers }));
};

test("wiring: pi's eight built-in tools get the compact row while display is on; every other tool is handed back untouched", async (t) => {
	const rig = createRig(t);
	wire(rig);
	await rig.fire("session_start");
	for (const tool of ["read", "bash", "powershell", "edit", "write", "grep", "find", "ls"]) {
		assert.ok(rig.resolve(tool), tool);
	}
	assert.equal(rig.resolve("mcp__x__y"), undefined);
	assert.equal(rig.resolve("my_tool"), undefined);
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
	const rig = createRig(t);
	rig.settings = { cael: { display: { tools: "off" } } };
	wire(rig);
	assert.equal(rig.resolve("read"), undefined, "tools off in pi's merged settings: no compact row");
	rig.settings = {};
	assert.ok(rig.resolve("read"), "default tools: the compact row answers");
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
	// Under ascii icons there is no glyph: the bold name leads the row after the mark.
	assert.ok(!line.includes("\u{F15C}"), "the nerd glyph for read must be absent");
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
