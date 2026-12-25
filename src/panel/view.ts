import { visibleWidth } from "@earendil-works/pi-tui";
import { type Localized, pickText } from "../core/index.ts";
import { type Env, labelled, lineCount, pageModule } from "./keys.ts";
import { msgPanel } from "./messages.ts";
import { type Model, pageEntry, reloadCount } from "./model.ts";
import { versionLabel } from "./pages/home-view.ts";
import { modesView } from "./pages/modes.ts";
import { bottomBar, centred, PAD, titleBar, walled } from "./ui/box.ts";
import type { Frame, Span } from "./ui/paint.ts";
import { inset, MIN_WIDTH, rule, wrap } from "./ui/text.ts";

const text = (message: Localized, frame: Frame): string => pickText(message, frame.lang);

/** Lines of description under the list: a fixed count, so that moving the cursor never changes the window's height. */
const DESCRIPTION = 2;

/** The smallest frame that is still a window: two borders, two blank lines, one row of list, the rule and the hint. */
const MIN_HEIGHT = 7;

/** What each part of the window takes inside the frame's height, borders included. */
interface Layout {
	/** Rows of the list. */
	readonly rows: number;
	readonly legend: boolean;
	/** Lines of the popup, or of the description when no popup is open. */
	readonly tail: number;
	readonly footer: boolean;
}

/**
 * How the frame's height is shared. The list is the first to give way, down to one row, while the
 * description stays (B11); past that the description goes, then the legend, then the footer. A popup
 * stands where the description was: the list shrinks around it, and only when one row is all that is
 * left do its own lines go. The rule and the hint always stay.
 */
function layout(model: Model, frame: Frame, popup: number): Layout {
	const legend = model.page.kind === "settings" || reloadCount(model) > 0;
	const footer = model.page.kind === "settings";
	// Two borders, the rule and the hint are always there; below the smallest frame pi-tui cuts the rest.
	const rest = 2 + 2 + 1 + 1 + (legend ? 1 : 0) + (footer ? 1 : 0) + (popup > 0 ? popup : DESCRIPTION);
	const height = Math.max(frame.height, MIN_HEIGHT);
	const rows = Math.max(1, Math.min(lineCount(model, frame), height - rest));
	let over = rest + rows - height;
	const kept = (lines: number): number => {
		const lost = Math.min(lines, Math.max(0, over));
		over -= lost;
		return lines - lost;
	};
	const described = popup > 0 ? 0 : kept(DESCRIPTION);
	const legendKept = legend && kept(1) === 1;
	const footerKept = footer && kept(1) === 1;
	const tail = popup > 0 ? kept(popup) : described;
	return { rows, legend: legendKept, tail, footer: footerKept };
}

/**
 * The whole window: a top border that carries the title, the page's list, a rule, the legend where there
 * is one, the description or an open popup, the hint, a footer on a settings page, and a bottom border.
 * It is exactly as tall as its content and never taller than the frame's height.
 */
export function view(model: Model, frame: Frame): readonly (readonly Span[])[] {
	if (frame.width < MIN_WIDTH) return narrow(frame);
	// An open popup — a choice, a typed value or a confirmation — takes the description's place on any page.
	const popup = model.mode === undefined ? [] : modesView(model, frame);
	const plan = layout(model, frame, popup.length);
	const tail = popup.length > 0 ? popup.slice(0, plan.tail) : description(model, frame).slice(0, plan.tail);
	const middle: (readonly Span[])[] = [
		...(pageModule(model.page.kind)?.view(model, frame, plan.rows) ?? []),
		[{ text: rule(frame.width) }],
		...(plan.legend ? [legend(model, frame)] : []),
		...tail,
		hintLine(model, frame),
		...(plan.footer ? [footer(model, frame)] : []),
	];
	const title = titleText(model, frame);
	// A blank line under the title and one over the bottom border: the list and the hint do not touch the frame.
	const blank = walled([], frame.width);
	// The borders span the content and the blank column inside each wall.
	const outer = frame.width + 2 * PAD;
	return [
		titleBar(title.left, title.right, outer),
		blank,
		...middle.map((line) => walled(line, frame.width)),
		blank,
		bottomBar(outer),
	];
}

