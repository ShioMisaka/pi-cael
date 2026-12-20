import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { CHANNELS, type FeatureSpec, type SettingTable, send } from "../../src/core/index.ts";
import { ATTENTION, close, ENHANCE, open, type PanelRig, panelRig } from "../support/panel.ts";

const feature = (id: string, table: SettingTable): FeatureSpec<unknown> => ({
	descriptor: { id, kind: "component", title: table.title, version: "0.1.0" },
	table,
	create: () => ({}),
});

const ALL = [feature("enhance", ENHANCE), feature("attention", ATTENTION)];

type File = Record<string, Record<string, Record<string, unknown>>>;
const json = (path: string): File => JSON.parse(readFileSync(path, "utf8"));

/**
 * Moves the home cursor down `times`, presses a key and lets what it started finish: a write is real disk
 * I/O, so the test waits in short naps, advancing the manual clock each time, until no collect window is open.
 */
async function press(rig: PanelRig, key: string, downs = 0): Promise<void> {
	for (let i = 0; i < downs; i += 1) rig.components.at(-1)?.handleInput?.("\x1b[B");
	rig.components.at(-1)?.handleInput?.(key);
	const before = current(rig)?.model.hint?.text.en;
	for (let i = 0; i < 200; i += 1) {
		await new Promise<void>((resolve) => setTimeout(resolve, 5));
		rig.timers.tick(1000);
		// The busy hint comes at once; the test waits for the one that reports the outcome.
		const hint = current(rig)?.model.hint;
		if (hint !== undefined && hint.kind !== "busy" && hint.text.en !== before && rig.timers.pending() === 0) return;
	}
	assert.fail("the press never settled");
}

const current = (rig: PanelRig): PanelRig["components"][number] | undefined => rig.components.at(-1);

test("wiring: /cael opens the overlay, applies file-sync and shows changed settings as applied", async (t) => {
	const rig = await panelRig(t, { features: ALL });
	assert.equal(rig.overlays.length, 1);
	assert.equal(current(rig)?.model.hint, undefined);
	const options = rig.overlays[0]?.options as { overlay: boolean; overlayOptions: () => unknown };
	assert.equal(options.overlay, true);
	assert.deepEqual(options.overlayOptions(), {
		anchor: "top-left",
		row: 0,
		col: 0,
		width: "100%",
		maxHeight: "100%",
	});
	await close(rig);
	rig.writeUser({ cael: { attention: { volume: 20 } } });
	await open(rig);
	assert.equal(rig.overlays.length, 2);
	assert.equal(current(rig)?.model.hint?.text.en, "settings.json changed; applied");
	await close(rig);
});

test("wiring: a key the panel wrote earlier and someone changed outside is named with the value now in use", async (t) => {
	const rig = await panelRig(t, { features: ALL });
	await press(rig, " ");
	assert.equal(json(rig.paths.user).cael.enhance.enabled, false);
	const edited = json(rig.paths.user);
	edited.cael.enhance.enabled = true;
	writeFileSync(rig.paths.user, JSON.stringify(edited));
	// Any later refresh collects again; toggling another row is one.
	await press(rig, " ", 2);
	assert.equal(current(rig)?.model.hint?.text.en, "cael.enhance.enabled was changed outside the panel; using true");
	await close(rig);
});

test("wiring: /cael enhance opens that entry; an unknown id opens home with a notice", async (t) => {
	const rig = await panelRig(t, { features: ALL, args: "enhance" });
	assert.deepEqual(current(rig)?.model.page, { kind: "settings", id: "enhance" });
	assert.match(current(rig)?.render(80)[0] ?? "", /Prompt enhance/);
	await close(rig);
	await open(rig, "nope");
	assert.deepEqual(current(rig)?.model.page, { kind: "home" });
	assert.equal(current(rig)?.model.hint?.text.en, 'No entry named "nope".');
	await close(rig);
});

