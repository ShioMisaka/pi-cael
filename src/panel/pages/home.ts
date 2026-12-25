import { fullKey, type Lang, type Localized, pickText } from "../../core/index.ts";
import { type Binding, cursorOf, enter, type Result, registerPage } from "../keys.ts";
import { msgPanel } from "../messages.ts";
import { confirmMigrate } from "../migrate.ts";
import { type Entry, entryOf, legacyInEffect, type Model, type Page, type Task } from "../model.ts";
import { confirmInstall, installable } from "./plugins.ts";

/** One line of the home list: a group heading, an entry, the legacy notice while values are in effect, and About. */
export type HomeRow =
	| { readonly kind: "group"; readonly id: string; readonly title: Localized }
	| { readonly kind: "entry"; readonly id: string; readonly entry: Entry }
	| { readonly kind: "legacy"; readonly id: "legacy" }
	| { readonly kind: "about"; readonly id: "about" };

const pick = (text: Localized | undefined, lang: Lang): string => (text === undefined ? "" : pickText(text, lang));

/** Case-insensitive partial match on the title in either language, the id, and any setting's label in either language (B2). */
export function matchesSearch(entry: Entry, search: string): boolean {
	const query = search.toLowerCase();
	if (query === "") return true;
	const haystack = [entry.id, pick(entry.title, "en"), pick(entry.title, "zh")];
	for (const def of entry.table?.settings ?? []) haystack.push(pick(def.label, "en"), pick(def.label, "zh"));
	return haystack.some((text) => text.toLowerCase().includes(query));
}

const words = (search: string, candidates: readonly Localized[]): boolean =>
	search === "" ||
	candidates.some(
		(text) => pick(text, "en").toLowerCase().includes(search.toLowerCase()) || pick(text, "zh").includes(search),
	);

export const selectable = (row: HomeRow): boolean => row.kind !== "group";

/** The rows in reading order; a search keeps only what matches and drops a group left empty. */
export function homeRows(model: Model): readonly HomeRow[] {
	const search = model.search;
	const rows: HomeRow[] = [];
	if (legacyInEffect(model.data) > 0 && words(search, [msgPanel.legacyRow, msgPanel.migrate])) {
		rows.push({ kind: "legacy", id: "legacy" });
	}
	const components = model.data.entries.filter((entry) => entry.kind === "component" && matchesSearch(entry, search));
	const plugins = model.data.entries.filter((entry) => entry.kind === "plugin" && matchesSearch(entry, search));
	if (components.length > 0) {
		rows.push({ kind: "group", id: "components", title: msgPanel.components });
		for (const entry of components) rows.push({ kind: "entry", id: entry.id, entry });
	}
	if (plugins.length > 0) {
		rows.push({ kind: "group", id: "plugins", title: msgPanel.plugins });
		for (const entry of plugins) rows.push({ kind: "entry", id: entry.id, entry });
	}
	if (words(search, [msgPanel.about])) rows.push({ kind: "about", id: "about" });
	return rows;
}

export const cursorRow = (model: Model): HomeRow | undefined => homeRows(model).filter(selectable)[cursorOf(model)];

/** The first row of a window of `body` rows that keeps row `index` in sight, centred where there is room. */
export function windowStart(index: number, count: number, body: number): number {
	if (count <= body) return 0;
	return Math.max(0, Math.min(index - Math.floor(body / 2), count - body));
}

const togglable = (row: HomeRow | undefined): boolean => row?.kind === "entry" && row.entry.table !== undefined;

const canOpen = (row: HomeRow | undefined): boolean =>
	row?.kind === "about" || (row?.kind === "entry" && row.entry.table !== undefined);

function openRow(model: Model): Result {
	const row = cursorRow(model);
	if (row?.kind === "about") return { model: enter(model, { kind: "about" }), tasks: [] };
	if (row?.kind !== "entry" || row.entry.table === undefined) return { model, tasks: [] };
	// A search that matched one setting sends the cursor straight to it (B2).
	const query = model.search.toLowerCase();
	const focus = row.entry.table.settings.find((def) =>
		[def.key, pick(def.label, "en"), pick(def.label, "zh")].some((text) => text.toLowerCase().includes(query)),
	)?.key;
	const page: Page =
		focus === undefined ? { kind: "settings", id: row.entry.id } : { kind: "settings", id: row.entry.id, focus };
	return { model: enter(model, page), tasks: [] };
}

/** Space on a component or plugin: write `enabled` in the current scope, let the entry apply it, and report what happened. */
export function toggleTasks(model: Model, id: string): readonly Task[] {
	const entry = entryOf(model, id);
	if (entry?.table === undefined) return [];
	const key = fullKey(id, "enabled");
	const next = !entry.enabled;
	const scopeName = pickText(model.scope === "user" ? msgPanel.user : msgPanel.project, model.lang);
	return [
		async (port) => {
			const title = pickText(entry.title, model.lang);
			const state = pickText(next ? msgPanel.on : msgPanel.off, model.lang);
			port.hint("busy", msgPanel.toggling(title, state));
			const result = await port.set(model.scope, id, { enabled: next });
			if (!result.ok) {
				port.hint("fail", msgPanel.writeFailed(result.path, String(result.reason)));
				return;
			}
			port.patch((m) => ({ ...m, written: new Set([...m.written, key]), pending: new Set([...m.pending, key]) }));
			await port.refresh();
			// The write landed, but a higher-priority file may still decide the effective value (B6). A notice the
			// refresh raised meanwhile — an outside change — is rarer news and keeps the line.
			port.patch((m) => ({
				...m,
				hint:
					m.hint?.kind === "info"
						? m.hint
						: entryOf(m, id)?.enabled === next
							? { kind: "ok", text: msgPanel.toggled(title, state) }
							: { kind: "fail", text: msgPanel.stillOverridden(title, scopeName) },
			}));
		},
	];
}

export const HOME: readonly Binding[] = [
	// `l` is the way in; on a row with no page behind it, it does what Enter does.
	{ key: "l", label: msgPanel.open, when: (model) => canOpen(cursorRow(model)), run: openRow },
	{
		key: "enter",
		label: msgPanel.toggle,
		also: ["space"],
		when: (model) => togglable(cursorRow(model)),
		run: (model) => {
			const row = cursorRow(model);
			return row?.kind === "entry" ? { model, tasks: toggleTasks(model, row.entry.id) } : { model, tasks: [] };
		},
	},
	{
		key: "enter",
		also: ["l"],
		label: msgPanel.install,
		when: (model) => {
			const row = cursorRow(model);
			return row?.kind === "entry" && installable(row.entry);
		},
		run: (model) => {
			const row = cursorRow(model);
			return row?.kind === "entry" ? { model: confirmInstall(model, row.entry), tasks: [] } : { model, tasks: [] };
		},
	},
	{
		key: "enter",
		also: ["l"],
		label: msgPanel.migrate,
		when: (model) => cursorRow(model)?.kind === "legacy",
		run: (model) => ({ model: confirmMigrate(model), tasks: [] }),
	},
];

import { describe, homeView } from "./home-view.ts";

registerPage("home", {
	bindings: HOME,
	rows: (model) => homeRows(model).filter(selectable).length,
	lines: (model) => homeRows(model).length,
	view: homeView,
	describe,
});
