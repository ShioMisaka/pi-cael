import { type Localized, localized } from "../../core/index.ts";
import type { SoundKind } from "./decision.ts";

/** The zh names of the three tones, so the preview feedback reads in the panel language. */
const KIND_ZH = {
	done: "完成",
	error: "出错",
	question: "问号",
} as const satisfies Record<SoundKind, string>;

/** Every toast attention itself can raise, each in both panel languages. Drawn text inside pi's own UI (the title) stays English. */
export const msgAttention = {
	previewed: (kind: SoundKind): Localized => localized(`Playing the ${kind} sound`, `播放${KIND_ZH[kind]}音`),
	cleared: (): Localized => localized("Title dot cleared", "已清除标题圆点"),
};
