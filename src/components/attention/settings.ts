import { bool, defineTable, int, localized as L, type SettingsOf } from "../../core/index.ts";

/**
 * Attention alerts' declaration table: the one place its settings exist, from which validation, the
 * panel and the generated docs all derive. The `legacy` paths are the old `piPrism.*` keys, which the
 * core falls back to when the new key is unset in the same file.
 */
export const ATTENTION_TABLE = defineTable({
	id: "attention",
	title: L("Attention alerts", "提醒"),
	summary: L("A sound and a title dot when a run ends.", "一轮运行结束时播放提示音并在终端标题上加圆点。"),
	constraints: [],
	settings: [
		bool({
			key: "enabled",
			default: true,
			legacy: ["attention.enabled"],
			label: L("Enabled", "开关"),
			description: L(
				"The master switch: alerts play and the dot shows only while this is on.",
				"总开关：只有开启时才播放提示音并显示圆点。",
			),
		}),
		bool({
			key: "sound",
			default: true,
			legacy: ["attention.sound"],
			label: L("Sound", "声音"),
			description: L(
				"A synthesised chime when a run ends; the terminal bell when no player is available.",
				"一轮结束时播放合成的提示音；没有可用播放器时退回终端响铃。",
			),
		}),
		int({
			key: "volume",
			default: 100,
			range: { min: 0, max: 100, step: 5 },
			legacy: ["attention.volume"],
			label: L("Volume", "音量"),
			description: L("0 to 100; 0 silences.", "0 到 100；0 为静音。"),
		}),
		bool({
			key: "title",
			default: true,
			legacy: ["attention.title"],
			label: L("Title dots", "标题圆点"),
			description: L(
				"A green dot for a completed run and a red one for an error, in the terminal title.",
				"在终端标题上标记：完成一轮是绿点，出错是红点。",
			),
		}),
	],
});

export type AttentionConfig = SettingsOf<typeof ATTENTION_TABLE>;
