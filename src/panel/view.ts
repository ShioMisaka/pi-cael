import { visibleWidth } from "@earendil-works/pi-tui";
import { type Localized, pickText } from "../core/index.ts";
import { type Env, labelled, pageModule } from "./keys.ts";
import { msgPanel } from "./messages.ts";
import { type Model, pageEntry, reloadCount } from "./model.ts";
import { versionLabel } from "./pages/home-view.ts";
import type { Frame, Span } from "./ui/paint.ts";
import { compact, fit, rule, wrap } from "./ui/text.ts";

const text = (message: Localized, frame: Frame): string => pickText(message, frame.lang);

/** The whole frame: title, the page's body, a rule, the legend where there is one, the description, the hint and a footer. */
export function view(model: Model, frame: Frame): readonly (readonly Span[])[] {
	if (frame.width < 40) return narrow(frame);
	const page = pageModule(model.page.kind);
	const lines: (readonly Span[])[] = [title(model, frame)];
	const body = page?.view(model, frame) ?? [];
	lines.push(...body);
	lines.push([{ text: rule(frame.width), fg: "borderMuted" }]);
	if (model.page.kind === "settings" || reloadCount(model) > 0) lines.push(legend(model, frame));
	lines.push(...description(model, frame));
	lines.push(hintLine(model, frame));
	if (model.page.kind === "settings") lines.push(footer(model, frame));
	return lines;
}

function title(model: Model, frame: Frame): Span[] {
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
	// The compact layout drops the right alignment: the right part simply follows the title and is cut.
	const line = compact(frame)
		? fit(`${left}  ${right}`, frame.width)
		: fit(left, frame.width - visibleWidth(right)) + right;
	return [{ text: line, bold: true }];
}

/** The reload count in the accent while any is pending; on a settings page otherwise the marker's legend. */
function legend(model: Model, frame: Frame): Span[] {
	const pending = reloadCount(model);
	if (pending > 0) return [{ text: fit(text(msgPanel.needReload(pending), frame), frame.width), fg: frame.accent }];
	const cursorOrigin = pageModule(model.page.kind)?.legend?.(model, frame);
	const line = cursorOrigin ?? text(msgPanel.starDiffers, frame);
	return [{ text: fit(line, frame.width), fg: "muted" }];
}

function description(model: Model, frame: Frame): Span[][] {
	const texts = pageModule(model.page.kind)?.describe(model, frame) ?? [];
	const lines: string[] = [];
	for (const message of texts) {
		lines.push(...wrap(text(message, frame), frame.width, 2 - lines.length));
		if (lines.length >= 2) break;
	}
	while (lines.length < 2) lines.push("");
	return lines.map((line) => [{ text: fit(line, frame.width) }]);
}

/** The line of keys that apply now, each behind its name; an operation's hint replaces it until the next key. */
export function hintLine(model: Model, frame: Frame): readonly Span[] {
	if (model.hint !== undefined) {
		const colours = { info: "text", busy: "accent", ok: "success", fail: "error" } as const;
		return [
			{
				text: fit(text(model.hint.text, frame), frame.width),
				fg: colours[model.hint.kind],
				bold: model.hint.kind === "fail",
			},
		];
	}
	const env: Env = { lang: frame.lang, keys: frame.keys };
	const parts = labelled(model, env).map((part) => part.text);
	return [{ text: fit(parts.join(" · "), frame.width), fg: "muted" }];
}

/** The line under the hint on a settings page: the reset button and the file of the current scope. */
function footer(model: Model, frame: Frame): Span[] {
	const id = model.page.kind === "settings" ? model.page.id : "";
	const entry = pageEntry(model);
	const reset = `[${text(msgPanel.resetEntryHere(entry === undefined ? id : text(entry.title, frame)), frame)}]`;
	const files = `${text(msgPanel.files, frame)}: ${model.data.paths[model.scope]}`;
	const line = compact(frame)
		? fit(`${reset}  ${files}`, frame.width)
		: fit(reset, frame.width - visibleWidth(files)) + files;
	return [{ text: line, fg: "muted" }];
}

/** Below 40 columns nothing fits: every line is blank but a centred request for a wider terminal. */
export function narrow(frame: Frame): readonly (readonly Span[])[] {
	const width = Math.max(0, frame.width);
	const at = Math.floor(frame.height / 2);
	const blank = " ".repeat(width);
	return Array.from({ length: frame.height }, (_, index) =>
		index === at ? [{ text: fit(text(msgPanel.tooNarrow, frame), width), fg: "warning" }] : [{ text: blank }],
	);
}
