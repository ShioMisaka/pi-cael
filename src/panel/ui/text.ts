import { sliceByColumn, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { Frame } from "./paint.ts";

/** `text` cut to `width` display columns and padded to exactly that width; a wide character counts as two. */
export function fit(text: string, width: number, align: "left" | "right" = "left"): string {
	const room = Math.max(0, width);
	// A column slice, not a truncation: it leaves the text plain, and a wide character never loses half of itself.
	const cut = sliceByColumn(text, 0, room);
	const pad = " ".repeat(Math.max(0, room - visibleWidth(cut)));
	return align === "right" ? `${pad}${cut}` : `${cut}${pad}`;
}

export const rule = (width: number): string => "─".repeat(Math.max(0, width));

/** The full layout starts at 80 columns; below it columns are dropped, and below 40 nothing fits. */
export const compact = (frame: Pick<Frame, "width">): boolean => frame.width < 80;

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
