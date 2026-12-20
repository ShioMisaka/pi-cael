import { type Localized, localized } from "../core/index.ts";

/**
 * Every string the panel shows or sends, in both panel languages. The English of the notices the
 * requirements quote is verbatim; the binding labels are the words the hint line is built from.
 */
export const msgPanel = {
	// Opening the panel.
	unknownId: (id: string): Localized => localized(`No entry named "${id}".`, `没有名为"${id}"的条目。`),
	terminalOnly: localized("The panel is available in the terminal only.", "面板只在终端模式下可用。"),
	readOnly: (path: string): Localized =>
		localized(
			`${path} is not valid JSON; the panel is read-only until it is fixed.`,
			`${path} 不是合法的 JSON；修好之前面板只读。`,
		),
	changedApplied: localized("settings.json changed; applied", "settings.json 已变更；已应用"),
	outsideChange: (key: string, value: string): Localized =>
		localized(`${key} was changed outside the panel; using ${value}`, `${key} 在面板之外被改过；现在用的是 ${value}`),
	needReload: (count: number): Localized =>
		count === 1
			? localized("1 setting needs a reload", "1 项设置需要重载")
			: localized(`${count} settings need a reload`, `${count} 项设置需要重载`),
	caelPrefix: "cael: ",

	// The home page.
	components: localized("Components", "组件"),
	plugins: localized("Plugins", "插件"),
	about: localized("About", "关于"),
	legacyRow: localized('Legacy settings under "piPrism" are in effect', '"piPrism" 下的旧设置仍在生效'),
	legacySummary: (scope: string): Localized =>
		localized(
			`Migrate copies the values under piPrism to their cael keys in the ${scope} file; the old keys stay.`,
			`迁移把 piPrism 下的值复制到 ${scope} 文件里的 cael 键；旧键保留。`,
		),
	migrate: localized("Migrate", "迁移"),
	on: localized("on", "开"),
	off: localized("off", "关"),
	modified: (count: number): Localized => localized(`${count} modified`, `已改 ${count} 项`),
	notInstalled: localized("not installed", "未安装"),
	notLoaded: localized("not loaded", "未加载"),
	unconfirmed: localized("unconfirmed", "未确认"),
	install: localized("install", "安装"),
	notInstalledSummary: (source: string): Localized =>
		localized(`Not installed yet; Enter installs it from ${source}.`, `尚未安装；回车从 ${source} 安装。`),
	silent: (title: string): Localized => localized(`${title} did not answer the panel.`, `${title} 没有应答面板。`),
	silentReasons: localized(
		"It may be switched off in pi config, have failed to load, be too old for this protocol, or await a reload since it was installed.",
		"可能是被 pi config 关掉、加载出错、版本太旧不认识协议，或安装之后还没重载。",
	),
	unconfirmedSummary: localized(
		"Not confirmed within this window; the next refresh updates it.",
		"本次窗口内未确认；下次刷新会更新。",
	),
	search: localized("Search", "搜索"),
	scope: localized("Scope", "作用域"),
	scopeKey: localized("scope", "作用域"),
	user: localized("User", "用户"),
	project: localized("Project", "项目"),
	/** The source column spells the scopes in lower case, as a file would. */
	userScope: localized("user", "用户"),
	projectScope: localized("project", "项目"),
	untrustedProject: localized(
		"This project is not trusted, so its settings file is neither read nor written. Run /trust to trust it.",
		"这个项目未受信任，它的设置文件既不读也不写。执行 /trust 保存信任决定。",
	),
	welcome: localized("Welcome", "欢迎"),
	error: localized("error", "出错"),
	starDiffers: localized("* differs from the default", "* 表示偏离默认值"),
	resetEntryHere: (title: string): Localized =>
		localized(`Reset ${title} in this scope`, `在当前作用域恢复 ${title} 的默认值`),
	files: localized("Files", "文件"),
	none: localized("(none)", "（无）"),
	defaultValue: localized("default", "默认"),
	range: localized("range", "范围"),
	step: localized("step", "步长"),
	compactRow: (ident: string, state: string, modified: string): Localized =>
		localized(
			`${ident} · ${state}${modified === "" ? "" : ` · ${modified}`}`,
			`${ident} · ${state}${modified === "" ? "" : ` · ${modified}`}`,
		),
	aboutSummary: (version: string): Localized =>
		localized(`Versions, files and the language. Cael ${version}.`, `版本、文件和语言。Cael ${version}。`),
	tooNarrow: localized("Cael needs at least 40 columns", "Cael 需要至少 40 列"),

	// Binding labels: the hint line is these, each behind its key.
	typeToSearch: localized("type to search", "输入以搜索"),
	back: localized("back", "返回"),
	open: localized("open", "打开"),
	toggle: localized("toggle", "开关"),

	// Operation feedback in the hint line.
	toggling: (title: string, next: string): Localized => localized(`${title}: ${next} …`, `${title}：${next} …`),
	toggled: (title: string, state: string): Localized => localized(`${title} is ${state}`, `${title} 现在${state}`),
	writeFailed: (path: string, reason: string): Localized =>
		localized(`Could not write ${path}: ${reason}`, `无法写入 ${path}：${reason}`),
	/** The toggle landed in the current scope, but a higher-priority file still decides the effective value. */
	stillOverridden: (title: string, scope: string): Localized =>
		localized(
			`${title} did not change: the ${scope} file's value wins over the current scope. Press Tab to switch scope.`,
			`${title} 没有变化：${scope} 文件的值优先于当前作用域。按 Tab 切换作用域。`,
		),
};
