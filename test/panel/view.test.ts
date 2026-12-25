import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import { localized } from "../../src/core/index.ts";
import { accentOf, fit, hintLine, reloadCount, view } from "../../src/panel/index.ts";
import { CAEL_VERSION } from "../../src/version.ts";
import { frame, inner, inners, plain, press, start, texts, widths } from "../support/panel.ts";

/** The content width of a wide terminal's window, where the full layout lives, and of a 40-column terminal's, where the compact one does. */
const WIDE = 76;
const NARROW = 36;

test("view: home renders the full layout at 76 columns and the compact one at 36, in English and Chinese, every line four columns wider than the frame", () => {
	for (const lang of ["en", "zh"] as const) {
		for (const width of [NARROW, WIDE]) {
			const lines = view({ ...start(), lang }, frame(width, { lang }));
			assert.equal(lines.length, 18);
			for (const line of lines) assert.equal(visibleWidth(plain(line)), width + 4);
		}
	}
	const wide = view(start(), frame(WIDE));
	assert.match(texts(wide)[0] ?? "", /^╭─ \/cael ─+ Search: ______ ─╮$/);
	assert.match(inner(wide[3] ?? []), /^ {2}● Prompt enhance\s+enhance\s+on {10,}›$/);
	assert.equal(
		inners(wide).at(-3)?.trimStart(),
		"enter toggle · l open · j/k move · / search · tab scope · h back · q quit",
	);
	const zh = view({ ...start(), lang: "zh" }, frame(WIDE, { lang: "zh" }));
	assert.match(inner(zh[3] ?? []), /● 提示词增强/);
	assert.equal(inner(zh[2] ?? []), "  组件");
	const compact = view(start(), frame(NARROW));
	assert.match(inner(compact[3] ?? []), /^ {2}● Prompt enhance\s+on ›$/);
});

test("view: the window is only as tall as its content, closed by a top border that carries the title and a bottom border", () => {
	const lines = view(start(), frame(WIDE));
	assert.match(texts(lines).at(-1) ?? "", /^╰─+╯$/);
	assert.equal(lines[0]?.[0]?.text, "╭─ ");
	assert.equal(lines[0]?.[0]?.fg, "border");
	assert.equal(lines[0]?.[1]?.text, "/cael");
	assert.equal(lines[0]?.[1]?.bold, true);
	assert.equal(lines[0]?.[1]?.fg, undefined);
	assert.equal(lines.at(-1)?.[0]?.text, `╰${"─".repeat(WIDE + 2)}╯`);
	assert.equal(lines.at(-1)?.[0]?.fg, "border");
	// The list starts right under the border, and the rule, the two lines of description and the hint follow it.
	assert.equal(inner(lines[1] ?? []), "");
	assert.equal(inner(lines[2] ?? []), "  Components");
	assert.equal(inner(lines[12] ?? []), "─".repeat(WIDE));
	assert.match(inner(lines[15] ?? []), /^ {2}enter toggle/);
	assert.equal(inner(lines.at(-2) ?? []), "");
});

test("view: fit never makes a line a column too wide when a wide character straddles the cut", () => {
	// Seventeen columns, then a two-column character: it does not fit in eighteen and is left out whole.
	const cut = fit("  作用域: [用户] 项目", 18);
	assert.equal(cut, "  作用域: [用户]  ");
	assert.equal(visibleWidth(cut), 18);
	assert.equal(fit("abc", 0), "");
	assert.equal(fit("abc", 5, "right"), "  abc");
});

