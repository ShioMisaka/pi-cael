import { type Localized, localized } from "../core/index.ts";

export interface ManifestEntry {
	readonly id: string;
	readonly kind: "component";
	readonly title: Localized;
	readonly summary: Localized;
}

/** Cael's own components, for the panel's home rows that get no answer. The panel never imports a component. */
export const MANIFEST: readonly ManifestEntry[] = [
	{
		id: "enhance",
		kind: "component",
		title: localized("Prompt enhance", "提示词增强"),
		summary: localized("Improves the draft before it is sent.", "发送前改进草稿。"),
	},
	{
		id: "display",
		kind: "component",
		title: localized("Compact tool rows", "紧凑工具行"),
		summary: localized("Shows each built-in tool call as one row.", "每个内置工具调用只占一行。"),
	},
	{
		id: "attention",
		kind: "component",
		title: localized("Attention alerts", "提醒"),
		summary: localized(
			"Plays a sound and marks the title when a run ends.",
			"一轮运行结束时播放提示音并在标题上加标记。",
		),
	},
];
