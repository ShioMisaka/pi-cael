import assert from "node:assert/strict";
import { test } from "node:test";
import { bool, defineTable, int, oneOf, resolveTable, str, tableProblems, text } from "../../../src/core/index.ts";
import { LEGACY_ELSEWHERE, SAMPLE } from "../../support/tables.ts";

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

test("defineTable: tableProblems reports an unknown constraint key, a key that prefixes another and a duplicate key, and nothing for a well-formed table", () => {
	const row = (key: string) => bool({ key, default: true, label: { en: key }, description: { en: "" } });
	const unknownKey = defineTable({
		id: "unknown-key",
		title: { en: "Unknown key" },
		summary: { en: "A constraint names a key no row declares." },
		constraints: [{ keys: ["volume", "loudness"], holds: "at-most", message: { en: "" } }],
		settings: [row("volume")],
	});
	assert.deepEqual(tableProblems(unknownKey), ['constraint names unknown key "loudness"']);

	const prefix = defineTable({
		id: "prefix",
		title: { en: "Prefix" },
		summary: { en: "One leaf key is a dotted-path prefix of another." },
		settings: [row("ctx"), row("ctx.turns")],
	});
	assert.deepEqual(tableProblems(prefix), ['key "ctx" is a prefix of "ctx.turns"']);

	const duplicate = defineTable({
		id: "duplicate",
		title: { en: "Duplicate" },
		summary: { en: "A leaf declared twice and a constraint naming one key twice." },
		constraints: [{ keys: ["flag", "flag"], holds: "at-most", message: { en: "" } }],
		settings: [row("flag"), row("flag")],
	});
	// Constraint problems come before key problems, so the twice-named pair leads the duplicate declaration.
	assert.deepEqual(tableProblems(duplicate), ['constraint names "flag" twice', 'key "flag" is declared twice']);

	assert.deepEqual(tableProblems(SAMPLE), []);
	assert.deepEqual(tableProblems(LEGACY_ELSEWHERE), []);
});
