import { type Localized, pickText, type SettingDef } from "../../core/index.ts";
import { type Binding, cursorOf, type Result, registerPage } from "../keys.ts";
import { msgPanel } from "../messages.ts";
import { type Entry, type Model, pageEntry } from "../model.ts";
import { fallTo, fallToText, inScopeFile, resetTasks, scopeLabel } from "./edits.ts";
import { openEdit } from "./modes.ts";
import { PLUGIN_IDS, pluginAction, pluginActions, pluginLocked } from "./plugins.ts";
import { describe, legendText, settingsView } from "./settings-view.ts";
import { displayValue, lineCount } from "./values.ts";

/** The rows of a settings page: one per setting, then the action row when the entry has actions, then the reset. */
export type SettingsRow =
	| { readonly kind: "setting"; readonly key: string; readonly def: SettingDef }
	| { readonly kind: "actions" }
	| { readonly kind: "reset" };

const matchesRow = (def: SettingDef, search: string): boolean => {
	const query = search.toLowerCase();
	return (
		query === "" ||
		def.key.toLowerCase().includes(query) ||
		pickText(def.label, "en").toLowerCase().includes(query) ||
		pickText(def.label, "zh").includes(query)
	);
};

/** The actions an entry exposes on its page: what its descriptor declares (a plugin's operations join in Task 5). */
export const actionsOf = (entry: Entry | undefined): readonly { readonly id: string; readonly label: Localized }[] => [
	...(entry?.actions ?? []),
	...pluginActions(entry),
];

/** Why a plugin's three operations are unavailable on its page, when they are. */
export const actionLock = (entry: Entry): Localized | undefined => pluginLocked(entry);

export function settingsRows(model: Model, entry: Entry | undefined): readonly SettingsRow[] {
	if (entry?.table === undefined) return [];
	const rows: SettingsRow[] = entry.table.settings
		.filter((def) => matchesRow(def, model.search))
		.map((def) => ({ kind: "setting" as const, key: def.key, def }));
	// A search narrows to settings; the action row waits until the list is whole again.
	if (model.search === "" && actionsOf(entry).length > 0) rows.push({ kind: "actions" });
	rows.push({ kind: "reset" });
	return rows;
}

const actionKey = (id: string): string => `actions:${id}`;

/** Which of the action row's actions is chosen; left and right move it (decision 17). */
export const actionAt = (model: Model, entry: Entry): number => model.cursors[actionKey(entry.id)] ?? 0;

const stepAction = (model: Model, entry: Entry, delta: number): Model => {
	const count = actionsOf(entry).length;
	if (count === 0) return model;
	const at = (actionAt(model, entry) + delta + count) % count;
	return { ...model, cursors: { ...model.cursors, [actionKey(entry.id)]: at } };
};

export const rowAt = (model: Model): SettingsRow | undefined => {
	const entry = pageEntry(model);
	return entry === undefined ? undefined : settingsRows(model, entry)[cursorOf(model)];
};

const is =
	(...kinds: readonly SettingsRow["kind"][]) =>
	(model: Model): boolean => {
		const kind = rowAt(model)?.kind;
		return kind !== undefined && kinds.includes(kind);
	};

function runAction(model: Model): Result {
	const entry = pageEntry(model);
	if (entry === undefined) return { model, tasks: [] };
	const action = actionsOf(entry)[actionAt(model, entry)];
	if (action === undefined) return { model, tasks: [] };
	const label = pickText(action.label, model.lang);
	const title = pickText(entry.title, model.lang);
	// A plugin's own operations are the panel's to run; a component's actions are sent over the bus.
	if ((PLUGIN_IDS as readonly string[]).includes(action.id)) return pluginAction(model, entry, action.id);
	return {
		model,
		tasks: [
			async (port) => {
				port.hint("busy", msgPanel.running(label));
				const done = await port.action(entry.id, action.id, {});
				// An entry that never answers is a failure; one that answers without a status simply did it.
				const hint =
					done === undefined
						? { kind: "fail" as const, text: msgPanel.noAnswer(title) }
						: done.status === undefined
							? { kind: "ok" as const, text: msgPanel.ran(label) }
							: { kind: "ok" as const, text: done.status };
				port.patch((m) => ({ ...m, hint }));
			},
		],
	};
}

