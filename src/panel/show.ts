// One opening of the panel: the collect round's answer into a model, the port, the overlay, and the notice
// about what outlived it. This is the panel's UI path: it loads when /cael first runs and never while pi
// starts, because feature.ts reaches it through one dynamic import and nothing static — the line
// test/boundaries.test.ts holds. Everything here is what an open panel needs and a session without one does not.

import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { Component, OverlayHandle, OverlayUnfocusOptions, TUI } from "@earendil-works/pi-tui";
import {
	type ActionDoneMessage,
	busOf,
	CHANNELS,
	decodeActionDone,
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
import { type Collected, collect, opened, type PanelDeps, refreshed } from "./collect.ts";
import { type PanelComponent, panelComponent } from "./component.ts";
import { type Env, keyNamesOf } from "./keys.ts";
import { msgPanel } from "./messages.ts";
import { init, type Port, reloadCount } from "./model.ts";
import type { OpResult, PiBinary, PluginOp } from "./ops.ts";
import { panelEntry } from "./pages/about.ts";
import { windowOverlay } from "./ui/box.ts";
import { painterOf } from "./ui/paint.ts";

// The lazy UI does not load the facade, so it must load the page and mode registrations itself.
import "./pages/home.ts";
import "./pages/modes.ts";
import "./pages/settings.ts";

/** What the feature keeps across openings and hands each one: the welcome marker, the pi binary and the plugin operations. */
export interface PanelSession {
	welcomeSeen: boolean;
	binary: PiBinary;
	run(op: PluginOp, source: string): Promise<OpResult>;
	cancelOp(): void;
}

/**
 * One opening of the panel. `round` is the collect round feature.ts started before it loaded the UI, so the
 * module load hid inside the collect window the panel waits in anyway; every later round is this function's own.
 */
export type Show = (
	pi: ExtensionAPI,
	ctx: ExtensionCommandContext,
	args: string,
	deps: PanelDeps,
	busy: () => boolean,
	session: PanelSession,
	round: Promise<Collected>,
) => Promise<void>;

/** The panel's UI as feature.ts sees it: the module /cael needs and startup does not. */
export interface PanelUi {
	readonly show: Show;
}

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

export const show: Show = async (pi, ctx, args, deps, busy, session, round) => {
	const store = openSettingsStore({
		cwd: ctx.cwd,
		trusted: ctx.isProjectTrusted(),
		paths: settingsPaths(ctx.cwd),
		io: deps.io,
	});
	const run = (): Promise<Collected> => collect(pi, ctx, { ...deps, busy: busy() });
	const collected = await round;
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
	// Both pi TUI implementations expose this getter, but the extension-facing TUI interface omits it.
	let tui: (TUI & { getFocusedComponent?(): Component | null }) | undefined;
	let handle: OverlayHandle | undefined;
	let returnFocus: OverlayUnfocusOptions | undefined;
	const close = (): void => {
		const finish = done;
		if (finish === undefined) return;
		done = undefined;
		// pi would otherwise restore the editor from when the overlay opened, which may no longer be mounted.
		if (returnFocus !== undefined && handle?.isFocused()) handle.unfocus(returnFocus);
		handle = undefined;
		component?.dispose();
		finish(undefined);
	};
	const patch: Port["patch"] = (fn) => {
		if (done !== undefined) component?.patch(fn);
	};
	const bus = busOf(pi);
	const port: Port = {
		set: (scope, namespace, patch) => store.set(scope, namespace, patch),
		clear: (scope, namespace, keys) => store.clear(scope, namespace, keys),
		action: (target, action, actionArgs) => requestAction(bus, target, action, actionArgs, deps),
		notify: (level, text) => notify(ctx, level, text),
		hint: (kind, text) => patch((m) => ({ ...m, hint: { kind, text } })),
		patch,
		refresh: async () => {
			const wasFocused = handle?.isFocused();
			const collecting = run();
			// Collect broadcasts apply synchronously, before waiting for replies. pi focuses the new editor
			// when a feature swaps it, so reclaim input before the reply window (or the next keystroke).
			if (wasFocused && handle !== undefined && !handle.isFocused()) {
				const target = tui?.getFocusedComponent?.();
				// Without a way back to the new editor, close while it still has focus.
				if (target === undefined || target === null) close();
				else {
					returnFocus = { target };
					handle.focus();
				}
			}
			const next = await collecting;
			patch((m) => refreshed(m, next));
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
	// pi-tui evaluates the overlay's options once, right after the factory returned, and re-reads the same
	// object every frame. So the width is read from the terminal inside the factory and stays fixed from
	// then on: it follows a terminal that gets narrower, because pi-tui clamps it, and not one that gets
	// wider. The height is simply however many lines the component renders.
	let columns = 0;
	const overlay = {
		overlay: true,
		overlayOptions: () => windowOverlay(columns),
		onHandle: (opened: OverlayHandle) => {
			handle = opened;
		},
	} as const;
	try {
		await ctx.ui.custom<undefined>((ui, theme, keybindings, finish) => {
			done = finish;
			tui = ui;
			columns = ui.terminal.columns;
			const env: Env = { lang: model.lang, keys: keyNamesOf(keybindings) };
			component = panelComponent(model, { tui: ui, theme: painterOf(theme), done: close }, env, port, deps.timers);
			return component;
		}, overlay);
	} finally {
		done = undefined;
		handle = undefined;
		if (component?.model.page.kind !== "welcome") session.welcomeSeen = true;
		component?.dispose();
	}
	// A reload-bound change outlives the panel; a toast is what reminds the user of it (B10).
	const pending = reloadCount(component?.model ?? model);
	if (pending > 0) notify(ctx, "warning" satisfies Level, msgPanel.needReload(pending));
};
