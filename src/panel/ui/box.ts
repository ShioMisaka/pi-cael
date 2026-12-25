import type { ThemeColor } from "@earendil-works/pi-coding-agent";
import type { OverlayOptions } from "@earendil-works/pi-tui";
import { sliceByColumn, visibleWidth } from "@earendil-works/pi-tui";
import type { Span } from "./paint.ts";
import { fit } from "./text.ts";

/**
 * The window's width on a terminal wide enough for it; a narrower terminal gets a window as wide as itself.
 * It is the 76 columns the full layout needs plus the two borders and the two blank columns inside them.
 */
export const WINDOW_WIDTH = 80;

/** The rows pi leaves free above and below the window, so that it never touches the terminal's edges. */
export const WINDOW_MARGIN = 1;

/** The window's width for a terminal `columns` wide. It is fixed when the panel opens. */
export const windowWidth = (columns: number): number => Math.max(1, Math.min(WINDOW_WIDTH, columns));

/**
 * The overlay's options for a terminal `columns` wide: centred, one row under the top, and no taller than
 * the rows left free. The height is not among them — pi-tui makes the overlay exactly as tall as the
 * lines the component renders, and `maxHeight` only cuts what does not fit.
 */
export function windowOverlay(columns: number): OverlayOptions {
	return { anchor: "top-center", width: windowWidth(columns), margin: WINDOW_MARGIN, maxHeight: "100%" };
}

const BORDER: ThemeColor = "border";

/** The blank column between each side border and the content, so that nothing stands against the wall. */
export const PAD = 1;

/**
 * A line of the window between its side borders, a blank column away from each. Every view pads its
 * lines to the frame's width, so a line that comes up short is padded here and never cut.
 */
export function walled(line: readonly Span[], width: number): readonly Span[] {
	const room = width - visibleWidth(line.map((span) => span.text).join(""));
	const pad: readonly Span[] = room > 0 ? [{ text: " ".repeat(room) }] : [];
	const wall = { text: "│", fg: BORDER };
	const gap = { text: " ".repeat(PAD) };
	return [wall, gap, ...line, ...pad, gap, wall];
}

/**
 * The window's top border: the title in bold after the corner, a run of dashes, then `right` before the
 * far corner. When the two do not fit side by side — only in the compact layout — the right part follows
 * the title and is cut, as it was when the title was a line of its own.
 */
export function titleBar(title: string, right: string, width: number): readonly Span[] {
	// Three columns are the corner, its dash and the space before the far corner takes one more.
	const room = width - visibleWidth(title) - 3;
	// The right part costs its text and three more columns: a space on each side and the dash before the corner.
	const gap = room - (right === "" ? 0 : visibleWidth(right) + 3);
	if (gap >= 0) {
		const corner: Span = { text: "┐", fg: BORDER };
		if (right === "")
			return [
				{ text: "┌─ ", fg: BORDER },
				{ text: title, bold: true },
				{ text: ` ${"─".repeat(gap)}`, fg: BORDER },
				corner,
			];
		return [
			{ text: "┌─ ", fg: BORDER },
			{ text: title, bold: true },
			{ text: ` ${"─".repeat(gap)} `, fg: BORDER },
			{ text: right, bold: true },
			{ text: " ─", fg: BORDER },
			corner,
		];
	}
	const shown = visibleWidth(title) > width - 3 ? fit(title, Math.max(0, width - 3)) : title;
	const rest = Math.max(0, width - 2 - visibleWidth(shown.trimEnd()));
	return [
		{ text: "┌─ ", fg: BORDER },
		{ text: shown, bold: true },
		{ text: fit(`  ${right}`, rest), bold: true },
		{ text: "┐", fg: BORDER },
	];
}

export const bottomBar = (width: number): readonly Span[] => [
	{ text: `└${"─".repeat(Math.max(0, width))}┘`, fg: BORDER },
];

/**
 * A message centred in a line `width` columns wide. One that does not fit is cut from both ends rather
 * than from its end: the width such a message names is the part that matters.
 */
export function centred(message: string, width: number): string {
	const room = Math.max(0, width);
	const size = visibleWidth(message);
	if (size > room) return sliceByColumn(message, Math.floor((size - room) / 2), room, true);
	const left = Math.floor((room - size) / 2);
	return `${" ".repeat(left)}${message}${" ".repeat(room - size - left)}`;
}
