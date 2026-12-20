import assert from "node:assert/strict";
import { test } from "node:test";
import {
	begin,
	type EnhanceSnapshot,
	finish,
	initialState,
	outcome,
	preflight,
	progressLine,
	sameTarget,
	splitModelRef,
} from "../../../src/components/enhance/flow.ts";
import { msgEnhance } from "../../../src/components/enhance/messages.ts";

/** The message of a refused preflight, narrowed once so the union resolves. */
function refusal(draft: string): string {
	const result = preflight(draft);
	assert.ok(!result.ok, `expected a refusal for ${JSON.stringify(draft)}`);
	return result.message.en ?? "";
}

/** The message of a skipped outcome, narrowed once so the union resolves. */
function skipMessage(reply: Parameters<typeof outcome>[0], draft: string, failure: string | undefined): string {
	const verdict = outcome(reply, draft, failure);
	assert.equal(verdict.type, "skip");
	return verdict.type === "skip" ? (verdict.message.en ?? "") : "";
}

test("enhance: preflight rejects blank, command and over-long drafts and passes a valid draft through untouched", () => {
	assert.equal(refusal("  \n"), "Nothing to enhance");
	assert.equal(refusal("  /prism reload"), "Commands are not enhanced");
	assert.equal(refusal("x".repeat(20001)), "Draft is too long to enhance (>20000 chars)");
	assert.deepEqual(preflight("  keep me  "), { ok: true, draft: "  keep me  " });
});

test("enhance: begin, sameTarget and finish track the request's own target", () => {
	const state = initialState();
	const snapshot: EnhanceSnapshot = { sessionId: "s1", draft: "d" };
	const controller = new AbortController();
	begin(state, snapshot, controller);
	assert.equal(state.status, "enhancing");
	assert.equal(state.controller, controller);
	assert.deepEqual(state.snapshot, snapshot);
	assert.equal(sameTarget(state, { sessionId: "s1", draft: "d" }), true);
	// The draft changed while the request was in flight, so the write-back must not apply.
	assert.equal(sameTarget(state, { sessionId: "s1", draft: "changed" }), false);
	assert.equal(sameTarget(state, { sessionId: "s2", draft: "d" }), false);
	// A state that never began has no target at all.
	assert.equal(sameTarget(initialState(), snapshot), false);
	finish(state);
	assert.deepEqual(state, initialState());
});

test("enhance: progressLine formats the elapsed time, the cancel key and the spinner frame", () => {
	assert.equal(progressLine(1200, 0, "Alt+E"), "⠋ Enhancing prompt… 1.2s (Alt+E to cancel)");
	// Ten frames, so index 11 wraps around to the second one.
	assert.ok(progressLine(1200, 11, "Alt+E").startsWith("⠙"));
});

test("enhance: outcome applies a cleaned reply and names every other ending", () => {
	const fenced = { stopReason: "stop", content: [{ type: "text", text: "```\nBetter\n```" }] };
	assert.deepEqual(outcome(fenced, "d", undefined), { type: "apply", text: "Better" });
	// A caller-reported failure reason — a rejected call's cleaned message — outranks whatever the dead
	// reply still carries: the request never completed, so its own verdict is not a model verdict.
	assert.equal(skipMessage(fenced, "d", "boom"), "Prompt enhancement failed (boom)");
	assert.equal(skipMessage({ stopReason: "error", content: [] }, "d", undefined), "Prompt enhancement failed (error)");
	assert.equal(
		skipMessage({ stopReason: "stop", content: [] }, "d", undefined),
		"Prompt enhancement failed (empty response)",
	);
	// A rejection with no usable message still names a reason: the caller passes the fallback itself.
	assert.equal(skipMessage(undefined, "d", "error"), "Prompt enhancement failed (error)");
	// A reply equal to the draft is not applied: nothing would change.
	assert.equal(
		skipMessage({ stopReason: "stop", content: [{ type: "text", text: "same" }] }, "same", undefined),
		"The model returned your draft unchanged",
	);
});

test("enhance: splitModelRef splits on the longest known provider prefix and refuses a bare or empty id", () => {
	assert.deepEqual(splitModelRef("openrouter/moonshotai/kimi", ["zai", "openrouter"]), {
		provider: "openrouter",
		id: "moonshotai/kimi",
	});
	assert.equal(splitModelRef("glm", ["zai"]), undefined);
	assert.equal(splitModelRef("zai/", ["zai"]), undefined);
});

test("enhance: the completion toast speaks both languages with the attached history", () => {
	assert.equal(msgEnhance.done(1800, 0, 0).en, "Prompt enhanced (1.8s)");
	assert.equal(msgEnhance.done(1800, 2, 2100).en, "Prompt enhanced (1.8s · 2 turns, 2.1k chars)");
	assert.equal(msgEnhance.done(1000, 1, 350).en, "Prompt enhanced (1.0s · 1 turn, 350 chars)");
	assert.equal(msgEnhance.done(1800, 2, 2100).zh, "提示词已增强（1.8s · 2 轮，2.1k 字符）");
});
