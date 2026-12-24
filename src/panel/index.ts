// The one facade of the panel: the tests reach its files only through here (`test/boundaries.test.ts`). The
// entry is the one import that does not: it loads feature.ts, the startup path, so the UI this facade
// re-exports stays out of pi's way until /cael runs.

export {
	CATALOG,
	type CatalogEntry,
	STATUS_BAR_LEGACY_SOURCE,
	STATUS_BAR_SOURCE,
	STATUS_BAR_TABLE_DATA,
} from "./catalog.ts";
export {
	type Collected,
	collect,
	opened,
	type PanelDeps,
	packageSources,
	refreshed,
} from "./collect.ts";
export { type PanelComponent, type PanelHost, panelComponent } from "./component.ts";
export { completions, type PanelFeatureDeps, panelFeature } from "./feature.ts";
export {
	activeBindings,
	type Binding,
	confirmReload,
	type Env,
	type Key,
	type KeyNames,
	keyName,
	keyNamesOf,
	type Literal,
	labelled,
	lockedOn,
	matches,
	type PageModule,
	pageModule,
	printable,
	registerMode,
	registerPage,
	rowCount,
} from "./keys.ts";
export { MANIFEST, type ManifestEntry } from "./manifest.ts";
export { msgPanel } from "./messages.ts";
export { confirmMigrate, migrateTables, migrateTasks, migrationPatches } from "./migrate.ts";
export {
	bodyHeight,
	type Data,
	type Entry,
	entryOf,
	type Hint,
	init,
	invalidPath,
	legacyInEffect,
	type Mode,
	type Model,
	type Page,
	type Port,
	pageEntry,
	reloadCount,
	type Scope,
	type Task,
} from "./model.ts";
export { oldStatusBar } from "./notices.ts";
export {
	type Command,
	classify,
	type ExecResult,
	OP_TIMEOUT_MS,
	type OpOutcome,
	type OpResult,
	opCommand,
	type PiBinary,
	type PluginOp,
	piBinary,
	shortSource,
	shown,
	switchSource,
	UP_TO_DATE,
} from "./ops.ts";
export { aboutRows, panelEntry, welcomeRows } from "./pages/about.ts";
export { editTasks, fallTo, fallToText, inScopeFile, resetTasks, scopeLabel } from "./pages/edits.ts";
export { HOME, homeRows, matchesSearch, toggleTasks } from "./pages/home.ts";
export { describe as describeHome, homeView, versionLabel } from "./pages/home-view.ts";
export { MODE, modesView, openEdit, pairViolation, validate } from "./pages/modes.ts";
export { confirmInstall, installable, PLUGIN_IDS, pluginAction, pluginActions, pluginLocked } from "./pages/plugins.ts";
export {
	actionsOf,
	confirmResetAll,
	confirmResetOne,
	SETTINGS,
	type SettingsRow,
	settingsRows,
} from "./pages/settings.ts";
export { describe as describeSettings, settingsView } from "./pages/settings-view.ts";
export { displayValue, effectiveValue, lineCount, rowTakes, takesLine } from "./pages/values.ts";
export { PANEL_TABLE, type PanelConfig } from "./settings.ts";
export { accentOf, type Frame, type Mark, type Painter, paint, painterOf, type Span, spans } from "./ui/paint.ts";
export { compact, fit, rule, wrap } from "./ui/text.ts";
export { type Result, update } from "./update.ts";
export { hintLine, narrow, view } from "./view.ts";
