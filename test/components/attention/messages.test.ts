import assert from "node:assert/strict";
import { test } from "node:test";
import {
	ATTENTION_TABLE,
	attentionFeature,
	msgAttention,
	type SoundKind,
} from "../../../src/components/attention/index.ts";

test("messages: every attention status line speaks both languages", () => {
	const kinds: SoundKind[] = ["done", "error", "question"];
	const lines = [
		...kinds.map((kind) => msgAttention.previewed(kind)),
		msgAttention.cleared(),
		...(attentionFeature().descriptor.actions ?? []).map((action) => action.label),
		ATTENTION_TABLE.title,
		ATTENTION_TABLE.summary,
		...ATTENTION_TABLE.settings.flatMap((def) => [def.label, def.description]),
	];
	for (const line of lines) {
		assert.ok(line.en !== undefined && line.en.length > 0, `English missing on "${JSON.stringify(line)}"`);
		assert.ok(line.zh !== undefined && line.zh.length > 0, `Chinese missing on "${JSON.stringify(line)}"`);
	}
});
