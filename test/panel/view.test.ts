import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import { localized } from "../../src/core/index.ts";
import { accentOf, hintLine, reloadCount, view } from "../../src/panel/index.ts";
import { CAEL_VERSION } from "../../src/version.ts";
import { frame, plain, press, start, texts, widths } from "../support/panel.ts";

test("view: home renders 80 columns in the full layout and 40 in the compact one, in English and Chinese, every line exactly the frame's width", () => {
	for (const lang of ["en", "zh"] as const) {
		for (const width of [40, 80]) {
			const lines = view(
				start(undefined, "", true).lang === lang ? start() : { ...start(), lang },
				frame(width, { lang }),
			);
			assert.equal(lines.length, 24);
			for (const line of lines) assert.equal(visibleWidth(plain(line)), width);
		}
	}
	const en = texts(view(start(), frame(80)));
	assert.match(en[0] ?? "", /^\/cael {10,}Search: ______$/);
	assert.match(en[2] ?? "", /● Prompt enhance\s+enhance\s+on {10,}›$/);
	assert.equal(en.at(-1)?.trimEnd(), "type to search · enter open · space toggle · tab scope · esc back");
	const zh = texts(view({ ...start(), lang: "zh" }, frame(80, { lang: "zh" })));
	assert.match(zh[2] ?? "", /● 提示词增强/);
	assert.match(zh[1] ?? "", /组件/);
	const compact = texts(view(start(), frame(40)));
	assert.match(compact[2] ?? "", /^ {2}● Prompt enhance\s+on\s+›$/);
});

test("view: the home lists components, then plugins with their version, the not-installed and not-loaded states, and About last", () => {
	const lines = texts(view(start(), frame(80))).map((line) => line.trimEnd());
	const at = (part: string): number => lines.findIndex((line) => line.includes(part));
	assert.ok(at("Components") < at("Prompt enhance"));
	assert.ok(at("Plugins") > at("Attention alerts"));
	assert.match(lines[at("Status bar")] ?? "", /v0\.8\.0\s+on/);
	assert.match(lines[at("future")] ?? "", /not installed/);
	assert.match(lines[at("Ghost")] ?? "", /◌ Ghost\s+ghost\s+not loaded/);
	assert.match(lines[at("Broken plugin")] ?? "", /✖ Broken plugin\s+v0\.0\.1\s+error/);
	assert.match(
		lines[at("About")] ?? "",
		new RegExp(`^ {2}About\\s+cael ${CAEL_VERSION.replaceAll(".", "\\.")}\\s+›$`),
	);
});

test("view: below 40 columns the panel asks for a wider terminal", () => {
	const lines = texts(view(start(), frame(30, { height: 8 })));
	assert.equal(lines.length, 8);
	const nonBlank = lines.filter((line) => line.trim() !== "");
	assert.deepEqual(nonBlank, ["Cael needs at least 40 columns"]);
	assert.equal(lines[4], "Cael needs at least 40 columns");
});

test("view: a list taller than the frame scrolls and keeps the cursor visible while the description and the hint stay", () => {
	let model = start();
	for (let i = 0; i < 8; i += 1) model = press(model, "\x1b[B").model;
	const lines = texts(view(model, frame(80, { height: 12 })));
	assert.equal(lines.length, 12);
	assert.ok(lines.some((line) => /● About|About {10,}cael/.test(line)));
	assert.match((lines.at(-1) ?? "").trimEnd(), /esc back$/);
	assert.equal(lines.length, 12);
});

test("view: the accent follows the appearance and marks a pending reload", () => {
	const leaves = { enabled: false, thinking: "low", model: "" };
	const options = { overrides: { enhance: { inUse: leaves, loaded: { ...leaves, enabled: true } } } };
	assert.equal(reloadCount(start(options)), 1);
	for (const appearance of ["dark", "light"] as const) {
		const lines = view(start(options), frame(80, { appearance }));
		const legend = lines.find((line) => plain(line).trimEnd() === "1 setting needs a reload");
		assert.deepEqual(legend?.[0]?.fg, accentOf(appearance));
		assert.equal(plain(legend ?? []).trimEnd(), "1 setting needs a reload");
	}
});

