import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { stripTerminalSequences } from "@earendil-works/pi-tui";
import { CHANNELS, type FeatureSpec, type SettingTable, send } from "../../src/core/index.ts";
import type { Rig } from "../support/host.ts";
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
	// The window is centred with a row free above and below; on the rig's 100-column terminal it opens at its own width.
	assert.deepEqual(options.overlayOptions(), { anchor: "top-center", width: 78, margin: 1, maxHeight: "100%" });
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

test("wiring: /cael starts the collect round before the panel's UI loads", async (t) => {
	// The module load hides inside the collect window the panel waits in anyway, so the first /cael of a session
	// opens as fast as any other. What the order means on the bus: the opening's apply is already sent when the
	// UI loads — the one the startup notices sent is the other.
	let wired: Rig | undefined;
	let appliesWhenTheUiLoaded = 0;
	const rig = await panelRig(t, {
		before: (inner) => {
			wired = inner;
		},
		loadUi: async () => {
			appliesWhenTheUiLoaded = wired?.sent().filter((message) => message.channel === CHANNELS.apply).length ?? 0;
			return import("../../src/panel/show.ts");
		},
	});
	assert.equal(appliesWhenTheUiLoaded, 2);
	await close(rig);
});

test("wiring: a panel UI that fails to load is one error notice, and the next /cael tries again", async (t) => {
	let fail = true;
	const rig = await panelRig(t, {
		// The first load throws while evaluating, as a broken module would; the second one is the real UI.
		loadUi: async () => {
			if (fail) throw new Error("boom");
			return import("../../src/panel/show.ts");
		},
	});
	assert.deepEqual(rig.toasts, [
		["cael: The panel could not be loaded (boom). Run /reload to load it again.", "error"],
	]);
	assert.equal(rig.overlays.length, 0);
	// The failed opening released the one-overlay guard.
	fail = false;
	await open(rig);
	assert.equal(rig.overlays.length, 1);
	await close(rig);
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

test("wiring: a plugin operation runs through pi.exec with the running binary, and a hung one is cancelled by Esc", async (t) => {
	const rig = await panelRig(t);
	// With nothing installed the catalog's status bar is listed as not installed: four rows down.
	current(rig)?.handleInput?.("\x1b[B");
	current(rig)?.handleInput?.("\x1b[B");
	current(rig)?.handleInput?.("\x1b[B");
	current(rig)?.handleInput?.("\r");
	assert.ok(
		(current(rig)?.render(80) ?? []).some((line) =>
			stripTerminalSequences(line).includes("pi install git:github.com/ShioMisaka/pi-cael-status-bar"),
		),
	);
	current(rig)?.handleInput?.("\r");
	for (let i = 0; i < 100 && rig.execs.length === 0; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
	for (let i = 0; i < 100 && current(rig)?.model.working; i += 1) {
		await new Promise((resolve) => setTimeout(resolve, 5));
		rig.timers.tick(1000);
	}
	assert.deepEqual(rig.execs[0]?.args.slice(-2), ["install", "git:github.com/ShioMisaka/pi-cael-status-bar"]);
	assert.equal(rig.execs[0]?.command, process.execPath);
	assert.equal(current(rig)?.model.hint?.text.en, "Installed pi-cael-status-bar.");
	assert.equal(current(rig)?.model.mode?.kind, "confirm");
	await close(rig);
	const hung = await panelRig(t);
	hung.exec.hangs = true;
	for (let i = 0; i < 3; i += 1) hung.components.at(-1)?.handleInput?.("\x1b[B");
	hung.components.at(-1)?.handleInput?.("\r");
	hung.components.at(-1)?.handleInput?.("\r");
	for (let i = 0; i < 100 && hung.execs.length === 0; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
	assert.equal(hung.components.at(-1)?.model.working, true);
	assert.ok(
		(hung.components.at(-1)?.render(80) ?? []).some((line) => stripTerminalSequences(line).includes("esc cancel")),
	);
	hung.components.at(-1)?.handleInput?.("\x1b");
	for (let i = 0; i < 100 && hung.components.at(-1)?.model.working === true; i += 1) {
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	assert.equal(hung.components.at(-1)?.model.working, false);
	assert.equal(hung.components.at(-1)?.model.hint?.text.en, "Cancelled.");
	await close(hung);
});
