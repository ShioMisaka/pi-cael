// The one facade of the core: anything outside `src/core/` imports nothing but this index, so the modules
// behind it can be rearranged without touching callers (`test/boundaries.test.ts` enforces the door). Later
// tasks add their sub-facades here.

export { type AgentCounts, type AgentTracker, createAgentTracker } from "./agents.ts";
export { fit, type Seg, seg } from "./segments.ts";
export { bar, cleanName, fmtDuration, fmtTokens, glyph, ICONS, NF, statusRule } from "./text.ts";
export {
	type Brush,
	blockBrush,
	blockStyle,
	frameColor,
	plainBrush,
	powerline,
	safeFg,
	tokenColor,
} from "./theme.ts";
export { lowestThinkingLevel, type ReasoningCapable, THINKING_LEVELS, type ThinkingLevel } from "./thinking.ts";
export { SYSTEM_TIMERS, type Timers } from "./timers.ts";
export { CORE_VERSION } from "./version.ts";
