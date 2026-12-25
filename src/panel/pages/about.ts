import {
	LANGUAGE_DEF,
	type Localized,
	localized,
	PROTOCOL_VERSION,
	pickText,
	resolveTable,
	scopeLayers,
} from "../../core/index.ts";
import { CATALOG, STATUS_BAR_SOURCE } from "../catalog.ts";
import { type Binding, cursorOf, type Result, registerPage, withCursor } from "../keys.ts";
import { MANIFEST } from "../manifest.ts";
import { msgPanel } from "../messages.ts";
import type { Entry, Model, Port, Task } from "../model.ts";
import { PANEL_TABLE } from "../settings.ts";
import { type Frame, type Span, spans } from "../ui/paint.ts";
import { fit, flow, inset } from "../ui/text.ts";
import { windowStart } from "./home.ts";

const CAEL_SOURCE = "git:github.com/ShioMisaka/pi-cael";

/** The panel's own table as an entry: the about page edits it like any other page edits its entry's. */
export function panelEntry(model: Model): Entry {
	const table = PANEL_TABLE;
	const { layers, issues } = scopeLayers(table, model.data.files);
	return {
		id: table.id,
		kind: "component",
		title: table.title,
		summary: table.summary,
		status: "ok",
		issues,
		table,
		resolved: resolveTable(table, layers),
		enabled: true,
		loaded: {},
		inUse: {},
		confirmed: true,
		installed: "no",
	};
}

export type AboutRow =
	| {
			readonly kind: "fact";
			readonly id: string;
			readonly label: Localized;
			readonly value: string;
			readonly language?: true;
	  }
	| { readonly kind: "text"; readonly id: string; readonly text: Localized };

/** The about page's facts (B13, B20); the two commands are shown, never run. */
export function aboutRows(model: Model): readonly AboutRow[] {
	const untrusted = pickText(msgPanel.untrustedShort, model.lang);
	const project = model.data.trusted ? model.data.paths.project : `${model.data.paths.project} (${untrusted})`;
	return [
		{ kind: "fact", id: "cael", label: msgPanel.caelVersion, value: model.data.caelVersion },
		{ kind: "fact", id: "pi", label: msgPanel.piVersion, value: model.data.piVersion },
		{ kind: "fact", id: "protocol", label: msgPanel.protocolVersion, value: String(PROTOCOL_VERSION) },
		{ kind: "fact", id: "user", label: msgPanel.userFile, value: model.data.paths.user },
		{ kind: "fact", id: "project", label: msgPanel.projectFile, value: project },
		{
			kind: "fact",
			id: "trust",
			label: msgPanel.trust,
			value: pickText(model.data.trusted ? msgPanel.trustedYes : msgPanel.trustedNo, model.lang),
		},
		{ kind: "fact", id: "language", label: LANGUAGE_DEF.label, value: model.lang, language: true },
		{ kind: "text", id: "gap", text: localized("", "") },
		{
			kind: "text",
			id: "update",
			text: localized(`Update Cael:  pi update ${CAEL_SOURCE}`, `更新 Cael：pi update ${CAEL_SOURCE}`),
		},
		{
			kind: "text",
			id: "remove",
			text: localized(`Remove Cael:  pi remove ${CAEL_SOURCE}`, `卸载 Cael：pi remove ${CAEL_SOURCE}`),
		},
	];
}

const rowAt = (model: Model): AboutRow | undefined => aboutRows(model)[cursorOf(model)];

/** The facts and the two commands in a window of `rows` lines that keeps the cursor's row in sight; no blank line is added past the last row. */
export function aboutView(model: Model, frame: Frame, rows: number): readonly (readonly Span[])[] {
	const cursor = cursorOf(model);
	const list = aboutRows(model);
	const start = windowStart(cursor, list.length, rows);
	return list.slice(start, start + rows).map((row, at): readonly Span[] => {
		// The commands start where the facts do; in the window's borders a line at the wall stands out.
		if (row.kind === "text") return [{ text: fit(`  ${pickText(row.text, frame.lang)}`, frame.width), fg: "muted" }];
		const value = fit(row.value, Math.max(0, frame.width - 24));
		const line = fit(`  ${fit(pickText(row.label, frame.lang), 22)}${value}`, frame.width);
		return spans(line, [{ col: 24, len: value.trimEnd().length, fg: row.language ? frame.accent : undefined }], {
			bg: start + at === cursor ? "selectedBg" : undefined,
		});
	});
}

