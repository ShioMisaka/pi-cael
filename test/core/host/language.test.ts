import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LANGUAGE_DEF, panelLanguage } from "../../../src/core/host/language.ts";

test("panelLanguage: reads cael.panel.language from the user file and falls back to en when absent, unparsable or unknown", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "cael-panel-language-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));

	// One user file per case; the project file must never be opened, so its path points nowhere.
	const paths = (user: string) => ({ user: join(dir, user), project: join(dir, "never-opened.json") });
	writeFileSync(join(dir, "absent.json"), "{}");
	writeFileSync(join(dir, "unparsable.json"), "{oops");
	writeFileSync(join(dir, "unknown.json"), '{"cael":{"panel":{"language":"fr"}}}');
	writeFileSync(join(dir, "zh.json"), '{"cael":{"panel":{"language":"zh"}}}');

	assert.equal(panelLanguage(paths("zh.json")), "zh");
	assert.equal(panelLanguage(paths("absent.json")), "en");
	assert.equal(panelLanguage(paths("unparsable.json")), "en");
	assert.equal(panelLanguage(paths("unknown.json")), "en");
});

test("LANGUAGE_DEF: matches section I of the requirements — panel.language, an enum defaulting to en with en and zh, user scope only", () => {
	assert.equal(LANGUAGE_DEF.key, "language");
	assert.equal(LANGUAGE_DEF.type, "enum");
	assert.equal(LANGUAGE_DEF.default, "en");
	assert.deepEqual(LANGUAGE_DEF.options, ["en", "zh"]);
	assert.equal(LANGUAGE_DEF.userOnly, true);
	assert.equal(LANGUAGE_DEF.label.en, "Language");
});
