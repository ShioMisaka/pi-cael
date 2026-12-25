import { visibleWidth } from "@earendil-works/pi-tui";
import { type Localized, pickText } from "../../core/index.ts";
import { cursorOf } from "../keys.ts";
import { msgPanel } from "../messages.ts";
import type { Entry, Model } from "../model.ts";
import { type Frame, type Mark, type Span, spans } from "../ui/paint.ts";
import { compact, fit } from "../ui/text.ts";
import { cursorRow, type HomeRow, homeRows, selectable, windowStart } from "./home.ts";

/** The home list in a window of `rows` lines that keeps the cursor's row in sight; no blank line is added past the last row. */
export function homeView(model: Model, frame: Frame, rows: number): readonly (readonly Span[])[] {
	const list = homeRows(model);
	const cursor = list.filter(selectable)[cursorOf(model)];
	const start = windowStart(cursor === undefined ? -1 : list.indexOf(cursor), list.length, rows);
	return list.slice(start, start + rows).map((row) => rowLine(model, row, row === cursor, frame));
}

function rowLine(model: Model, row: HomeRow, selected: boolean, frame: Frame): readonly Span[] {
	const { width } = frame;
	const t = (message: Localized): string => pickText(message, frame.lang);
	const marker = selected ? frame.theme.cursor(model.glow) : "dim";
	const base = selected ? { bg: "selectedBg" as const } : {};
	const arrow = (line: string): readonly Span[] => spans(line, [{ col: width - 1, len: 1, fg: marker }], base);
	if (row.kind === "group") {
		const title = t(row.title);
		return spans(fit(`  ${title}`, width), [{ col: 2, len: visibleWidth(title), fg: "muted", bold: true }], base);
	}
	if (row.kind === "legacy") {
		const tail = fit(`${t(msgPanel.migrate)} ›`, 14, "right");
		return arrow(fit(fit(`  ${t(msgPanel.legacyRow)}`, width - 14) + tail, width));
	}
	if (row.kind === "about") {
		const tail = `cael ${model.data.caelVersion} ›`;
		// The arrow goes in the last column, where every other row's is and where the cursor marker looks for it.
		return arrow(fit(fit(`  ${t(msgPanel.about)}`, width - visibleWidth(tail)) + tail, width));
	}
	const { entry } = row;
	const silent = entry.status === "silent";
	const notInstalled = silent && entry.kind === "plugin" && entry.installed === "no";
	const glyph = entry.status === "error" ? "✖" : silent ? "◌" : entry.enabled ? "●" : "○";
	const state = notInstalled
		? t(msgPanel.notInstalled)
		: silent
			? t(msgPanel.notLoaded)
			: entry.status === "error"
				? t(msgPanel.error)
				: entry.enabled
					? t(msgPanel.on)
					: t(msgPanel.off);
	const stateFg = entry.status === "error" ? "error" : silent ? "warning" : entry.enabled ? "text" : "dim";
	const modified = entry.resolved?.modified.length ?? 0;
	const mod = modified > 0 && !silent ? t(msgPanel.modified(modified)) : "";
	const ident = entry.kind === "plugin" ? versionLabel(entry.version) : entry.id;
	const marks: Mark[] = [
		{
			col: 2,
			len: 1,
			fg: entry.status === "error" ? "error" : silent ? "warning" : entry.enabled ? "success" : "dim",
		},
	];
	let line: string;
	if (compact(frame)) {
		// The compact row keeps the state and drops the id column, which the description area repeats.
		const tail = ` ${state}${mod === "" ? "" : ` ${mod}`} ›`;
		const room = Math.max(0, width - 4 - visibleWidth(tail));
		line = fit(`  ${glyph} ${fit(t(entry.title), room)}${tail}`, width);
		marks.push({ col: 4 + room + 1, len: visibleWidth(state), fg: stateFg });
	} else {
		const room = width - 4 - 18 - 18 - 14 - 2;
		// Marks measure the fitted columns, so a state longer than its cell can never bleed into the next one.
		const shownIdent = fit(ident, 18);
		const shownState = fit(state, 14);
		const shownMod = fit(mod, room, "right");
		line = fit(`  ${glyph} ${fit(t(entry.title), 18)}${shownIdent}${shownState}${shownMod} ›`, width);
		marks.push(
			{ col: 22, len: visibleWidth(shownIdent.trim()), fg: "muted" },
			{ col: 40, len: visibleWidth(shownState.trim()), fg: stateFg },
			{ col: 54 + room - visibleWidth(mod), len: visibleWidth(mod), fg: "muted" },
		);
	}
	marks.push({ col: width - 1, len: 1, fg: marker });
	return spans(line, marks, base);
}

const identLine = (entry: Entry): string =>
	entry.kind === "plugin" && entry.version !== undefined
		? `${versionLabel(entry.version)} ${entry.source ?? ""}`.trim()
		: entry.id;

/** A version as the rows show it: `v0.8.0` whether the descriptor says `0.8.0` or `v0.8.0`. */
export const versionLabel = (version: string | undefined): string =>
	version === undefined ? "" : version.startsWith("v") ? version : `v${version}`;

/** The description area of the row under the cursor: what it is, and what is wrong with it when something is. */
export function describe(model: Model, frame: Frame): readonly Localized[] {
	const row = cursorRow(model);
	if (row === undefined || row.kind === "group") return [];
	const t = (message: Localized): string => pickText(message, frame.lang);
	if (row.kind === "legacy") {
		return [msgPanel.legacyRow, msgPanel.legacySummary(t(model.scope === "user" ? msgPanel.user : msgPanel.project))];
	}
	if (row.kind === "about") return [msgPanel.aboutSummary(model.data.caelVersion)];
	const { entry } = row;
	if (entry.status === "silent") {
		return entry.kind === "plugin" && entry.installed === "no"
			? [msgPanel.notInstalledSummary(entry.source ?? "")]
			: [msgPanel.silent(t(entry.title)), msgPanel.silentReasons];
	}
	if (entry.status === "error" && entry.error !== undefined)
		return [entry.error, entry.summary ?? msgPanel.silent(t(entry.title))];
	const lines: Localized[] = [];
	const summary = entry.summary ?? entry.table?.summary;
	if (summary !== undefined) lines.push(summary);
	const modified = entry.resolved?.modified.length ?? 0;
	if (!entry.confirmed) lines.push(msgPanel.unconfirmedSummary);
	else if (compact(frame)) {
		lines.push(
			msgPanel.compactRow(
				identLine(entry),
				t(entry.enabled ? msgPanel.on : msgPanel.off),
				modified > 0 ? t(msgPanel.modified(modified)) : "",
			),
		);
	}
	return lines;
}
