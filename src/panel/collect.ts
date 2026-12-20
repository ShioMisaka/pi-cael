import { type ExtensionAPI, type ExtensionCommandContext, VERSION } from "@earendil-works/pi-coding-agent";
import {
	type AppliedMessage,
	busOf,
	CHANNELS,
	decodeApplied,
	decodeRegister,
	deserializeTable,
	fullKey,
	getLeaf,
	type Localized,
	onMessage,
	openSettingsStore,
	PROTOCOL_VERSION,
	type RegisterMessage,
	requestId,
	resolveTable,
	type StoreIo,
	SYSTEM_TIMERS,
	scopeLayers,
	send,
	settingsPaths,
	showValue,
	type Timers,
} from "../core/index.ts";
import { CAEL_VERSION } from "../version.ts";
import { CATALOG, type CatalogEntry } from "./catalog.ts";
import { MANIFEST } from "./manifest.ts";
import { msgPanel } from "./messages.ts";
import { type Data, type Entry, invalidPath, type Model } from "./model.ts";

/** What a test may swap: the clock the collect window runs on, how long that window is, and the store's disk. */
export interface PanelDeps {
	readonly timers: Timers;
	readonly collectMs: number;
	readonly io?: Partial<StoreIo>;
}

export const DEFAULTS: PanelDeps = { timers: SYSTEM_TIMERS, collectMs: 150 };

export interface Collected {
	readonly data: Data;
	/** Per entry that applied a change: the leaf keys whose values differ from what it last applied. */
	readonly changed: readonly { readonly id: string; readonly keys: readonly string[] }[];
}

type WithPackages = { readonly packages?: unknown };

const settingsOf = (pi: Pick<ExtensionAPI, "getSettings">): WithPackages => {
	try {
		// SAFETY: pi's Settings type has no index signature, but the payload is JSON and `packages` is one of its keys.
		return pi.getSettings() as unknown as WithPackages;
	} catch {
		// While the entry is still loading pi has no settings to hand out; the catalog simply sees none.
		return {};
	}
};

/** Every package source pi's `packages` lists, whether as a bare string or as `{ source }`. */
export function packageSources(packages: unknown): readonly string[] {
	if (!Array.isArray(packages)) return [];
	return packages.flatMap((entry) => {
		if (typeof entry === "string") return [entry];
		if (typeof entry === "object" && entry !== null && "source" in entry && typeof entry.source === "string") {
			return [entry.source];
		}
		return [];
	});
}

type Installed = Pick<Entry, "installed" | "legacySource">;

/** Where a plugin is declared, recognising its older addresses; a plugin found under one reports that address. */
function installedOf(
	source: string,
	aliases: readonly string[],
	user: readonly string[],
	project: readonly string[],
): Installed {
	const hit = (list: readonly string[]): string | undefined =>
		[source, ...aliases].find((candidate) => list.includes(candidate));
	const found = hit(user);
	if (found !== undefined)
		return found === source ? { installed: "user" } : { installed: "user", legacySource: found };
	const here = hit(project);
	if (here !== undefined)
		return here === source ? { installed: "project" } : { installed: "project", legacySource: here };
	return { installed: "no" };
}

const SILENT = { status: "silent", issues: [], enabled: false, loaded: {}, inUse: {}, confirmed: false } as const;

function fromRegister(
	message: RegisterMessage,
	files: Data["files"],
	summary: Localized | undefined,
	user: readonly string[],
	project: readonly string[],
): Entry {
	// A table arrives even on an error answer when an entry's guard answers, so the page can still show its values.
	const table = message.table === undefined ? undefined : (deserializeTable(message.table) ?? undefined);
	const { layers, issues: scopeIssues } = table === undefined ? { layers: [], issues: [] } : scopeLayers(table, files);
	const resolved = table === undefined ? undefined : resolveTable(table, layers);
	const catalog = CATALOG.find((item) => item.id === message.id);
	const installed =
		message.kind === "plugin"
			? installedOf(message.source ?? catalog?.source ?? "", catalog?.aliases ?? [], user, project)
			: { installed: "no" as const };
	return {
		id: message.id,
		kind: message.kind,
		title: message.title,
		summary: summary ?? table?.summary,
		version: message.version,
		source: message.source ?? catalog?.source,
		status: message.status,
		error: message.status === "error" ? message.error : undefined,
		protocol: message.protocol,
		table,
		resolved,
		issues: [...scopeIssues, ...(resolved?.issues ?? [])],
		enabled: message.enabled,
		loaded: message.loaded,
		inUse: message.inUse,
		commands: message.commands ?? catalog?.commands,
		actions: message.actions,
		confirmed: true,
		...installed,
	};
}

const fromCatalog = (item: CatalogEntry, user: readonly string[], project: readonly string[]): Entry => ({
	id: item.id,
	kind: "plugin",
	title: item.title,
	source: item.source,
	protocol: item.protocol,
	commands: item.commands,
	...SILENT,
	...installedOf(item.source, item.aliases, user, project),
});

