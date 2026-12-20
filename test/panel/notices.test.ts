import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { FeatureSpec } from "../../src/core/index.ts";
import { oldStatusBar } from "../../src/panel/index.ts";
import { ATTENTION, close, panelRig, STATUS_BAR } from "../support/panel.ts";

const LEGACY_SOURCE = "git:github.com/ShioMisaka/pi-prism-status-bar";
const NEW_SOURCE = "git:github.com/ShioMisaka/pi-cael-status-bar";

/** Any entry answering with the status bar's table: a plugin by its source, a component by its id. */
const plugin = (id: string, source: string): FeatureSpec<unknown> => ({
	descriptor: {
		id,
		kind: id === "statusBar" ? "plugin" : "component",
		title: STATUS_BAR.title,
		version: "0.8.0",
		source,
	},
	table: STATUS_BAR,
	create: () => ({}),
});

/** An installed git package as pi lays it out: `<agent dir>/git/<host>/<owner>/<repo>/package.json`. */
const install = (dir: string, source: string, version: string): void => {
	const file = join(dir, "git", ...source.replace(/^git:/, "").split("/"), "package.json");
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, JSON.stringify({ name: "pi-prism-status-bar", version }));
};

test("notices: legacy keys in effect produce one notice at session_start, naming /cael", async (t) => {
	const rig = await panelRig(t, {
		features: [plugin("attention", NEW_SOURCE)],
		before: (r) => r.writeUser({ cael: { panel: { welcomeShown: true } }, piPrism: { icons: "ascii" } }),
	});
	assert.deepEqual(rig.toasts, [
		['cael: Legacy settings under "piPrism" are in effect. Open /cael to migrate.', "info"],
	]);
	await close(rig);
	const clean = await panelRig(t);
	assert.deepEqual(clean.toasts, []);
	await close(clean);
});

test("notices: an old pi-prism-status-bar next to Cael produces the coexistence notice with its version", async (t) => {
	const rig = await panelRig(t, {
		before: (r) => {
			r.settings = { packages: [LEGACY_SOURCE] };
			install(r.dir, LEGACY_SOURCE, "0.7.0");
		},
	});
	assert.deepEqual(rig.toasts, [
		["cael: pi-prism-status-bar 0.7.0 is installed next to Cael. Update it to 0.8.0.", "warning"],
	]);
	await close(rig);
	// A package whose manifest cannot be read is still reported, without a version.
	const silent = await panelRig(t, {
		before: (r) => {
			r.settings = { packages: [LEGACY_SOURCE] };
		},
	});
	assert.deepEqual(silent.toasts, [
		["cael: pi-prism-status-bar is installed next to Cael. Update it to 0.8.0.", "warning"],
	]);
	await close(silent);
});

test("notices: a statusBar that answers the protocol silences the coexistence notice", async (t) => {
	const rig = await panelRig(t, {
		features: [plugin("statusBar", NEW_SOURCE)],
		before: (r) => {
			r.settings = { packages: [LEGACY_SOURCE] };
			install(r.dir, LEGACY_SOURCE, "0.7.0");
		},
	});
	assert.deepEqual(rig.toasts, []);

	await close(rig);
	void oldStatusBar;
	void ATTENTION;
});