/** What the top border says: where the panel is on the left, the search or the scope on the right. */
function titleText(model: Model, frame: Frame): { readonly left: string; readonly right: string } {
	let left = "/cael";
	let right = "";
	if (model.page.kind === "home") {
		right = `${text(msgPanel.search, frame)}: ${model.search === "" ? "______" : `${model.search}█`}`;
	} else if (model.page.kind === "settings") {
		const entry = pageEntry(model);
		left = `/cael › ${entry === undefined ? model.page.id : text(entry.title, frame)}`;
		// Only a plugin shows its version: a component's is Cael's own, which the About page carries.
		if (entry?.kind === "plugin" && entry.version !== undefined) left += `   ${versionLabel(entry.version)}`;
		const current = model.scope === "user" ? msgPanel.user : msgPanel.project;
		const other = model.scope === "user" ? msgPanel.project : msgPanel.user;
		right = `${text(msgPanel.scope, frame)}: [${text(current, frame)}] ${text(other, frame)}`;
	} else if (model.page.kind === "about") {
		left = `/cael › ${text(msgPanel.about, frame)}`;
	} else {
		left = `/cael › ${text(msgPanel.welcome, frame)}`;
	}
	return { left, right };
}

/** The reload count in the accent while any is pending; on a settings page otherwise the marker's legend. */
function legend(model: Model, frame: Frame): Span[] {
	const pending = reloadCount(model);
	if (pending > 0) return [{ text: inset(text(msgPanel.needReload(pending), frame), frame.width), fg: frame.accent }];
	const cursorOrigin = pageModule(model.page.kind)?.legend?.(model, frame);
	const line = cursorOrigin ?? text(msgPanel.starDiffers, frame);
	return [{ text: inset(line, frame.width), fg: "muted" }];
}

function description(model: Model, frame: Frame): Span[][] {
	const texts = pageModule(model.page.kind)?.describe(model, frame) ?? [];
	const lines: string[] = [];
	// The two columns every row starts with are not the description's to use.
	for (const message of texts) {
		lines.push(...wrap(text(message, frame), frame.width - 2, 2 - lines.length));
		if (lines.length >= 2) break;
	}
	while (lines.length < DESCRIPTION) lines.push("");
	return lines.map((line) => [{ text: inset(line, frame.width) }]);
}

/** The line of keys that apply now, each behind its name; an operation's hint replaces it until the next key. */
export function hintLine(model: Model, frame: Frame): readonly Span[] {
	if (model.hint !== undefined) {
		const colours = { info: "text", busy: "accent", ok: "success", fail: "error" } as const;
		// While an operation runs, the one key that still acts is named after its progress.
		const keys = model.working
			? `  ·  ${labelled(model, { lang: frame.lang, keys: frame.keys })
					.map((part) => part.text)
					.join(" · ")}`
			: "";
		return [
			{
				text: inset(`${text(model.hint.text, frame)}${keys}`, frame.width),
				fg: colours[model.hint.kind],
				bold: model.hint.kind === "fail",
			},
		];
	}
	const env: Env = { lang: frame.lang, keys: frame.keys };
	const parts = labelled(model, env).map((part) => part.text);
	return [{ text: inset(hintText(parts, frame.width - 2), frame.width), fg: "muted" }];
}

/** The line under the hint on a settings page: the file of the current scope. */
function footer(model: Model, frame: Frame): Span[] {
	// The reset button is the list's last row; the line under the hint only names the file of the current scope.
	const files = `${text(msgPanel.files, frame)}: ${model.data.paths[model.scope]}`;
	return [{ text: inset(files, frame.width), fg: "muted" }];
}

/**
 * The hint line's text: every key when it fits, otherwise the keys nearest the end — going back is the one
 * key a user must always see, so it is never the one dropped on a narrow terminal.
 */
export function hintText(parts: readonly string[], width: number): string {
	const joined = parts.join(" · ");
	if (visibleWidth(joined) <= width) return joined;
	const kept: string[] = [];
	for (const part of [...parts].reverse()) {
		const candidate = [part, ...kept].join(" · ");
		if (visibleWidth(candidate) > width) break;
		kept.unshift(part);
	}
	return kept.join(" · ");
}

/** Below the minimum width nothing fits: a three-line window whose one line asks for a wider terminal. */
export function narrow(frame: Frame): readonly (readonly Span[])[] {
	const line: Span[] = [{ text: centred(text(msgPanel.tooNarrow, frame), frame.width) }];
	return [titleBar("/cael", "", frame.width + 2 * PAD), walled(line, frame.width), bottomBar(frame.width + 2 * PAD)];
}