function buildEntries(
	registers: ReadonlyMap<string, RegisterMessage>,
	files: Data["files"],
	user: readonly string[],
	project: readonly string[],
): Entry[] {
	const entries: Entry[] = [];
	for (const item of MANIFEST) {
		const message = registers.get(item.id);
		entries.push(
			message === undefined
				? { id: item.id, kind: item.kind, title: item.title, summary: item.summary, installed: "no", ...SILENT }
				: fromRegister(message, files, item.summary, user, project),
		);
	}
	for (const message of registers.values()) {
		// The panel is not a row of its own home page, and a component is already listed from the manifest.
		if (message.id === "panel" || MANIFEST.some((item) => item.id === message.id)) continue;
		entries.push(fromRegister(message, files, undefined, user, project));
	}
	for (const item of CATALOG) {
		if (!registers.has(item.id)) entries.push(fromCatalog(item, user, project));
	}
	return entries;
}

/**
 * One round of the protocol: every entry is asked to apply the files as they are now, then to describe
 * itself, and the answers that arrive within the window become the panel's data. A late answer is not
 * dropped — its entry is listed as not confirmed and the next round fills it in (B9).
 */
export async function collect(
	pi: Pick<ExtensionAPI, "events" | "getSettings">,
	ctx: Pick<ExtensionCommandContext, "cwd" | "isProjectTrusted">,
	deps: PanelDeps & { readonly busy: boolean },
): Promise<Collected> {
	const bus = busOf(pi);
	const paths = settingsPaths(ctx.cwd);
	const trusted = ctx.isProjectTrusted();
	const files = openSettingsStore({ cwd: ctx.cwd, trusted, paths, io: deps.io }).read();
	const id = requestId();
	const registers = new Map<string, RegisterMessage>();
	const applied = new Map<string, AppliedMessage>();
	const offs = [
		onMessage(bus, CHANNELS.register, decodeRegister, (message) => {
			registers.set(message.id, message);
		}),
		onMessage(bus, CHANNELS.applied, decodeApplied, (message) => {
			// The panel's own rows are no entry of the home page, so its changes are nobody's news.
			if (message.requestId === id && message.id !== "panel") applied.set(message.id, message);
		}),
	];
	try {
		send(bus, CHANNELS.apply, { requestId: id, reason: "file-sync" });
		send(bus, CHANNELS.query, { protocol: PROTOCOL_VERSION, requestId: id, panelVersion: CAEL_VERSION });
		await new Promise<void>((resolve) => deps.timers.setTimeout(resolve, deps.collectMs));
	} finally {
		for (const off of offs) off();
	}
	const user = packageSources(settingsOf(pi).packages);
	const project = trusted && files.project.status === "ok" ? packageSources(files.project.root.packages) : [];
	return {
		data: {
			entries: buildEntries(registers, files, user, project),
			files,
			trusted,
			paths,
			caelVersion: CAEL_VERSION,
			piVersion: VERSION,
			packages: [...user, ...project],
			busy: deps.busy,
			readOnly: files.user.status === "invalid" || files.project.status === "invalid",
		},
		changed: [...applied.values()]
			.filter((message) => message.changed.length > 0)
			.map((message) => ({ id: message.id, keys: message.changed })),
	};
}

const valueNow = (data: Data, key: string): string => {
	const [id, ...rest] = key.replace(/^cael\./, "").split(".");
	const entry = data.entries.find((item) => item.id === id);
	const value = entry?.resolved === undefined ? undefined : getLeaf(entry.resolved.values, rest.join("."));
	return showValue(value);
};

/** The model after a round of collection: new data, and the hint an outside change calls for (B9). */
export function refreshed(model: Model, collected: Collected): Model {
	const { data } = collected;
	const changed = collected.changed.flatMap((item) => item.keys.map((key) => fullKey(item.id, key)));
	const outside = changed.filter((key) => !model.pending.has(key));
	if (outside.length === 0) return { ...model, data, pending: new Set() };
	// A key this panel wrote and somebody then changed by hand is named; any other change is announced plainly.
	const first = outside.find((key) => model.written.has(key));
	const hint = first === undefined ? msgPanel.changedApplied : msgPanel.outsideChange(first, valueNow(data, first));
	return { ...model, data, pending: new Set(), hint: { kind: "info", text: hint } };
}

/** The model as the panel opens: an unparsable file makes the panel read-only and names the file (B9). */
export function opened(model: Model): Model {
	if (!model.data.readOnly || model.hint !== undefined) return model;
	const invalid = invalidPath(model.data, "user") ?? invalidPath(model.data, "project");
	return invalid === undefined ? model : { ...model, hint: { kind: "fail", text: msgPanel.readOnly(invalid) } };
}
