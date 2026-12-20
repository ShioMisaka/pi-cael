// The one facade of the core: anything outside `src/core/` imports nothing but this index, so the modules
// behind it can be rearranged without touching callers (`test/boundaries.test.ts` enforces the door). Later
// tasks add their sub-facades here.

export { type AgentCounts, type AgentTracker, createAgentTracker } from "./agents.ts";
export { type Lang, type Localized, localized, msgSettings, pickText, showValue } from "./i18n/index.ts";
export { fit, type Seg, seg } from "./segments.ts";
export {
	bool,
	CAEL_ROOT,
	type Check,
	type ConfigOf,
	checkValue,
	defineTable,
	deleteLeaf,
	FORMATS,
	fullKey,
	getLeaf,
	type Issue,
	int,
	LEGACY_ROOT,
	mergedLayers,
	type Origin,
	oneOf,
	type PairConstraint,
	type Range,
	type ReadOptions,
	type Resolved,
	readScopeFiles,
	resolveTable,
	type Scope,
	type ScopeFiles,
	type SettingDef,
	type SettingLayer,
	type SettingsOf,
	type SettingsPaths,
	type SettingTable,
	type SettingType,
	type SettingValue,
	scopeLayers,
	setLeaf,
	settingsPaths,
	str,
	text,
} from "./settings/index.ts";
export {
	type FileState,
	formatJson,
	type JsonObject,
	LockBusyError,
	type LockIo,
	type LockPolicy,
	openSettingsStore,
	PI_LOCK,
	parseJson,
	readJsonFile,
	type SettingsStore,
	type StoreIo,
	type StoreOptions,
	type WriteFailure,
	type WriteResult,
	withFileLock,
} from "./store/index.ts";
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
