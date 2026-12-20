import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { AutocompleteItem } from "@earendil-works/pi-tui";
import {
	type ActionDoneMessage,
	busOf,
	CHANNELS,
	decodeActionDone,
	type FeatureSpec,
	getLeaf,
	type Level,
	notify,
	onMessage,
	openSettingsStore,
	requestId,
	type SettingValue,
	send,
	settingsPaths,
} from "../core/index.ts";
import { CAEL_VERSION } from "../version.ts";
import { CATALOG } from "./catalog.ts";
import { type Collected, collect, DEFAULTS, opened, type PanelDeps, refreshed } from "./collect.ts";
import { type PanelComponent, panelComponent } from "./component.ts";
import { type Env, keyNamesOf } from "./keys.ts";
import { MANIFEST } from "./manifest.ts";
import { msgPanel } from "./messages.ts";
import { init, type Port, reloadCount } from "./model.ts";
import { startupNotices } from "./notices.ts";
import { classify, OP_TIMEOUT_MS, type OpResult, type PiBinary, type PluginOp, piBinary } from "./ops.ts";
import { panelEntry } from "./pages/about.ts";
import { PANEL_TABLE, type PanelConfig } from "./settings.ts";
import { painterOf } from "./ui/paint.ts";

const COMMAND_DESCRIPTION = "Cael: open the settings panel, or /cael <id> for one entry";

/** The overlay's full-screen form: anchored top-left, the whole width and as tall as the terminal allows. */
const OVERLAY = {
	overlay: true,
	overlayOptions: () => ({ anchor: "top-left", row: 0, col: 0, width: "100%", maxHeight: "100%" }) as const,
} as const;

async function requestAction(
	bus: ReturnType<typeof busOf>,
	target: string,
	action: string,
	args: Readonly<Record<string, SettingValue>> | undefined,
	deps: PanelDeps,
): Promise<ActionDoneMessage | undefined> {
	const id = requestId();
	let settle: (message: ActionDoneMessage | undefined) => void = () => undefined;
	const answer = new Promise<ActionDoneMessage | undefined>((resolve) => {
		settle = resolve;
	});
	const off = onMessage(bus, CHANNELS.actionDone, decodeActionDone, (message) => {
		if (message.requestId === id) settle(message);
	});
	// An entry that never answers must not hold the hint line busy forever.
	const timer = deps.timers.setTimeout(() => settle(undefined), deps.collectMs * 4);
	send(bus, CHANNELS.action, { requestId: id, target, action, args });
	try {
		return await answer;
	} finally {
		off();
		deps.timers.clearTimeout(timer);
	}
}

/** `/cael`'s argument completions: every id the panel can open, manifest and catalog alike. */
export function completions(prefix: string): AutocompleteItem[] {
	return [...MANIFEST.map((item) => item.id), ...CATALOG.map((item) => item.id)]
		.filter((id) => id.startsWith(prefix))
		.map((id) => ({ value: id, label: id, description: "Open this entry's settings page" }));
}

/** Whether the panel may be opened in this mode at all; RPC gets a notice, the headless modes nothing (B12). */
function refused(ctx: Pick<ExtensionCommandContext, "ui" | "mode">): boolean {
	if (ctx.mode === "rpc") notify(ctx, "warning" satisfies Level, msgPanel.terminalOnly);
	return ctx.mode !== "tui";
}

