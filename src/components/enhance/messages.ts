import { type Localized, localized } from "../../core/index.ts";

// Counts past 999 switch to one decimal with a "k" suffix so a long context stays one short word;
// below that the exact number is more useful than an approximation.
function formatChars(chars: number): string {
	return chars < 1000 ? String(chars) : `${(chars / 1000).toFixed(1)}k`;
}

/** Every toast the enhancement flow can raise, each in both panel languages with its numbers embedded. Drawn text inside pi's own UI (the progress line) stays English. */
export const msgEnhance = {
	off: (): Localized => localized("Prompt enhancement is off", "提示词增强已关闭"),
	terminal: (): Localized => localized("Cael needs a terminal to enhance", "Cael 需要在终端里增强"),
	nothing: (): Localized => localized("Nothing to enhance", "没有可增强的内容"),
	isCommand: (): Localized => localized("Commands are not enhanced", "命令不做增强"),
	tooLong: (max: number): Localized =>
		localized(`Draft is too long to enhance (>${max} chars)`, `草稿太长，无法增强（超过 ${max} 字符）`),
	unknownModel: (ref: string): Localized =>
		localized(`Enhance model "${ref}" not found; using the current model`, `找不到增强模型 "${ref}"；改用当前模型`),
	noModel: (): Localized => localized("No model selected", "没有选择模型"),
	cancelled: (): Localized => localized("Prompt enhancement cancelled", "已取消提示词增强"),
	timedOut: (): Localized => localized("Prompt enhancement timed out", "提示词增强超时"),
	draftChanged: (): Localized => localized("Prompt not applied (draft changed)", "未应用改写（草稿已变化）"),
	unchanged: (): Localized => localized("The model returned your draft unchanged", "模型返回的草稿没有变化"),
	emptyReply: (): Localized => localized("Prompt enhancement failed (empty response)", "提示词增强失败（空回复）"),
	/** The reason is a provider's own message or a stop reason, so the pair is built per language at the call site. */
	failedWith: (reason: string): Localized =>
		localized(`Prompt enhancement failed (${reason})`, `提示词增强失败（${reason}）`),
	done: (elapsedMs: number, turnCount: number, chars: number): Localized => {
		const seconds = (elapsedMs / 1000).toFixed(1);
		if (turnCount === 0) return localized(`Prompt enhanced (${seconds}s)`, `提示词已增强（${seconds}s）`);
		const turns = turnCount === 1 ? "turn" : "turns";
		return localized(
			`Prompt enhanced (${seconds}s · ${turnCount} ${turns}, ${formatChars(chars)} chars)`,
			`提示词已增强（${seconds}s · ${turnCount} 轮，${formatChars(chars)} 字符）`,
		);
	},
};
