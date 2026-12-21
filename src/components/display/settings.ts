import { bool, defineTable, localized as L, oneOf, type SettingsOf } from "../../core/index.ts";

/**
 * Compact tool rows' declaration table: the one place its settings exist. `enabled` is new in Cael —
 * the old status bar switched the whole plugin, so this namespace has no legacy key for it.
 */
export const DISPLAY_TABLE = defineTable({
	id: "display",
	title: L("Compact tool rows", "紧凑工具行"),
	summary: L("Every tool call renders as one compact row.", "每个工具调用各占一行紧凑显示。"),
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
			default: "all",
			options: ["all", "compact", "off"],
			legacy: ["display.tools"],
			label: L("Compact tool rows", "紧凑工具行"),
			description: L(
				"Which tools render as one compact row: every tool, MCP servers and other extensions included (all); only pi's eight built-in tools (read, bash, powershell, edit, write, grep, find, ls), the others untouched (compact); or none (off). Expanding a row always shows the tool's own full rendering.",
				"哪些工具各占一行紧凑显示：所有工具，包括 MCP 服务器和其他扩展的（all）；只有 pi 的八个内置工具（read、bash、powershell、edit、write、grep、find、ls），其他工具不受影响（compact）；都不（off）。展开后的行始终是该工具自己的完整渲染。",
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
