import { visibleWidth } from "@earendil-works/pi-tui";
import { type Localized, localized, PROTOCOL_VERSION, pickText, type SettingDef } from "../../core/index.ts";
import { cursorOf, lockedOn } from "../keys.ts";
import { msgPanel } from "../messages.ts";
import { type Entry, type Model, pageEntry } from "../model.ts";
import { type Frame, type Mark, type Span, spans } from "../ui/paint.ts";
import { compact, fit } from "../ui/text.ts";
import { inScopeFile, scopeLabel } from "./edits.ts";
import { windowStart } from "./home.ts";
import { actionAt, actionLock, actionsOf, rowAt, type SettingsRow, settingsRows } from "./settings.ts";
import { displayValue, effectiveValue, rowTakes, takesLine } from "./values.ts";

function rowLine(model: Model, entry: Entry, row: SettingsRow, selected: boolean, frame: Frame): readonly Span[] {
	const { width } = frame;
	const t = (message: Localized): string => pickText(message, frame.lang);
	const base = selected ? { bg: "selectedBg" as const } : {};
	const marks: Mark[] = [];
	let line: string;
	if (row.kind === "reset") {
		const label = `[${t(msgPanel.resetEntryHere(t(entry.title)))}]`;
		line = fit(`  ${label}`, width);
		if (selected) marks.push({ col: 2, len: visibleWidth(label), fg: frame.accent, bold: true });
	} else if (row.kind === "actions") {
		let col = 2;
		const parts = actionsOf(entry).map((action, index) => {
			const label = `[${t(action.label)}]`;
			if (index === actionAt(model, entry))
				marks.push({ col, len: visibleWidth(label), fg: frame.accent, bold: true });
			col += visibleWidth(label) + 2;
			return label;
		});
		line = fit(`  ${parts.join("  ")}`, width);
	} else {
		const { def } = row;
		const value = effectiveValue(entry, def);
		const shown = displayValue(def, value, frame.lang);
		const origin = entry.resolved?.origins[def.key];
		const star = value !== def.default;
		if (star) marks.push({ col: 2, len: 1, fg: frame.accent });
		if (compact(frame)) {
			// The compact row keeps the value; the default and the range move to the description area.
			const room = Math.max(0, width - 4 - 10);
			line = fit(`  ${star ? "*" : " "} ${fit(t(def.label), room)}${fit(shown, 10, "right")}`, width);
		} else {
			const source =
				origin?.kind === "set" ? t(origin.scope === "user" ? msgPanel.userScope : msgPanel.projectScope) : "";
			const takes = rowTakes(def, frame.lang);
			line = fit(`  ${star ? "*" : " "} ${fit(t(def.label), 20)}${fit(shown, 16)}${fit(source, 10)}${takes}`, width);
			marks.push(
				{ col: 24, len: visibleWidth(shown), fg: "text" },
				{ col: 40, len: visibleWidth(source), fg: "muted" },
				{ col: 50, len: visibleWidth(line.trimEnd()) - 50, fg: "muted" },
			);
		}
	}
	return spans(line, marks, base);
}

/** The entry's rows in a window of `rows` lines that keeps the cursor's row in sight; no blank line is added past the last row. */
export function settingsView(model: Model, frame: Frame, rows: number): readonly (readonly Span[])[] {
	const entry = pageEntry(model);
	// A settings page without its entry has nothing to list; the window then holds only its chrome.
	if (entry === undefined) return [];
	const list = settingsRows(model, entry);
	const cursor = Math.min(cursorOf(model), Math.max(0, list.length - 1));
	const start = windowStart(cursor, list.length, rows);
	return list.slice(start, start + rows).map((row, at) => rowLine(model, entry, row, start + at === cursor, frame));
}

/** The one notice a setting's description shows, the most important first (B4, B6). */
function noticeFor(model: Model, entry: Entry, def: SettingDef): Localized | undefined {
	// What the engine found wrong with this very leaf outranks every routine notice (B17).
	const issue = entry.issues.find((problem) => problem.key === def.key);
	if (issue !== undefined) return issue.message;
	if (def.userOnly === true && model.scope === "project") return msgPanel.userOnlyRow;
	if (model.scope === "user" && !model.data.trusted) return msgPanel.untrustedProject;
	const origin = entry.resolved?.origins[def.key];
	if (origin?.kind !== "set") return msgPanel.notSetHere(scopeLabel(model));
	if (origin.scope === "project" && model.scope === "user") return msgPanel.overridden;
	if (origin.legacy) return msgPanel.legacyOrigin(def.legacy?.[0] ?? def.key);
	if (inScopeFile(model, model.scope, entry, def) === undefined) return msgPanel.notSetHere(scopeLabel(model));
	return undefined;
}

export function describe(model: Model, frame: Frame): readonly Localized[] {
	const entry = pageEntry(model);
	if (entry?.table === undefined) {
		return [msgPanel.silent(pickText(entry?.title ?? msgPanel.about, frame.lang)), msgPanel.silentReasons];
	}
	if (lockedOn(model)) return [protocolText(entry)];
	const row = rowAt(model);
	if (row === undefined || entry === undefined) return [];
	if (row.kind === "reset") return [msgPanel.confirmResetAll(pickText(entry.title, frame.lang), scopeLabel(model))];
	if (row.kind === "actions") {
		const lock = actionLock(entry);
		if (lock !== undefined) return [lock];
		return entry.commands === undefined || entry.commands.length === 0
			? [msgPanel.actionsHere]
			: [msgPanel.commands(entry.commands.map((command) => command.name).join(", "))];
	}
	const notice = noticeFor(model, entry, row.def);
	if (notice !== undefined) return [row.def.description, notice];
	// Without a notice the second line says what the row takes and where the value comes from.
	const origin = entry.resolved?.origins[row.def.key];
	const originText =
		origin?.kind === "set"
			? msgPanel.originFile(
					pickText(origin.scope === "user" ? msgPanel.userScope : msgPanel.projectScope, frame.lang),
				)
			: msgPanel.defaultValueIs;
	return [
		row.def.description,
		localized(
			`${takesLine(row.def, "en")} · ${originText.en ?? ""}`,
			`${takesLine(row.def, "zh")} · ${originText.zh ?? ""}`,
		),
	];
}

/** What a page on another protocol version says: which side has to be upgraded. */
const protocolText = (entry: Entry): Localized =>
	entry.protocol === undefined
		? msgPanel.unknownProtocol
		: entry.protocol < PROTOCOL_VERSION
			? msgPanel.upgradePlugin
			: msgPanel.upgradeCael;

/** The legend's second half while the cursor is on a value that comes from the Project file. */
export function legendText(model: Model): string | undefined {
	const extra = legendOf(model);
	return extra === undefined ? undefined : `${pickText(msgPanel.starDiffers, model.lang)} · ${extra}`;
}

const legendOf = (model: Model): string | undefined => {
	const entry = pageEntry(model);
	if (entry?.table === undefined) return undefined;
	const row = rowAt(model);
	if (row?.kind !== "setting") return undefined;
	const origin = entry.resolved?.origins[row.def.key];
	return origin?.kind === "set" && origin.scope === "project"
		? pickText(msgPanel.setInProject, model.lang)
		: undefined;
};