test("view: the home lists components, then plugins with their version, the not-installed and not-loaded states, and About last", () => {
	const lines = inners(view(start(), frame(WIDE))).map((line) => line.trimEnd());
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

test("view: below 36 columns the window asks for a wider terminal, keeping the number in view", () => {
	const centred = view(start(), frame(34, { height: 8 }));
	assert.equal(centred.length, 3);
	assert.deepEqual(widths(centred), [38, 38, 38]);
	assert.equal(inner(centred[1] ?? []).trim(), "Cael needs at least 40 columns");
	// The message is cut from both ends, so the width it asks for survives.
	const cut = view(start(), frame(26, { height: 8 }));
	assert.equal(cut.length, 3);
	assert.deepEqual(widths(cut), [30, 30, 30]);
	assert.match(inner(cut[1] ?? []).trim(), /^el needs at least 40 colum$/);
});

test("view: a list taller than the window scrolls and keeps the cursor visible while the description and the hint stay", () => {
	let model = start();
	for (let i = 0; i < 8; i += 1) model = press(model, "\x1b[B").model;
	const lines = view(model, frame(WIDE, { height: 10 }));
	assert.equal(lines.length, 10);
	assert.match(texts(lines).at(-1) ?? "", /^╰─+╯$/);
	assert.equal(inner(lines.at(-2) ?? []), "");
	assert.ok(inners(lines).some((line) => /● About|About {10,}cael/.test(line)));
	assert.match(inners(lines).at(-3) ?? "", /q quit$/);
	// The list gives up its rows before the description does: four rows here, then the rule.
	assert.equal(inners(lines)[4], "─".repeat(WIDE));
});

test("view: the accent follows the appearance and marks a pending reload", () => {
	const leaves = { enabled: false, thinking: "low", model: "" };
	const options = { overrides: { enhance: { inUse: leaves, loaded: { ...leaves, enabled: true } } } };
	assert.equal(reloadCount(start(options)), 1);
	for (const appearance of ["dark", "light"] as const) {
		const lines = view(start(options), frame(WIDE, { appearance }));
		const legend = lines.find((line) => inner(line).trim() === "1 setting needs a reload");
		// The line's first span is the wall; the text is the next one.
		assert.deepEqual(legend?.[2]?.fg, accentOf(appearance));
		assert.equal(inner(legend ?? []).trim(), "1 setting needs a reload");
	}
});

test("view: an operation's hint replaces the key list and is painted by its outcome", () => {
	const model = { ...start(), hint: { kind: "fail" as const, text: { en: "Could not write x", zh: "写不了 x" } } };
	const [span] = hintLine(model, frame(WIDE));
	assert.equal(span?.text.trim(), "Could not write x");
	assert.equal(span?.fg, "error");
	assert.deepEqual(
		widths(view(model, frame(NARROW))),
		Array.from({ length: 18 }, () => NARROW + 4),
	);
});

test("view: the settings page shows the entry's rows with value, source and default, the scope in its top border and the file above its bottom border", () => {
	const lines = view(start({ user: { cael: { enhance: { thinking: "high" } } } }, "enhance"), frame(WIDE));
	// The sample's table has four settings; the reset row makes a fifth.
	assert.equal(lines.length, 15);
	assert.match(texts(lines)[0] ?? "", /^╭─ \/cael › Prompt enhance ─+ Scope: \[User\] Project ─╮$/);
	const shown = inners(lines);
	assert.match(shown[2] ?? "", /^ {4}Enabled\s+on\s+default: on$/);
	assert.match(shown[3] ?? "", /^ {2}\* Thinking depth\s+high\s+user\s+default: low$/);
	assert.equal(shown[6], "  [Reset Prompt enhance in this scope]");
	assert.equal(shown.at(-3)?.trimStart(), "Files: /cael-sample/user/settings.json");
	assert.match(texts(lines).at(-1) ?? "", /^╰─+╯$/);
});

test("view: the settings page renders 76 and 36 columns in both languages with aligned columns and a fixed description and hint", () => {
	for (const lang of ["en", "zh"] as const) {
		for (const width of [NARROW, WIDE]) {
			for (const height of [24, 12]) {
				const lines = view(
					{ ...start({ user: { cael: { enhance: { thinking: "high" } } } }, "enhance"), lang },
					frame(width, { height, lang }),
				);
				// The list is long enough to fill a short window; on a tall one the window is only as tall as its content.
				assert.equal(lines.length, height === 24 ? 15 : height);
				assert.deepEqual(
					widths(lines),
					Array.from({ length: lines.length }, () => width + 4),
				);
				const shown = inners(lines);
				// Above the blank line and the bottom border: the file, then the hint, then the description.
				assert.equal(shown.at(-2), "");
				assert.ok(
					shown
						.at(-3)
						?.trimStart()
						.startsWith(lang === "en" ? "Files: " : "文件: "),
				);
				assert.match(shown.at(-4) ?? "", /q quit$|q 退出$/);
				// On a narrow window the line keeps the keys nearest the end, back above all.
				assert.equal(shown.at(-4)?.trimEnd().split(" · ").at(-1), lang === "en" ? "q quit" : "q 退出");
				assert.ok(shown.some((line) => line.includes(lang === "en" ? "Thinking depth" : "思考深度")));
			}
		}
	}
});

test("view: the plugin page shows one row per action, each naming the plugin's command", () => {
	const actions = [
		{ id: "card", label: localized("Open card", "打开卡片") },
		{ id: "update", label: localized("Update", "更新") },
		{ id: "uninstall", label: localized("Uninstall", "卸载") },
	];
	const model = start({ overrides: { statusBar: { actions } } }, "statusBar");
	const shown = inners(view(model, frame(WIDE)));
	// Each action is a row of its own, between the settings and the reset.
	assert.equal(shown[6], "  Open card ›");
	assert.equal(shown[7], "  Update ›");
	assert.equal(shown[8], "  Uninstall ›");
	// The plugin's own three follow the three the entry declares.
	assert.equal(shown[9], "  Open card ›");
	assert.equal(shown[12], "  [Reset Status bar in this scope]");
	const onActions = press(press(press(press(model, "j").model, "j").model, "j").model, "j").model;
	const described = inners(view(onActions, frame(WIDE)));
	assert.equal(described.at(-6)?.trim(), "Open card");
	assert.equal(described.at(-5)?.trim(), "Commands: cael:status-bar");
	assert.match(described.at(-4) ?? "", /enter run/);
});

test("view: an open popup takes the description's place and grows the window by what it adds", () => {
	const page = start({ user: { cael: { enhance: { thinking: "high" } } } }, "enhance");
	const before = view(page, frame(WIDE)).length;
	// A choice list of four options stands in for two lines of description: the window grows by two.
	const onDepth = press(press(page, "\x1b[B").model, "\r").model;
	assert.equal(onDepth.mode?.kind, "choose");
	const choosing = view(onDepth, frame(WIDE));
	assert.equal(choosing.length, before + 2);
	// The cursor starts on the value in use, which also carries the marker.
	assert.ok(inners(choosing).includes("  › high *"));
	assert.ok(inners(choosing).includes("    off"));
	// The list above it does not move: the setting being edited is still the second row.
	assert.match(inner(choosing[3] ?? []), /^ {2}\* Thinking depth\s+high/);
	// A typed value takes exactly the description's two lines, so the window stays as it was.
	const onModel = press(press(page, "\x1b[B").model, "\x1b[B").model;
	const typed = press(onModel, "\r").model;
	assert.equal(typed.mode?.kind, "str");
	assert.equal(view(typed, frame(WIDE)).length, before);
});

test("view: a mode box on a short terminal never pushes the frame past the window's height", () => {
	const leaves = { enabled: false, thinking: "low", model: "", systemPrompt: "" };
	const pending = { overrides: { enhance: { inUse: leaves, loaded: { ...leaves, enabled: true } } } };
	for (const page of ["", "enhance"]) {
		const asked = press(start(pending, page), "\x0c");
		assert.equal(asked.model.mode?.kind, "confirm");
		for (const height of [8, 10, 12]) {
			const lines = view(asked.model, frame(WIDE, { height }));
			assert.ok(lines.length <= height, `height ${height}`);
			assert.deepEqual(
				widths(lines),
				Array.from({ length: lines.length }, () => WIDE + 4),
			);
			// The list keeps one row, the question keeps one line and the hint stays with its keys.
			assert.notEqual(inner(lines[2] ?? []).trim(), "");
			const shown = inners(lines);
			assert.ok(shown.some((line) => line.includes("Reload pi now?")));
			assert.match(shown.find((line) => /enter yes/.test(line)) ?? "", /enter yes/);
			assert.match(texts(lines).at(-1) ?? "", /^╰─+╯$/);
		}
	}
});

test("view: the welcome page wraps its long lines to the window instead of cutting them, in both languages and at both widths", () => {
	for (const lang of ["en", "zh"] as const) {
		const counts: number[] = [];
		for (const width of [NARROW, WIDE]) {
			// A tall terminal: a short one scrolls the list like any other page's.
			const lines = view(start(undefined, "", false), frame(width, { lang, height: 80 }));
			// Past the blank under the title, the body ends at the rule above the description, the hint and the blank.
			const body = inners(lines).slice(2, -5);
			// Joined with the line breaks gone: a Chinese sentence breaks between any two characters.
			const said = body.join("").replace(/\s+/g, "");
			assert.ok(said.includes(lang === "en" ? "hgoesbackandqcloses." : "q\u5173\u95ed\u3002"), said);
			assert.ok(!said.includes("\u2026"), said);
			for (const line of lines) assert.equal(visibleWidth(plain(line)), width + 4);
			assert.equal(
				lines.length,
				body.length + 7,
				"title, two blanks, rule, two lines of description, hint, bottom border",
			);
			counts.push(body.length);
		}
		// The same text takes more lines on a narrow terminal, and the window is as tall as that.
		assert.ok((counts[0] ?? 0) > (counts[1] ?? 0), `${lang}: ${counts.join(" then ")}`);
	}
});
