import type { TestContext } from "node:test";
import { type Color, type Keybinding, type KeyId, matchesKey, rgbColor, visibleWidth } from "@earendil-works/pi-tui";
import {
	bool,
	defineTable,
	type FeatureSpec,
	getLeaf,
	int,
	type JsonObject,
	type Lang,
	type Localized,
	localized,
	oneOf,
	resolveTable,
	runFeature,
	type ScopeFiles,
	type SettingTable,
	type SettingValue,
	scopeLayers,
	str,
	text,
} from "../../src/core/index.ts";
import {
	accentOf,
	type Data,
	type Entry,
	type Env,
	type Frame,
	init,
	type KeyNames,
	type Model,
	type OpResult,
	type Painter,
	type PanelFeatureDeps,
	type Port,
	panelFeature,
	type Result,
	type Span,
	update,
} from "../../src/panel/index.ts";
import { CAEL_VERSION } from "../../src/version.ts";
import { createRig, type Rig } from "./host.ts";
import { realTheme } from "./realTheme.ts";

const DIR = "/cael-sample";

/** The two files the sample data pretends to read; no test ever opens them. */
export const SAMPLE_PATHS = { user: `${DIR}/user/settings.json`, project: `${DIR}/project/.pi/settings.json` };

export const STATUS_BAR_SOURCE = "git:github.com/ShioMisaka/pi-cael-status-bar";
export const STATUS_BAR_LEGACY_SOURCE = "git:github.com/ShioMisaka/pi-prism-status-bar";

const row = (en: string, zh: string, about: string, aboutZh: string) => ({
	label: localized(en, zh),
	description: localized(about, aboutZh),
});

/** Four tables shaped like the real ones: enough settings of every type for the panel's pages to show. */
export const ENHANCE = defineTable({
	id: "enhance",
	title: localized("Prompt enhance", "提示词增强"),
	summary: localized("Improves the draft before it is sent.", "发送前改进草稿。"),
	settings: [
		bool({
			key: "enabled",
			default: true,
			requiresReload: true,
			...row("Enabled", "启用", "Turns prompt enhance on.", "打开提示词增强。"),
		}),
		oneOf({
			key: "thinking",
			default: "low",
			options: ["off", "low", "medium", "high"],
			...row("Thinking depth", "思考深度", "How hard the enhancer thinks.", "增强器思考的程度。"),
		}),
		str({
			key: "model",
			default: "",
			format: "model-ref",
			...row("Model", "模型", "The model that enhances.", "执行增强的模型。"),
		}),
		text({
			key: "systemPrompt",
			default: "",
			...row("Custom prompt", "自定义提示词", "Extra instructions for the enhancer.", "给增强器的额外指令。"),
		}),
	],
});

export const DISPLAY = defineTable({
	id: "display",
	title: localized("Compact tool rows", "紧凑工具行"),
	summary: localized("Shows each built-in tool call as one row.", "每个内置工具调用只占一行。"),
	settings: [
		bool({
			key: "enabled",
			default: true,
			...row("Enabled", "启用", "Turns compact tool rows on.", "打开紧凑工具行。"),
		}),
		oneOf({
			key: "icons",
			default: "nerd",
			options: ["nerd", "ascii"],
			legacy: ["icons"],
			...row("Icons", "图标", "Which icon set the rows use.", "工具行用的图标集。"),
		}),
	],
});

export const ATTENTION = defineTable({
	id: "attention",
	title: localized("Attention alerts", "提醒"),
	summary: localized(
		"Plays a sound and marks the title when a run ends.",
		"一轮运行结束时播放提示音并在标题上加标记。",
	),
	settings: [
		bool({ key: "enabled", default: true, ...row("Enabled", "启用", "Turns attention alerts on.", "打开提醒。") }),
		int({
			key: "volume",
			default: 70,
			range: { min: 0, max: 100, step: 5 },
			legacy: ["volume"],
			...row("Volume", "音量", "How loud the alert is, in percent.", "提示音的音量，百分比。"),
		}),
		bool({ key: "sound", default: true, ...row("Sound", "声音", "Whether a sound plays at all.", "是否播放声音。") }),
	],
});

