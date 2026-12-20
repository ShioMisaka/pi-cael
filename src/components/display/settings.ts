import { bool, defineTable, localized as L, oneOf, type SettingsOf } from "../../core/index.ts";

/**
 * Compact tool rows' declaration table: the one place its settings exist. `enabled` is new in Cael —
 * the old status bar switched the whole plugin, so this namespace has no legacy key for it.
 */
export const DISPLAY_TABLE = defineTable({
	id: "display",
	title: L("Compact tool rows", "紧凑工具行"),
	summary: L("Pi's built-in tools render as one compact row each.", "pi 的内置工具各占一行紧凑显示。"),
	constraints: [],
	settings: [
		bool({
			key: "enabled",
			default: true,
			label: L("Enabled", "开关"),
			description: L(
				"Off shows pi's own tool rows and working status again.",
				"关闭后恢复 pi 自己的工具行和工作状态。",
			),
		}),
		oneOf({
			key: "tools",
			default: "compact",
			options: ["compact", "off"],
			legacy: ["display.tools"],
			label: L("Compact tool rows", "紧凑工具行"),
			description: L(
				"Only pi's eight built-in tools (read, bash, powershell, edit, write, grep, find, ls) render as one compact row each; other tools are never touched, and expanding a row shows pi's own rendering.",
				"只有 pi 的八个内置工具（read、bash、powershell、edit、write、grep、find、ls）各占一行紧凑显示；其他工具不受影响，展开后的行是 pi 自己的渲染。",
			),
		}),
		oneOf({
			key: "icons",
			default: "nerd",
			options: ["nerd", "ascii"],
			legacy: ["icons"],
			label: L("Icons", "图标"),
			description: L(
				"Choose ascii for a terminal without a Nerd Font; independent of the status bar's Icons.",
				"终端没有 Nerd Font 时选 ascii；与状态栏的图标设置互相独立。",
			),
		}),
		bool({
			key: "thinking",
			default: true,
			legacy: ["display.thinking"],
			label: L("Thinking status", "思考状态"),
			description: L(
				"Shows Thinking… Ns in pi's working status while the model streams thinking.",
				"模型流出思考内容时，在 pi 的工作状态里显示 Thinking… Ns。",
			),
		}),
	],
});

export type DisplayConfig = SettingsOf<typeof DISPLAY_TABLE>;
