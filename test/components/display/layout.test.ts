import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import {
	durationText,
	frameAt,
	type HeaderInput,
	headerLine,
	noteLine,
	SPIN,
} from "../../../src/components/display/layout.ts";
import { LOOK } from "../../support/display.ts";
import { ARROW, ARROW_L, FILE, PLUG, paint, plain, T } from "../../support/theme.ts";

const base = (o: Partial<HeaderInput>): HeaderInput => ({
	mark: "ok",
	now: 0,
	kind: "read",
	icons: "nerd",
	label: "read",
	scope: "",
	subject: { lead: paint("dim", "src/config.ts"), trail: [] },
	metrics: [],
	elapsedMs: undefined,
	durationMs: undefined,
	pad: 1,
	...o,
});
const summary = paint("dim", "src/config.ts:10-40");
/** A pill's text as the terminal shows it: the left cap, the glyph, the name, the right cap. */
const pill = (icon: string, name: string): string => `${ARROW_L} ${icon} ${name} ${ARROW}`;
// 35 cells: the pad, the mark, a ten-cell pill, three cells of room, the lead.
const head = ` ✓ ${pill(FILE, "read")}   ${plain(summary)}`;
// Braille frames by code point: they cannot be told apart by eye, so a test names them the way the terminal does.
const SPUN = ["\u280B", "\u280B", "\u2819", "\u2839", "\u280F", "\u280B"] as const;

test("frameAt: the braille frame follows the clock, 200 ms each, wrapping at ten", () => {
	assert.equal(SPIN.length, 10);
	assert.deepEqual([0, 199, 200, 450, 1999, 2000].map(frameAt), SPUN);
});

test("durationText: whole milliseconds under a second, the footer's format from one second up, never negative or NaN", () => {
	assert.deepEqual([30, 999, 1000, 3100].map(durationText), ["30ms", "999ms", "1.0s", "3.1s"]);
	assert.equal(durationText(Number.NaN), "0ms");
	assert.equal(durationText(-5), "0ms");
});

test("headerLine: the mark, the pill and the lead on the left; metrics and duration right-aligned", () => {
	const line = headerLine(
		base({ subject: { lead: summary, trail: [] }, metrics: [paint("dim", "212 lines")], durationMs: 30 }),
		LOOK,
		80,
	);
	assert.equal(plain(line), `${head}${" ".repeat(80 - 35 - 16)}212 lines · 30ms`);
	// The mark in its state colour, the pill painted whole by the theme, the lead dim as it arrived.
	assert.ok(line.includes(` ${paint("success", "✓")} ${LOOK.pill("read", FILE, "read")}   ${summary}`));
	assert.ok(line.includes(`${paint("dim", "212 lines")}${paint("dim", " · ")}${paint("dim", "30ms")}`));
});

test("headerLine: a running row shows the clock's frame and its elapsed time in the duration's place", () => {
	const line = headerLine(
		base({ mark: "running", now: 450, elapsedMs: 3000, subject: { lead: "", trail: [] } }),
		LOOK,
		40,
	);
	assert.equal(plain(line), ` \u2839 ${pill(FILE, "read")}${" ".repeat(40 - 13 - 4)}3.0s`);
	assert.ok(line.includes(paint("accent", "\u2839")));
	const quick = headerLine(
		base({ mark: "running", now: 450, elapsedMs: 400, subject: { lead: "", trail: [] } }),
		LOOK,
		40,
	);
	assert.equal(plain(quick), ` \u2839 ${pill(FILE, "read")}${" ".repeat(40 - 13 - 5)}400ms`);
	assert.equal(headerLine(base({ mark: "fail" }), LOOK, 80).includes(paint("error", "✗")), true);
});

test("headerLine: an interrupted row shows a muted mark and the time it was cut off at", () => {
	const line = headerLine(base({ mark: "interrupted", durationMs: 4000 }), LOOK, 80);
	assert.ok(plain(line).startsWith(" ⊘ "));
	assert.ok(line.includes(paint("muted", "⊘")));
	assert.ok(line.includes(paint("dim", "4.0s")));
});