/** Ctrl+R on a setting: the confirmation names the value the setting falls back to before anything is cleared (B7). */
export function confirmResetOne(model: Model, entry: Entry, def: SettingDef): Model {
	const label = pickText(def.label, model.lang);
	const fallback = fallTo(model, entry, def);
	const lines = [
		msgPanel.confirmResetOne(label, scopeLabel(model), displayValue(def, fallback.value, model.lang)),
		fallToText(model, fallback.origin),
	];
	return { ...model, mode: { kind: "confirm", lines, yes: resetTasks(model, entry, [def.key], label) } };
}

/** Enter on the reset row: every key of the entry in the current scope, after a confirmation that names a text that is lost. */
export function confirmResetAll(model: Model, entry: Entry): Model {
	const title = pickText(entry.title, model.lang);
	const lines = [msgPanel.confirmResetAll(title, scopeLabel(model))];
	for (const def of entry.table?.settings ?? []) {
		if (def.type !== "text") continue;
		const count = lineCount(inScopeFile(model, model.scope, entry, def));
		if (count > 0) lines.push(msgPanel.textLoss(pickText(def.label, model.lang), count));
	}
	const keys = (entry.table?.settings ?? []).map((def) => def.key);
	return { ...model, mode: { kind: "confirm", lines, yes: resetTasks(model, entry, keys, title) } };
}

const onUsableActions = (model: Model): boolean => {
	const entry = pageEntry(model);
	return is("actions")(model) && entry !== undefined && actionLock(entry) === undefined;
};

export const SETTINGS: readonly Binding[] = [
	{ key: "left", label: msgPanel.choose, when: onUsableActions, run: (model) => step(model, -1) },
	{ key: "right", label: msgPanel.choose, when: onUsableActions, run: (model) => step(model, 1) },
	{ key: "enter", label: msgPanel.run, when: onUsableActions, run: runAction },
	{
		key: "enter",
		label: msgPanel.edit,
		when: is("setting"),
		run: (model) => {
			const entry = pageEntry(model);
			const row = rowAt(model);
			return entry !== undefined && row?.kind === "setting" ? openEdit(model, entry, row.def) : { model, tasks: [] };
		},
	},
	{
		key: "enter",
		label: msgPanel.resetAll,
		when: is("reset"),
		run: (model) => {
			const entry = pageEntry(model);
			return entry === undefined ? { model, tasks: [] } : { model: confirmResetAll(model, entry), tasks: [] };
		},
	},
	{
		key: "ctrl+r",
		label: msgPanel.resetHere,
		when: is("setting"),
		run: (model) => {
			const entry = pageEntry(model);
			const row = rowAt(model);
			if (entry === undefined || row?.kind !== "setting") return { model, tasks: [] };
			return { model: confirmResetOne(model, entry, row.def), tasks: [] };
		},
	},
];

const step = (model: Model, delta: number): Result => {
	const entry = pageEntry(model);
	return entry === undefined ? { model, tasks: [] } : { model: stepAction(model, entry, delta), tasks: [] };
};

registerPage("settings", {
	bindings: SETTINGS,
	rows: (model) => settingsRows(model, pageEntry(model)).length,
	lines: (model) => settingsRows(model, pageEntry(model)).length,
	view: settingsView,
	describe,
	legend: legendText,
	locate: (model, key) => {
		const entry = pageEntry(model);
		if (entry === undefined) return -1;
		return settingsRows({ ...model, search: "" }, entry).findIndex(
			(row) => row.kind === "setting" && row.key === key,
		);
	},
});