export const STATUS_BAR = defineTable({
	id: "statusBar",
	title: localized("Status bar", "状态栏"),
	summary: localized("Pi's three-row status bar.", "pi 的三行状态栏。"),
	constraints: [
		{
			keys: ["cache.ok", "cache.good"],
			holds: "at-most",
			message: localized("Cache ok must not exceed Cache good.", "Cache ok 不能超过 Cache good。"),
		},
	],
	settings: [
		bool({ key: "enabled", default: true, ...row("Enabled", "启用", "Turns the status bar on.", "打开状态栏。") }),
		oneOf({
			key: "icons",
			default: "nerd",
			options: ["nerd", "ascii"],
			legacy: ["icons"],
			...row("Icons", "图标", "Which icon set the bar uses.", "状态栏用的图标集。"),
		}),
		int({
			key: "cache.ok",
			default: 50,
			range: { min: 0, max: 100, step: 5 },
			...row("Cache ok", "缓存良好", "Cache hit rate that counts as okay.", "算作良好的缓存命中率。"),
		}),
		int({
			key: "cache.good",
			default: 80,
			range: { min: 0, max: 100, step: 5 },
			...row("Cache good", "缓存优秀", "Cache hit rate that counts as good.", "算作优秀的缓存命中率。"),
		}),
	],
});

export interface SampleOptions {
	user?: object;
	project?: object;
	untrusted?: boolean;
	busy?: boolean;
	/** Per-id overrides applied after the entry was resolved. */
	overrides?: Record<string, Partial<Entry>>;
}

const file = (root?: object) =>
	root === undefined ? { status: "missing" as const } : { status: "ok" as const, root: root as JsonObject };

/** A `Data` with every kind of entry the home page can show: three components, an installed plugin, a silent one, an errored one and one not installed. */
export function sampleData(options: SampleOptions = {}): Data {
	const files: ScopeFiles = {
		paths: SAMPLE_PATHS,
		user: file(options.user),
		project: options.untrusted ? { status: "untrusted" } : file(options.project),
	};
	const overrides = options.overrides ?? {};
	const entry = (table: SettingTable, extra: Partial<Entry> = {}): Entry => {
		const resolved = resolveTable(table, scopeLayers(table, files).layers);
		const leaves = Object.fromEntries(
			table.settings.map((def) => [def.key, getLeaf(resolved.values, def.key) as SettingValue]),
		);
		const base: Entry = {
			id: table.id,
			kind: "component",
			title: table.title,
			summary: table.summary,
			status: "ok",
			issues: resolved.issues,
			resolved,
			enabled: leaves.enabled === true,
			loaded: leaves,
			inUse: leaves,
			confirmed: true,
			installed: "no",
			protocol: 1,
			version: "0.1.0",
			table,
			...extra,
		};
		return { ...base, ...overrides[base.id] };
	};
	const bare = (base: Omit<Entry, "issues" | "loaded" | "inUse">): Entry => ({
		...base,
		issues: [],
		loaded: {},
		inUse: {},
		...overrides[base.id],
	});
	return {
		entries: [
			entry(ENHANCE),
			entry(DISPLAY),
			entry(ATTENTION),
			entry(STATUS_BAR, {
				kind: "plugin",
				version: "0.8.0",
				source: STATUS_BAR_SOURCE,
				installed: "user",
				commands: [{ name: "cael:status-bar", description: "Status bar: open the card" }],
			}),
			bare({
				id: "ghost",
				kind: "component",
				title: localized("Ghost", "幽灵"),
				summary: localized("A component nobody has heard from.", "一个没人应答的组件。"),
				status: "silent",
				enabled: false,
				confirmed: false,
				installed: "no",
			}),
			bare({
				id: "broken",
				kind: "plugin",
				title: localized("Broken plugin", "坏插件"),
				status: "error",
				error: localized("Broken plugin failed to start (boom).", "坏插件启动失败（boom）。"),
				enabled: false,
				confirmed: true,
				installed: "user",
				version: "0.0.1",
			}),
			bare({
				id: "future",
				kind: "plugin",
				title: localized("A future plugin", "将来的插件"),
				source: "git:github.com/ShioMisaka/future",
				status: "silent",
				enabled: false,
				confirmed: false,
				installed: "no",
			}),
		],
		files,
		trusted: !options.untrusted,
		paths: SAMPLE_PATHS,
		caelVersion: CAEL_VERSION,
		piVersion: "1.10.0",
		packages: [],
		busy: options.busy ?? false,
		readOnly: files.user.status === "invalid" || files.project.status === "invalid",
	};
}

const KEY_IDS: Record<string, string> = {
	"tui.select.up": "up",
	"tui.select.down": "down",
	"tui.select.cancel": "escape",
};

const DEFAULT_KEYS: Record<string, { id: string; name: string }> = {
	"tui.select.up": { id: "up", name: "up" },
	"tui.select.down": { id: "down", name: "down" },
	"tui.select.pageUp": { id: "pageup", name: "pgup" },
	"tui.select.pageDown": { id: "pagedown", name: "pgdn" },
	"tui.select.cancel": { id: "escape", name: "esc" },
};