export function describe(model: Model): readonly Localized[] {
	const row = rowAt(model);
	if (row?.kind !== "fact") return [msgPanel.commandsHint];
	return [row.language === true ? msgPanel.languageHint : msgPanel.factHint];
}

/** Enter on the language row: the two languages are chosen, and the page speaks the new one at once (B14). */
function openLanguage(model: Model): Result {
	const cursor = (LANGUAGE_DEF.options as readonly string[]).indexOf(model.lang);
	return {
		model: { ...model, mode: { kind: "choose", key: LANGUAGE_DEF.key, cursor: Math.max(0, cursor) } },
		tasks: [],
	};
}

export const ABOUT: readonly Binding[] = [
	{
		key: "enter",
		also: ["l"],
		label: msgPanel.language,
		when: (model) => rowAt(model)?.id === "language",
		run: openLanguage,
	},
];

registerPage("about", {
	bindings: ABOUT,
	rows: (model) => aboutRows(model).filter((row) => row.kind === "fact").length,
	lines: (model) => aboutRows(model).length,
	view: aboutView,
	describe,
});

/** The one-time welcome: what was installed, what each component does, and how to switch one off (B18). */
export function welcomeRows(model: Model): readonly Localized[] {
	const status = CATALOG[0];
	return [
		localized(`Cael ${model.data.caelVersion} is installed.`, `已安装 Cael ${model.data.caelVersion}。`),
		localized("", ""),
		msgPanel.welcomeComponents,
		...MANIFEST.map((item) =>
			localized(
				`● ${item.title.en ?? ""} — ${item.summary.en ?? ""}`,
				`● ${item.title.zh ?? ""}——${item.summary.zh ?? ""}`,
			),
		),
		localized(
			`● ${status?.title.en ?? ""} — ${status ? `pi install ${STATUS_BAR_SOURCE}` : ""}`,
			`● ${status?.title.zh ?? ""}——${status ? `pi install ${STATUS_BAR_SOURCE}` : ""}`,
		),
		localized("", ""),
		msgPanel.welcomeHow,
	];
}

/**
 * The welcome's lines in the frame's language, each wrapped to what a row of the list has: the window is
 * as tall as they are, so nothing is cut. A blank row stays one blank line.
 */
function welcomeLines(model: Model, frame: Frame): readonly string[] {
	return welcomeRows(model).flatMap((row) => {
		const line = pickText(row, frame.lang);
		// The two columns every row starts with are not the text's to use.
		return line === "" ? [""] : flow(line, frame.width - 2);
	});
}

/** The welcome's lines, as many as the window has room for; no blank line is added past the last one. */
export function welcomeView(model: Model, frame: Frame, rows: number): readonly (readonly Span[])[] {
	return welcomeLines(model, frame)
		.slice(0, rows)
		.map((line) => [{ text: inset(line, frame.width) }]);
}

/** Any key leaves the welcome for the page it covers and marks it as seen, once (B18). */
function leave(model: Model): Result {
	const page = model.back[0] ?? { kind: "home" };
	const values = panelEntry(model).resolved?.values as { welcomeShown?: boolean } | undefined;
	const tasks: Task[] =
		values?.welcomeShown === true
			? []
			: [
					async (port: Port) => {
						await port.set("user", "panel", { welcomeShown: true });
					},
				];
	const left = withCursor({ ...model, page, back: [], search: "" }, 0);
	return { model: left, tasks };
}

export const WELCOME: readonly Binding[] = [{ key: "any", label: msgPanel.anyKey, when: () => true, run: leave }];

registerPage("welcome", {
	bindings: WELCOME,
	rows: () => 0,
	lines: (model, frame) => welcomeLines(model, frame).length,
	view: welcomeView,
	describe: () => [msgPanel.welcomeOnce],
});
