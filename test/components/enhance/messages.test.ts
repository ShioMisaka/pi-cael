import assert from "node:assert/strict";
import { test } from "node:test";
import { outcome, preflight } from "../../../src/components/enhance/flow.ts";
import { ENHANCE_TABLE, msgEnhance } from "../../../src/components/enhance/index.ts";

/** The two flow verdicts the wiring toasts, checked at the source so a message can never lose a slot. */
const refused = preflight("  ");
const refusedMessage = refused.ok ? undefined : refused.message;
const errored = outcome({ stopReason: "error", content: [] }, "d", undefined);
const erroredMessage = errored.type === "skip" ? errored.message : undefined;

test("messages: every enhance notification speaks both languages", () => {
	const lines = [
		msgEnhance.off(),
		msgEnhance.terminal(),
		msgEnhance.nothing(),
		msgEnhance.isCommand(),
		msgEnhance.tooLong(20000),
		msgEnhance.unknownModel("nope/x"),
		msgEnhance.noModel(),
		msgEnhance.cancelled(),
		msgEnhance.timedOut(),
		msgEnhance.draftChanged(),
		msgEnhance.unchanged(),
		msgEnhance.emptyReply(),
		msgEnhance.failedWith("provider 401"),
		msgEnhance.done(1000, 1, 350),
		refusedMessage ?? msgEnhance.nothing(),
		erroredMessage ?? msgEnhance.noModel(),
		ENHANCE_TABLE.title,
		ENHANCE_TABLE.summary,
		...ENHANCE_TABLE.settings.flatMap((def) => [def.label, def.description]),
	];
	for (const line of lines) {
		assert.ok(line.en !== undefined && line.en.length > 0, `English missing on "${JSON.stringify(line)}"`);
		assert.ok(line.zh !== undefined && line.zh.length > 0, `Chinese missing on "${JSON.stringify(line)}"`);
	}
});
