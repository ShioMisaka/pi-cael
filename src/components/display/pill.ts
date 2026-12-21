import type { Theme, ThemeAppearance } from "@earendil-works/pi-coding-agent";
import { type Color, parseColor } from "@earendil-works/pi-tui";
import { blockStyle, NF, powerline, tokenColor } from "../../core/index.ts";
import type { Kind } from "./classify.ts";

// The identity pill of a compact row: a powerline-capped chip in its kind's own colour, painted with the same
// block recipe the status bar paints its segments with, so the transcript and the status bar speak one visual
// language.

/** Paints a row's identity for one kind: the glyph in the kind's colour and the name, under whatever the theme allows. */
export type Pill = (kind: Kind, icon: string, label: string) => string;

const c = parseColor;

/**
 * Each kind's own colour, chosen the way the `(max)` badge's rainbow is chosen (`src/core/thinking.ts`): the
 * 400 step of a hue on a dark background and the 600 step on a light one. Thirteen hues sit as far apart as
 * the wheel allows, each on the thing it names wherever a colour comes naturally — a shell is green, a file
 * is blue, a question is yellow — and a tool of no known kind recedes into slate.
 */
const KIND_COLORS = {
	dark: {
		read: c("#60a5fa"),
		edit: c("#fb923c"),
		write: c("#2dd4bf"),
		grep: c("#e879f9"),
		find: c("#38bdf8"),
		ls: c("#fb7185"),
		bash: c("#4ade80"),
		powershell: c("#818cf8"),
		web: c("#22d3ee"),
		mcp: c("#a78bfa"),
		agent: c("#f472b6"),
		ask: c("#facc15"),
		task: c("#a3e635"),
		tool: c("#94a3b8"),
	},
	light: {
		read: c("#2563eb"),
		edit: c("#ea580c"),
		write: c("#0d9488"),
		grep: c("#c026d3"),
		find: c("#0284c7"),
		ls: c("#e11d48"),
		bash: c("#16a34a"),
		powershell: c("#4f46e5"),
		web: c("#0891b2"),
		mcp: c("#7c3aed"),
		agent: c("#db2777"),
		ask: c("#ca8a04"),
		task: c("#65a30d"),
		tool: c("#64748b"),
	},
} satisfies Record<ThemeAppearance, Record<Kind, Color>>;

export function pillOf(theme: Theme): Pill {
	// No theme token names the terminal's own background: pi resolves it only for background tokens a theme
	// leaves empty, and its built-in themes leave none. `toolPendingBg` is the surface pi itself paints tool
	// boxes on, so it is the closest a theme comes to naming what sits under a tool row, and every theme has
	// it. A theme that somehow lacks it gets no pill: a tint with nothing to stand on would be a guess, and
	// the bare bold name is what ascii icons draw anyway.
	const surface = tokenColor(theme, "toolPendingBg");
	return (kind, icon, label) => {
		const base = KIND_COLORS[theme.appearance][kind];
		const { bg, brush, pad } = blockStyle(theme, surface, base);
		if (bg === undefined || icon === "")
			return `${icon === "" ? "" : `${theme.style(icon, { fg: base })} `}${theme.bold(label)}`;
		return (
			// Each cap is drawn in the pill's own colour on the terminal's background: the one on the left opens
			// the chip, the one on the right closes it. The room between the glyph and the name is a themed pad like
			// the rest, because a bare space would close the tint and leave a hole one cell wide.
			powerline(theme, bg, undefined, NF.powerlineLeft) +
			pad +
			brush.color(base, icon) +
			pad +
			theme.style(label, { bg, bold: true }) +
			pad +
			powerline(theme, bg)
		);
	};
}
