import { bool, defineTable, int, localized as L, oneOf, str, text } from "../../src/core/index.ts";

const range = (min: number, max: number, step: number) => ({ min, max, step });

/** A table with one row per type, a pair constraint, a nested legacy key and a user-only leaf. */
export const SAMPLE = defineTable({
	id: "sample",
	title: L("Sample", "示例"),
	summary: L("A table for tests.", "测试用的声明表。"),
	constraints: [
		{
			keys: ["low", "high"],
			holds: "at-most",
			message: L("low must not exceed high; both back to 50 / 80", "low 不能高于 high；两项回到 50 / 80"),
		},
	],
	settings: [
		bool({ key: "enabled", default: true, label: L("Enabled", "开关"), description: L("On or off.", "开或关。") }),
		int({
			key: "volume",
			default: 100,
			range: range(0, 100, 5),
			label: L("Volume", "音量"),
			description: L("Loudness.", "音量。"),
		}),
		oneOf({
			key: "mode",
			default: "compact",
			options: ["compact", "off"],
			label: L("Mode", "模式"),
			description: L("How rows render.", "行的渲染方式。"),
		}),
		str({
			key: "model",
			default: "",
			format: "model-ref",
			label: L("Model", "模型"),
			description: L("provider/modelId.", "provider/modelId。"),
		}),
		text({ key: "notes", default: "", label: L("Notes", "备注"), description: L("Free text.", "自由文本。") }),
		int({
			key: "low",
			default: 50,
			range: range(0, 100, 5),
			label: L("Low", "低"),
			description: L("First bound.", "第一个界。"),
		}),
		int({
			key: "high",
			default: 80,
			range: range(0, 100, 5),
			label: L("High", "高"),
			description: L("Second bound.", "第二个界。"),
		}),
		int({
			key: "ctx.turns",
			default: 3,
			range: range(1, 10, 1),
			legacy: ["sample.ctx.turns"],
			label: L("Turns", "轮数"),
			description: L("How many.", "几轮。"),
		}),
		bool({
			key: "flag",
			default: false,
			userOnly: true,
			label: L("Flag", "标记"),
			description: L("User only.", "仅用户级。"),
		}),
	],
});

/** A table whose legacy keys live under another name: its legacy paths sit directly under `piPrism`, not under its id. */
export const LEGACY_ELSEWHERE = defineTable({
	id: "statusBar",
	title: L("Status bar", "状态栏"),
	summary: L("A table whose legacy keys live under another name.", "旧键在别的名字下的声明表。"),
	settings: [
		int({
			key: "context.warn",
			default: 50,
			range: range(0, 100, 1),
			legacy: ["context.warn"],
			label: L("Warn", "警告"),
			description: L("Warn percent.", "警告百分比。"),
		}),
		bool({
			key: "enabled",
			default: true,
			legacy: ["enabled"],
			label: L("Enabled", "开关"),
			description: L("On or off.", "开或关。"),
		}),
	],
});
