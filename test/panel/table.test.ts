import assert from "node:assert/strict";
import { test } from "node:test";
import { tableProblems } from "../../src/core/index.ts";
import { PANEL_TABLE } from "../../src/panel/index.ts";

test("table: panel matches section I of the requirements", () => {
	assert.deepEqual(
		PANEL_TABLE.settings.map((def) => [def.key, def.type, def.default, def.userOnly]),
		[
			["language", "enum", "en", true],
			["welcomeShown", "boolean", false, true],
		],
	);
	assert.equal(PANEL_TABLE.id, "panel");
	assert.deepEqual(tableProblems(PANEL_TABLE), []);
});
