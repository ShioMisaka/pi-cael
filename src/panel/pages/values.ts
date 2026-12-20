import {
	getLeaf,
	type Lang,
	type Localized,
	pickText,
	type SettingDef,
	type SettingValue,
	showValue,
} from "../../core/index.ts";
import { msgPanel } from "../messages.ts";
import type { Entry } from "../model.ts";

/** The effective value of one leaf, as the row and the description show it. */
export function effectiveValue(entry: Entry, def: SettingDef): SettingValue {
	if (entry.resolved === undefined) return def.default;
	const value = getLeaf(entry.resolved.values, def.key);
	return typeof value === "boolean" || typeof value === "number" || typeof value === "string" ? value : def.default;
}

/** A value as text: booleans as on and off, an empty string as none, a string as itself, numbers as JSON. */
export function displayValue(def: SettingDef, value: SettingValue | undefined, lang: Lang): string {
	if (value === undefined) return "";
	if (def.type === "boolean") return pickText(value === true ? msgPanel.on : msgPanel.off, lang);
	if ((def.type === "string" || def.type === "text") && value === "") return pickText(msgPanel.none, lang);
	// A string stands as itself; quotes would make an option look like a literal.
	return typeof value === "string" ? value : showValue(value);
}

/** What a row shows at its end: the default, and a range where there is one. */
export function rowTakes(def: SettingDef, lang: Lang): string {
	const t = (message: Localized): string => pickText(message, lang);
	const defaultValue = `${t(msgPanel.defaultValue)}: ${displayValue(def, def.default, lang)}`;
	if (def.range !== undefined) return `${defaultValue} ${t(msgPanel.range)} ${def.range.min}–${def.range.max}`;
	return defaultValue;
}

/** What a row takes, for the description: the default, a range, or the options to choose from. */
export function takesLine(def: SettingDef, lang: Lang): string {
	const base = rowTakes(def, lang);
	return def.options === undefined ? base : `${base} ${(def.options as readonly string[]).join(" · ")}`;
}

/** How many lines a text setting's value spans; any other type has none. */
export const lineCount = (value: SettingValue | undefined): number =>
	typeof value === "string" && value !== "" ? value.split("\n").length : 0;
