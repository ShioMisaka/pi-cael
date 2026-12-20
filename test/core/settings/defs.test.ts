import assert from "node:assert/strict";
import { test } from "node:test";
import { bool, defineTable, int, oneOf, resolveTable, str, text } from "../../../src/core/index.ts";
import { SAMPLE } from "../../support/tables.ts";

test("defineTable: the builders tag rows with the wire type names of contract C-1", () => {
	const table = defineTable({
		id: "tags",
		title: { en: "Tags" },
		summary: { en: "One row per builder." },
		settings: [
			bool({ key: "a", default: true, requiresReload: true, label: { en: "A" }, description: { en: "" } }),
			int({ key: "b", default: 1, range: { min: 0, max: 2, step: 1 }, label: { en: "B" }, description: { en: "" } }),
			oneOf({ key: "c", default: "x", options: ["x", "y"], label: { en: "C" }, description: { en: "" } }),
			str({ key: "d", default: "", label: { en: "D" }, description: { en: "" } }),
			text({ key: "e", default: "", label: { en: "E" }, description: { en: "" } }),
		],
	});
	assert.deepEqual(
		table.settings.map((def) => def.type),
		["boolean", "integer", "enum", "string", "text"],
	);
	// A builder row carries requiresReload through to the declaration: changing it takes effect only after /reload (B10).
	assert.equal(table.settings[0]!.requiresReload, true);
});

test("defineTable: the config type follows the leaf keys, nested ones included", () => {
	const values = resolveTable(SAMPLE, []).values;
	const enabled: boolean = values.enabled;
	const turns: number = values.ctx.turns;
	assert.equal(enabled, true);
	assert.equal(turns, 3);
	// @ts-expect-error — a leaf that is not declared does not exist
	values.nope;
});
