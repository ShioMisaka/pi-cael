import assert from "node:assert/strict";
import { test } from "node:test";
import { ATTENTION_TABLE } from "../../../src/components/attention/index.ts";
import { tableProblems } from "../../../src/core/index.ts";

test("table: attention matches section I of the requirements", () => {
	assert.deepEqual(
		ATTENTION_TABLE.settings.map((d) => [d.key, d.type, d.default, d.range ?? null, d.legacy ?? []]),
		[
			["enabled", "boolean", true, null, ["attention.enabled"]],
			["sound", "boolean", true, null, ["attention.sound"]],
			["volume", "integer", 100, { min: 0, max: 100, step: 5 }, ["attention.volume"]],
			["title", "boolean", true, null, ["attention.title"]],
		],
	);
	assert.equal(ATTENTION_TABLE.id, "attention");
	assert.deepEqual(ATTENTION_TABLE.constraints, []);
	assert.deepEqual(tableProblems(ATTENTION_TABLE), []);
});
