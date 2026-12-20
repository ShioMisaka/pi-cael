import { fullKey, legacyPatch, type SettingTable, type SettingValue, type WriteResult } from "../core/index.ts";
import { msgPanel } from "./messages.ts";
import type { Data, Model, Scope, Task } from "./model.ts";
import { scopeLabel } from "./pages/edits.ts";

/** Every table the panel knows, once each: a component's and a plugin's, as they answered. */
export function migrateTables(data: Data): readonly SettingTable[] {
	const tables = new Map<string, SettingTable>();
	for (const entry of data.entries) {
		if (entry.table !== undefined && !tables.has(entry.id)) tables.set(entry.id, entry.table);
	}
	return [...tables.values()];
}

interface Patch {
	readonly table: SettingTable;
	readonly patch: Readonly<Record<string, SettingValue>>;
}

/** What one file still needs: per table, its legacy values whose new key that file does not set yet. */
export function migrationPatches(data: Data, scope: Scope): readonly Patch[] {
	const file = scope === "user" ? data.files.user : data.files.project;
	// An untrusted project's file is nobody's to read or write (C5).
	if (file.status === "untrusted") return [];
	return migrateTables(data).flatMap((table) => {
		const patch = legacyPatch(table, file);
		return patch === undefined ? [] : [{ table, patch }];
	});
}

export const migrationCount = (patches: readonly Patch[]): number =>
	patches.reduce((count, { patch }) => count + Object.keys(patch).length, 0);

/** Copies the legacy values of the current scope to their new keys through the store, then lets every entry apply them. */
export function migrateTasks(model: Model): readonly Task[] {
	const patches = migrationPatches(model.data, model.scope);
	const scope = model.scope;
	return [
		async (port) => {
			port.hint("busy", msgPanel.migrating(migrationCount(patches)));
			const keys: string[] = [];
			let failure: WriteResult | undefined;
			for (const { table, patch } of patches) {
				const result = await port.set(scope, table.id, patch);
				if (!result.ok) {
					failure = result;
					break;
				}
				for (const name of Object.keys(patch)) keys.push(fullKey(table.id, name));
			}
			if (failure !== undefined && !failure.ok) {
				port.hint("fail", msgPanel.writeFailed(failure.path, String(failure.reason)));
				return;
			}
			port.patch((m) => ({
				...m,
				written: new Set([...m.written, ...keys]),
				pending: new Set([...m.pending, ...keys]),
			}));
			await port.refresh();
			port.patch((m) => ({
				...m,
				hint: m.hint?.kind === "info" ? m.hint : { kind: "ok", text: msgPanel.migrated(keys.length) },
			}));
		},
	];
}

/** Enter on the legacy row: the count, the file, and that the old keys stay, before anything is written. */
export function confirmMigrate(model: Model): Model {
	const count = migrationCount(migrationPatches(model.data, model.scope));
	return {
		...model,
		mode: {
			kind: "confirm",
			lines: [msgPanel.confirmMigrate(count, scopeLabel(model)), msgPanel.legacyStays],
			yes: migrateTasks(model),
		},
	};
}
