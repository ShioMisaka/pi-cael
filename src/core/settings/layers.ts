import { msgSettings, showValue } from "../i18n/index.ts";
import type { FileState, JsonObject } from "../store/json-file.ts";
import type { SettingTable } from "./defs.ts";
import { CAEL_ROOT, LEGACY_ROOT } from "./paths.ts";
import type { Issue } from "./resolve.ts";

/** Which settings file a value came from: the user's own, or the project's (only when the project is trusted). */
export type Scope = "user" | "project";

/** Where the user's and the project's settings files live. */
export interface SettingsPaths {
	readonly user: string;
	readonly project: string;
}

/** The two settings files with their paths; an untrusted project's file is handed over as `untrusted` (C5). */
export interface ScopeFiles {
	readonly paths: SettingsPaths;
	readonly user: FileState;
	readonly project: FileState | { readonly status: "untrusted" };
}

/** One namespace (`cael.<id>` or `piPrism.<id>`) of one scope, ready for the resolver's walk. */
export interface SettingLayer {
	readonly scope: Scope;
	readonly legacy: boolean;
	readonly root: JsonObject;
}

const isBranch = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Builds the walk order — new keys in Project, then User, then the legacy roots — and reports what it had
 * to skip: an unparsable file once per scope, a root or namespace that is not an object once per layer.
 */
export function scopeLayers(
	table: SettingTable,
	files: ScopeFiles,
): {
	readonly layers: readonly SettingLayer[];
	readonly issues: readonly Issue[];
} {
	const issues: Issue[] = [];
	const scopes: Array<{ scope: Scope; root: JsonObject }> = [];
	for (const scope of ["project", "user"] as const) {
		const file = scope === "project" ? files.project : files.user;
		// The settings of an untrusted project are neither read nor reported (C5), and a missing file simply adds no layer.
		if (file.status === "untrusted" || file.status === "missing") continue;
		// One broken file is one issue per scope, however many namespaces would have read it.
		if (file.status === "invalid") {
			issues.push({
				key: "",
				scope,
				legacy: false,
				message: msgSettings.unparsableFile(files.paths[scope], file.error),
			});
			continue;
		}
		scopes.push({ scope, root: file.root });
	}
	const layers: SettingLayer[] = [];
	for (const legacy of [false, true] as const) {
		const name = legacy ? LEGACY_ROOT : CAEL_ROOT;
		for (const { scope, root } of scopes) {
			const space = root[name];
			if (space === undefined) continue;
			if (!isBranch(space)) {
				issues.push({ key: "", scope, legacy, message: msgSettings.expectedObject(name, showValue(space)) });
				continue;
			}
			const namespace = space[table.id];
			if (namespace === undefined) continue;
			if (!isBranch(namespace)) {
				issues.push({
					key: "",
					scope,
					legacy,
					message: msgSettings.expectedObject(`${name}.${table.id}`, showValue(namespace)),
				});
				continue;
			}
			layers.push({ scope, legacy, root: namespace });
		}
	}
	return { layers, issues };
}

/** pi hands extensions its merged settings; the table's two namespaces become one User layer each, new first. */
export function mergedLayers(table: SettingTable, settings: JsonObject): readonly SettingLayer[] {
	const layers: SettingLayer[] = [];
	for (const legacy of [false, true] as const) {
		const space = settings[legacy ? LEGACY_ROOT : CAEL_ROOT];
		if (!isBranch(space)) continue;
		const namespace = space[table.id];
		if (!isBranch(namespace)) continue;
		layers.push({ scope: "user", legacy, root: namespace });
	}
	return layers;
}
