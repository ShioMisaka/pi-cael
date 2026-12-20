import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { formatJson, parseJson, readJsonFile } from "../../../src/core/index.ts";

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

test("readJsonFile: missing, invalid and ok", (t) => {
	// Every read goes through a real temporary directory, never through the real settings file.
	const dir = mkdtempSync(join(tmpdir(), "cael-json-file-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	const ok = join(dir, "ok.json");
	writeFileSync(ok, '{"a":1}', "utf-8");
	assert.deepEqual(readJsonFile(ok), { status: "ok", root: { a: 1 } });

	// An absent file is the normal first-run state, so it is its own status rather than an error.
	assert.deepEqual(readJsonFile(join(dir, "absent.json")), { status: "missing" });

	writeFileSync(join(dir, "broken.json"), "{oops", "utf-8");
	const broken = readJsonFile(join(dir, "broken.json"));
	if (broken.status !== "invalid") assert.fail("expected an invalid state");
	assert.equal(broken.reason, "syntax");
	assert.match(broken.error, /\S/);

	// A read error other than ENOENT is a broken file too: reading a directory raises EISDIR.
	mkdirSync(join(dir, "a-directory"));
	const unreadable = readJsonFile(join(dir, "a-directory"));
	if (unreadable.status !== "invalid") assert.fail("expected an invalid state");
	assert.equal(unreadable.reason, "syntax");

	// The injected port replaces the disk entirely, for both files' reads.
	assert.deepEqual(readJsonFile(ok, { readFile: () => '{"b":2}' }), { status: "ok", root: { b: 2 } });
});
