import assert from "node:assert/strict";
import { test } from "node:test";
import type { Model } from "../../src/panel/index.ts";
import { env, fakePort, press, run, start } from "../support/panel.ts";

const down = (model: Model, count = 1) => {
	let current = model;
	for (let i = 0; i < count; i += 1) current = press(current, "\x1b[B", env()).model;
	return current;
};
const lines = (model: Model): string[] =>
	model.mode?.kind === "confirm" ? model.mode.lines.map((line) => line.en ?? "") : [];

test("reset: a single reset confirms with the value it falls back to, then clears only the current scope's leaf", async () => {
	const model = down(start({ user: { cael: { enhance: { thinking: "high" } } } }, "enhance"));
	const asked = press(model, "\x12", env());
	assert.deepEqual(lines(asked.model), [
		"Clear Thinking depth in the user file? It falls back to low.",
		"That is the default.",
	]);
	const port = fakePort(asked.model);
	await run(press(asked.model, "\r", env()), port);
	assert.deepEqual(port.clears, [["user", "enhance", ["thinking"]]]);
	assert.equal(port.model.hint?.text.en, "Thinking depth cleared");
	// Esc on the confirmation clears nothing.
	const cancelled = fakePort(asked.model);
	await run(press(asked.model, "\x1b", env()), cancelled);
	assert.deepEqual(cancelled.clears, []);
});

test("reset: in the Project scope the confirmation names the User value, and only the project file is touched", async () => {
	const files = {
		user: { cael: { enhance: { thinking: "medium" } } },
		project: { cael: { enhance: { thinking: "high" } } },
	};
	const model = press(down(start(files, "enhance")), "\t", env()).model;
	assert.equal(model.scope, "project");
	const asked = press(model, "\x12", env());
	assert.equal(lines(asked.model)[0], "Clear Thinking depth in the project file? It falls back to medium.");
	assert.equal(lines(asked.model)[1], "It comes from the user file.");
	const port = fakePort(asked.model);
	await run(press(asked.model, "\r", env()), port);
	assert.deepEqual(port.clears, [["project", "enhance", ["thinking"]]]);
});

test("reset: resetting a whole entry asks first and names a text setting with content", async () => {
	const model = start({ user: { cael: { enhance: { thinking: "high", systemPrompt: "a\nb\nc" } } } }, "enhance");
	const rows = press(down(model, 4), "\r", env());
	assert.deepEqual(lines(rows.model), [
		"Clear every Prompt enhance key in the user file?",
		"Custom prompt holds 3 lines; they will be lost.",
	]);
	const port = fakePort(rows.model);
	await run(press(rows.model, "\r", env()), port);
	assert.deepEqual(port.clears, [["user", "enhance", ["enabled", "thinking", "model", "systemPrompt"]]]);
	assert.equal(port.model.hint?.text.en, "Prompt enhance: 4 keys cleared");
});
