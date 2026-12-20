import { bool, defineTable, LANGUAGE_DEF, localized, type SettingsOf } from "../core/index.ts";

/**
 * Cael's own settings, both user-only on purpose: the language the panel and the notices speak, and the
 * one-time welcome, belong to the user and must never be chosen by a project's file (B14, B20).
 */
export const PANEL_TABLE = defineTable({
	id: "panel",
	title: localized("Panel", "面板"),
	summary: localized(
		"Cael's own settings; they never count as modified.",
		"Cael 自己的设置，不计入任何条目的已修改数。",
	),
	settings: [
		LANGUAGE_DEF,
		bool({
			key: "welcomeShown",
			default: false,
			userOnly: true,
			label: localized("Welcome shown", "已看过欢迎"),
			description: localized("Set once the welcome page has been seen.", "看过欢迎页之后为真。"),
		}),
	],
});

/** `{ language, welcomeShown }`, derived from the table. */
export type PanelConfig = SettingsOf<typeof PANEL_TABLE>;
