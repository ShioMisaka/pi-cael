import type { Localized } from "../core/index.ts";

export interface ManifestEntry {
	readonly id: string;
	readonly kind: "component";
	readonly title: Localized;
	readonly summary: Localized;
}

/** Cael's own components, for the panel's home rows that get no answer. It duplicates the tables' titles on purpose: the panel never imports a component. */
export const MANIFEST: readonly ManifestEntry[] = [
	{
		id: "enhance",
		kind: "component",
		title: { en: "Prompt enhance", zh: "提示词增强" },
		summary: { en: "Alt+E rewrites your draft as a clearer prompt.", zh: "Alt+E 把草稿改写成更清楚的提示词。" },
	},
	{
		id: "display",
		kind: "component",
		title: { en: "Compact tool rows", zh: "紧凑工具行" },
		summary: { en: "Pi's built-in tools render as one compact row each.", zh: "pi 的内置工具各占一行紧凑显示。" },
	},
	{
		id: "attention",
		kind: "component",
		title: { en: "Attention alerts", zh: "提醒" },
		summary: { en: "A sound and a title dot when a run ends.", zh: "一轮运行结束时播放提示音并在终端标题上加圆点。" },
	},
];
