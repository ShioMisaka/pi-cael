import type {
	ActionDoneMessage,
	EntryKind,
	Issue,
	Lang,
	Localized,
	Resolved,
	Scope,
	ScopeFiles,
	SettingsPaths,
	SettingTable,
	SettingValue,
	WriteResult,
} from "../core/index.ts";
import { msgPanel } from "./messages.ts";
import type { OpResult, PiBinary, PluginOp } from "./ops.ts";

export type { Scope };

/** Where the panel is: the home list, one entry's settings, the about page, or the one-time welcome. */
export type Page =
	| { readonly kind: "home" }
	| { readonly kind: "settings"; readonly id: string; readonly focus?: string }
	| { readonly kind: "about" }
	| { readonly kind: "welcome" };

/** A side effect a binding asks for; `update` stays pure by handing these to the adapter instead of running them. */
export type Task = (port: Port) => void | Promise<void>;

/** Everything a task may do to the world; the feature builds the one real implementation. */
export interface Port {
	set(scope: Scope, namespace: string, patch: Readonly<Record<string, SettingValue>>): Promise<WriteResult>;
	clear(scope: Scope, namespace: string, keys: readonly string[]): Promise<WriteResult>;
	action(
		target: string,
		action: string,
		args?: Readonly<Record<string, SettingValue>>,
	): Promise<ActionDoneMessage | undefined>;
	notify(level: "info" | "warning" | "error", text: Localized): void;
	hint(kind: Hint["kind"], text: Localized): void;
	patch(fn: (model: Model) => Model): void;
	/** Collects again and patches the model's data, then settles the hints the changes call for. */
	refresh(): Promise<void>;
	reload(): Promise<void>;
	reloadWhenIdle(): Promise<void>;
	openCard(target: string): void;
	close(): void;
	/** Runs one plugin operation and reports what the child process meant. */
	run(op: PluginOp, source: string): Promise<OpResult>;
	/** Aborts the operation in progress, if any. */
	cancelOp(): void;
}

/** An edit or a confirmation in progress; while one is open only its own keys act. */
export type Mode =
	| { readonly kind: "choose"; readonly key: string; readonly cursor: number }
	| { readonly kind: "int"; readonly key: string; readonly buffer: string; readonly typed: boolean }
	| { readonly kind: "str"; readonly key: string; readonly buffer: string }
	/** The search line takes every letter; the query itself is `search`, filtered as it is typed. */
	| { readonly kind: "search" }
	| { readonly kind: "confirm"; readonly lines: readonly Localized[]; readonly yes: readonly Task[] };

/** The current content of the hint line: an operation's progress or result replaces the key list until the next key. */
export interface Hint {
	readonly kind: "info" | "busy" | "ok" | "fail";
	readonly text: Localized;
}

/** One row of the home page and, with a table, one page of settings. */
export interface Entry {
	readonly id: string;
	readonly kind: EntryKind;
	readonly title: Localized;
	readonly summary?: Localized;
	readonly version?: string;
	readonly source?: string;
	/** `silent`: the manifest or the catalog lists it, but nobody answered the query. */
	readonly status: "ok" | "error" | "silent";
	readonly error?: Localized;
	/** Absent when nobody answered; a value other than the panel's makes the entry read-only. */
	readonly protocol?: number;
	readonly table?: SettingTable;
	/** Resolved by `collect` with the core's engine; the view only reads it. */
	readonly resolved?: Resolved<unknown>;
	readonly issues: readonly Issue[];
	readonly enabled: boolean;
	readonly loaded: Readonly<Record<string, SettingValue>>;
	readonly inUse: Readonly<Record<string, SettingValue>>;
	readonly commands?: readonly { name: string; description: string }[];
	readonly actions?: readonly { id: string; label: Localized }[];
	/** Whether it answered inside the collect window. */
	readonly confirmed: boolean;
	/** A plugin: which scope declares it, or neither; a component is never installed. */
	readonly installed: "user" | "project" | "no";
	/** Set when the plugin was found under one of its older addresses. */
	readonly legacySource?: string;
}

/** Everything the panel knows at one moment; `collect` builds it and the model carries it. */
export interface Data {
	readonly entries: readonly Entry[];
	readonly files: ScopeFiles;
	readonly trusted: boolean;
	readonly paths: SettingsPaths;
	readonly caelVersion: string;
	readonly piVersion: string;
	/** Every package source the two files declare, the user's and the trusted project's. */
	readonly packages: readonly string[];
	/** An agent run is in progress: a reload has to wait for it (B19, B21). */
	readonly busy: boolean;
	/** Either settings file is unparsable: the panel shows what the entries still use and writes nothing (B9). */
	readonly readOnly: boolean;
}

