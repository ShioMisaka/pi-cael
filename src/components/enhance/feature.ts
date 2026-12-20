// The enhance FeatureSpec: the wire descriptor, the /enhance command and Alt+E shortcut (the only
// reload-bound entry points in Cael), and the system model-call port. The stateful runtime is `createEnhance`.

import { readFileSync } from "node:fs";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { type FeatureSpec, notify, SYSTEM_TIMERS, type Timers } from "../../core/index.ts";
import { CAEL_VERSION } from "../../version.ts";
import { createEnhance, type EnhanceController, type EnhanceIO } from "./controller.ts";
import { msgEnhance } from "./messages.ts";
import { ENHANCE_TABLE, type EnhanceConfig } from "./settings.ts";

export interface EnhanceDeps {
	readonly io: EnhanceIO;
	readonly timers: Timers;
}

type StreamSimple = ExtensionContext["modelRegistry"]["streamSimple"];

/** The real model port: the session registry's own simple stream, with pi's message shapes mapped away at this seam. */
const SYSTEM_ENHANCE_IO: EnhanceIO = {
	stream: async (ctx, model, systemPrompt, userText, options) => {
		const streamOptions: Parameters<StreamSimple>[2] = { signal: options.signal };
		// The key must be absent, not merely undefined, because some providers reject the reasoning option outright;
		// pi's own runtime likewise drops the "off" level before calling streamSimple, so no reasoning means no option.
		if (options.reasoning !== undefined && options.reasoning !== "off") {
			streamOptions.reasoning = options.reasoning as Parameters<StreamSimple>[2] extends { reasoning?: infer R }
				? R
				: never;
		}
		const reply = await ctx.modelRegistry
			.streamSimple(
				// SAFETY: the caller passes a model obtained from this same registry (ctx.model or a registry match), so the
				// catalog fields pi's Model type requires are populated at runtime and the request reads only what EnhanceModel declares.
				model as unknown as Parameters<StreamSimple>[0],
				{
					systemPrompt,
					messages: [{ role: "user", content: [{ type: "text", text: userText }], timestamp: Date.now() }],
				},
				streamOptions,
			)
			.result();
		// Map only the fields the flow consumes, so pi's message shape cannot leak past this boundary.
		return { stopReason: reply.stopReason, content: reply.content };
	},
	readPromptFile: (path) => {
		// No `~` expansion: the path comes from settings verbatim, and a missing file, a directory or a
		// read error all mean "no custom prompt", never a crashed flow.
		try {
			return readFileSync(path, "utf8");
		} catch {
			return undefined;
		}
	},
};

export function enhanceFeature(deps: Partial<EnhanceDeps> = {}): FeatureSpec<EnhanceConfig> {
	const io = deps.io ?? SYSTEM_ENHANCE_IO;
	const timers = deps.timers ?? SYSTEM_TIMERS;
	return {
		descriptor: {
			id: "enhance",
			kind: "component",
			title: ENHANCE_TABLE.title,
			version: CAEL_VERSION,
			commands: [{ name: "enhance", description: "cael: rewrite the editor draft as a clearer prompt" }],
		},
		table: ENHANCE_TABLE,
		// No factory: the flow polls nothing and registers nothing at load; `entryPoints.when` is "enabled",
		// so the host registers the command and the shortcut only for a session that starts with enhance on.
		entryPoints: {
			when: "enabled",
			register: (pi, host) => {
				// Both handlers answer through the live runtime; after a mid-session disable the runtime is
				// gone but the registrations are not withdrawable, so the press says enhancement is off (B3).
				// The runtime is typed as its own controller, since FeatureRuntime alone has no `run`.
				const runtimeOf = (): EnhanceController | undefined => host.runtime() as EnhanceController | undefined;
				pi.registerCommand("enhance", {
					description: "cael: rewrite the editor draft as a clearer prompt",
					handler: async (_args, ctx) => (await runtimeOf()?.run(ctx)) ?? notify(ctx, "warning", msgEnhance.off()),
				});
				pi.registerShortcut("alt+e", {
					description: "cael: enhance the prompt in the editor",
					handler: (ctx) => runtimeOf()?.run(ctx) ?? notify(ctx, "warning", msgEnhance.off()),
				});
			},
		},
		create: (handle) => createEnhance({ io, timers, getConfig: () => handle.config() }),
	};
}

export type { EnhanceController };
