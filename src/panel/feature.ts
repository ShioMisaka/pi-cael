// The panel as one feature: switched by nothing, registered always, answering the protocol like any entry.
// This file is also the panel's whole startup path — what the guard loads inside start() — so it carries the
// session_start notices, the completions and /cael's first step, and reaches the UI (show.ts) through one
// dynamic import and nothing static: a session that never opens the panel never loads it (N3).

import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { AutocompleteItem } from "@earendil-works/pi-tui";
import { type FeatureSpec, type Level, notify } from "../core/index.ts";
import { CAEL_VERSION } from "../version.ts";
import { CATALOG } from "./catalog.ts";
import { collect, DEFAULTS, type PanelDeps } from "./collect.ts";
import { MANIFEST } from "./manifest.ts";
import { msgPanel } from "./messages.ts";
import { startupNotices } from "./notices.ts";
import { classify, OP_TIMEOUT_MS, piBinary } from "./ops.ts";
import { PANEL_TABLE, type PanelConfig } from "./settings.ts";
import type { PanelSession, PanelUi } from "./show.ts";

const COMMAND_DESCRIPTION = "Cael: open the settings panel, or /cael <id> for one entry";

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

/** What a test may swap for the feature beyond the collect round: how the UI loads, so a module that fails to can be rehearsed. */
export interface PanelFeatureDeps extends PanelDeps {
	readonly loadUi?: () => Promise<PanelUi>;
}

/**
 * The panel's UI, loaded the first time /cael runs. A module that throws while evaluating becomes one error
 * notice — what the guard gives a feature that fails while loading (F3) — and the opening ends there.
 */
async function loadUi(
	ctx: Pick<ExtensionCommandContext, "ui">,
	load: (() => Promise<PanelUi>) | undefined,
): Promise<PanelUi | undefined> {
	try {
		return await (load ?? ((): Promise<PanelUi> => import("./show.ts")))();
	} catch (reason) {
		const detail = reason instanceof Error ? reason.message : String(reason);
		notify(ctx, "error" satisfies Level, msgPanel.failedToLoad(detail));
		return undefined;
	}
}

/** The panel as one feature: switched by nothing, registered always, answering the protocol like any entry. */
export function panelFeature(deps: Partial<PanelFeatureDeps> = {}): FeatureSpec<PanelConfig> {
	// The UI loader is the feature's own seam; the rest belongs to the collect round and travels with every opening.
	const { loadUi: load, ...round } = deps;
	const options: PanelDeps = { ...DEFAULTS, ...round };
	const state = { open: false, busy: false, api: undefined as ExtensionAPI | undefined };
	// The operations run through pi.exec one at a time; a second request aborts the first instead of racing it.
	const controller = { current: undefined as AbortController | undefined };
	const session: PanelSession = {
		welcomeSeen: false,
		binary: piBinary(),
		run: async (op, source) => {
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
							// The round starts before the UI loads, so the import hides inside the collect window the panel
							// waits in anyway: the first `/cael` of a session opens as fast as any other. When the UI fails
							// to load, the round it started still ends by itself when its window closes.
							const first = collect(pi, ctx, { ...options, busy: state.busy });
							const ui = await loadUi(ctx, load);
							if (ui === undefined) return;
							await ui.show(pi, ctx, args, options, () => state.busy, session, first);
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
