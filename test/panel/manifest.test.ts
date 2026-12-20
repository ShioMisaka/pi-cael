import assert from "node:assert/strict";
import { test } from "node:test";
import { ATTENTION_TABLE } from "../../src/components/attention/settings.ts";
import { DISPLAY_TABLE } from "../../src/components/display/settings.ts";
import { ENHANCE_TABLE } from "../../src/components/enhance/settings.ts";
import { MANIFEST } from "../../src/panel/manifest.ts";

const TABLES = [ENHANCE_TABLE, DISPLAY_TABLE, ATTENTION_TABLE];

test("manifest: lists enhance, display and attention with the titles and summaries of their tables", () => {
	assert.deepEqual(
		MANIFEST.map((entry) => entry.id),
		["enhance", "display", "attention"],
	);
	for (const [index, entry] of MANIFEST.entries()) {
		const table = TABLES[index]!;
		assert.equal(entry.kind, "component");
		assert.deepEqual(entry.title, table.title);
		assert.deepEqual(entry.summary, table.summary);
	}
});
