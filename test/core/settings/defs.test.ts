import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveTable } from "../../../src/core/index.ts";
import { SAMPLE } from "../../support/tables.ts";

test("defineTable: the config type follows the leaf keys, nested ones included", () => {
	const values = resolveTable(SAMPLE, []).values;
	const enabled: boolean = values.enabled;
	const turns: number = values.ctx.turns;
	assert.equal(enabled, true);
	assert.equal(turns, 3);
	// @ts-expect-error — a leaf that is not declared does not exist
	values.nope;
});