test("wiring: rpc mode notifies, print and json do nothing", async (t) => {
	const rpc = await panelRig(t, { mode: "rpc" });
	assert.deepEqual(rpc.toasts, [["cael: The panel is available in the terminal only.", "warning"]]);
	assert.equal(rpc.overlays.length, 0);
	for (const mode of ["print", "json"] as const) {
		const quiet = await panelRig(t, { mode });
		assert.equal(quiet.overlays.length, 0);
		assert.deepEqual(quiet.toasts, []);
	}
});

test("wiring: an unparsable user file opens the panel read-only and names the file", async (t) => {
	const rig = await panelRig(t, { features: ALL });
	await close(rig);
	writeFileSync(rig.paths.user, "{ not json");
	await open(rig);
	assert.equal(current(rig)?.model.data.readOnly, true);
	assert.equal(
		current(rig)?.model.hint?.text.en,
		`${rig.paths.user} is not valid JSON; the panel is read-only until it is fixed.`,
	);
	await press(rig, " ");
	assert.equal(readFileSync(rig.paths.user, "utf8"), "{ not json");
	assert.match(current(rig)?.model.hint?.text.en ?? "", /^Could not write .*: invalid-json$/);
	await close(rig);
});

test("wiring: space on a component writes cael.<id>.enabled in the current scope, applies it and refreshes the row", async (t) => {
	const rig = await panelRig(t, { features: ALL, trusted: true });
	await press(rig, " ");
	assert.deepEqual(json(rig.paths.user).cael.enhance, { enabled: false });
	assert.equal(current(rig)?.model.data.entries.find((entry) => entry.id === "enhance")?.enabled, false);
	assert.equal(current(rig)?.model.hint?.text.en, "Prompt enhance is off");
	assert.ok(rig.sent().some((m) => m.channel === CHANNELS.applied && (m.data as { id: string }).id === "enhance"));
	// In the Project scope the same key lands in the project file instead, and wins.
	current(rig)?.handleInput?.("\t");
	await press(rig, " ");
	assert.deepEqual(json(rig.paths.user).cael.enhance, { enabled: false });
	assert.equal(json(rig.paths.project).cael.enhance.enabled, true);
	assert.equal(current(rig)?.model.data.entries.find((entry) => entry.id === "enhance")?.enabled, true);
	await close(rig);
});

test("wiring: closing with a pending reload notifies", async (t) => {
	const rig = await panelRig(t, { features: ALL });
	await press(rig, " ");
	assert.equal(rig.toasts.length, 0);
	await close(rig);
	assert.deepEqual(rig.toasts, [["cael: 1 setting needs a reload", "warning"]]);
});

test("wiring: the panel answers cael:query with its table and is not listed on its own home page", async (t) => {
	const rig = await panelRig(t);
	send(rig.bus, CHANNELS.query, { protocol: 1, requestId: "t1", panelVersion: "0.1.0" });
	const answer = rig.sent().at(-1)?.data as { id: string; status: string; table: { id: string } };
	assert.equal(answer.id, "panel");
	assert.equal(answer.status, "ok");
	assert.equal(answer.table.id, "panel");
	assert.equal(
		current(rig)?.model.data.entries.some((entry) => entry.id === "panel"),
		false,
	);
	await close(rig);
});

test("wiring: /cael while the panel is open does nothing", async (t) => {
	const rig = await panelRig(t);
	await open(rig);
	assert.equal(rig.overlays.length, 1);
	assert.equal(rig.components.length, 1);
	await close(rig);
});

test("wiring: an agent run marks the panel busy until the run settles", async (t) => {
	const rig = await panelRig(t);
	await close(rig);
	await rig.fire("agent_start");
	await open(rig);
	assert.equal(current(rig)?.model.data.busy, true);
	await close(rig);
	await rig.fire("agent_settled");
	await open(rig);
	assert.equal(current(rig)?.model.data.busy, false);
	await close(rig);
});
