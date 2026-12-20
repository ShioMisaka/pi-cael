import type { Theme, ThemeBg, ThemeColor } from "@earendil-works/pi-coding-agent";
import { type Color, mixColors, rgbColor, sliceByColumn, visibleWidth } from "@earendil-works/pi-tui";
import type { Lang } from "../../core/index.ts";
import type { KeyNames } from "../keys.ts";

/** One run of text on a line and how to paint it; absent colours mean the theme's defaults. */
export interface Span {
	readonly text: string;
	readonly fg?: Color | ThemeColor;
	readonly bg?: Color | ThemeBg;
	readonly bold?: boolean;
}

/**
 * What the view needs from pi's theme, as a structural port: the real one wraps a `Theme`, a test hands in
 * a recording fake. `cursor` is the colour of the cursor row's marker at frame `glow` of its transition.
 */
export interface Painter {
	readonly appearance: "dark" | "light";
	fg(color: ThemeColor | Color, text: string): string;
	bg(color: ThemeBg | Color, text: string): string;
	bold(text: string): string;
	cursor(glow: 0 | 1 | 2 | 3): Color;
}

/** One frame's givens: the terminal's size, the panel language, and the theme ports to paint with. */
export interface Frame {
	readonly width: number;
	readonly height: number;
	readonly lang: Lang;
	readonly theme: Painter;
	readonly accent: Color;
	readonly keys: KeyNames;
}

/** Cael's accent, a teal that sits back from the content on a dark theme and keeps its weight on a light one. */
export function accentOf(appearance: "dark" | "light"): Color {
	return appearance === "dark" ? rgbColor(111, 229, 214) : rgbColor(15, 118, 128);
}

/** The painter over pi's real theme: named tokens go through `fg` and `bg`, colour objects through `style`. */
export function painterOf(theme: Theme): Painter {
	const accent = accentOf(theme.appearance);
	return {
		appearance: theme.appearance,
		fg: (color, text) => (typeof color === "string" ? theme.fg(color, text) : theme.style(text, { fg: color })),
		bg: (color, text) => (typeof color === "string" ? theme.bg(color, text) : theme.style(text, { bg: color })),
		bold: (text) => theme.bold(text),
		cursor: (glow) => (glow === 3 ? accent : mixColors(theme.colors.borderMuted, accent, glow / 3)),
	};
}

/** A line's spans as one terminal string; bold wraps the colours so each closes in its own order. */
export function paint(theme: Painter, line: readonly Span[]): string {
	return line
		.map((span) => {
			let out = span.bold ? theme.bold(span.text) : span.text;
			if (span.fg !== undefined) out = theme.fg(span.fg, out);
			if (span.bg !== undefined) out = theme.bg(span.bg, out);
			return out;
		})
		.join("");
}

/** A column range of a line to paint; rows are laid out as plain text first and painted second. */
export interface Mark {
	readonly col: number;
	readonly len: number;
	readonly fg?: Color | ThemeColor;
	readonly bg?: Color | ThemeBg;
	readonly bold?: boolean;
}

/** The style every span of a line carries unless a mark says otherwise. */
export interface Base {
	readonly fg?: Color | ThemeColor;
	readonly bg?: Color | ThemeBg;
	readonly bold?: boolean;
}

/** Splits one plain line into spans by column ranges, in order, so that the line's text comes back whole. */
export function spans(line: string, marks: readonly Mark[] = [], base: Base = {}): Span[] {
	const out: Span[] = [];
	let col = 0;
	const sorted = [...marks].sort((a, b) => a.col - b.col);
	for (const mark of sorted) {
		const start = Math.max(col, mark.col);
		const end = mark.col + mark.len;
		if (end <= start) continue;
		if (start > col) out.push({ text: sliceByColumn(line, col, start - col), ...base });
		const len = Math.min(end, visibleWidth(line)) - start;
		out.push({
			text: sliceByColumn(line, start, len),
			...base,
			fg: mark.fg ?? base.fg,
			bg: mark.bg ?? base.bg,
			bold: mark.bold ?? base.bold,
		});
		col = start + len;
	}
	const rest = visibleWidth(line) - col;
	if (rest > 0) out.push({ text: sliceByColumn(line, col, rest), ...base });
	return out;
}
