# pi-cael

给 [pi](https://pi.dev) 编码代理的提示词增强、紧凑工具行和提醒，各自是可以单独开关的入口；另有 `/cael` 设置面板，用来改每一项设置、管理 Cael 的插件。

问题和反馈请到 [issue tracker](https://github.com/ShioMisaka/pi-cael/issues)。

## 安装

```sh
pi install git:github.com/ShioMisaka/pi-cael
pi install git:github.com/ShioMisaka/pi-cael-status-bar
```

第二行是状态栏插件，可选：它单独也能用，继续读旧的 `piPrism.*` 键，有自己的 `/cael:status-bar` 命令；两者都装了之后，Cael 会把它列在面板里。

要求：pi 1.10.0 及以上，Node 22.19 及以上，`PATH` 上有 `git`（上面的安装要用）。Nerd Font 可选——选 `ascii` 图标就全是普通字符。

## 你会得到什么

| 入口 | 做什么 | 命令 |
| --- | --- | --- |
| 提示词增强（`enhance`） | 发送前把编辑器里的草稿改写成更清楚的提示词 | `Alt+E`、`/enhance` |
| 紧凑工具行（`display`） | 每个工具调用各占一行，MCP 服务器和其他扩展的工具也在内；按 pi 自己的键展开 | — |
| 提醒（`attention`） | 一轮运行结束时播放提示音、在标题上加标记 | — |
| 面板 | 每个入口的每一项设置，搜索、作用域、恢复默认、插件操作 | `/cael`、`/cael <标识>` |
| 状态栏（`statusBar`，插件） | pi 的三行状态栏，带每秒 token 数的仪表 | `/cael:status-bar` |

每个入口都能在面板里选中后按回车立刻关掉。唯一的例外是命令和快捷键：pi 没有注销它们的接口，要到下一次重载才从列表里消失；需要的时候面板会说明。

面板在终端中间以带边框的窗口打开，宽度随内容需要，高度正好等于内容，按键仿照 vim：`j`、`k` 移动，`gg`、`G` 跳到首行和末行，`l` 进入条目或开始编辑设置，`h` 返回，`q` 关闭面板，`/` 搜索——直接打字不再触发搜索。有开关的行（组件、布尔设置）上回车是切换，其他行上回车是进入、编辑或执行；`x` 恢复光标处的设置，`Tab` 切换作用域，`Ctrl+L` 重载。方向键和 `Esc` 的作用不变；提示行里写的是上面这些键。

## 设置

每个入口一张表。值可以写在用户文件（`~/.pi/agent/settings.json`）里，项目受信任时也可以写在项目的 `.pi/settings.json` 里；项目的值优先，面板会显示每个生效值来自哪里。标了"需要重载"的设置要到 `/reload` 之后才生效，其余的改了立刻生效。

<!-- settings:zh:start -->
### 提示词增强

| 键 | 默认值 | 取值 | 旧键 | 含义 |
| --- | --- | --- | --- | --- |
| `cael.enhance.enabled` | 开 |  | `piPrism.enhance.enabled` | 登记 Alt+E 和 /enhance；改动要等 /reload 之后生效。 |
| `cael.enhance.model` | （无） | provider/modelId | `piPrism.enhance.model` | 模型写作 provider/modelId；留空用当前会话模型，未知的 id 会退回当前模型并提示。 |
| `cael.enhance.thinking` | lowest | lowest · off · minimal · low · medium · high · xhigh · max | `piPrism.enhance.thinking` | lowest 表示只要模型支持的最少思考；其余选项是 pi 的思考等级。 |
| `cael.enhance.context.enabled` | 开 |  | `piPrism.enhance.context.enabled` | 附带最近的对话；这些内容发给模型一项指定的服务商，未必是当前会话的服务商。 |
| `cael.enhance.context.turns` | 3 | 1–10 | `piPrism.enhance.context.turns` | 最多附带多少轮已完成的对话。 |
| `cael.enhance.context.maxChars` | 8000 | 1000–20000 | `piPrism.enhance.context.maxChars` | 附带对话的字符预算，草稿本身也计入。 |
| `cael.enhance.systemPrompt` | （无） |  | `piPrism.enhance.systemPrompt` | 替换内置的改写规则；只能在 settings.json 里编辑，提示词文件有内容时以文件为准。 |
| `cael.enhance.promptFile` | （无） |  | `piPrism.enhance.promptFile` | 存放改写规则的文本文件，相对 pi 的启动目录；不展开 ~。 |

### 紧凑工具行

| 键 | 默认值 | 取值 | 旧键 | 含义 |
| --- | --- | --- | --- | --- |
| `cael.display.enabled` | 开 |  |  | 关闭后恢复 pi 自己的工具行和工作状态。 |
| `cael.display.tools` | all | all · compact · off | `piPrism.display.tools` | 哪些工具各占一行紧凑显示：所有工具，包括 MCP 服务器和其他扩展的（all）；只有 pi 的八个内置工具（read、bash、powershell、edit、write、grep、find、ls），其他工具不受影响（compact）；都不（off）。展开后的行始终是该工具自己的完整渲染。 |
| `cael.display.icons` | nerd | nerd · ascii | `piPrism.icons` | 终端没有 Nerd Font 时选 ascii；与状态栏的图标设置互相独立。 |
| `cael.display.thinking` | 开 |  | `piPrism.display.thinking` | 模型流出思考内容时，在 pi 的工作状态里显示 Thinking… Ns。 |

### 提醒

| 键 | 默认值 | 取值 | 旧键 | 含义 |
| --- | --- | --- | --- | --- |
| `cael.attention.enabled` | 开 |  | `piPrism.attention.enabled` | 总开关：只有开启时才播放提示音并显示圆点。 |
| `cael.attention.sound` | 开 |  | `piPrism.attention.sound` | 一轮结束时播放合成的提示音；没有可用播放器时退回终端响铃。 |
| `cael.attention.volume` | 100 | 0–100 | `piPrism.attention.volume` | 0 到 100；0 为静音。 |
| `cael.attention.title` | 开 |  | `piPrism.attention.title` | 在终端标题上标记：完成一轮是绿点，出错是红点。 |

### 面板

| 键 | 默认值 | 取值 | 含义 |
| --- | --- | --- | --- |
| `cael.panel.language` | en | en · zh | 通知和面板的语言。 |
| `cael.panel.welcomeShown` | 开 |  | 看过欢迎页之后为真。 |

### 状态栏

| 键 | 默认值 | 取值 | 旧键 | 含义 |
| --- | --- | --- | --- | --- |
| `cael.statusBar.enabled` | 开 |  | `piPrism.enabled` | 总开关：关闭后立即把页脚还给 pi。 |
| `cael.statusBar.icons` | nerd | nerd · ascii | `piPrism.icons` | 状态栏用 Nerd Font 字形还是纯 ASCII。 |
| `cael.statusBar.style` | blocks | blocks · plain | `piPrism.style` | 色块还是纯文本；ascii 图标下始终渲染为纯文本。 |
| `cael.statusBar.context.warn` | 50 | 0–100 | `piPrism.context.warn` | 上下文占比达到这一百分比时进度条变为警告色；不得高于 context.danger。 |
| `cael.statusBar.context.danger` | 80 | 0–100 | `piPrism.context.danger` | 上下文占比达到这一百分比时进度条变为危险色。 |
| `cael.statusBar.context.barWidth` | 10 | 3–20 | `piPrism.context.barWidth` | 上下文进度条在第 1 行占的格数。 |
| `cael.statusBar.cache.good` | 80 | 0–100 | `piPrism.cache.good` | 缓存命中率视为良好的百分比；不得低于 cache.ok。 |
| `cael.statusBar.cache.ok` | 50 | 0–100 | `piPrism.cache.ok` | 缓存命中率视为尚可的百分比。 |
| `cael.statusBar.tools.maxGroups` | 4 | 1–10 | `piPrism.tools.maxGroups` | 第 2 行最多列出的工具组数，超出的折叠为计数。 |
| `cael.statusBar.tps.enabled` | 开 |  | `piPrism.tps.enabled` | 第 1 行右侧的每秒 token 数仪表。 |
| `cael.statusBar.tps.sparkline` | 12 | 0–24 | `piPrism.tps.sparkline` | 每秒 token 数迷你图保留的样本数；0 为隐藏。 |
| `cael.statusBar.tps.stats` | both | both · mu · p95 · none | `piPrism.tps.stats` | 仪表标注哪些统计值：均值、p95、两者或都不标。 |
<!-- settings:zh:end -->

`piPrism.*` 下的旧键继续有效。Cael 发现有旧键在生效时，`/cael` 首页会提供 `Migrate`，把它们复制到对应的 `cael.*` 键；旧键保留不动。

## `/cael statusBar` 和 `/cael:status-bar`

`/cael statusBar` 打开插件在 Cael 面板里的那一页——只有装了 Cael 才有。`/cael:status-bar` 是插件自己的命令，装了插件就有：不带参数打开卡片，`on | off | reload | migrate` 开关、重读或迁移。

## 已知冲突

- 另一个设置 pi 底栏的扩展：状态栏开着时会替换它。
- 另一个渲染工具行的扩展（比如 `pi-mcp-adapter`）：`cael.display.tools` 为 `all` 时 Cael 的行覆盖所有工具，展开后才显示该工具自己的渲染；关掉，或者保持 `compact`，另一个扩展的行就会回来。解析器从不调用 `next()` 的扩展，无论 Cael 怎么设置都保留自己的行。
- 旧的 `pi-prism-status-bar` 和 Cael 同时装着：Cael 启动时会提醒你更新到 `pi-cael-status-bar`；面板在它的页面上提供 `Switch address`。
- 两个扩展占用同一个命令名或快捷键：pi 保留先注册的那个。

## 从 `pi-prism-status-bar` 0.7.1 升级

装上 Cael，再把状态栏更新到新地址（`pi install git:github.com/ShioMisaka/pi-cael-status-bar`，或在 `/cael` 里它的页面上选 `Switch address`）。你的 `piPrism.*` 设置继续有效；在 `/cael` 里选 `Migrate` 就会复制到 `cael.*`。

| 旧 | 新 |
| --- | --- |
| `/prism` | `/cael:status-bar` |
| `/prism on`、`/prism off` | `/cael:status-bar on`、`off`——现在会保存，不再只对本次会话有效 |
| `/prism reload` | `/cael:status-bar reload`，或打开 `/cael` |
| `/prism attention …` | `/cael` 里的 `attention` 页 |
| `/prism enhance …` | `Alt+E`、`/enhance`，或 `/cael` 里的 `enhance` 页 |
| `Alt+E` | 不变 |

## 卸载

`pi remove git:github.com/ShioMisaka/pi-cael` 会移走各入口，设置文件里的 `cael.*`（和 `piPrism.*`）会留下。想忘掉所有选择，就把那里的 `cael` 对象删掉；面板自己的语言选择在 `cael.panel` 下。

## JSON Schema

`schemas/settings.schema.json` 是 pi 自己的设置 schema 加上 Cael 的键。在编辑器里把它关联到 `~/.pi/agent/settings.json` 和 `.pi/settings.json`，就有补全和校验；不认识的键仍然允许，运行时本来就允许。

## 性能

在 Linux、Node 24、pi 1.11.0 上测得（`node scripts/measure.mjs`；机器空闲时单次运行有约 ±50 毫秒的波动，忙碌时大得多）：

| Measurement | Median | p90 |
| --- | --- | --- |
| startup, without Cael (10 runs) | 238 ms | 282 ms |
| startup, with the four entries (10 runs) | 312 ms | 343 ms |
| render home, 40 columns, en (300 calls) | 0.1 ms | 0.2 ms |
| render home, 80 columns, en (300 calls) | 0.2 ms | 0.2 ms |
| render home, 120 columns, zh (300 calls) | 0.2 ms | 0.2 ms |
| render settings, 40 columns, zh (300 calls) | 0.0 ms | 0.1 ms |
| render settings, 80 columns, en (300 calls) | 0.1 ms | 0.1 ms |
| render settings, 120 columns, en (300 calls) | 0.1 ms | 0.1 ms |

打开面板时固定等 150 毫秒让每个入口应答，然后绘制。按一个键到重绘远少于一帧，空闲时面板不持有任何定时器。在这台机器上，加载四个入口让 pi 的启动多约 75 毫秒——按 pi 自己的计时（`PI_TIMING=1`），每个入口 10 到 35 毫秒，在"每个 50 毫秒"的预算之内。面板入口之所以便宜，是因为面板的界面（组件、各页面和绘制）在第一次运行 `/cael` 时才加载，启动时不加载；这次加载藏在本就要等的收集窗口里，所以第一次打开和之后一样快。挪过去之前，面板入口在每次重启后的第一次启动——那时每个扩展的 TypeScript 都要重新转译——要约 230 到 300 毫秒，热启动约 40 到 60 毫秒（pi 自己的计时，另装有 11 个包）；现在分别约 70 毫秒和约 35 毫秒。

## 没有实测的

插件操作只在 Linux 和 macOS 上测过；Windows 上面板退到 `PATH` 上的 `pi`。面板的完整矩阵（浅色、深色，40/80/120 列，中英文，256 色和 truecolor）在 Linux 上走过；其他平台在检查后标在这里。
