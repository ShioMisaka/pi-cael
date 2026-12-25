import assert from "node:assert/strict";
import { test } from "node:test";
import type { Span } from "../../src/panel/index.ts";
import { hintLine, homeRows, init, type Model, PANEL_TABLE, pageEntry, printable } from "../../src/panel/index.ts";
import { env, fakeKeys, fakePort, frame, plain, press, run, sampleData, start } from "../support/panel.ts";

/** The hint line's text, without its indent and trailing blanks. */
const hintText = (line: readonly Span[]): string => plain(line).trim();

const at = (model: ReturnType<typeof start>, width = 80, keys = fakeKeys()): string =>
	hintText(hintLine(model, frame(width, { keys })));

/** The model with its cursor moved down `count` rows. */
const down = (model: Model, count: number): Model => {
	let current = model;
	for (let i = 0; i < count; i += 1) current = press(current, "j").model;
	return current;
};

test("keys: printable accepts text and refuses actions, control keys and release events", () => {
	assert.equal(printable("a"), "a");
	assert.equal(printable("é"), "é");
	assert.equal(printable("中"), "中");
	assert.equal(printable(" "), undefined);
	assert.equal(printable("\r"), undefined);
	assert.equal(printable("\x1b[A"), undefined);
	assert.equal(press(start(), "\x1b[97;5:3~").model.search, "");
});

test("keys: the hint line names the vim keys, and the pi actions a user may have rebound work behind them unnamed", () => {
	assert.equal(at(start()), "enter toggle · l open · j/k move · / search · tab scope · h back · q quit");
	// On a row that can neither be entered nor switched, its word leaves the line.
	assert.equal(at({ ...start(), cursors: { home: 5 } }), "j/k move · / search · tab scope · h back · q quit");
	// A page without a searchable list does not name the search; a settings page names edit and reset.
	assert.equal(at(start({}, "enhance")), "enter edit · x reset · j/k move · / search · tab scope · h back · q quit");
	// The arrows are the user's keys for the pi actions: they move and go back without being named.
	let model = press(start(), "\x1b[B").model;
	assert.equal(model.cursors.home, 1);
	model = press(model, "k").model;
	assert.equal(model.cursors.home, 0);
	assert.equal(press(model, "\x1b", env()).tasks.length, 1);
	// With the actions rebound elsewhere the vim keys stay and the hint still names only them.
	const rebound = fakeKeys({ "tui.select.down": "ctrl+n", "tui.select.cancel": "ctrl+x" });
	model = press(model, "\x0e", env(rebound)).model;
	assert.equal(model.cursors.home, 1);
	assert.equal(at(start(), 80, rebound), "enter toggle · l open · j/k move · / search · tab scope · h back · q quit");
});

test("keys: j and k move, gg and G jump to the ends, a lone g is forgotten by the next key, and q closes from any page", () => {
	let model = start();
	model = press(model, "j").model;
	model = press(model, "j").model;
	assert.equal(model.cursors.home, 2);
	model = press(model, "k").model;
	assert.equal(model.cursors.home, 1);
	const last = press(model, "G").model;
	assert.equal(last.cursors.home, homeRows(last).filter((row) => row.kind !== "group").length - 1);
	// `g` waits: another `g` goes to the top, a movement key is taken as itself.
	model = press(model, "g").model;
	assert.equal(model.chord, "g");
	const top = press(model, "g").model;
	assert.equal(top.chord, undefined);
	assert.equal(top.cursors.home, 0);
	model = press(press(model, "j").model, "g").model;
	const moved = press(model, "j").model;
	assert.equal(moved.chord, undefined);
	assert.equal(moved.cursors.home, 3);
	// `q` closes the panel from a settings page too; `h` goes back one page and closes only from home.
	const page = start({}, "enhance");
	assert.equal(press(page, "q").tasks.length, 1);
	// A page opened by `/cael <id>` has nothing behind it, so `h` closes from there.
	assert.equal(press(page, "h").tasks.length, 1);
	const fromHome = press(press(start(), "l").model, "h");
	assert.equal(fromHome.model.page.kind, "home");
	assert.equal(fromHome.tasks.length, 0);
});

