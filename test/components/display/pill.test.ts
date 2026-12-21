import assert from "node:assert/strict";
import { test } from "node:test";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { type Color, foregroundAnsi, parseColor } from "@earendil-works/pi-tui";
import { BUILT_INS, EXTRA_KINDS, type Kind } from "../../../src/components/display/classify.ts";
import { pillOf } from "../../../src/components/display/pill.ts";
import { blockStyle } from "../../../src/core/index.ts";
import { bgKey, type Cell, cellsOf } from "../../support/cells.ts";
import { ARROW, ARROW_L, FILE, mockTheme, plain, T, TERM } from "../../support/theme.ts";

const KINDS: readonly Kind[] = [...BUILT_INS, ...EXTRA_KINDS];
const GREEN = parseColor("#4ade80");
const BLUE = parseColor("#60a5fa");
const SLATE = parseColor("#94a3b8");
/** The key `cellsOf` reports for a foreground colour. */
const fgKey = (color: Color): string | null => cellsOf(`${foregroundAnsi(color, "truecolor")}x`)[0]!.fg;
/** The background the shared block recipe gives a colour on a theme's tool surface. */
const tintOf = (theme: Theme, color: Color): string | null =>
	bgKey(blockStyle(theme, theme.colors.toolPendingBg, color).bg!);

test("pill: a powerline cap, the glyph in the kind's colour, the bold name, a cap: every cell inside on the kind's tint, the caps on the terminal", () => {
	const line = pillOf(T)("bash", TERM, "bash");
	assert.equal(plain(line), `${ARROW_L} ${TERM} bash ${ARROW}`);
	const cells = cellsOf(line);
	assert.equal(cells.length, 10);
	// The caps are drawn in the pill's own colour, on whatever the terminal shows behind the row.
	const tint = tintOf(T, GREEN);
	assert.deepEqual(
		cells.filter((c) => c.ch === ARROW || c.ch === ARROW_L).map((c) => [c.fg, c.bg]),
		[
			[tint, null],
			[tint, null],
		],
	);
	const inside: Cell[] = cells.slice(1, -1);
	assert.ok(
		inside.every((c) => c.bg === tint),
		"the padding, the glyph and the name all carry the tint",
	);
	assert.equal(inside[1]!.fg, fgKey(GREEN), "the glyph is painted in the kind's colour at full strength");
	assert.ok(line.includes(T.style("bash", { bg: blockStyle(T, T.colors.toolPendingBg, GREEN).bg!, bold: true })));
});

test("pill: every kind has a colour of its own, on the glyph and on the tint, and no two kinds share one", () => {
	const pill = pillOf(T);
	const glyph = new Map<Kind, string | null>();
	const tint = new Map<Kind, string | null>();
	for (const kind of KINDS) {
		const cells = cellsOf(pill(kind, FILE, "x"));
		glyph.set(kind, cells[2]!.fg);
		tint.set(kind, cells[1]!.bg);
	}
	assert.equal(glyph.size, 14);
	assert.equal(new Set(glyph.values()).size, 14, "fourteen glyphs in fourteen colours");
	assert.equal(new Set(tint.values()).size, 14, "fourteen tints, one per kind");
	// The colours are pinned where a name says what they are: a shell is green, a file is blue, an unknown tool is slate.
	assert.equal(glyph.get("bash"), fgKey(GREEN));
	assert.equal(glyph.get("read"), fgKey(BLUE));
	assert.equal(glyph.get("tool"), fgKey(SLATE));
});

test("pill: a light theme takes the deeper step of each hue, as the thinking rainbow does", () => {
	const light = pillOf(mockTheme("light"));
	assert.equal(cellsOf(light("bash", TERM, "bash"))[2]!.fg, fgKey(parseColor("#16a34a")));
	assert.equal(cellsOf(light("read", FILE, "read"))[2]!.fg, fgKey(parseColor("#2563eb")));
});

test("pill: a theme that names no tool surface draws no pill, only the glyph and the bold name", () => {
	const bare = pillOf({ ...T, colors: {} } as Theme);
	assert.equal(bare("read", FILE, "read"), `${T.style(FILE, { fg: BLUE })} ${T.bold("read")}`);
});
