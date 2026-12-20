import assert from "node:assert/strict";
import { test } from "node:test";
import { type Check, checkValue, FORMATS, type SettingDef } from "../../../src/core/index.ts";
import { SAMPLE } from "../../support/tables.ts";

const row = (key: string): SettingDef => SAMPLE.settings.find((def) => def.key === key)!;

const reason = (check: Check): { readonly en?: string; readonly zh?: string } =>
	check.ok ? assert.fail("expected a rejection") : check.reason;

test("checkValue: accepts each type and trims a string but never a text", () => {
	assert.deepEqual(checkValue(row("enabled"), false), { ok: true, value: false });
	assert.deepEqual(checkValue(row("volume"), 0), { ok: true, value: 0 });
	assert.deepEqual(checkValue(row("volume"), 100), { ok: true, value: 100 });
	assert.deepEqual(checkValue(row("mode"), "off"), { ok: true, value: "off" });
	// A str is trimmed before the format check, and the trimmed value is what counts.
	assert.deepEqual(checkValue(row("model"), "  zai/glm-5  "), { ok: true, value: "zai/glm-5" });
	// A text keeps every character it was given.
	assert.deepEqual(checkValue(row("notes"), "  keep  "), { ok: true, value: "  keep  " });
});

test("checkValue: rejects a non-boolean, a non-integer, an out-of-range integer, an unknown option and a non-string with a reason in both languages", () => {
	const rejected = [
		checkValue(row("enabled"), 1),
		checkValue(row("volume"), 2.5),
		checkValue(row("volume"), 120),
		checkValue(row("mode"), "loud"),
		checkValue(row("model"), 5),
		checkValue(row("notes"), 7),
	];
	for (const check of rejected) {
		const why = reason(check);
		assert.match(why.en ?? "", /\S/);
		assert.match(why.zh ?? "", /\S/);
	}
	// The integer reason names the leaf, the bounds and the offending value.
	const why = reason(checkValue(row("volume"), 120));
	assert.match(why.en ?? "", /"volume"/);
	assert.match(why.en ?? "", /\b120\b/);
});

test("checkValue: refuses a row whose type no check covers, naming that type in both languages", () => {
	// Only a row that slipped past both the compiler and the wire decoder carries such a type, so the cast
	// stands in for that escape; the default arm must refuse it like any other bad row instead of accepting it.
	const rogue = { ...row("enabled"), type: "colour" } as unknown as SettingDef;
	const why = reason(checkValue(rogue, true));
	assert.equal(why.en, '"enabled" is declared as "colour", which no check covers.');
	assert.equal(why.zh, '"enabled" 声明的类型是 "colour"，没有任何校验覆盖它。');
});

test("model-ref: accepts provider/modelId and refuses the empty, the unprefixed and the padded form", () => {
	const format = FORMATS["model-ref"];
	assert.ok(format.accepts("openai/gpt-5"));
	assert.ok(format.accepts("a/b"));
	assert.equal(format.accepts(""), false);
	assert.equal(format.accepts("just-a-name"), false);
	assert.equal(format.accepts(" x/y "), false);
	// The hint speaks both languages.
	assert.match(format.hint.en ?? "", /\S/);
	assert.match(format.hint.zh ?? "", /\S/);
});
