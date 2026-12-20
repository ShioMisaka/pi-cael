import { visibleWidth } from "@earendil-works/pi-tui";
import {
	getLeaf,
	type Lang,
	type Localized,
	pickText,
	type SettingDef,
	type SettingValue,
	showValue,
} from "../../core/index.ts";
import { type Binding, registerPage } from "../keys.ts";
import { msgPanel } from "../messages.ts";
import { bodyHeight, type Entry, type Model, pageEntry } from "../model.ts";
import { type Frame, type Mark, type Span, spans } from "../ui/paint.ts";
import { compact, fit } from "../ui/text.ts";
import { windowStart } from "./home.ts";

/** The rows of a settings page: one per setting, in the table's order. */
export type SettingsRow = { readonly kind: "setting"; readonly key: string; readonly def: SettingDef };

const matchesRow = (def: SettingDef, search: string): boolean => {
	const query = search.toLowerCase();
	return (
		query === "" ||
		def.key.toLowerCase().includes(query) ||
		pickText(def.label, "en").toLowerCase().includes(query) ||
		pickText(def.label, "zh").includes(query)
	);
};

export function settingsRows(model: Model, entry: Entry | undefined): readonly SettingsRow[] {
	if (entry?.table === undefined) return [];
	return entry.table.settings
		.filter((def) => matchesRow(def, model.search))
		.map((def) => ({ kind: "setting", key: def.key, def }));
}

/** The effective value of one leaf, as the row and the description show it. */
export function effectiveValue(entry: Entry, def: SettingDef): SettingValue | undefined {
	if (entry.resolved === undefined) return def.default;
	const value = getLeaf(entry.resolved.values, def.key);
	return typeof value === "boolean" || typeof value === "number" || typeof value === "string" ? value : def.default;
}

/** A value as text: booleans as on and off, an empty string as none, numbers and the rest as JSON. */
export function displayValue(def: SettingDef, value: SettingValue | undefined, lang: Lang): string {
	if (value === undefined) return "";
	if (def.type === "boolean") return pickText(value === true ? msgPanel.on : msgPanel.off, lang);
	if ((def.type === "string" || def.type === "text") && value === "") return pickText(msgPanel.none, lang);
	// A string stands as itself; quotes would make an option look like a literal.
	return typeof value === "string" ? value : showValue(value);
}

function rowLine(entry: Entry, row: SettingsRow, selected: boolean, frame: Frame): readonly Span[] {
	const { width } = frame;
	const t = (message: Localized): string => pickText(message, frame.lang);
	const { def } = row;
	const value = effectiveValue(entry, def);
	const shown = displayValue(def, value, frame.lang);
	const origin = entry.resolved?.origins[def.key];
	const star = value !== def.default;
	const base = selected ? { bg: "selectedBg" as const } : {};
	const marks: Mark[] = [];
	if (star) marks.push({ col: 2, len: 1, fg: frame.accent });
	let line: string;
	if (compact(frame)) {
		const room = Math.max(0, width - 4 - 10);
		line = fit(`  ${star ? "*" : " "} ${fit(t(def.label), room)}${fit(shown, 10, "right")}`, width);
	} else {
		const source =
			origin?.kind === "set" ? t(origin.scope === "user" ? msgPanel.userScope : msgPanel.projectScope) : "";
		line = fit(
			`  ${star ? "*" : " "} ${fit(t(def.label), 20)}${fit(shown, 16)}${fit(source, 10)}${t(msgPanel.defaultValue)}: ${displayValue(def, def.default, frame.lang)}`,
			width,
		);
		marks.push(
			{ col: 24, len: visibleWidth(shown), fg: "text" },
			{ col: 40, len: visibleWidth(source), fg: "muted" },
		);
	}
	return spans(line, marks, base);
}

/** The range, the options or the format a row takes, with its default — the part of the description every row shows. */
export function takesLine(def: SettingDef): Localized {
	const detail = {
		en:
			def.range !== undefined
				? `${msgPanel.range.en} ${def.range.min}–${def.range.max} ${msgPanel.step.en} ${def.range.step}`
				: def.options !== undefined
					? def.options.join(" · ")
					: "",
		zh:
			def.range !== undefined
				? `${msgPanel.range.zh} ${def.range.min}–${def.range.max} ${msgPanel.step.zh} ${def.range.step}`
				: def.options !== undefined
					? def.options.join(" · ")
					: "",
	};
	const suffix = (text: string): string => (text === "" ? "" : ` ${text}`);
	return {
		en: `${msgPanel.defaultValue.en}: ${displayValue(def, def.default, "en")}${suffix(detail.en)}`,
		zh: `${msgPanel.defaultValue.zh}: ${displayValue(def, def.default, "zh")}${suffix(detail.zh)}`,
	};
}

export function settingsView(model: Model, frame: Frame): readonly (readonly Span[])[] {
	const entry = pageEntry(model);
	const body = bodyHeight(model, frame.height);
	const blank: readonly Span[] = [{ text: " ".repeat(frame.width) }];
	if (entry === undefined) return Array.from({ length: body }, () => blank);
	const rows = settingsRows(model, entry);
	const cursor = Math.min(model.cursors[`settings:${entry.id}`] ?? 0, Math.max(0, rows.length - 1));
	const start = windowStart(cursor, rows.length, body);
	const lines = rows.slice(start, start + body).map((row, at) => rowLine(entry, row, start + at === cursor, frame));
	while (lines.length < body) lines.push(blank);
	return lines;
}

export function describe(model: Model, frame: Frame): readonly Localized[] {
	const entry = pageEntry(model);
	if (entry?.table === undefined) {
		return [msgPanel.silent(pickText(entry?.title ?? msgPanel.about, frame.lang)), msgPanel.silentReasons];
	}
	const rows = settingsRows(model, entry);
	const row = rows[Math.min(model.cursors[`settings:${entry.id}`] ?? 0, rows.length - 1)];
	if (row === undefined) return [];
	return [row.def.description, takesLine(row.def)];
}

export const SETTINGS: readonly Binding[] = [];

registerPage("settings", {
	bindings: SETTINGS,
	rows: (model) => settingsRows(model, pageEntry(model)).length,
	view: settingsView,
	describe,
	locate: (model, key) => {
		const entry = pageEntry(model);
		return entry === undefined
			? -1
			: settingsRows({ ...model, search: "" }, entry).findIndex((row) => row.key === key);
	},
});