/** A `KeyNames` that matches real key data for the five actions the panel uses; an override rebinds one, as a user would. */
export function fakeKeys(overrides: Partial<Record<Keybinding, string>> = {}): KeyNames {
	const bound = (keybinding: Keybinding): string =>
		overrides[keybinding] ?? DEFAULT_KEYS[keybinding]?.id ?? keybinding;
	return {
		matches: (data, keybinding) => matchesKey(data, bound(keybinding) as KeyId),
		name: (keybinding) => (bound(keybinding) === "escape" ? "esc" : bound(keybinding)),
	};
}

/** A painter that paints nothing and remembers every colour it was asked for. */
export function fakePainter(appearance: "dark" | "light" = "dark"): Painter & { readonly fgs: (string | Color)[] } {
	const fgs: (string | Color)[] = [];
	return {
		appearance,
		fgs,
		fg: (color, text) => {
			fgs.push(color);
			return text;
		},
		bg: (_color, text) => text,
		bold: (text) => text,
		cursor: (glow) => (glow === 3 ? accentOf(appearance) : rgbColor(120, 128, 134)),
	};
}

export function frame(
	width: number,
	options: { height?: number; lang?: Lang; keys?: KeyNames; appearance?: "dark" | "light" } = {},
): Frame {
	const theme = fakePainter(options.appearance ?? "dark");
	return {
		width,
		height: options.height ?? 24,
		lang: options.lang ?? "en",
		theme,
		accent: accentOf(theme.appearance),
		keys: options.keys ?? fakeKeys(),
	};
}

export const env = (keys: KeyNames = fakeKeys(), lang: Lang = "en"): Env => ({ lang, keys });
export const press = (model: Model, data: string, e: Env = env()): Result => update(model, data, e);
export const plain = (line: readonly Span[]): string => line.map((span) => span.text).join("");
export const texts = (lines: readonly (readonly Span[])[]): string[] => lines.map(plain);

/**
 * A window line as the terminal shows it inside the box: the side borders off, the trailing blanks gone.
 * The top and bottom borders have no sides, so they only lose their blanks.
 */
export const inner = (line: readonly Span[]): string => {
	const text = plain(line);
	const walled = text.startsWith("│") && text.endsWith("│");
	// The walls and the blank column inside each.
	return (walled ? text.slice(2, -2) : text).trimEnd();
};
export const inners = (lines: readonly (readonly Span[])[]): string[] => lines.map(inner);
export const start = (options?: SampleOptions, args = "", welcomeShown = true): Model =>
	init(sampleData(options), args, "en", welcomeShown);

/** The panel wired over a rig: what `/cael` did to the fake UI, and how to reach the open component. */
export interface PanelRig extends Rig {
	readonly overlays: { options: unknown }[];
	readonly components: {
		readonly model: Model;
		handleInput(data: string): void;
		render(width: number): readonly string[];
	}[];
	readonly keys: KeyNames;
	readonly reloads: number[];
	readonly idles: number[];
	/** The `/cael` call still waiting for the panel to close. */
	pending: Promise<void>;
}

/** Wires the panel feature and its neighbours over a rig and opens `/cael`; the panel stays open until the test ends the call. */
export async function panelRig(
	t: TestContext,
	options: {
		mode?: "tui" | "rpc" | "print" | "json";
		trusted?: boolean;
		args?: string;
		/** Further features wired next to the panel before the session starts. */
		features?: readonly FeatureSpec<unknown>[];
		/** Keep the one-time welcome page; by default it is marked as seen so a test lands on its target. */
		fresh?: boolean;
		/** Runs after the welcome marker and before any feature is wired: files, settings, installed packages. */
		before?: (rig: Rig) => void;
		/** Stands in for the dynamic import of the panel's UI, for a test that rehearses a module failing to load. */
		loadUi?: PanelFeatureDeps["loadUi"];
	} = {},
): Promise<PanelRig> {
	const rig = createRig(t, options);
	const overlays: { options: unknown }[] = [];
	const components: PanelRig["components"] = [];
	const reloads: number[] = [];
	const idles: number[] = [];
	const keys = fakeKeys();
	let finish: ((value: undefined) => void) | undefined;
	Object.assign(rig.ctx, {
		reload: async () => {
			reloads.push(1);
		},
		waitForIdle: async () => {
			idles.push(1);
		},
	});
	Object.assign(rig.ctx.ui, {
		custom: (factory: (...args: unknown[]) => unknown, customOptions: unknown) => {
			overlays.push({ options: customOptions });
			// A 100-column terminal: wider than the window, so the window opens at its own full width.
			const tui = { terminal: { rows: 24, columns: 100 }, requestRender: () => {} };
			// The manager stand-in answers getKeys with the ids the fake names came from, as pi's would.
			const manager = {
				matches: (data: string, keybinding: Keybinding) => keys.matches(data, keybinding),
				getKeys: (keybinding: Keybinding): readonly string[] => [KEY_IDS[keybinding] ?? keybinding],
			};
			components.push(
				factory(tui, theme, manager, (value: undefined) => finish?.(value)) as PanelRig["components"][number],
			);
			return new Promise<undefined>((resolve) => {
				finish = resolve;
			});
		},
	});
	if (!options.fresh) rig.writeUser({ cael: { panel: { welcomeShown: true } } });
	options.before?.(rig);
	// pi's real theme, so the painted frames are the ones a terminal would show.
	const theme = await realTheme("dark");
	runFeature(rig.pi, panelFeature({ timers: rig.timers, collectMs: 150, loadUi: options.loadUi }));
	for (const spec of options.features ?? []) runFeature(rig.pi, spec);
	await rig.fire("session_start");
	const prig: PanelRig = { ...rig, overlays, components, keys, reloads, idles, pending: Promise.resolve() };
	await open(prig, options.args ?? "");
	return prig;
}