test("keys: a letter on a page is not a search; / opens the search line where every letter types, Enter keeps the filter and Esc clears it", () => {
	const all = homeRows(start()).length;
	const typed = press(start(), "j");
	assert.equal(typed.model.search, "");
	assert.equal(typed.model.mode, undefined);
	// j moved instead.
	assert.equal(typed.model.cursors.home, 1);
	let model = press(press(start(), "/").model, "a").model;
	assert.deepEqual(model.mode, { kind: "search" });
	assert.equal(model.search, "a");
	assert.ok(homeRows(model).length < all);
	// The arrows move the cursor while the line is in use; j and k type.
	const down = press(model, "\x1b[B").model;
	assert.equal(down.cursors.home, 1);
	assert.deepEqual(down.mode, { kind: "search" });
	model = press(model, "j").model;
	assert.equal(model.search, "aj");
	model = press(model, "\x7f").model;
	assert.equal(model.search, "a");
	const kept = press(model, "\r").model;
	assert.equal(kept.mode, undefined);
	assert.equal(kept.search, "a");
	// `/` resumes the same query; Esc clears it without going anywhere.
	const resumed = press(kept, "/").model;
	assert.deepEqual(resumed.mode, { kind: "search" });
	const cleared = press(resumed, "\x1b");
	assert.equal(cleared.model.search, "");
	assert.equal(cleared.model.mode, undefined);
	assert.deepEqual(cleared.tasks, []);
	// Outside the line, `h` clears the filter first and goes back only when it is empty.
	assert.equal(press(kept, "h").model.search, "");
	assert.equal(press(kept, "h").tasks.length, 0);
	assert.equal(press(press(kept, "h").model, "h").tasks.length, 1);
});

test("keys: enter switches on home and l enters, with space as the switch's alias; on a settings page l edits and x resets", async () => {
	const onAttention = press(press(start(), "j").model, "j").model;
	assert.equal(press(onAttention, "l").model.page.kind, "settings");
	assert.equal(pageEntry(press(onAttention, "l").model)?.id, "attention");
	const port = fakePort(onAttention);
	await run(press(onAttention, "\r"), port);
	assert.deepEqual(port.sets, [["user", "attention", { enabled: false }]]);
	const space = fakePort(onAttention);
	await run(press(onAttention, " "), space);
	assert.deepEqual(space.sets, [["user", "attention", { enabled: false }]]);
	// On a row with no page behind it, `l` does what Enter does.
	assert.equal(press(down(start(), 6), "l").model.mode?.kind, "confirm");
	const page = start({}, "attention");
	assert.equal(press(page, "l").model.mode, undefined);
	assert.equal(press(page, "\x12").model.mode?.kind, "confirm");
	assert.equal(press(page, "x").model.mode?.kind, "confirm");
});

test("keys: tab flips the scope on a trusted project and explains an untrusted one", () => {
	const trusted = press(start(), "\t").model;
	assert.equal(trusted.scope, "project");
	assert.equal(trusted.hint, undefined);
	const untrusted = press(start({ untrusted: true }), "\t").model;
	assert.equal(untrusted.scope, "user");
	assert.match(untrusted.hint?.text.en ?? "", /\/trust/);
});

test("keys: cancel on a sub page goes back to the page that opened it, with its cursor", () => {
	const home = start();
	const opened = press(press(press(home, "\x1b[B").model, "\r").model, "\x1b").model;
	assert.deepEqual(opened.page, { kind: "home" });
	assert.equal(opened.cursors.home, 1);
});

test("table: the panel's table is the one the language row of the about page will write", () => {
	assert.equal(PANEL_TABLE.settings[0]?.key, "language");
	assert.deepEqual(init(sampleData(), "statusBar", "en", true).back, []);
});
