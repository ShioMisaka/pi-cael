import {
	bool,
	defineTable,
	int,
	localized as L,
	oneOf,
	type SettingsOf,
	str,
	THINKING_LEVELS,
	text,
} from "../../core/index.ts";

/**
 * Prompt enhance's declaration table: the one place its settings exist. `enabled` is the only
 * `requiresReload` row in Cael (B10): the shortcut and the command register with the session.
 */
export const ENHANCE_TABLE = defineTable({
	id: "enhance",
	title: L("Prompt enhance", "提示词增强"),
	summary: L("Alt+E rewrites your draft as a clearer prompt.", "Alt+E 把草稿改写成更清楚的提示词。"),
	constraints: [],
	settings: [
		bool({
			key: "enabled",
			default: true,
			requiresReload: true,
			legacy: ["enhance.enabled"],
			label: L("Enabled", "开关"),
			description: L(
				"Registers Alt+E and /enhance; a change takes effect after /reload.",
				"登记 Alt+E 和 /enhance；改动要等 /reload 之后生效。",
			),
		}),
		str({
			key: "model",
			default: "",
			format: "model-ref",
			legacy: ["enhance.model"],
			label: L("Model", "模型"),
			description: L(
				"The model as provider/modelId; empty means the session's model, and an unknown id falls back to it with a warning.",
				"模型写作 provider/modelId；留空用当前会话模型，未知的 id 会退回当前模型并提示。",
			),
		}),
		oneOf({
			key: "thinking",
			default: "lowest",
			options: ["lowest", ...THINKING_LEVELS],
			legacy: ["enhance.thinking"],
			label: L("Thinking depth", "思考深度"),
			description: L(
				"lowest asks for the least reasoning the model supports; the other names are pi's thinking levels.",
				"lowest 表示只要模型支持的最少思考；其余选项是 pi 的思考等级。",
			),
		}),
		bool({
			key: "context.enabled",
			default: true,
			legacy: ["enhance.context.enabled"],
			label: L("Attach conversation", "附带对话"),
			description: L(
				"Attaches the recent conversation; it goes to the provider the Model names, which may not be the session's provider.",
				"附带最近的对话；这些内容发给模型一项指定的服务商，未必是当前会话的服务商。",
			),
		}),
		int({
			key: "context.turns",
			default: 3,
			range: { min: 1, max: 10, step: 1 },
			legacy: ["enhance.context.turns"],
			label: L("Turns", "轮数"),
			description: L("How many completed turns may be attached.", "最多附带多少轮已完成的对话。"),
		}),
		int({
			key: "context.maxChars",
			default: 8000,
			range: { min: 1000, max: 20000, step: 500 },
			legacy: ["enhance.context.maxChars"],
			label: L("Character budget", "字符预算"),
			description: L(
				"The budget for the attached turns, the draft included.",
				"附带对话的字符预算，草稿本身也计入。",
			),
		}),
		text({
			key: "systemPrompt",
			default: "",
			legacy: ["enhance.systemPrompt"],
			label: L("Custom prompt", "自定义提示词"),
			description: L(
				"Replaces the built-in instructions; edited in settings.json only, and the prompt file wins when both have a value.",
				"替换内置的改写规则；只能在 settings.json 里编辑，提示词文件有内容时以文件为准。",
			),
		}),
		str({
			key: "promptFile",
			default: "",
			legacy: ["enhance.promptFile"],
			label: L("Prompt file", "提示词文件"),
			description: L(
				"A text file with the instructions, relative to pi's starting directory; ~ is not expanded.",
				"存放改写规则的文本文件，相对 pi 的启动目录；不展开 ~。",
			),
		}),
	],
});

export type EnhanceConfig = SettingsOf<typeof ENHANCE_TABLE>;
