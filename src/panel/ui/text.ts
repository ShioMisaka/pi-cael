import { sliceByColumn, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { Frame } from "./paint.ts";

/** `text` cut to `width` display columns and padded to exactly that width; a wide character counts as two. */
export function fit(text: string, width: number, align: "left" | "right" = "left"): string {
	const room = Math.max(0, width);
	// A column slice, not a truncation: it leaves the text plain. The slice is strict, so a wide character
	// that straddles the cut is left out whole instead of pushing the line a column past the room — inside
	// the window's borders that column would move the right wall out of line.
	const cut = sliceByColumn(text, 0, room, true);
	const pad = " ".repeat(Math.max(0, room - visibleWidth(cut)));
	return align === "right" ? `${pad}${cut}` : `${cut}${pad}`;
}

export const rule = (width: number): string => "─".repeat(Math.max(0, width));

/** `text` on a line that starts two columns in, where every row of the list starts; cut to what fits. */
export const inset = (text: string, width: number): string => fit(`  ${fit(text, Math.max(0, width - 2))}`, width);

/** The full layout starts at 74 columns: a wide terminal's window is 76, with room to spare. Below it columns are dropped, and below {@link MIN_WIDTH} nothing fits. */
export const FULL_LAYOUT_WIDTH = 74;

/** Below this many columns nothing fits. A 40-column terminal leaves exactly this many inside the window's borders and padding. */
export const MIN_WIDTH = 36;

/** Whether the frame is too narrow for the full layout and shows the compact one instead. */
export const compact = (frame: Pick<Frame, "width">): boolean => frame.width < FULL_LAYOUT_WIDTH;

/**
 * `text` wrapped to `width` columns on as many lines as it takes. A run without spaces that is longer
 * than a line — a Chinese sentence breaks nowhere, as far as a split on whitespace can see — is cut where
 * the line ends, a character at a time, instead of being lost.
 */
export function flow(text: string, width: number): string[] {
	const room = Math.max(1, width);
	const out: string[] = [];
	let current = "";
	// A run of visible ASCII moves as one word; every other character, the space included, is a word of its
	// own. A word too long for a line is cut into characters, so that it too breaks where the line ends.
	const units = (
		text
			.replace(/\s+/g, " ")
			.trim()
			.match(/[\x21-\x7e]+|./gu) ?? []
	).flatMap((unit) => (visibleWidth(unit) <= room ? [unit] : [...unit]));
	for (let i = 0; i < units.length; i++) {
		const unit = units[i] ?? "";
		if (unit === " ") {
			// A space only counts when something follows it on the same line; at a break it is dropped.
			if (current === "" || units[i + 1] === undefined) continue;
			if (visibleWidth(`${current} ${units[i + 1]}`) > room) continue;
			current += " ";
			continue;
		}
		if (current !== "" && visibleWidth(current + unit) > room) {
			out.push(current);
			current = "";
		}
		current += unit;
	}
	if (current !== "") out.push(current);
	return out;
}

/**
 * Word-wraps `text` into at most `lines` rows of `width` columns. A word longer than the row is cut with an
 * ellipsis, and so is the last row when text is left over.
 */
export function wrap(text: string, width: number, lines: number): string[] {
	if (lines <= 0) return [];
	const out: string[] = [];
	let current = "";
	for (const word of text.split(/\s+/).filter(Boolean)) {
		const candidate = current === "" ? word : `${current} ${word}`;
		if (visibleWidth(candidate) <= width) {
			current = candidate;
			continue;
		}
		if (current !== "") {
			out.push(current);
			current = "";
		}
		if (visibleWidth(word) > width) {
			out.push(truncateToWidth(word, width, "…"));
			continue;
		}
		current = word;
	}
	if (current !== "") out.push(current);
	if (out.length <= lines) return out;
	const kept = out.slice(0, lines);
	const last = kept.length - 1;
	kept[last] = truncateToWidth(`${kept[last]}…`, width, "…");
	return kept;
}
