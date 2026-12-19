import assert from "node:assert/strict";
import { test } from "node:test";
import { localized, msgSettings, pickText, showValue } from "../../../src/core/index.ts";

test("pickText: returns the asked language and falls back to the other one", () => {
	assert.equal(pickText({ en: "On", zh: "开" }, "en"), "On");
	assert.equal(pickText({ en: "On", zh: "开" }, "zh"), "开");
	// A plugin may bring one language only; the other language steps in.
	assert.equal(pickText({ zh: "只有中文" }, "en"), "只有中文");
	assert.equal(pickText({ en: "only english" }, "zh"), "only english");
	// `localized` writes both panel languages in one literal.
	assert.deepEqual(localized("On", "开"), { en: "On", zh: "开" });
});

test("msgSettings: every builder speaks both languages with the values embedded", () => {
	const messages = [
		msgSettings.invalidBoolean("enabled", 1),
		msgSettings.invalidInteger("volume", 0, 100, 120),
		msgSettings.invalidEnum("mode", ["compact", "off"], "loud"),
		msgSettings.invalidString("model", 5),
		msgSettings.invalidFormat("model", "nope"),
		msgSettings.expectedObject("cael", 5),
		msgSettings.unparsableFile("/home/u/.pi/agent/settings.json", "Unexpected token"),
	];
	for (const message of messages) {
		assert.equal(typeof message.en, "string");
		assert.equal(typeof message.zh, "string");
		assert.ok((message.en ?? "").length > 0);
		assert.ok((message.zh ?? "").length > 0);
		assert.notEqual(message.en, message.zh);
	}
	// The value and its bounds are named in the text, in both languages.
	const integer = msgSettings.invalidInteger("volume", 0, 100, 120);
	assert.match(integer.en ?? "", /"volume"/);
	assert.match(integer.en ?? "", /\b120\b/);
	assert.match(integer.zh ?? "", /"volume"/);
	assert.match(integer.zh ?? "", /120/);
	// `showValue` renders JSON and caps the render at 40 characters.
	assert.equal(showValue("x"), '"x"');
	assert.equal(showValue({ a: 1 }), '{"a":1}');
	assert.equal(showValue(undefined), "undefined");
	const long = "x".repeat(100);
	assert.equal(showValue(long).length, 40);
	assert.ok(showValue(long).endsWith("…"));
});
