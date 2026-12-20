import assert from "node:assert/strict";
import { test } from "node:test";
import {
	deserializeTable,
	PROTOCOL_VERSION,
	protocolCompatible,
	serializeTable,
} from "../../../src/core/protocol/contract.ts";
import { SAMPLE } from "../../support/tables.ts";

test("serializeTable: is the table as plain JSON, legacy keys included, and survives a JSON round trip", () => {
	const serialized = serializeTable(SAMPLE);
	// settings[7] of SAMPLE is the ctx.turns row: its legacy key must travel whole, not be summarized away.
	assert.deepEqual(serialized.settings[7]!.legacy, ["sample.ctx.turns"]);
	assert.deepEqual(JSON.parse(JSON.stringify(serialized)), serialized);
});

test("deserializeTable: reads back what serializeTable wrote and refuses a shape it does not know", () => {
	const serialized = serializeTable(SAMPLE);
	const round = deserializeTable(serialized);
	assert.ok(round);
	assert.deepEqual(round, serialized);

	// Shapes the decoders do not know are refused, never thrown on.
	assert.equal(deserializeTable(null), null);
	assert.equal(deserializeTable(42), null);
	assert.equal(deserializeTable({ id: "x" }), null);
	assert.equal(deserializeTable({ ...serialized, settings: [] }), null);
	assert.equal(deserializeTable({ ...serialized, settings: "yes" }), null);
	const noLabel = deserializeTable({
		...serialized,
		settings: serialized.settings.map((def, i) => (i === 0 ? { ...def, label: undefined } : def)),
	});
	assert.equal(noLabel, null);
	const badDefault = deserializeTable({
		...serialized,
		settings: serialized.settings.map((def, i) => (i === 1 ? { ...def, default: null } : def)),
	});
	assert.equal(badDefault, null);
});

test("deserializeTable: an extra unknown field passes through untouched and a missing constraints list is filled", () => {
	const serialized = serializeTable(SAMPLE);
	const extra = deserializeTable({ ...serialized, future: { nested: true } });
	assert.ok(extra);
	assert.deepEqual((extra as unknown as Record<string, unknown>).future, { nested: true });
	const extraOnRow = deserializeTable({
		...serialized,
		settings: [{ ...serialized.settings[0]!, hint: "x" }, ...serialized.settings.slice(1)],
	});
	assert.ok(extraOnRow);
	assert.deepEqual((extraOnRow.settings[0] as unknown as Record<string, unknown>).hint, "x");
	// `constraints` may be absent on the wire; the read fills the empty list so resolveTable can iterate.
	const withoutConstraints = deserializeTable({ ...serialized, constraints: undefined });
	assert.deepEqual(withoutConstraints?.constraints, []);
});

test("protocolCompatible: only the same protocol version collaborates", () => {
	assert.equal(protocolCompatible(1), true);
	assert.equal(protocolCompatible(PROTOCOL_VERSION), true);
	for (const version of [2, 0, "1", undefined]) {
		assert.equal(protocolCompatible(version), false);
	}
});
