import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { CHANNELS, type FeatureSpec, runFeature, type SettingTable, send } from "../../src/core/index.ts";
import { collect } from "../../src/panel/index.ts";
import { CAEL_VERSION } from "../../src/version.ts";
import { createRig, type Rig } from "../support/host.ts";
import { ATTENTION } from "../support/panel.ts";

const feature = (id: string, table: SettingTable): FeatureSpec<unknown> => ({
	descriptor: { id, kind: "component", title: table.title, version: "0.1.0" },
	table,
	create: () => ({}),
});

/** One collect over the rig, its window advanced by the manual clock. */
async function gather(rig: Rig, busy = false) {
	const pending = collect(rig.pi, rig.ctx, { timers: rig.timers, collectMs: 150, busy });
	rig.timers.tick(200);
	return pending;
}

async function rigWith(t: TestContext): Promise<Rig> {
	const rig = createRig(t);
	runFeature(rig.pi, feature("attention", ATTENTION));
	await rig.fire("session_start");
	return rig;
}

test("collect: every answering entry arrives resolved, with its modified count and its origins", async (t) => {
	const rig = await rigWith(t);
	rig.settings = { packages: ["git:github.com/ShioMisaka/pi-cael-status-bar"] };
	const { data, changed } = await gather(rig, true);
	assert.deepEqual(changed, []);
	assert.equal(data.busy, true);
	assert.equal(data.piVersion, "1.10.0");
	assert.equal(data.caelVersion, CAEL_VERSION);
	const attention = data.entries.find((entry) => entry.id === "attention");
	assert.ok(attention !== undefined);
	assert.equal(attention.status, "ok");
	assert.equal(attention.confirmed, true);
	assert.equal(attention.enabled, true);
	assert.deepEqual(attention.resolved?.modified, []);
	assert.deepEqual(attention.resolved?.origins.volume, { kind: "default" });
	// The manifest's other components are listed as not loaded; the panel itself is not listed at all.
	const display = data.entries.find((entry) => entry.id === "display");
	assert.equal(display?.status, "silent");
	assert.equal(display?.confirmed, false);
	assert.equal(
		data.entries.some((entry) => entry.id === "panel"),
		false,
	);
	// A catalog plugin that is declared in the user's packages counts as installed there.
	const statusBar = data.entries.find((entry) => entry.id === "statusBar");
	assert.equal(statusBar?.installed, "user");
});

test("collect: a late answer leaves its entry unconfirmed and the next refresh fills it in", async (t) => {
	const rig = await rigWith(t);
	rig.bus.on(CHANNELS.query, () => {
		rig.timers.setTimeout(() => {
			send(rig.bus, CHANNELS.register, {
				protocol: 1,
				id: "display",
				kind: "component",
				title: { en: "Compact tool rows", zh: "紧凑工具行" },
				version: "0.1.0",
				status: "ok",
				table: ATTENTION,
				enabled: false,
				inUse: {},
				loaded: {},
			});
		}, 250);
	});
	const first = await gather(rig);
	assert.equal(first.data.entries.find((entry) => entry.id === "display")?.confirmed, false);
	const second = await gather(rig);
	const display = second.data.entries.find((entry) => entry.id === "display");
	assert.equal(display?.status, "ok");
	assert.equal(display?.confirmed, true);
	assert.equal(display?.enabled, false);
});

test("collect: an applied answer's changed keys are reported per entry", async (t) => {
	const rig = await rigWith(t);
	assert.deepEqual((await gather(rig)).changed, []);
	rig.writeUser({ cael: { attention: { volume: 20, sound: false } } });
	const { changed } = await gather(rig);
	assert.deepEqual(changed, [{ id: "attention", keys: ["volume", "sound"] }]);
});
