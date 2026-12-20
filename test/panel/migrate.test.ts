import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { FeatureSpec, SettingTable } from "../../src/core/index.ts";
import { confirmMigrate, homeRows, migrateTasks } from "../../src/panel/index.ts";
import { ATTENTION, close, env, fakePort, panelRig, press, run, start } from "../support/panel.ts";

const legacyRow = (model: ReturnType<typeof start>) => homeRows(model).find((row) => row.kind === "legacy");

test("migrate: the home shows the Migrate row while a legacy value is in effect and hides it after migrating", async () => {
	const model = start({ user: { piPrism: { volume: 40 } } });
	assert.ok(legacyRow(model) !== undefined);
	assert.equal(legacyRow(start()), undefined);
	const asked = press(model, "\r", env());
	assert.equal(asked.model.mode?.kind, "confirm");
	const port = fakePort(asked.model);
	await run(press(asked.model, "\r", env()), port);
	assert.deepEqual(port.sets, [["user", "attention", { volume: 40 }]]);
	assert.equal(port.model.hint?.text.en, "Migrated 1 setting");
	// A new key set by hand wins, so the next migration has nothing left to copy.
	const askedAgain = confirmMigrate(port.model);
	assert.equal(askedAgain.mode?.kind, "confirm");
	assert.equal(
		askedAgain.mode?.kind === "confirm" ? askedAgain.mode.lines[0]?.en : "",
		"Copy 1 legacy values to their cael keys in the user file?",
	);
	void migrateTasks;
});

test("migrate: migrating copies values in the current scope, never over a new key, keeps the legacy keys and applies the result", async (t) => {
	const feature = (id: string, table: SettingTable): FeatureSpec<unknown> => ({
		descriptor: { id, kind: "component", title: table.title, version: "0.1.0" },
		table,
		create: () => ({}),
	});
	const rig = await panelRig(t, {
		features: [feature("attention", ATTENTION)],
		before: (r) => r.writeUser({ cael: { panel: { welcomeShown: true } }, piPrism: { volume: 40 } }),
	});
	assert.deepEqual(rig.toasts, [
		['cael: Legacy settings under "piPrism" are in effect. Open /cael to migrate.', "info"],
	]);
	rig.components.at(-1)?.handleInput?.("\r");
	rig.timers.tick(1000);
	rig.components.at(-1)?.handleInput?.("\r");
	for (let i = 0; i < 200; i += 1) {
		await new Promise((resolve) => setTimeout(resolve, 5));
		rig.timers.tick(1000);
		if (rig.components.at(-1)?.model.hint?.text.en === "Migrated 1 setting") break;
	}
	const file = JSON.parse(readFileSync(rig.paths.user, "utf8")) as {
		piPrism: { volume: number };
		cael: { attention: { volume: number } };
	};
	assert.deepEqual(file.piPrism, { volume: 40 });
	assert.deepEqual(file.cael.attention, { volume: 40 });
	// The effective value is the same 40 as before; what moved is where it comes from.
	const origin = rig.components.at(-1)?.model.data.entries.find((entry) => entry.id === "attention")?.resolved
		?.origins.volume;
	assert.deepEqual(origin, { kind: "set", scope: "user", legacy: false });
	assert.equal(legacyRow(rig.components.at(-1)?.model ?? start()), undefined);
	await close(rig);
});
