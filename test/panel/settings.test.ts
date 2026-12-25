import assert from "node:assert/strict";
import { test } from "node:test";
import { localized } from "../../src/core/index.ts";
import { fallTo, type Model, pageEntry, pageModule, refreshed, settingsRows } from "../../src/panel/index.ts";
import { ATTENTION, ENHANCE, frame, press, sampleData, start } from "../support/panel.ts";

const kinds = (model: Model) => settingsRows(model, pageEntry(model)).map((row) => row.kind);

test("settings: rows list every setting, then one row per action and the reset row; search filters by label in either language and by key", () => {
	const actions = [{ id: "preview-done", label: localized("Preview done", "试听完成") }];
	const model = start({ overrides: { attention: { actions } } }, "attention");
	assert.deepEqual(kinds(model), ["setting", "setting", "setting", "action", "reset"]);
	assert.deepEqual(kinds({ ...model, search: "volume" }), ["setting", "reset"]);
	assert.deepEqual(kinds({ ...model, lang: "zh", search: "音量" }), ["setting", "reset"]);
	assert.deepEqual(kinds({ ...model, search: "sound" }), ["setting", "reset"]);
	assert.deepEqual(kinds({ ...model, search: "nothing-here" }), ["reset"]);
});

test("settings: fallTo names the other scope's value, a legacy value or the default", () => {
	const thinking = ENHANCE.settings[1];
	assert.ok(thinking !== undefined);
	const both = start(
		{ user: { cael: { enhance: { thinking: "medium" } } }, project: { cael: { enhance: { thinking: "high" } } } },
		"enhance",
	);
	const entry = pageEntry(both);
	assert.ok(entry !== undefined);
	assert.deepEqual(fallTo({ ...both, scope: "project" }, entry, thinking), {
		value: "medium",
		origin: { kind: "set", scope: "user", legacy: false },
	});
	assert.deepEqual(fallTo(both, entry, thinking), {
		value: "high",
		origin: { kind: "set", scope: "project", legacy: false },
	});
	const volume = ATTENTION.settings[1];
	assert.ok(volume !== undefined);
	const legacy = start({ user: { piPrism: { volume: 40 } } }, "attention");
	const legacyEntry = pageEntry(legacy);
	const freshEntry = pageEntry(start({}, "attention"));
	assert.ok(legacyEntry !== undefined && freshEntry !== undefined);
	assert.deepEqual(fallTo(legacy, legacyEntry, volume), {
		value: 40,
		origin: { kind: "set", scope: "user", legacy: true },
	});
	assert.deepEqual(fallTo({ ...legacy, data: start().data }, freshEntry, volume), {
		value: 70,
		origin: { kind: "default" },
	});
});

test("settings: describe states the three notices and why Project is not selectable in an untrusted project", () => {
	const describe = (model: Model): string[] =>
		(pageModule("settings")?.describe(model, frame(80)) ?? []).map((line) => line.en ?? "");

	const overridden = press(start({ project: { cael: { enhance: { thinking: "high" } } } }, "enhance"), "\x1b[B").model;
	assert.equal(
		describe(overridden)[1],
		"It comes from the Project file, so clearing it in User has no effect. Press Tab to switch to Project.",
	);

	const legacy = press(start({ user: { piPrism: { volume: 40 } } }, "attention"), "\x1b[B").model;
	assert.equal(describe(legacy)[1], "This value comes from the legacy key piPrism.volume.");

	const fresh = start({}, "attention");
	assert.equal(describe(fresh)[1], "Not set in the user file; editing it adds an override there.");

	const set = press(start({ user: { cael: { attention: { volume: 20 } } } }, "attention"), "\x1b[B").model;
	assert.equal(describe(set)[1], "default: 70 range 0–100 · It comes from the user file.");

	const untrusted = start({ untrusted: true }, "enhance");
	assert.match(describe(untrusted)[1] ?? "", /\/trust/);
});

test("settings: a refresh hands the page the new origins, so a row shows where its value now comes from", () => {
	const model = start({}, "attention");
	const data = sampleData({ user: { cael: { attention: { enabled: false } } } });
	const after = refreshed({ ...model, written: new Set(), pending: new Set() }, { data, changed: [] });
	const entry = pageEntry(after);
	assert.ok(entry !== undefined);
	assert.deepEqual(entry.resolved?.origins.enabled, { kind: "set", scope: "user", legacy: false });
	assert.deepEqual(entry.resolved?.modified, ["enabled"]);
});
