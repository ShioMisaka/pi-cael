import assert from "node:assert/strict";
import { test } from "node:test";
import type { Span } from "../../src/panel/index.ts";
import { hintLine, homeRows, init, PANEL_TABLE, printable, update } from "../../src/panel/index.ts";
import { env, fakeKeys, frame, plain, press, sampleData, start } from "../support/panel.ts";

/** The hint line's text, without its indent and trailing blanks. */
const hintText = (line: readonly Span[]): string => plain(line).trim();

const at = (model: ReturnType<typeof start>, width = 80, keys = fakeKeys()): string =>
	hintText(hintLine(model, frame(width, { keys })));

test("keys: the hint line lists exactly the active bindings, each behind the user's key name", () => {
	assert.equal(at(start()), "type to search · enter open · space toggle · tab scope · esc back");
	// On a row that cannot be entered or toggled, its two words leave the line.
	const onBroken = { ...start(), cursors: { home: 5 } };
	assert.equal(at(onBroken), "type to search · tab scope · esc back");
	const rebound = at(start(), 80, fakeKeys({ "tui.select.cancel": "ctrl+x" }));
	assert.equal(rebound, "type to search · enter open · space toggle · tab scope · ctrl+x back");
});

test("keys: printable accepts text and refuses actions, control keys and release events", () => {
	assert.equal(printable("a"), "a");
	assert.equal(printable("é"), "é");
	assert.equal(printable("中"), "中");
	assert.equal(printable(" "), undefined);
	assert.equal(printable("\r"), undefined);
	assert.equal(printable("\x1b[A"), undefined);
	assert.equal(update(start(), "\x1b[97;5:3~", env()).model.search, "");
});

test("keys: typing filters, backspace untypes, cancel clears the search first and closes on home only when the search is empty", () => {
	const all = homeRows(start()).length;
	let model = press(start(), "a").model;
	model = press(model, "t").model;
	assert.equal(model.search, "at");
	assert.ok(homeRows(model).length < all);
	assert.equal(press(model, "\x7f").model.search, "a");
	const cleared = press(model, "\x1b");
	assert.equal(cleared.model.search, "");
	assert.deepEqual(cleared.tasks, []);
	const closed = press(cleared.model, "\x1b");
	assert.equal(closed.tasks.length, 1);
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
