import assert from "node:assert/strict";
import { test } from "node:test";
import { hintLine, type Model, reloadCount, view } from "../../src/panel/index.ts";
import { env, fakePort, frame, plain, press, run, start, texts } from "../support/panel.ts";

const leaves = { enabled: false, thinking: "low", model: "", systemPrompt: "" };
const pending = { overrides: { enhance: { inUse: leaves, loaded: { ...leaves, enabled: true } } } };
const lines = (model: Model): string[] =>
	model.mode?.kind === "confirm" ? model.mode.lines.map((line) => line.en ?? "") : [];

test("reload: the footer counts settings that need a reload and ctrl+l lists the consequences before reloading", async () => {
	const model = start(pending);
	assert.equal(reloadCount(model), 1);
	const shown = texts(view(model, frame(80))).map((line) => line.trimEnd());
	assert.ok(shown.includes("1 setting needs a reload"));
	assert.match(plain(hintLine(model, frame(80))).trimEnd(), /ctrl\+l reload/);
	const asked = press(model, "\x0c", env());
	assert.deepEqual(lines(asked.model), [
		"Reload pi now?",
		"pi reloads every extension, keybinding and context file.",
		"A prompt enhancement in progress is cancelled.",
		"In-memory state such as the tps history is lost.",
	]);
	const port = fakePort(asked.model);
	await run(press(asked.model, "\r", env()), port);
	assert.equal(port.reloads, 1);
	assert.equal(port.idles, 0);
	// Nothing pending, nothing to confirm: the key does nothing and the hint line never names it.
	const calm = start();
	assert.equal(press(calm, "\x0c", env()).model.mode, undefined);
	assert.doesNotMatch(plain(hintLine(calm, frame(80))), /reload/);
});

test("reload: a busy agent turns reload now into after this run", async () => {
	const asked = press(start({ ...pending, busy: true }), "\x0c", env());
	assert.equal(lines(asked.model).at(-1), "The agent is running; the reload happens after this run.");
	const port = fakePort(asked.model);
	await run(press(asked.model, "\r", env()), port);
	assert.equal(port.idles, 1);
	assert.equal(port.reloads, 1);
});