test("headerLine: ascii icons drop the pill and the glyph and the name stays bold; longer names are not padded", () => {
	const ascii = headerLine(base({ icons: "ascii" }), LOOK, 80);
	assert.ok(plain(ascii).startsWith(" ✓ read  src/config.ts"));
	assert.ok(ascii.includes(` ${paint("success", "✓")} ${T.bold("read ")} `));
	assert.ok(
		plain(headerLine(base({ icons: "ascii", kind: "powershell", label: "powershell" }), LOOK, 80)).includes(
			"powershell src",
		),
	);
});

test("headerLine: an MCP tool's scope follows its pill in muted, two cells before the lead", () => {
	const input = base({
		kind: "mcp",
		label: "search_issues",
		scope: "@github",
		subject: { lead: paint("dim", '"tool renderer"'), trail: [] },
	});
	const line = headerLine(input, LOOK, 80);
	assert.equal(plain(line), ` ✓ ${pill(PLUG, "search_issues")} @github  "tool renderer"`);
	assert.ok(line.includes(paint("muted", "@github")));
});

test("headerLine: narrows by shedding the rest of the arguments, then the metrics, then the count, then the duration, then cutting the lead — never wider than asked", () => {
	const h = base({
		kind: "mcp",
		label: "fetch_page",
		scope: "@docs",
		subject: { lead: paint("dim", '"https://pi.dev"'), trail: [paint("dim", 'format="markdown"')] },
		metrics: [paint("dim", "212 chars")],
		durationMs: 380,
	});
	const lead = ` ✓ ${pill(PLUG, "fetch_page")} @docs  "https://pi.dev"`;
	// 43 cells up to the lead, 62 with the whole trail; the right cluster is 17 cells with both, 5 with the duration alone.
	assert.equal(plain(headerLine(h, LOOK, 80)), `${lead}  format="markdown" 212 chars · 380ms`);
	assert.equal(plain(headerLine(h, LOOK, 64)), `${lead}  +1${" ".repeat(64 - 47 - 5)}380ms`);
	assert.equal(plain(headerLine(h, LOOK, 50)), `${lead}  380ms`);
	assert.equal(plain(headerLine(h, LOOK, 46)), lead);
	assert.ok(!headerLine(h, LOOK, 40).includes("+1"), "the count is gone too by 40");
	for (const width of [0, 1, 5, 12, 20, 40, 64, 80]) {
		const line = headerLine(h, LOOK, width);
		assert.ok(visibleWidth(line) <= width, String(width));
		// Under one column nothing fits at all; from there up to the lead's own width, what is left of the lead is cut.
		if (width > 0 && width < 43) assert.ok(plain(line).endsWith("…"), `${width}: what is left of the lead is cut`);
	}
});

test("headerLine: wide characters count as two cells", () => {
	const line = headerLine(base({ subject: { lead: paint("dim", "文档/配置.md"), trail: [] } }), LOOK, 16);
	assert.ok(visibleWidth(line) <= 16);
	assert.ok(plain(line).endsWith("…"));
});

test("noteLine: indented under the lead and cut to the width; nothing when there is no room", () => {
	assert.equal(plain(noteLine(base({}), LOOK, paint("error", "boom"), 80)), `${" ".repeat(16)}boom`);
	assert.equal(
		noteLine(base({ icons: "ascii" }), LOOK, paint("error", "boom"), 80),
		`${" ".repeat(9)}${paint("error", "boom")}`,
	);
	// Under a scope the note starts at the scope, the first thing after the pill: three cells, a nineteen-cell pill.
	assert.equal(
		plain(
			noteLine(base({ kind: "mcp", label: "search_issues", scope: "@github" }), LOOK, paint("error", "boom"), 80),
		),
		`${" ".repeat(23)}boom`,
	);
	assert.equal(
		plain(noteLine(base({}), LOOK, paint("error", "x".repeat(100)), 20)),
		`${" ".repeat(16)}${"x".repeat(3)}…`,
	);
	assert.equal(noteLine(base({}), LOOK, paint("error", "boom"), 16), "");
});
