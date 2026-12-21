import assert from "node:assert/strict";
import { test } from "node:test";
import { DISPLAY_TABLE } from "../../../src/components/display/index.ts";
import { tableProblems } from "../../../src/core/index.ts";

test("table: display matches section I of the requirements", () => {
	assert.deepEqual(
		DISPLAY_TABLE.settings.map((d) => [d.key, d.type, d.default, d.options ?? null, d.legacy ?? []]),
		[
			["enabled", "boolean", true, null, []],
			["tools", "enum", "all", ["all", "compact", "off"], ["display.tools"]],
			["icons", "enum", "nerd", ["nerd", "ascii"], ["icons"]],
			["thinking", "boolean", true, null, ["display.thinking"]],
		],
	);
	assert.equal(DISPLAY_TABLE.id, "display");
	assert.deepEqual(DISPLAY_TABLE.constraints, []);
	assert.deepEqual(tableProblems(DISPLAY_TABLE), []);
});