/** Runs `/cael` again on the same session and lets the collect window pass. */
export async function open(rig: PanelRig, args = ""): Promise<void> {
	const mounted = rig.components.length;
	let settled = false;
	rig.pending = rig.command("cael", args).then(() => {
		settled = true;
	});
	// The panel's UI loads through a dynamic import the first time /cael runs, and a module load is real
	// asynchronous I/O: the component can mount a few event-loop turns after /cael was invoked. Wait for that
	// mount — or for a /cael that was refused or ignored, which mounts nothing and returns at once — letting the
	// collect window pass on the way: the clock moves only while something is waiting on it.
	for (let turn = 0; turn < 2000 && !settled && rig.components.length === mounted; turn += 1) {
		if (rig.timers.pending() > 0) rig.timers.tick(200);
		await new Promise<void>((resolve) => setImmediate(resolve));
	}
}

/** Closes the open panel and lets the `/cael` call return. */
export async function close(rig: PanelRig): Promise<void> {
	// Esc goes back one page at a time: the welcome, a search, a sub page, then home closes.
	for (let i = 0; i < 4; i += 1) {
		let settled = false;
		void rig.pending.then(() => {
			settled = true;
		});
		await new Promise<void>((resolve) => setImmediate(resolve));
		if (settled) break;
		rig.components.at(-1)?.handleInput?.("\x1b");
	}
	await rig.pending;
}

/** A port that records instead of acting: what a task asked for, and the hints it raised. */
export interface FakePort extends Port {
	/** The model the task's patches build; starts as the model the task was asked on. */
	model: Model;
	sets: [scope: string, namespace: string, patch: Readonly<Record<string, unknown>>][];
	clears: [scope: string, namespace: string, keys: readonly string[]][];
	hints: [kind: string, text: Localized][];
	actions: [target: string, action: string][];
	runs: [op: string, source: string][];
	/** What the next operation answers; the default is a plain success. */
	result: OpResult | undefined;
	reloads: number;
	idles: number;
}

export function fakePort(model: Model): FakePort {
	const calls: FakePort = {
		model,
		sets: [],
		clears: [],
		hints: [],
		actions: [],
		runs: [],
		result: undefined,
		reloads: 0,
		idles: 0,
		set: async (scope, namespace, patch) => {
			calls.sets.push([scope, namespace, patch]);
			return { ok: true };
		},
		clear: async (scope, namespace, keys) => {
			calls.clears.push([scope, namespace, keys]);
			return { ok: true };
		},
		action: async (target, action) => {
			calls.actions.push([target, action]);
			return { id: target, requestId: "t" };
		},
		notify: () => undefined,
		hint: (kind, text) => {
			calls.hints.push([kind, text]);
		},
		patch: (fn) => {
			calls.model = fn(calls.model);
		},
		refresh: async () => undefined,
		reload: async () => {
			calls.reloads += 1;
		},
		reloadWhenIdle: async () => {
			calls.idles += 1;
			calls.reloads += 1;
		},
		openCard: () => undefined,
		close: () => undefined,
		run: async (op, source) => {
			calls.runs.push([op, source]);
			return calls.result ?? { outcome: op === "install" ? "installed" : op === "update" ? "updated" : "removed" };
		},
		cancelOp: () => undefined,
	};
	return calls;
}

export const run = async (result: Result, port: Port): Promise<void> => {
	for (const task of result.tasks) await task(port);
};

export const widths = (lines: readonly (readonly Span[])[]): number[] => lines.map((line) => visibleWidth(plain(line)));
