import assert from "node:assert/strict";
import { test } from "node:test";
import { init, legacyInEffect, reloadCount } from "../../src/panel/index.ts";
import { sampleData, start } from "../support/panel.ts";

test("model: init opens the named entry, an unknown name opens home with a notice, and a first run shows the welcome page over the target", () => {
	const data = sampleData();
	assert.deepEqual(init(data, "enhance", "en", true).page, { kind: "settings", id: "enhance" });
	assert.deepEqual(init(data, "  statusBar ", "en", true).page, { kind: "settings", id: "statusBar" });
	const unknown = init(data, "nope", "en", true);
	assert.deepEqual(unknown.page, { kind: "home" });
	assert.equal(unknown.hint?.text.en, 'No entry named "nope".');
	const first = init(data, "enhance", "zh", false);
	assert.deepEqual(first.page, { kind: "welcome" });
	assert.deepEqual(first.back, [{ kind: "settings", id: "enhance" }]);
	assert.equal(first.lang, "zh");
	assert.equal(init(data, "", "en", true).hint, undefined);
});

test("model: reloadCount counts the reload-bound values that differ from what the entry was loaded with", () => {
	assert.equal(reloadCount(start()), 0);
	const leaves = { enabled: false, thinking: "low", model: "" };
	const pending = start({ overrides: { enhance: { inUse: leaves, loaded: { ...leaves, enabled: true } } } });
	assert.equal(reloadCount(pending), 1);
	// A value that is not reload-bound, and an entry without a table, never count.
	const other = start({ overrides: { attention: { inUse: { enabled: false }, loaded: { enabled: true } } } });
	assert.equal(reloadCount(other), 0);
});

test("model: legacyInEffect counts the values that resolve from a legacy key", () => {
	assert.equal(legacyInEffect(sampleData()), 0);
	const legacy = sampleData({ user: { piPrism: { volume: 40 } } });
	assert.equal(legacyInEffect(legacy), 1);
	// A new key set in the same file wins over the legacy one, so nothing is in effect any more.
	const both = sampleData({ user: { piPrism: { volume: 40 }, cael: { attention: { volume: 20 } } } });
	assert.equal(legacyInEffect(both), 0);
});