test("view: an operation's hint replaces the key list and is painted by its outcome", () => {
	const model = { ...start(), hint: { kind: "fail" as const, text: { en: "Could not write x", zh: "写不了 x" } } };
	const [span] = hintLine(model, frame(80));
	assert.equal(span?.text.trimEnd(), "Could not write x");
	assert.equal(span?.fg, "error");
	assert.deepEqual(
		widths(view(model, frame(40))),
		Array.from({ length: 24 }, () => 40),
	);
});

test("view: the settings page shows the entry's rows with value, source and default, and a title with the scope", () => {
	const lines = texts(view(start({ user: { cael: { enhance: { thinking: "high" } } } }, "enhance"), frame(80)));
	assert.match(lines[0] ?? "", /^\/cael › Prompt enhance {10,}Scope: \[User\] Project$/);
	assert.match((lines[1] ?? "").trimEnd(), /^ {4}Enabled\s+on\s+default: on$/);
	assert.match((lines[2] ?? "").trimEnd(), /^ {2}\* Thinking depth\s+high\s+user\s+default: low$/);
	assert.match((lines.at(-1) ?? "").trimEnd(), /^Files: \/cael-sample\/user\/settings\.json$/);
	assert.match((lines[5] ?? "").trimEnd(), /^ {2}\[Reset Prompt enhance in this scope\]$/);
});

test("view: the settings page renders 80 and 40 columns in both languages with aligned columns and a fixed description and hint", () => {
	for (const lang of ["en", "zh"] as const) {
		for (const width of [40, 80]) {
			for (const height of [24, 12]) {
				const lines = view(
					{ ...start({ user: { cael: { enhance: { thinking: "high" } } } }, "enhance"), lang },
					frame(width, { height, lang }),
				);
				assert.equal(lines.length, height);
				assert.deepEqual(
					widths(lines),
					Array.from({ length: height }, () => width),
				);
				const shown = texts(lines).map((line) => line.trimEnd());
				assert.ok(shown.at(-1)?.startsWith(lang === "en" ? "Files: " : "文件: "));
				assert.match(shown.at(-2) ?? "", /esc back$|返回$/);
				// On a narrow terminal the line keeps the keys nearest the end, back above all.
				assert.equal(shown.at(-2)?.trimEnd().split(" · ").at(-1), lang === "en" ? "esc back" : "esc 返回");
				assert.ok(shown.some((line) => line.includes(lang === "en" ? "Thinking depth" : "思考深度")));
			}
		}
	}
});

test("view: the plugin page shows its commands and its action row", () => {
	const actions = [
		{ id: "card", label: localized("Open card", "打开卡片") },
		{ id: "update", label: localized("Update", "更新") },
		{ id: "uninstall", label: localized("Uninstall", "卸载") },
	];
	const model = start({ overrides: { statusBar: { actions } } }, "statusBar");
	const shown = texts(view(model, frame(80))).map((line) => line.trimEnd());
	assert.ok(shown.some((line) => line.includes("[Open card]  [Update]  [Uninstall]")));
	const onActions = press(press(press(press(model, "\x1b[B").model, "\x1b[B").model, "\x1b[B").model, "\x1b[B").model;
	const described = texts(view(onActions, frame(80))).map((line) => line.trimEnd());
	assert.equal(described.at(-4), "Commands: cael:status-bar");
	assert.match(described.at(-2) ?? "", /left choose · right choose · enter run/);
});

test("view: a mode box on a short terminal never pushes the frame past the terminal's height", () => {
	const leaves = { enabled: false, thinking: "low", model: "", systemPrompt: "" };
	const pending = { overrides: { enhance: { inUse: leaves, loaded: { ...leaves, enabled: true } } } };
	for (const page of ["", "enhance"]) {
		const asked = press(start(pending, page), "\x0c");
		assert.equal(asked.model.mode?.kind, "confirm");
		for (const height of [6, 8, 10, 12]) {
			const lines = view(asked.model, frame(80, { height }));
			assert.equal(lines.length, height, `height ${height}`);
			assert.deepEqual(
				widths(lines),
				Array.from({ length: height }, () => 80),
			);
			// The list keeps one row and the hint stays: the description and the legend go first.
			assert.notEqual(plain(lines[1] ?? []).trim(), "");
			const last = plain(lines.at(-1) ?? []).trimEnd();
			const secondLast = plain(lines.at(-2) ?? []).trimEnd();
			assert.match(page === "" ? last : secondLast, /enter yes/);
		}
	}
});
