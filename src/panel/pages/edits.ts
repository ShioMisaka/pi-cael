import {
	deleteLeaf,
	fullKey,
	getLeaf,
	type Localized,
	pickText,
	resolveTable,
	type Scope,
	type SettingDef,
	type SettingTable,
	type SettingValue,
	scopeLayers,
	type WriteResult,
} from "../../core/index.ts";
import { msgPanel } from "../messages.ts";
import { type Entry, invalidPath, type Model, type Port, type Task } from "../model.ts";
import { displayValue } from "./values.ts";

const scopeName = (model: Model): string =>
	pickText(model.scope === "user" ? msgPanel.userScope : msgPanel.projectScope, model.lang);

const readOnlyHint = (model: Model): Localized => {
	const invalid = invalidPath(model.data, "user") ?? invalidPath(model.data, "project");
	return invalid === undefined ? msgPanel.changedApplied : msgPanel.readOnly(invalid);
};

/**
 * The one flow of every write: busy hint, the write, the keys remembered as ours, a refresh, and the
 * result — unless the refresh raised an outside change, which keeps the line (B9, B17).
 */
async function perform(
	port: Port,
	keys: readonly string[],
	write: () => Promise<WriteResult>,
	label: string,
	success: Localized | ((current: Model) => Localized),
	onWritten?: (current: Model) => Model,
): Promise<void> {
	port.hint("busy", msgPanel.settingBusy(label));
	const result = await write();
	if (!result.ok) {
		port.hint("fail", msgPanel.writeFailed(result.path, String(result.reason)));
		return;
	}
	if (onWritten !== undefined) port.patch(onWritten);
	port.patch((m) => ({ ...m, written: new Set([...m.written, ...keys]), pending: new Set([...m.pending, ...keys]) }));
	await port.refresh();
	// The success text is picked after the write, in the language the model speaks by then.
	port.patch((m) => ({
		...m,
		hint:
			m.hint?.kind === "info" ? m.hint : { kind: "ok", text: typeof success === "function" ? success(m) : success },
	}));
}

/** Writes one setting in the current scope through the store, then lets the entry apply it. */
export function editTasks(
	model: Model,
	entry: Entry,
	def: SettingDef,
	value: SettingValue,
	onWritten?: (current: Model) => Model,
): readonly Task[] {
	const label = pickText(def.label, model.lang);
	if (model.data.readOnly) return [(port) => port.hint("fail", readOnlyHint(model))];
	// A user-only setting is written to the user's file whatever scope the panel is on (C5).
	const scope = def.userOnly === true ? "user" : model.scope;
	// The leaf's dotted key is the patch's key; the store nests it on write.
	const patch = { [def.key]: value };
	return [
		(port) =>
			perform(
				port,
				[fullKey(entry.id, def.key)],
				() => port.set(scope, entry.id, patch),
				label,
				(m) => msgPanel.saved(pickText(def.label, m.lang), displayValue(def, value, m.lang)),
				onWritten,
			),
	];
}

/** Clears `keys` of the entry in the current scope; absent keys clear nothing and write nothing. */
export function resetTasks(model: Model, entry: Entry, keys: readonly string[], label: string): readonly Task[] {
	if (model.data.readOnly) return [(port) => port.hint("fail", readOnlyHint(model))];
	const title = pickText(entry.title, model.lang);
	const success = keys.length === 1 ? msgPanel.cleared(label) : msgPanel.clearedAll(title, keys.length);
	return [
		(port) =>
			perform(
				port,
				keys.map((key) => fullKey(entry.id, key)),
				() => port.clear(model.scope, entry.id, keys),
				title,
				success,
			),
	];
}

const oneOf = (table: SettingTable, def: SettingDef): SettingTable => ({ ...table, settings: [def], constraints: [] });

/**
 * What a setting falls back to when its leaf is cleared in the current scope: the same resolution the
 * engine performs, over the layers with that one leaf removed (B7).
 */
export function fallTo(
	model: Model,
	entry: Entry,
	def: SettingDef,
): { value: SettingValue; origin: { kind: "default" } | { kind: "set"; scope: Scope; legacy: boolean } } {
	const table = oneOf(
		entry.table ?? { id: entry.id, title: entry.title, summary: entry.title, constraints: [], settings: [def] },
		def,
	);
	const { layers } = scopeLayers(table, model.data.files);
	const stripped = layers.map((layer) =>
		layer.scope === model.scope && !layer.legacy
			? { ...layer, root: deleteLeaf({ ...layer.root }, def.key).root }
			: layer,
	);
	const resolved = resolveTable(table, stripped);
	const value = getLeaf(resolved.values, def.key);
	return {
		value: typeof value === "object" || value === undefined ? def.default : (value as SettingValue),
		origin: resolved.origins[def.key] ?? { kind: "default" },
	};
}

/** Where the fallback value comes from, in a sentence. */
export function fallToText(
	model: Model,
	origin: { kind: "default" } | { kind: "set"; scope: Scope; legacy: boolean },
): Localized {
	if (origin.kind === "default") return msgPanel.defaultValueIs;
	if (origin.legacy) return msgPanel.legacyValue;
	return msgPanel.originFile(
		pickText(origin.scope === "user" ? msgPanel.userScope : msgPanel.projectScope, model.lang),
	);
}

/** The value a leaf holds in one scope's file, undefined when the file is missing, unparsable or holds no such leaf. */
export function inScopeFile(model: Model, scope: Scope, entry: Entry, def: SettingDef): SettingValue | undefined {
	const file = scope === "user" ? model.data.files.user : model.data.files.project;
	if (file.status !== "ok") return undefined;
	const value = getLeaf(file.root, fullKey(entry.id, def.key));
	return typeof value === "boolean" || typeof value === "number" || typeof value === "string" ? value : undefined;
}

/** The current scope as a sentence names it: `user` or `project`. */
export const scopeLabel = scopeName;
