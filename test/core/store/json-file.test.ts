import assert from "node:assert/strict";
import { test } from "node:test";
import { formatJson, parseJson } from "../../../src/core/index.ts";

test("parseJson: accepts an object, strips a UTF-8 BOM and refuses invalid text and a non-object root", () => {
	assert.deepEqual(parseJson('{"a":1}'), { status: "ok", root: { a: 1 } });
	// A UTF-8 BOM in front of otherwise fine JSON is stripped, not refused.
	assert.deepEqual(parseJson('\uFEFF{"a":1}'), { status: "ok", root: { a: 1 } });

	const syntax = parseJson("{oops");
	if (syntax.status !== "invalid") assert.fail("expected an invalid state");
	assert.equal(syntax.reason, "syntax");
	assert.match(syntax.error, /\S/);

	for (const text of ["[1,2]", "null", "5", '"text"']) {
		const state = parseJson(text);
		if (state.status !== "invalid") assert.fail(`expected an invalid state for ${text}`);
		assert.equal(state.reason, "not-an-object");
	}
});

test("formatJson: is byte-identical to pi's writer", () => {
	const input = { b: 1, a: { c: [1, 2] } };
	assert.equal(formatJson(input), JSON.stringify(input, null, 2));
	// pi writes no final newline, so Cael must not add one.
	assert.ok(!formatJson(input).endsWith("\n"));
});
