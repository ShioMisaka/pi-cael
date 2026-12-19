import type { JsonObject } from "../store/json-file.ts";

/** The root namespace Cael's own settings live under: `cael.<table>.<key>`. */
export const CAEL_ROOT = "cael";

/** The root the pre-Cael settings live under; a new key always wins over its legacy key. */
export const LEGACY_ROOT = "piPrism";

const isBranch = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Reads a dotted leaf path; `undefined` once the walk passes a missing key or a value that is not an object. */
export function getLeaf(root: unknown, path: string): unknown {
	let current: unknown = root;
	for (const part of path.split(".")) {
		if (!isBranch(current)) return undefined;
		current = current[part];
	}
	return current;
}

/** Writes a leaf into a new root: every object along the path is cloned, existing keys keep their place, new ones are appended. */
export function setLeaf(root: JsonObject, path: string, value: unknown): JsonObject {
	const parts = path.split(".");
	const clone: Record<string, unknown> = { ...root };
	let current = clone;
	for (const part of parts.slice(0, -1)) {
		const existing = current[part];
		const branch = { ...(isBranch(existing) ? existing : {}) };
		current[part] = branch;
		current = branch;
	}
	current[parts.at(-1)!] = value;
	return clone;
}

/** Removes a leaf from a new root and reports whether it existed; intermediates left empty are pruned, the root itself never is. */
export function deleteLeaf(
	root: JsonObject,
	path: string,
): {
	readonly root: JsonObject;
	readonly removed: boolean;
} {
	const parts = path.split(".");
	const clone: Record<string, unknown> = { ...root };
	const chain: Array<{ parent: Record<string, unknown>; key: string; node: Record<string, unknown> }> = [];
	let current = clone;
	for (let i = 0; i < parts.length - 1; i++) {
		const key = parts[i]!;
		const existing = current[key];
		if (!isBranch(existing)) return { root: clone, removed: false };
		const branch = { ...existing };
		current[key] = branch;
		chain.push({ parent: current, key, node: branch });
		current = branch;
	}
	const leaf = parts.at(-1)!;
	if (!(leaf in current)) return { root: clone, removed: false };
	delete current[leaf];
	// Ancestor by ancestor: the first one still holding keys stops the pruning, and the root is never pruned.
	for (let i = chain.length - 1; i >= 0; i--) {
		const step = chain[i]!;
		if (Object.keys(step.node).length > 0) break;
		delete step.parent[step.key];
	}
	return { root: clone, removed: true };
}

/** The full settings path of one leaf: `cael.<tableId>.<key>`. */
export function fullKey(tableId: string, key: string): string {
	return `${CAEL_ROOT}.${tableId}.${key}`;
}
