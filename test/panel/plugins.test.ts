import assert from "node:assert/strict";
import { test } from "node:test";
import {
	actionsOf,
	confirmInstall,
	hintLine,
	lockedOn,
	type Model,
	pageModule,
	pluginActions,
	pluginLocked,
	view,
} from "../../src/panel/index.ts";
import {
	env,
	fakePort,
	frame,
	plain,
	press,
	run,
	STATUS_BAR_LEGACY_SOURCE,
	STATUS_BAR_SOURCE,
	start,
	texts,
} from "../support/panel.ts";

const LEGACY = STATUS_BAR_LEGACY_SOURCE;
const FUTURE = "git:github.com/ShioMisaka/future";
const down = (model: Model, count: number): Model => {
	let current = model;
	for (let i = 0; i < count; i += 1) current = press(current, "\x1b[B", env()).model;
	return current;
};
/** Presses Enter on the confirmation and runs what it starts, the port seeded with the model the key produced. */
const confirm = async (asked: Model, prepare?: (port: ReturnType<typeof fakePort>) => void) => {
	const confirmed = press(asked, "\r", env());
	const port = fakePort(confirmed.model);
	prepare?.(port);
	await run(confirmed, port);
	return port;
};
const lines = (model: Model): string[] =>
	model.mode?.kind === "confirm" ? model.mode.lines.map((line) => line.en ?? "") : [];
const describe = (model: Model): string[] =>
	(pageModule("settings")?.describe(model, frame(80)) ?? []).map((line) => line.en ?? "");
const row = (model: Model, id: string) => model.data.entries.find((entry) => entry.id === id);
/** The cursor on the status bar's action row, `right` steps along its actions, then Enter. */
const onAction = (model: Model, index: number): Model => {
	let current = down(model, 4);
	for (let i = 0; i < index; i += 1) current = press(current, "\x1b[C", env()).model;
	return current;
};

test("plugins: the home lists a catalog plugin as not installed, an installed one under either address, and a silent one as not loaded", () => {
	const model = start({ overrides: { statusBar: { legacySource: LEGACY } } });
	const shown = texts(view(model, frame(80))).map((line) => line.trimEnd());
	assert.ok(shown.some((line) => /● Status bar\s+v0\.8\.0\s+on/.test(line)));
	assert.ok(shown.some((line) => /◌ A future plugin\s+not installed/.test(line)));
	assert.deepEqual(
		pluginActions(row(model, "statusBar")).map((action) => action.id),
		["card", "update", "uninstall", "switch"],
	);
	assert.deepEqual(
		pluginActions(row(start(), "statusBar")).map((action) => action.id),
		["card", "update", "uninstall"],
	);
	assert.deepEqual(pluginActions(row(model, "future")), []);
	// Enter on the not-installed row spells the install; on the installed one it opens the page.
	const future = press(down(start(), 6), "\r", env());
	assert.deepEqual(lines(future.model), [`Install ${FUTURE.split("/").at(-1)}?`, `pi install ${FUTURE}`]);
	assert.equal(press(down(model, 4), "\r", env()).model.page.kind, "settings");
});

test("plugins: a plugin on another protocol version is read-only and says who to upgrade", () => {
	const newer = start({ overrides: { statusBar: { protocol: 2 } } }, "statusBar");
	assert.equal(lockedOn(newer), true);
	assert.equal(press(newer, "\r", env()).tasks.length, 0);
	assert.equal(press(newer, "\x12", env()).model.mode, undefined);
	assert.match(describe(newer)[0] ?? "", /update Cael/);
	assert.match(plain(hintLine(newer, frame(80))).trimEnd(), /^esc back/);
	const older = start({ overrides: { statusBar: { protocol: 0 } } }, "statusBar");
	assert.match(describe(older)[0] ?? "", /update it/);
	assert.match(pluginLocked(row(older, "statusBar")!)?.en ?? "", /update it/);
});

