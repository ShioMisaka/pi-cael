// The attention FeatureSpec: the wire descriptor with its actions, the event wiring that used to live
// in the old entry, and the system audio port. The stateful runtime is `createAttention`.

import {
	type AgentTracker,
	createAgentTracker,
	type FeatureHandle,
	type FeatureSpec,
	localized as L,
	SYSTEM_TIMERS,
	type Timers,
} from "../../core/index.ts";
import { CAEL_VERSION } from "../../version.ts";
import { type AttentionController, type AttentionIO, createAttention } from "./controller.ts";
import { ATTENTION_TABLE, type AttentionConfig } from "./settings.ts";
import { playSound } from "./sound.ts";

export interface AttentionDeps {
	readonly io: AttentionIO;
	readonly timers: Timers;
}

/** The real audio port: synthesise the tone, play it, fall back to the bell — the old SYSTEM io's play half. */
const SYSTEM_ATTENTION_IO: AttentionIO = {
	play: (kind, volume) => playSound(kind, volume),
};

/** The runtime typed as its own controller, so the event wiring can reach the methods beyond FeatureRuntime. */
const runtimeOf = (handle: FeatureHandle<AttentionConfig>): AttentionController | undefined =>
	handle.runtime() as AttentionController | undefined;

export function attentionFeature(deps: Partial<AttentionDeps> = {}): FeatureSpec<AttentionConfig> {
	const io = deps.io ?? SYSTEM_ATTENTION_IO;
	const timers = deps.timers ?? SYSTEM_TIMERS;
	// One tracker per load, created in `factory`: `create` may run several times over one session
	// (off → on through an apply), and a fresh tracker per create would forget the running subagents
	// an alert must respect.
	let agents: AgentTracker | undefined;
	return {
		descriptor: {
			id: "attention",
			kind: "component",
			title: ATTENTION_TABLE.title,
			version: CAEL_VERSION,
			actions: [
				{ id: "preview-done", label: L("Play the done sound", "试听完成音") },
				{ id: "preview-error", label: L("Play the error sound", "试听出错音") },
				{ id: "preview-question", label: L("Play the question sound", "试听问号音") },
				{ id: "clear-dots", label: L("Clear the title dot", "清除标题圆点") },
			],
		},
		table: ATTENTION_TABLE,
		factory: (pi, handle) => {
			agents = createAgentTracker(pi);
			// pi's own events carry a context, the bus does not; both dispatch through the live runtime,
			// so a feature that is off answers nothing.
			pi.on("agent_start", () => runtimeOf(handle)?.onAgentStart());
			pi.on("agent_settled", (event, ctx) => runtimeOf(handle)?.onAgentSettled(event.aborted, ctx));
			pi.on("message_end", (event) => {
				if (event.message.role === "assistant") runtimeOf(handle)?.onAssistantMessageEnd(event.message.stopReason);
			});
			pi.on("session_info_changed", (_event, ctx) => runtimeOf(handle)?.onSessionInfoChanged(ctx));
			// @juicesharp/rpiv-ask-user-question emits this stable event when a questionnaire awaits input;
			// pi-subagents not being installed (or this plugin absent) simply never emits it (H).
			pi.events.on("rpiv:ask-user:prompt", () => runtimeOf(handle)?.question());
		},
		create: (handle) => {
			// `factory` runs before any `create` (runFeature calls it last), so the tracker is always there.
			return createAttention({ io, timers, agents: agents!, getConfig: () => handle.config() });
		},
	};
}