/** The whole state of the panel; `update` returns a new one per key and `view` reads it without changing it. */
export interface Model {
	readonly page: Page;
	readonly back: readonly Page[];
	readonly scope: Scope;
	readonly search: string;
	/** One cursor per page, keyed by `cursorKey`, so going back restores where the user was. */
	readonly cursors: Readonly<Record<string, number>>;
	readonly mode: Mode | undefined;
	readonly hint: Hint | undefined;
	readonly data: Data;
	readonly lang: Lang;
	/** Every full key this panel wrote this session: a later outside change to one is named (B9). */
	readonly written: ReadonlySet<string>;
	/** Written since the last refresh: their echo in `changed` is expected and passes silently. */
	readonly pending: ReadonlySet<string>;
	/** Frame of the cursor transition; the adapter advances it and the view only reads it. */
	readonly glow: 0 | 1 | 2 | 3;
	/** `g` was pressed and the next key decides whether it was `gg`; any other key simply clears it. */
	readonly chord: "g" | undefined;
	/** The most lines the window may take, borders included; the adapter keeps it current and the scroll window is computed from it. */
	readonly height: number;
	/** A plugin operation is running: every key but Esc waits, and Esc cancels it. */
	readonly working: boolean;
	/** How the panel reaches the pi binary, so a confirmation can spell a command before it runs. */
	readonly binary: PiBinary;
}

/** The panel opens on the named entry, or on home with a notice; the first run shows the welcome over the target. */
export function init(data: Data, args: string, lang: Lang, welcomeShown: boolean): Model {
	const id = args.trim();
	const known = data.entries.find((entry) => entry.id === id);
	const page: Page = id !== "" && known !== undefined ? { kind: "settings", id } : { kind: "home" };
	const hint = id !== "" && known === undefined ? { kind: "info" as const, text: msgPanel.unknownId(id) } : undefined;
	return {
		page: welcomeShown ? page : { kind: "welcome" },
		back: welcomeShown ? [] : [page],
		scope: "user",
		search: "",
		cursors: {},
		mode: undefined,
		hint,
		data,
		lang,
		written: new Set(),
		pending: new Set(),
		glow: 3,
		chord: undefined,
		height: 24,
		working: false,
		binary: { command: "pi", args: [] },
	};
}

export const entryOf = (model: Model, id: string): Entry | undefined =>
	model.data.entries.find((entry) => entry.id === id);

/** The entry of the settings page the model is on, if any. */
export const pageEntry = (model: Model): Entry | undefined =>
	model.page.kind === "settings" ? entryOf(model, model.page.id) : undefined;

/** The page's key in the cursor map and wherever a page-scoped value is stored. */
export const cursorKey = (page: Page): string => (page.kind === "settings" ? `settings:${page.id}` : page.kind);

/**
 * How many reload-bound values differ from what their entry was loaded with. The comparison is the
 * entries' own `inUse` against `loaded`, so nothing is accounted in memory (B10).
 */
export function reloadCount(model: Model): number {
	let count = 0;
	for (const entry of model.data.entries) {
		if (entry.table === undefined) continue;
		for (const def of entry.table.settings) {
			if (def.requiresReload !== true) continue;
			const inUse = entry.inUse[def.key];
			// An entry that never started has no baseline; nothing can differ from it.
			if (inUse === undefined) continue;
			if (inUse !== entry.loaded[def.key]) count += 1;
		}
	}
	return count;
}

/** How many effective values come from a legacy key; above zero the home page offers the migration. */
export function legacyInEffect(data: Data): number {
	let count = 0;
	for (const entry of data.entries) {
		if (entry.resolved === undefined) continue;
		for (const origin of Object.values(entry.resolved.origins)) {
			if (origin.kind === "set" && origin.legacy) count += 1;
		}
	}
	return count;
}

/** The path of the settings file of `scope` when it cannot be parsed; the read-only notices name it. */
export function invalidPath(data: Data, scope: Scope): string | undefined {
	const file = scope === "user" ? data.files.user : data.files.project;
	return file.status === "invalid" ? data.paths[scope] : undefined;
}

/** Lines the frame keeps around the page body: two borders, two blank lines, the rule, the description and the hint, plus a legend and a footer where they exist. */
export function chromeHeight(model: Model): number {
	const legend = model.page.kind === "settings" || reloadCount(model) > 0 ? 1 : 0;
	const footer = model.page.kind === "settings" ? 1 : 0;
	return 8 + legend + footer;
}

/**
 * Rows the list has to show when the description stays: the window's height less its chrome, one row at
 * the very least. The list gives up its rows down to that one before the description does (B11).
 */
export const bodyHeight = (model: Model, height: number = model.height): number =>
	Math.max(1, height - chromeHeight(model));
