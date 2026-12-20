import assert from "node:assert/strict";
import { test } from "node:test";
import { bool, defineTable, int, legacyPatch, localized, oneOf, str } from "../../../src/core/index.ts";

const enabled = bool({
	key: "enabled",
	default: true,
	legacy: ["attention.enabled"],
	label: localized("Enabled", "启用"),
	description: localized("On or off.", "开关。"),
});
const volume = int({
	key: "volume",
	default: 70,
	range: { min: 0, max: 100, step: 5 },
	legacy: ["attention.volume"],
	label: localized("Volume", "音量"),
	description: localized("How loud.", "多响。"),
});
const model = str({
	key: "model",
	default: "",
	label: localized("Model", "模型"),
	description: localized("Which model.", "哪个模型。"),
});
const ATTENTION = defineTable({
	id: "attention",
	title: localized("Attention", "提醒"),
	summary: localized("Alerts.", "提醒。"),
	settings: [enabled, volume, model],
});
const icons = oneOf({
	key: "icons",
	default: "nerd",
	options: ["nerd", "ascii"],
	legacy: ["icons"],
	label: localized("Icons", "图标"),
	description: localized("Icon set.", "图标集。"),
});
const DISPLAY = defineTable({
	id: "display",
	title: localized("Display", "显示"),
	summary: localized("Rows.", "行。"),
	settings: [icons],
});
const STATUS = defineTable({
	id: "statusBar",
	title: localized("Status bar", "状态栏"),
	summary: localized("Bar.", "栏。"),
	settings: [icons],
});

const state = (root: object) => ({ status: "ok" as const, root: root as Record<string, unknown> });

test("legacy: legacyPatch copies valid legacy values to their new keys, skips a key the file already sets and fills both tables that share a legacy key", () => {
	const file = state({
		piPrism: { attention: { enabled: false }, volume: 40, icons: "ascii" },
		cael: { attention: { volume: 70 } },
	});
	assert.deepEqual(legacyPatch(ATTENTION, file), { enabled: false });
	assert.deepEqual(legacyPatch(DISPLAY, file), { icons: "ascii" });
	assert.deepEqual(legacyPatch(STATUS, file), { icons: "ascii" });
	// A value the engine refuses is not copied, and a row without a legacy path never is.
	const broken = state({ piPrism: { attention: { enabled: "maybe" }, volume: 400 } });
	assert.equal(legacyPatch(ATTENTION, broken), undefined);
	const plain = state({ piPrism: { attention: { model: "openai/gpt" } } });
	assert.equal(legacyPatch(ATTENTION, plain), undefined);
});

test("legacy: legacyPatch returns undefined for a file with no legacy value and for a missing or invalid file", () => {
	assert.equal(legacyPatch(ATTENTION, state({ cael: { attention: { volume: 20 } } })), undefined);
	assert.equal(legacyPatch(ATTENTION, state({})), undefined);
	assert.equal(legacyPatch(ATTENTION, { status: "missing" }), undefined);
	assert.equal(legacyPatch(ATTENTION, { status: "invalid", reason: "syntax", error: "{" }), undefined);
});
