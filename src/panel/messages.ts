import { type Localized, localized } from "../core/index.ts";

/**
 * Every string the panel shows or sends, in both panel languages. The English of the notices the
 * requirements quote is verbatim; the binding labels are the words the hint line is built from.
 */
export const msgPanel = {
	// Opening the panel.
	unknownId: (id: string): Localized => localized(`No entry named "${id}".`, `没有名为"${id}"的条目。`),
	terminalOnly: localized("The panel is available in the terminal only.", "面板只在终端模式下可用。"),
	failedToLoad: (reason: string): Localized =>
		localized(
			`The panel could not be loaded (${reason}). Run /reload to load it again.`,
			`面板加载失败（${reason}）。运行 /reload 重新加载。`,
		),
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
	locked: localized("unavailable", "不可用"),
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
	move: localized("move", "移动"),
	searchDone: localized("search done", "搜索完成"),
	searchKey: localized("search", "搜索"),
	quit: localized("quit", "退出"),
	back: localized("back", "返回"),
	open: localized("open", "打开"),
	toggle: localized("toggle", "开关"),

	// Editing (B5, B7) and reloading (B19).
	edit: localized("edit", "编辑"),
	run: localized("run", "执行"),
	choose: localized("choose", "选择"),
	save: localized("save", "保存"),
	yes: localized("yes", "确认"),
	cancel: localized("cancel", "取消"),
	resetAll: localized("reset all", "全部恢复"),
	resetHere: localized("reset", "恢复"),
	reload: localized("reload", "重载"),
	settingBusy: (label: string): Localized => localized(`${label} …`, `${label} …`),
	saved: (label: string, value: string): Localized =>
		localized(`${label} set to ${value}`, `${label} 已设为 ${value}`),
	notANumber: (raw: string): Localized => localized(`${raw} is not a whole number`, `${raw} 不是整数`),
	outOfRange: (min: number, max: number, value: number): Localized =>
		localized(`${value} is outside ${min}–${max}`, `${value} 超出 ${min}–${max}`),
	invalidFormat: (hint: Localized): Localized =>
		localized(`Not a valid value; expected ${hint.en}`, `不合法的值；应为 ${hint.zh}`),
	textInFile: (label: string, lines: number, path: string): Localized =>
		lines === 0
			? localized(`${label} is empty; set it in ${path}.`, `${label} 为空；在 ${path} 里设置。`)
			: localized(
					`${label} holds ${lines} lines; edit ${path} to change it.`,
					`${label} 有 ${lines} 行；到 ${path} 里修改。`,
				),
	confirmResetOne: (label: string, scope: string, value: string): Localized =>
		localized(
			`Clear ${label} in the ${scope} file? It falls back to ${value}.`,
			`清除 ${scope} 文件里的 ${label}？它会回落到 ${value}。`,
		),
	confirmResetAll: (title: string, scope: string): Localized =>
		localized(`Clear every ${title} key in the ${scope} file?`, `清除 ${scope} 文件里 ${title} 的全部键？`),
	textLoss: (label: string, lines: number): Localized =>
		localized(`${label} holds ${lines} lines; they will be lost.`, `${label} 有 ${lines} 行；它们会丢失。`),
	cleared: (label: string): Localized => localized(`${label} cleared`, `${label} 已清除`),
	clearedAll: (title: string, count: number): Localized =>
		localized(`${title}: ${count} keys cleared`, `${title}：已清除 ${count} 个键`),
	running: (label: string): Localized => localized(`${label} …`, `${label} …`),
	ran: (label: string): Localized => localized(`${label} done`, `${label} 完成`),
	noAnswer: (title: string): Localized => localized(`${title} did not answer.`, `${title} 没有应答。`),
	readOnlyFirst: (path: string): Localized => localized(`Read-only until ${path} is fixed.`, `${path} 修好之前只读。`),
	reloadQuestion: localized("Reload pi now?", "现在重载 pi？"),
	reloadConsequences: [
		localized(
			"pi reloads every extension, keybinding and context file.",
			"pi 会重新加载所有扩展、键位和上下文文件。",
		),
		localized("A prompt enhancement in progress is cancelled.", "进行中的提示词增强会被取消。"),
		localized("In-memory state such as the tps history is lost.", "各组件在内存里的状态（如 tps 历史）会丢。"),
	],
	reloadBusy: localized(
		"The agent is running; the reload happens after this run.",
		"agent 正在运行；本轮结束后自动重载。",
	),
	reloadingAfterRun: localized("Reloading after this run", "本轮结束后重载"),
	commands: (names: string): Localized => localized(`Commands: ${names}`, `命令：${names}`),

	// The description area of a setting (B4).
	originFile: (scope: string): Localized => localized(`It comes from the ${scope} file.`, `它来自 ${scope} 文件。`),
	notSetHere: (scope: string): Localized =>
		localized(
			`Not set in the ${scope} file; editing it adds an override there.`,
			`${scope} 文件里没有这一项；改它就是在该文件里新增覆盖。`,
		),
	overridden: localized(
		"It comes from the Project file, so clearing it in User has no effect. Press Tab to switch to Project.",
		"它来自项目文件，在用户作用域清除它没有用。按 Tab 切到项目作用域。",
	),
	legacyOrigin: (key: string): Localized =>
		localized(`This value comes from the legacy key piPrism.${key}.`, `这个值来自旧键 piPrism.${key}。`),
	setInProject: localized("set in Project scope", "来自项目作用域"),

	notAnOption: (raw: string): Localized => localized(`${raw} is not one of the options`, `${raw} 不在可选项里`),
	defaultValueIs: localized("That is the default.", "那就是默认值。"),
	starDiffers: localized("* differs from the default", "* 表示偏离默认值"),
	userOnlyRow: localized("This setting lives in the user file only.", "这项设置只存在于用户文件。"),
	actionsHere: localized("The entry's own actions.", "这个条目自己的操作。"),
	legacyValue: localized("That value comes from a legacy key.", "那个值来自旧键。"),
	typeHint: localized("Type; Backspace erases; Enter saves, Esc cancels", "输入；退格删除；回车保存，Esc 取消"),
	enterSave: localized("Enter saves, h and l step, Esc cancels", "回车保存，h/l 步进，Esc 取消"),

	// Migration, the about and welcome pages, and the startup notices (B13, B18, section 9).
	migrating: (count: number): Localized => localized(`Migrating ${count} settings …`, `正在迁移 ${count} 项设置 …`),
	migrated: (count: number): Localized =>
		count === 1
			? localized("Migrated 1 setting", "已迁移 1 项设置")
			: localized(`Migrated ${count} settings`, `已迁移 ${count} 项设置`),
	confirmMigrate: (count: number, scope: string): Localized =>
		localized(
			`Copy ${count} legacy values to their cael keys in the ${scope} file?`,
			`把 ${count} 个旧键的值复制到 ${scope} 文件里的 cael 键？`,
		),
	legacyStays: localized("The old keys under piPrism stay as they are.", "piPrism 下的旧键保持不变。"),
	legacyNotice: localized(
		'Legacy settings under "piPrism" are in effect. Open /cael to migrate.',
		'"piPrism" 下的旧设置仍在生效。打开 /cael 迁移。',
	),
	oldStatusBar: (version: string): Localized =>
		version === ""
			? localized(
					"pi-prism-status-bar is installed next to Cael. Update it to 0.8.0.",
					"pi-prism-status-bar 与 Cael 同时安装着。请更新到 0.8.0。",
				)
			: localized(
					`pi-prism-status-bar ${version} is installed next to Cael. Update it to 0.8.0.`,
					`pi-prism-status-bar ${version} 与 Cael 同时安装着。请更新到 0.8.0。`,
				),
	caelVersion: localized("Cael", "Cael"),
	piVersion: localized("pi", "pi"),
	protocolVersion: localized("Protocol", "协议"),
	userFile: localized("User file", "用户文件"),
	projectFile: localized("Project file", "项目文件"),
	trust: localized("Project trust", "项目信任"),
	trustedYes: localized("trusted", "受信任"),
	trustedNo: localized("not trusted", "未受信任"),
	untrustedShort: localized("untrusted", "未受信任"),
	language: localized("language", "语言"),
	languageHint: localized("Enter chooses the panel's language; it applies at once.", "回车选择面板语言；立即生效。"),
	factHint: localized(
		"Versions, files and the project's trust, as pi sees them right now.",
		"版本、文件和项目的信任状态。",
	),
	commandsHint: localized(
		"Shown for reference: Cael updates and removes itself only from the command line.",
		"仅供参考：Cael 只在命令行里更新和卸载自己。",
	),
	anyKey: localized("any key", "任意键"),
	welcomeComponents: localized(
		"It brings these components, each switched on or off from this panel with Enter:",
		"它带来这些组件，都可以在本面板里用回车开关：",
	),
	welcomeHow: localized(
		"j and k move, l opens an entry, Enter switches it, / searches, Tab changes the scope, h goes back and q closes.",
		"j/k 移动，l 进入条目，回车开关，/ 搜索，Tab 切换作用域，h 返回，q 关闭。",
	),
	welcomeOnce: localized("This page shows once.", "此页只显示一次。"),

	// Plugins (E2–E4, N5).
	openCard: localized("Open card", "打开卡片"),
	update: localized("Update", "更新"),
	uninstall: localized("Uninstall", "卸载"),
	switchAddress: localized("Switch address", "换成新地址"),
	cancelOp: localized("cancel", "取消"),
	upgradePlugin: localized(
		"This plugin speaks an older protocol; update it to edit it here.",
		"这个插件的协议版本较旧；更新后才能在这里编辑。",
	),
	upgradeCael: localized(
		"This plugin speaks a newer protocol; update Cael to edit it here.",
		"这个插件的协议版本较新；更新 Cael 后才能在这里编辑。",
	),
	unknownProtocol: localized(
		"This plugin did not say which protocol it speaks; its page is read-only.",
		"这个插件没有说明协议版本；此页只读。",
	),
	projectPlugin: localized(
		"This plugin is declared by the project, so the panel neither installs, updates nor removes it; edit the project's settings file.",
		"这个插件由项目声明，面板不安装、更新也不卸载它；请改项目的设置文件。",
	),
	confirmInstall: (name: string): Localized => localized(`Install ${name}?`, `安装 ${name}？`),
	confirmUpdate: (name: string): Localized => localized(`Update ${name}?`, `更新 ${name}？`),
	confirmUninstall: (name: string): Localized =>
		localized(`Remove ${name}? Its settings stay in the file.`, `卸载 ${name}？它的设置会留在文件里。`),
	confirmSwitch: (from: string, to: string): Localized =>
		localized(`Move the install from ${from} to ${to}?`, `把安装从 ${from} 换到 ${to}？`),
	installed: (name: string): Localized => localized(`Installed ${name}.`, `已安装 ${name}。`),
	updated: (name: string): Localized => localized(`Updated ${name}.`, `已更新 ${name}。`),
	upToDate: (name: string): Localized => localized(`${name} is already up to date.`, `${name} 已是最新。`),
	removed: (name: string): Localized =>
		localized(`Removed ${name}. Its settings stay.`, `已卸载 ${name}。它的设置保留。`),
	opCancelled: localized("Cancelled.", "已取消。"),
	opFailed: (detail: string, command: string): Localized =>
		localized(`Failed: ${detail}. Run it by hand: ${command}`, `失败：${detail}。可以手动执行：${command}`),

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