/** One opening of the panel: collect, build the port, show the overlay, and tell the user what outlived it. */
async function show(
	pi: ExtensionAPI,
	ctx: ExtensionCommandContext,
	args: string,
	deps: PanelDeps,
	busy: () => boolean,
	session: {
		welcomeSeen: boolean;
		binary: PiBinary;
		run(op: PluginOp, source: string): Promise<OpResult>;
		cancelOp(): void;
	},
): Promise<void> {
	const store = openSettingsStore({
		cwd: ctx.cwd,
		trusted: ctx.isProjectTrusted(),
		paths: settingsPaths(ctx.cwd),
		io: deps.io,
	});
	const run = (): Promise<Collected> => collect(pi, ctx, { ...deps, busy: busy() });
	const collected = await run();
	// The panel's own two settings are read from the files as they are now, not from what the session
	// started with: the welcome may have been seen in an earlier opening of this very session.
	const own = panelEntry({ ...init(collected.data, "", "en", true), data: collected.data }).resolved?.values;
	// A broken or hand-rewritten file must not bring the welcome back within a session: once the page was
	// left, the session remembers, and the file only adds to that.
	const language = getLeaf(own, "language");
	session.welcomeSeen ||= getLeaf(own, "welcomeShown") === true;
	const model = {
		...opened(refreshed(init(collected.data, args, language === "zh" ? "zh" : "en", session.welcomeSeen), collected)),
		binary: session.binary,
	};
	let component: PanelComponent | undefined;
	let done: ((value: undefined) => void) | undefined;
	const close = (): void => {
		component?.dispose();
		done?.(undefined);
	};
	const bus = busOf(pi);
	const port: Port = {
		set: (scope, namespace, patch) => store.set(scope, namespace, patch),
		clear: (scope, namespace, keys) => store.clear(scope, namespace, keys),
		action: (target, action, actionArgs) => requestAction(bus, target, action, actionArgs, deps),
		notify: (level, text) => notify(ctx, level, text),
		hint: (kind, text) => component?.patch((m) => ({ ...m, hint: { kind, text } })),
		patch: (fn) => component?.patch(fn),
		refresh: async () => {
			const next = await run();
			component?.patch((m) => refreshed(m, next));
		},
		reload: async () => {
			close();
			await ctx.reload();
		},
		reloadWhenIdle: async () => {
			await ctx.waitForIdle();
			close();
			await ctx.reload();
		},
		// The card is another overlay: the panel goes first, and the bus tells the plugin to show it (B21).
		openCard: (target) => {
			close();
			send(bus, CHANNELS.open, { target });
		},
		close,
		run: (op, source) => session.run(op, source),
		cancelOp: () => session.cancelOp(),
	};
	try {
		await ctx.ui.custom<undefined>((tui, theme, keybindings, finish) => {
			done = finish;
			const env: Env = { lang: model.lang, keys: keyNamesOf(keybindings) };
			component = panelComponent(model, { tui, theme: painterOf(theme), done: close }, env, port, deps.timers);
			return component;
		}, OVERLAY);
	} finally {
		if (component?.model.page.kind !== "welcome") session.welcomeSeen = true;
		component?.dispose();
	}
	// A reload-bound change outlives the panel; a toast is what reminds the user of it (B10).
	const pending = reloadCount(component?.model ?? model);
	if (pending > 0) notify(ctx, "warning" satisfies Level, msgPanel.needReload(pending));
}

/** The panel as one feature: switched by nothing, registered always, answering the protocol like any entry. */
export function panelFeature(deps: Partial<PanelDeps> = {}): FeatureSpec<PanelConfig> {
	const options: PanelDeps = { ...DEFAULTS, ...deps };
	const state = { open: false, busy: false, api: undefined as ExtensionAPI | undefined };
	// The operations run through pi.exec one at a time; a second request aborts the first instead of racing it.
	const controller = { current: undefined as AbortController | undefined };
	const session = {
		welcomeSeen: false,
		binary: piBinary(),
		run: async (op: PluginOp, source: string): Promise<OpResult> => {
			controller.current?.abort();
			const mine = new AbortController();
			controller.current = mine;
			try {
				const api = state.api;
				if (api === undefined) return { outcome: "failed", detail: "pi is not available" };
				const result = await api.exec(session.binary.command, [...session.binary.args, op, source], {
					signal: mine.signal,
					timeout: OP_TIMEOUT_MS,
				});
				return classify(op, result, mine.signal.aborted);
			} finally {
				if (controller.current === mine) controller.current = undefined;
			}
		},
		cancelOp: () => controller.current?.abort(),
	};
	return {
		descriptor: {
			id: "panel",
			kind: "component",
			title: PANEL_TABLE.title,
			version: CAEL_VERSION,
			commands: [{ name: "cael", description: COMMAND_DESCRIPTION }],
		},
		table: PANEL_TABLE,
		factory: (pi) => {
			state.api = pi;
			pi.on("agent_start", () => {
				state.busy = true;
			});
			pi.on("agent_settled", () => {
				state.busy = false;
			});
		},
		entryPoints: {
			when: "always",
			register: (pi) => {
				pi.registerCommand("cael", {
					description: COMMAND_DESCRIPTION,
					handler: async (args, ctx) => {
						if (state.open || refused(ctx)) return;
						// One overlay at a time: a second `/cael` while it is open does nothing.
						state.open = true;
						try {
							await show(pi, ctx, args, options, () => state.busy, session);
						} finally {
							state.open = false;
						}
					},
					getArgumentCompletions: completions,
				});
			},
		},
		// The panel is always on, so its runtime starts with every session: that is where the two startup
		// notices are decided. The host does not await the hook, so the notices see to their own errors.
		create: () => ({
			start: (ctx) => {
				if (state.api !== undefined) void startupNotices(state.api, ctx, { ...options, busy: state.busy });
			},
		}),
	};
}
