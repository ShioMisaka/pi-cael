import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { stripTerminalSequences } from "@earendil-works/pi-tui";
import { CHANNELS, type FeatureSpec, localized, type SettingTable } from "../../src/core/index.ts";
import { ATTENTION, close, ENHANCE, open, type PanelRig, panelRig } from "../support/panel.ts";

const feature = (id: string, table: SettingTable): FeatureSpec<unknown> => ({
	descriptor: { id, kind: "component", title: table.title, version: "0.1.0" },
	table,
	create: () => ({}),
});

/** An entry that exposes one action and reports what it did. */
const withActions = (id: string, table: SettingTable): FeatureSpec<unknown> => ({
	descriptor: {
		id,
		kind: "component",
		title: table.title,
		version: "0.1.0",
		actions: [{ id: "preview-done", label: localized("Preview done", "试听完成") }],
	},
	table,
	create: () => ({
		action: (_ctx, action) => localized(`Played ${action}`, `已播放 ${action}`),
	}),
});

const ALL = [feature("enhance", ENHANCE), withActions("attention", ATTENTION)];
type File = Record<string, Record<string, Record<string, unknown>>>;
const json = (path: string): File => JSON.parse(readFileSync(path, "utf8"));

/** A key that changes no hint: pressed, and the panel is given a moment to settle. */
async function key(rig: PanelRig, data: string): Promise<void> {
	current(rig)?.handleInput?.(data);
	await new Promise<void>((resolve) => setTimeout(resolve, 5));
	rig.timers.tick(1000);
	await new Promise<void>((resolve) => setImmediate(resolve));
}

async function press(rig: PanelRig, key: string, downs = 0): Promise<void> {
	for (let i = 0; i < downs; i += 1) rig.components.at(-1)?.handleInput?.("\x1b[B");
	const before = rig.components.at(-1)?.model.hint?.text.en;
	rig.components.at(-1)?.handleInput?.(key);
	for (let i = 0; i < 200; i += 1) {
		await new Promise<void>((resolve) => setTimeout(resolve, 5));
		rig.timers.tick(1000);
		// The busy hint comes at once; the test waits for the one that reports the outcome.
		const hint = rig.components.at(-1)?.model.hint;
		if (hint !== undefined && hint.kind !== "busy" && hint.text.en !== before && rig.timers.pending() === 0) return;
	}
	assert.fail("the press never settled");
}

const current = (rig: PanelRig) => rig.components.at(-1);
const shown = (rig: PanelRig): string[] =>
	(current(rig)?.render(80) ?? []).map((line) => stripTerminalSequences(line).trimEnd());

test("wiring: every write goes through the store and is applied, and the ack's issues land in the description area", async (t) => {
	const rig = await panelRig(t, { features: ALL, args: "attention" });
	await key(rig, "\x1b[B");
	await key(rig, "\r");
	await key(rig, "\x1b[C");
	await press(rig, "\r");
	assert.equal(json(rig.paths.user).cael.attention.volume, 75);
	assert.equal(current(rig)?.model.hint?.text.en, "Volume set to 75");
	assert.ok(rig.sent().some((m) => m.channel === CHANNELS.applied && JSON.stringify(m.data).includes('"volume"')));
	await close(rig);
	// A legacy value the engine refuses is the row's issue, shown where the row is explained.
	writeFileSync(rig.paths.user, JSON.stringify({ cael: { panel: { welcomeShown: true } }, piPrism: { volume: 400 } }));
	await open(rig, "attention");
	current(rig)?.handleInput?.("\x1b[B");
	assert.ok(shown(rig).some((line) => line.includes("400")));
	await close(rig);
});

test("wiring: action buttons reach the entry through cael:action and report the status", async (t) => {
	const rig = await panelRig(t, { features: ALL, args: "attention" });
	await press(rig, "\r", 3);
	assert.equal(current(rig)?.model.hint?.text.en, "Played preview-done");
	const message = rig.sent().find((m) => m.channel === CHANNELS.action);
	const requestId = (message?.data as { requestId: string } | undefined)?.requestId;
	assert.deepEqual(message?.data, { requestId, target: "attention", action: "preview-done", args: {} });
	assert.ok(rig.sent().some((m) => m.channel === CHANNELS.actionDone));
	await close(rig);
});

test("wiring: edits apply while an agent run is in progress; only the reload waits", async (t) => {
	const rig = await panelRig(t, { features: ALL, trusted: true });
	await close(rig);
	await rig.fire("agent_start");
	await open(rig, "attention");
	assert.equal(current(rig)?.model.data.busy, true);
	await press(rig, "\r", 2);
	assert.equal(json(rig.paths.user).cael.attention.sound, false);
	assert.equal(current(rig)?.model.data.entries.find((entry) => entry.id === "attention")?.enabled, true);
	await close(rig);
	// A reload-bound change made while the agent runs asks to reload after the run, not now.
	await open(rig);
	await press(rig, " ");
	current(rig)?.handleInput?.("\x0c");
	assert.ok(shown(rig).some((line) => line.includes("The agent is running; the reload happens after this run.")));
	current(rig)?.handleInput?.("\r");
	await rig.pending;
	assert.equal(rig.idles.length, 1);
	assert.equal(rig.reloads.length, 1);
});
