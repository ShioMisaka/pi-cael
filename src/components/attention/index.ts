// The attention subsystem's one facade: everything outside `src/components/attention/` imports from
// here only (`test/boundaries.test.ts` enforces the door).

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { runFeature } from "../../core/index.ts";
import { type AttentionDeps, attentionFeature } from "./feature.ts";

export { type AttentionController, type AttentionIO, createAttention } from "./controller.ts";
export type { Mark, SoundKind } from "./decision.ts";
export { type AttentionDeps, attentionFeature } from "./feature.ts";
export { msgAttention } from "./messages.ts";
export { ATTENTION_TABLE, type AttentionConfig } from "./settings.ts";

/** The entry's whole wiring: one call, from the guarded `start()`. */
export function attention(pi: ExtensionAPI, deps: Partial<AttentionDeps> = {}): void {
	runFeature(pi, attentionFeature(deps));
}
