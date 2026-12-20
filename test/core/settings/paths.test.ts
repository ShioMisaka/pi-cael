import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteLeaf, fullKey, getLeaf, setLeaf } from "../../../src/core/index.ts";

test("getLeaf: walks a dotted path and returns undefined past a missing key or a non-object", () => {
	const root = { a: { b: { c: 7 } }, n: 5 };
	assert.equal(getLeaf(root, "a.b.c"), 7);
	assert.deepEqual(getLeaf(root, "a.b"), { c: 7 });
	// A missing key ends the walk, and so does a value that is not an object.
	assert.equal(getLeaf(root, "a.x.c"), undefined);
	assert.equal(getLeaf(root, "n.c"), undefined);
	assert.equal(getLeaf(root, "missing"), undefined);
	assert.equal(getLeaf(5, "a"), undefined);
});

test("getLeaf and deleteLeaf: read own properties only, so nothing inherited is ever a leaf", () => {
	assert.equal(getLeaf({}, "toString"), undefined);
	assert.equal(getLeaf({ a: {} }, "a.constructor"), undefined);
	const untouched = deleteLeaf({}, "__proto__.polluted");
	assert.equal(untouched.removed, false);
	assert.equal(Object.getPrototypeOf(untouched.root), Object.prototype);
});

test("setLeaf: appends new keys, keeps existing keys where they were and leaves the input untouched", () => {
	const before = { a: 1, b: { c: 2 } };
	const after = setLeaf(before, "b.d.e", 9);
	assert.deepEqual(before, { a: 1, b: { c: 2 } });
	assert.deepEqual(after, { a: 1, b: { c: 2, d: { e: 9 } } });
	// Existing keys keep their insertion order; only the new ones are appended.
	assert.deepEqual(Object.keys(after), ["a", "b"]);
	assert.deepEqual(Object.keys(setLeaf({ b: 1, a: 2 }, "c", 3)), ["b", "a", "c"]);
	assert.deepEqual(setLeaf({}, "ctx.turns", 3), { ctx: { turns: 3 } });
	assert.deepEqual(setLeaf({ a: 1 }, "a", true), { a: true });
});

test("setLeaf: keeps a __proto__ segment as plain data instead of changing the object's prototype", () => {
	const after = setLeaf({}, "__proto__.polluted", 1);
	// The same bytes a file holding that key parses to: an own property, and nothing installed on Object.prototype.
	assert.deepEqual(Object.keys(after), ["__proto__"]);
	assert.deepEqual(Object.getOwnPropertyDescriptor(after, "__proto__")?.value, { polluted: 1 });
	assert.equal(Object.getPrototypeOf(after), Object.prototype);
});

test("deleteLeaf: removes the leaf and the intermediates it leaves empty, and keeps siblings", () => {
	const pruned = deleteLeaf({ a: { b: { c: 1 } }, sib: 2 }, "a.b.c");
	assert.equal(pruned.removed, true);
	assert.deepEqual(pruned.root, { sib: 2 });
	// A sibling under the same branch survives.
	const kept = deleteLeaf({ a: { b: { c: 1, d: 2 } } }, "a.b.c");
	assert.equal(kept.removed, true);
	assert.deepEqual(kept.root, { a: { b: { d: 2 } } });
	const missing = deleteLeaf({ a: { b: { c: 1 } } }, "a.x.c");
	assert.equal(missing.removed, false);
	assert.deepEqual(missing.root, { a: { b: { c: 1 } } });
});

test("fullKey: joins the table id and a leaf key under cael", () => {
	assert.equal(fullKey("sample", "ctx.turns"), "cael.sample.ctx.turns");
	assert.equal(fullKey("display", "bar"), "cael.display.bar");
});
