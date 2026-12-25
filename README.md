# pi-cael

Prompt enhance, compact tool rows and attention alerts for the [pi](https://pi.dev) coding agent — each a separately switchable entry — plus the `/cael` settings panel that edits every setting and manages Cael's plugins.

Bug reports and questions go to the [issue tracker](https://github.com/ShioMisaka/pi-cael/issues).

## Install

```sh
pi install git:github.com/ShioMisaka/pi-cael
pi install git:github.com/ShioMisaka/pi-cael-status-bar
```

The second line is the status bar plugin. It is optional: it works on its own, with the old `piPrism.*` keys and its own `/cael:status-bar` command, and Cael lists it on the panel once both are installed.

Requirements: pi 1.10.0 or newer, Node 22.19 or newer, `git` on `PATH` for the installs above. A Nerd Font is optional — choose `ascii` icons and every glyph stays plain.

## What you get

| Entry | What it does | Command |
| --- | --- | --- |
| Prompt enhance (`enhance`) | Rewrites the editor draft as a clearer prompt before it is sent | `Alt+E`, `/enhance` |
| Compact tool rows (`display`) | Shows every tool call as one row each, MCP servers and other extensions included, expandable with pi's own key | — |
| Attention alerts (`attention`) | Plays a sound and marks the title when a run ends | — |
| The panel | Every setting of every entry, search, scopes, resets, plugin operations | `/cael`, `/cael <id>` |
| Status bar (`statusBar`, a plugin) | Pi's three-row status bar with the tokens-per-second meter | `/cael:status-bar` |

Every entry can be switched off from the panel at once, with `Enter` on its row. The only exceptions are commands and shortcuts: pi has no way to unregister them, so they leave pi's lists at the next reload, and the panel says so when it matters.

The panel opens as a bordered window in the middle of the terminal, as wide as its content needs and exactly as tall, and takes vim-style keys: `j` and `k` move, `gg` and `G` jump to the first and the last row, `l` enters a row or starts editing a setting, `h` goes back, `q` closes the panel, and `/` searches — typing by itself does not. `Enter` switches a component or a boolean setting where there is a switch and otherwise opens, edits or runs; `x` resets the setting under the cursor, `Tab` changes the scope and `Ctrl+L` reloads. The arrow keys and `Esc` do what they always did; the hint line names the keys above.

## Settings

Each entry has one table. A value may be set in the user file (`~/.pi/agent/settings.json`) or, when the project is trusted, in the project's `.pi/settings.json`; the project's value wins, and the panel shows where each effective value comes from. A setting marked *reload* takes effect only after `/reload`; everything else applies the moment it changes.

<!-- settings:en:start -->
### Prompt enhance

| Key | Default | Values | Old key | Meaning |
| --- | --- | --- | --- | --- |
| `cael.enhance.enabled` | on |  | `piPrism.enhance.enabled` | Registers Alt+E and /enhance; a change takes effect after /reload. |
| `cael.enhance.model` | (none) | provider/modelId | `piPrism.enhance.model` | The model as provider/modelId; empty means the session's model, and an unknown id falls back to it with a warning. |
| `cael.enhance.thinking` | lowest | lowest · off · minimal · low · medium · high · xhigh · max | `piPrism.enhance.thinking` | lowest asks for the least reasoning the model supports; the other names are pi's thinking levels. |
| `cael.enhance.context.enabled` | on |  | `piPrism.enhance.context.enabled` | Attaches the recent conversation; it goes to the provider the Model names, which may not be the session's provider. |
| `cael.enhance.context.turns` | 3 | 1–10 | `piPrism.enhance.context.turns` | How many completed turns may be attached. |
| `cael.enhance.context.maxChars` | 8000 | 1000–20000 | `piPrism.enhance.context.maxChars` | The budget for the attached turns, the draft included. |
| `cael.enhance.systemPrompt` | (none) |  | `piPrism.enhance.systemPrompt` | Replaces the built-in instructions; edited in settings.json only, and the prompt file wins when both have a value. |
| `cael.enhance.promptFile` | (none) |  | `piPrism.enhance.promptFile` | A text file with the instructions, relative to pi's starting directory; ~ is not expanded. |

### Compact tool rows

| Key | Default | Values | Old key | Meaning |
| --- | --- | --- | --- | --- |
| `cael.display.enabled` | on |  |  | Off shows pi's own tool rows and working status again. |
| `cael.display.tools` | all | all · compact · off | `piPrism.display.tools` | Which tools render as one compact row: every tool, MCP servers and other extensions included (all); only pi's eight built-in tools (read, bash, powershell, edit, write, grep, find, ls), the others untouched (compact); or none (off). Expanding a row always shows the tool's own full rendering. |
| `cael.display.icons` | nerd | nerd · ascii | `piPrism.icons` | Choose ascii for a terminal without a Nerd Font; independent of the status bar's Icons. |
| `cael.display.thinking` | on |  | `piPrism.display.thinking` | Shows Thinking… Ns in pi's working status while the model streams thinking. |

### Attention alerts

| Key | Default | Values | Old key | Meaning |
| --- | --- | --- | --- | --- |
| `cael.attention.enabled` | on |  | `piPrism.attention.enabled` | The master switch: alerts play and the dot shows only while this is on. |
| `cael.attention.sound` | on |  | `piPrism.attention.sound` | A synthesised chime when a run ends; the terminal bell when no player is available. |
| `cael.attention.volume` | 100 | 0–100 | `piPrism.attention.volume` | 0 to 100; 0 silences. |
| `cael.attention.title` | on |  | `piPrism.attention.title` | A green dot for a completed run and a red one for an error, in the terminal title. |

### Panel

| Key | Default | Values | Meaning |
| --- | --- | --- | --- |
| `cael.panel.language` | en | en · zh | Language of notifications and the panel. |
| `cael.panel.welcomeShown` | on |  | Set once the welcome page has been seen. |

### Status bar

| Key | Default | Values | Old key | Meaning |
| --- | --- | --- | --- | --- |
| `cael.statusBar.enabled` | on |  | `piPrism.enabled` | The master switch: off hands the footer straight back to pi. |
| `cael.statusBar.icons` | nerd | nerd · ascii | `piPrism.icons` | Nerd Font glyphs or plain ASCII across the bar. |
| `cael.statusBar.style` | blocks | blocks · plain | `piPrism.style` | Tinted blocks or plain text; ascii icons always render plain. |
| `cael.statusBar.context.warn` | 50 | 0–100 | `piPrism.context.warn` | Percent where the context bar takes the warning color; at most context.danger. |
| `cael.statusBar.context.danger` | 80 | 0–100 | `piPrism.context.danger` | Percent where the context bar takes the danger color. |
| `cael.statusBar.context.barWidth` | 10 | 3–20 | `piPrism.context.barWidth` | Cells the context bar takes on row 1. |
| `cael.statusBar.cache.good` | 80 | 0–100 | `piPrism.cache.good` | Percent where the cache rate is drawn as good; at least cache.ok. |
| `cael.statusBar.cache.ok` | 50 | 0–100 | `piPrism.cache.ok` | Percent where the cache rate is still drawn as ok. |
| `cael.statusBar.tools.maxGroups` | 4 | 1–10 | `piPrism.tools.maxGroups` | Tool groups row 2 lists before it folds into a count. |
| `cael.statusBar.tps.enabled` | on |  | `piPrism.tps.enabled` | The tokens-per-second meter on row 1. |
| `cael.statusBar.tps.sparkline` | 12 | 0–24 | `piPrism.tps.sparkline` | Samples the tps sparkline keeps; 0 hides it. |
| `cael.statusBar.tps.stats` | both | both · mu · p95 · none | `piPrism.tps.stats` | Which tps statistics the meter labels: mean, p95, both or none. |
<!-- settings:en:end -->

The old keys under `piPrism.*` keep working. When Cael finds some in effect, `/cael` offers to copy them to their `cael.*` keys (`Migrate` on the home page); the old keys stay where they are.

## `/cael statusBar` and `/cael:status-bar`

`/cael statusBar` opens the plugin's page inside Cael's panel — it exists only where Cael is installed. `/cael:status-bar` is the plugin's own command and exists wherever the plugin is: with no argument it opens the card, and `on | off | reload | migrate` switch, re-read or migrate it.

## Known conflicts

- Another extension that sets pi's footer: the status bar replaces it while it is on.
- Another extension that renders tool rows, `pi-mcp-adapter` among them: with `cael.display.tools` on `all` Cael's rows cover every tool and show the tool's own rendering only when expanded; switched off, or left on `compact`, the other extension's rows come back. An extension whose renderer resolver never calls `next()` keeps its rows whatever Cael does.
- The old `pi-prism-status-bar` installed next to Cael: Cael notices at startup and asks you to update it to `pi-cael-status-bar`; the panel offers `Switch address` on its page.
- Two extensions claiming the same command name or shortcut: pi keeps the first.

## Upgrading from `pi-prism-status-bar` 0.7.1

Install Cael, then update the status bar to its new address (`pi install git:github.com/ShioMisaka/pi-cael-status-bar`, or `Switch address` on its page in `/cael`). Your `piPrism.*` settings keep working; `/cael` copies them to `cael.*` when you choose `Migrate`.

| Old | New |
| --- | --- |
| `/prism` | `/cael:status-bar` |
| `/prism on`, `/prism off` | `/cael:status-bar on`, `off` — now saved, not just for the session |
| `/prism reload` | `/cael:status-bar reload`, or open `/cael` |
| `/prism attention …` | the `attention` page in `/cael` |
| `/prism enhance …` | `Alt+E`, `/enhance`, or the `enhance` page in `/cael` |
| `Alt+E` | unchanged |

## Uninstalling

`pi remove git:github.com/ShioMisaka/pi-cael` takes the entries away and leaves `cael.*` (and `piPrism.*`) in the settings files. Delete the `cael` object there to forget every choice; the panel's own language choice lives under `cael.panel`.

## JSON Schema

`schemas/settings.schema.json` is pi's own settings schema with Cael's keys added. Associate it with `~/.pi/agent/settings.json` and `.pi/settings.json` in your editor for completion and validation; unknown keys stay allowed, as the runtime allows them.

## Performance

Measured on Linux, Node 24, pi 1.11.0 (`node scripts/measure.mjs`; single runs vary by about ±50 ms on a quiet machine, far more on a busy one):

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

Opening the panel waits a fixed 150 ms for every entry to answer, then draws. A key press repaints in well under a frame, and an idle panel holds no timer. Loading the four entries adds about 75 ms to pi's start on this machine — 10 to 35 ms per entry by pi's own timing (`PI_TIMING=1`), within the 50 ms each was meant to cost. The panel's UI is why the panel entry is cheap: its component, pages and painting load the first time `/cael` runs and never while pi starts, and that load hides inside the collect window, so the first opening is as fast as any other. Before it moved there, the panel entry cost about 230–300 ms on the first start after a reboot — when every extension's TypeScript is transpiled again — and about 40–60 ms on a warm start (pi's own timing, with eleven other packages installed); now about 70 ms and about 35 ms.

## Not tested

Plugin operations were measured on Linux and macOS only; on Windows the panel falls back to `pi` on `PATH`. The panel's full matrix (light and dark, 40/80/120 columns, English and Chinese, 256-colour and truecolor) was walked on Linux; other platforms are marked here as they are checked.