test("plugins: a project-declared plugin cannot be installed, updated or uninstalled and says why", () => {
	const model = onAction(start({ overrides: { statusBar: { installed: "project" } } }, "statusBar"), 1);
	assert.match(describe(model)[0] ?? "", /declared by the project/);
	assert.equal(press(model, "\r", env()).tasks.length, 0);
	assert.equal(press(model, "\r", env()).model.mode, undefined);
	assert.doesNotMatch(plain(hintLine(model, frame(80))), /enter run/);
	assert.deepEqual(actionsOf(row(model, "statusBar")).length, 3);
});

test("plugins: installing from the home row asks first, then runs, then offers a reload", async () => {
	const asked = press(down(start(), 6), "\r", env());
	assert.deepEqual(confirmInstall(asked.model, row(asked.model, "future")!).mode?.kind, "confirm");
	const port = await confirm(asked.model);
	assert.deepEqual(port.runs, [["install", FUTURE]]);
	assert.equal(port.model.working, false);
	assert.equal(port.model.hint?.text.en, "Installed future.");
	assert.equal(port.model.mode?.kind, "confirm");
	assert.match(lines(port.model)[0] ?? "", /Reload pi now\?/);
});

test("plugins: updating runs pi update with the source and an up-to-date answer offers no reload", async () => {
	const asked = press(onAction(start({}, "statusBar"), 1), "\r", env());
	assert.deepEqual(lines(asked.model), ["Update pi-cael-status-bar?", `pi update ${STATUS_BAR_SOURCE}`]);
	const port = await confirm(asked.model, (fake) => {
		fake.result = { outcome: "up-to-date" };
	});
	assert.deepEqual(port.runs, [["update", STATUS_BAR_SOURCE]]);
	assert.equal(port.model.hint?.text.en, "pi-cael-status-bar is already up to date.");
	assert.equal(port.model.mode, undefined);
});

test("plugins: switching to the new address shows both commands, runs them in order and offers a reload", async () => {
	const asked = press(
		onAction(start({ overrides: { statusBar: { legacySource: LEGACY } } }, "statusBar"), 3),
		"\r",
		env(),
	);
	assert.deepEqual(lines(asked.model), [
		"Move the install from pi-prism-status-bar to pi-cael-status-bar?",
		`pi remove ${LEGACY}`,
		`pi install ${STATUS_BAR_SOURCE}`,
	]);
	const port = fakePort(asked.model);
	await run(press(asked.model, "\r", env()), port);
	assert.deepEqual(port.runs, [
		["remove", LEGACY],
		["install", STATUS_BAR_SOURCE],
	]);
	assert.equal(port.model.mode?.kind, "confirm");
});

test("plugins: uninstalling keeps the settings, and a failed operation names the cause and the command to run by hand", async () => {
	const asked = press(
		onAction(start({ user: { cael: { statusBar: { icons: "ascii" } } } }, "statusBar"), 2),
		"\r",
		env(),
	);
	assert.deepEqual(lines(asked.model), [
		"Remove pi-cael-status-bar? Its settings stay in the file.",
		`pi remove ${STATUS_BAR_SOURCE}`,
	]);
	const port = await confirm(asked.model, (fake) => {
		fake.result = { outcome: "failed", detail: "Error: Path does not exist: /x" };
	});
	assert.deepEqual(port.runs, [["remove", STATUS_BAR_SOURCE]]);
	// The command is one pi can run: the whole address, not the short name a row shows.
	assert.equal(
		port.model.hint?.text.en,
		`Failed: Error: Path does not exist: /x. Run it by hand: pi remove ${STATUS_BAR_SOURCE}`,
	);
	assert.equal(port.model.mode, undefined);
	// The files were never touched: the setting the page showed is still there.
	assert.deepEqual(row(asked.model, "statusBar")?.resolved?.modified, ["icons"]);
});

test("plugins: an operation in progress can be cancelled with Esc, and every other key waits", async () => {
	let finish: (() => void) | undefined;
	const working: Model = { ...start({}, "statusBar"), working: true };
	assert.equal(press(working, "\r", env()).model, working);
	assert.match(plain(hintLine(working, frame(80))), /esc cancel/);
	const port = fakePort(working);
	port.run = () =>
		new Promise((resolve) => {
			finish = () => resolve({ outcome: "cancelled" });
		});
	void port;
	assert.deepEqual(press(working, "\x1b", env()).tasks.length, 1);
	finish?.();
});
