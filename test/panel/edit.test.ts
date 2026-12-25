import assert from "node:assert/strict";
import { test } from "node:test";
import type { Model } from "../../src/panel/index.ts";
import { env, fakePort, press, run, sampleData, start } from "../support/panel.ts";

const downs = (model: Model, count: number): Model => {
	let current = model;
	for (let i = 0; i < count; i += 1) current = press(current, "\x1b[B", env()).model;
	return current;
};
const types = (model: Model, text: string): Model =>
	[...text].reduce((acc, char) => press(acc, char, env()).model, model);
const buffer = (model: Model): string =>
	model.mode === undefined || model.mode.kind === "confirm" || model.mode.kind === "search"
		? ""
		: model.mode.kind === "choose"
			? String(model.mode.cursor)
			: model.mode.buffer;

test("edit: enter toggles a boolean in the current scope and the row shows the new origin", async () => {
	const result = press(start({}, "attention"), "\r", env());
	assert.equal(result.model.mode, undefined);
	const port = fakePort(result.model);
	await run(result, port);
	assert.deepEqual(port.sets, [["user", "attention", { enabled: false }]]);
	assert.equal(port.model.hint?.text.en, "Enabled set to off");
});

test("edit: an enum opens the choice list and enter writes the chosen option", async () => {
	const opened = press(downs(start({}, "enhance"), 1), "\r", env());
	assert.equal(opened.model.mode?.kind, "choose");
	assert.equal(buffer(opened.model), "1");
	const chosen = press(press(opened.model, "\x1b[B", env()).model, "\r", env());
	assert.equal(chosen.model.mode, undefined);
	const port = fakePort(chosen.model);
	await run(chosen, port);
	assert.deepEqual(port.sets, [["user", "enhance", { thinking: "medium" }]]);
	// Esc leaves the choice without writing anything.
	const cancelled = press(opened.model, "\x1b", env());
	assert.equal(cancelled.model.mode, undefined);
	assert.deepEqual(cancelled.tasks, []);
});

test("edit: an integer steps by its declared step, and typed digits start a new number", () => {
	const opened = press(downs(start({}, "statusBar"), 2), "\r", env());
	assert.equal(opened.model.mode?.kind, "int");
	assert.equal(buffer(opened.model), "50");
	const stepped = press(press(opened.model, "\x1b[C", env()).model, "\x1b[C", env()).model;
	assert.equal(buffer(stepped), "60");
	assert.equal(buffer(press(stepped, "\x1b[D", env()).model), "55");
	assert.equal(buffer(types(opened.model, "90")), "90");
	assert.equal(buffer(types(stepped, "7")), "7");
	assert.equal(buffer(press(types(opened.model, "90"), "\x7f", env()).model), "9");
});

test("edit: an integer refuses a value out of range and refuses a pair violation with the reason", async () => {
	const tooLarge = press(types(press(downs(start({}, "attention"), 1), "\r", env()).model, "123"), "\r", env());
	assert.equal(tooLarge.model.mode?.kind, "int");
	assert.equal(tooLarge.model.hint?.text.en, "123 is outside 0–100");
	assert.deepEqual(tooLarge.tasks, []);

	const clashing = press(types(press(downs(start({}, "statusBar"), 2), "\r", env()).model, "90"), "\r", env());
	assert.equal(clashing.model.mode?.kind, "int");
	assert.equal(clashing.model.hint?.text.en, "Cache ok must not exceed Cache good.");
	assert.deepEqual(clashing.tasks, []);
	// The same value is fine once the other side of the pair is higher.
	const room = start({ user: { cael: { statusBar: { cache: { good: 95 } } } } }, "statusBar");
	const fine = press(types(press(downs(room, 2), "\r", env()).model, "90"), "\r", env());
	const port = fakePort(fine.model);
	await run(fine, port);
	assert.deepEqual(port.sets, [["user", "statusBar", { "cache.ok": 90 }]]);
});

test("edit: a string refuses a malformed model reference and writes a valid one", async () => {
	const opened = press(downs(start({}, "enhance"), 2), "\r", env());
	assert.equal(opened.model.mode?.kind, "str");
	const bad = press(types(opened.model, "no-slash"), "\r", env());
	assert.equal(bad.model.mode?.kind, "str");
	assert.equal(bad.model.hint?.text.en, "Not a valid value; expected provider/modelId, like openai/gpt-5");
	const emptied = [..."no-slash"].reduce((acc) => press(acc, "\x7f", env()).model, bad.model);
	assert.equal(buffer(emptied), "");
	const good = press(types(emptied, "openai/gpt"), "\r", env());
	assert.equal(good.model.mode, undefined);
	const port = fakePort(good.model);
	await run(good, port);
	assert.deepEqual(port.sets, [["user", "enhance", { model: "openai/gpt" }]]);
});

test("edit: a text setting shows its line count and points at the file instead of editing", () => {
	const model = start({ user: { cael: { enhance: { systemPrompt: "a\nb\nc" } } } }, "enhance");
	const result = press(downs(model, 3), "\r", env());
	assert.equal(result.model.mode, undefined);
	assert.deepEqual(result.tasks, []);
	assert.equal(
		result.model.hint?.text.en,
		"Custom prompt holds 3 lines; edit /cael-sample/user/settings.json to change it.",
	);
});

test("edit: a read-only panel refuses every edit before it reaches the file", async () => {
	const files = sampleData();
	const broken = {
		...start({}, "attention"),
		data: {
			...files,
			readOnly: true,
			files: { ...files.files, user: { status: "invalid" as const, reason: "syntax" as const, error: "{" } },
		},
	};
	const port = fakePort(broken);
	await run(press(broken, "\r", env()), port);
	assert.deepEqual(port.sets, []);
	assert.match(port.hints.at(-1)?.[1].en ?? "", /is not valid JSON/);
});
