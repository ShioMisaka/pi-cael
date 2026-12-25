import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { panelLanguage } from "../../src/core/index.ts";
import { hintLine, type Model, pageModule } from "../../src/panel/index.ts";
import { CAEL_VERSION } from "../../src/version.ts";
import { close, env, fakePort, frame, plain, press as pressWith, run, start, texts } from "../support/panel.ts";

/** The about page of a model, its cursor moved down `times`. */
const at = (model: Model, downs: number): Model => {
	let current: Model = { ...model, page: { kind: "about" }, back: [model.page] };
	for (let i = 0; i < downs; i += 1) current = pressWith(current, "\x1b[B", env()).model;
	return current;
};
/** The about page's body, with room for every one of its lines. */
const body = (model: Model): string[] => {
	const page = pageModule("about")!;
	return texts(page.view(model, frame(80), page.lines(model, frame(80)))).map((line) => line.trimEnd());
};

test("about: the about page shows both versions, the protocol, both file paths and the trust state", () => {
	const model = start();
	const lines = body(at(model, 0));
	assert.equal(lines[0], `  Cael                  ${CAEL_VERSION}`);
	assert.equal(lines[1], "  pi                    1.10.0");
	assert.equal(lines[2], "  Protocol              1");
	assert.equal(lines[3], `  User file             ${model.data.paths.user}`);
	assert.equal(lines[4], `  Project file          ${model.data.paths.project}`);
	assert.equal(lines[5], "  Project trust         trusted");
	assert.equal(lines[6], "  Language              en");
	assert.match(lines[8] ?? "", /pi update git:github\.com\/ShioMisaka\/pi-cael$/);
	assert.match(body(at(start({ untrusted: true }), 0))[4] ?? "", /\(untrusted\)$/);
});

test("about: choosing a language writes cael.panel.language in the user scope and repaints at once", async () => {
	const about = at(start(), 6);
	assert.match(plain(hintLine(about, frame(80))), /enter language/);
	const opened = pressWith(about, "\r", env());
	assert.equal(opened.model.mode?.kind, "choose");
	const chosen = pressWith(pressWith(opened.model, "\x1b[B", env()).model, "\r", env());
	const port = fakePort(chosen.model);
	await run(chosen, port);
	assert.deepEqual(port.sets, [["user", "panel", { language: "zh" }]]);
	assert.equal(port.model.lang, "zh");
	assert.match(port.model.hint?.text.zh ?? "", /语言/);
});

test("welcome: the welcome page shows once and leaving it writes cael.panel.welcomeShown", async (t) => {
	const rig = await (await import("../support/panel.ts")).panelRig(t, { fresh: true, args: "enhance" });
	assert.deepEqual(rig.components.at(-1)?.model.page, { kind: "welcome" });
	const first =
		rig.components
			.at(-1)
			?.render(80)
			.map((line) => line.replace(/\x1b\[[0-9;]*m/g, "")) ?? [];
	assert.ok(first.some((line) => line.includes(`Cael ${CAEL_VERSION} is installed`)));
	assert.ok(first.some((line) => line.includes("Attention alerts")));
	rig.components.at(-1)?.handleInput?.("x");
	for (let i = 0; i < 100; i += 1) {
		await new Promise((resolve) => setTimeout(resolve, 5));
		if (JSON.parse(readFileSync(rig.paths.user, "utf8")).cael?.panel?.welcomeShown === true) break;
	}
	assert.deepEqual(rig.components.at(-1)?.model.page, { kind: "settings", id: "enhance" });
	await close(rig);
	await (await import("../support/panel.ts")).open(rig);
	assert.notDeepEqual(rig.components.at(-1)?.model.page, { kind: "welcome" });
	await close(rig);
});

test("about: the panel language follows the user file, so the next notification is in that language", async (t) => {
	const rig = await (await import("../support/panel.ts")).panelRig(t, {
		before: (r) => r.writeUser({ cael: { panel: { welcomeShown: true, language: "zh" } } }),
	});
	assert.equal(rig.components.at(-1)?.model.lang, "zh");
	assert.equal(panelLanguage(rig.paths), "zh");
	assert.match(rig.components.at(-1)?.render(80)[0] ?? "", /搜索/);
	await close(rig);
});
