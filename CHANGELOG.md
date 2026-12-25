# Changelog

## [Unreleased]

### Fixed

- `/cael` keeps keyboard focus when a live settings change replaces pi's editor, including switching Prompt enhance off or back on. Closing the panel returns input to the current editor.
- Component and plugin settings pages show their rows and editing controls on the first opening, including when opened directly with `/cael <id>`.

## [0.2.0] - 2026-12-25

### Added

- Every tool call renders as one compact row, MCP servers and other extensions included, with the same mark, pill, subject and outcome as pi's built-in tools: the kind's Nerd Font glyph in its own colour on a pill tinted the same hue, `@server` for an MCP tool, the call's leading argument with the rest as `key=value`, and the result's size in characters. Expanding a row still shows the tool's own full rendering.
- An interrupted call — one pi cut short with `Operation aborted`, or one a run ended without a result — shows a muted `⊘` and the time it stopped at instead of a failure or a frozen spinner.

### Changed

- `cael.display.tools` gains `all`, now the default, which covers every tool; `compact` keeps its meaning of pi's eight built-in tools only, and `off` still hands every row back.
- The panel's UI loads the first time `/cael` runs instead of on every start, so a session that never opens the panel no longer pays for it and pi draws its first frame sooner — most of all on the first start after a reboot. The first `/cael` of a session opens as fast as any other. A UI that fails to load is one error notice suggesting `/reload`, and the next `/cael` tries again.
- The `/cael` panel opens as a bordered window in the middle of the terminal instead of covering all of it: 80 columns at most and exactly as tall as its content, with a blank column inside each border and a blank line under its title and above its bottom border, growing downwards when a page, a description or an open choice list needs more, with pi's conversation still visible around it. The title sits in the window's top border, and a choice list, a typed value or a confirmation takes the description's place instead of squeezing the list. The window's width is fixed when the panel opens, so a terminal widened while the panel is open is followed only after reopening it.
- The panel takes vim-style keys. `j` and `k` move, `gg` and `G` jump to the first and the last row, `Ctrl+U` and `Ctrl+D` scroll half a page, `l` enters a row or starts editing it, `h` goes back, `q` closes the panel from any page, and `/` opens the search: typing no longer searches by itself, since every letter is a key now. Enter switches a component or a boolean setting where there is a switch and otherwise does what it did, with Space kept as the switch's alias; `x` resets the setting under the cursor. A plugin's actions are one row each instead of a row of buttons. The hint line names these keys; the pi keybindings they stand in for, such as the arrow keys and Esc, keep working.

### Fixed

- On the panel's home page the About row's `›` sits in the last column like every other row's and takes the cursor's colour, and on the About page the two commands start where the facts do.
- The one-time welcome page wraps its long lines to the window instead of cutting them, says Enter where it still said Space, and its hint line names only the any key that leaves it.

### Internal

- `scripts/generate.mjs --plugin <dir>` loads the plugin's table by file URL, so it runs on Windows too.
- `src/core`: six Nerd Font code points for the tool kinds in `NF`, and `CORE_VERSION` 0.2.0 — the status bar plugin's copy of the core needs a re-sync.
- `src/panel/show.ts` is the panel's UI path, reached from `feature.ts` through one dynamic import; the entry loads `feature.ts` instead of the facade, and `test/boundaries.test.ts` holds that the startup path imports no panel UI.

## [0.1.0] - 2026-12-21

### Added

- The attention alerts component as its own entry: the same synthesised sounds and title dots as the old status bar, driven by `cael.attention.*` with the old `piPrism.attention.*` keys as fallback, and four actions (three sound previews and clearing the dot) for the panel.
- The compact tool rows component as its own entry: pi's eight built-in tools render as one compact row each, driven by `cael.display.*` with the old `piPrism.display.*` and `piPrism.icons` keys as fallback, and a new `cael.display.enabled` that hands every row back to pi at once when turned off.
- The prompt enhance component as its own entry: Alt+E and /enhance rewrite the editor draft as a clearer prompt, driven by `cael.enhance.*` with the old `piPrism.enhance.*` keys as fallback; `cael.enhance.enabled` is the one setting that needs a /reload.
- Plugin operations in the panel: a plugin the catalog lists but nobody has installed installs from its home row; an installed plugin's page carries Open card, Update and Uninstall, and Switch address when it was installed under the old address. Every operation shows the exact command and asks first, reports its outcome in the hint line, offers a reload after a change, and can be cancelled with Esc while it runs. A plugin on another protocol version is read-only, and a project-declared plugin is not managed by the panel.
- The About page: Cael's and pi's versions, the protocol version, both settings files, the project's trust and the panel language, which can be chosen there and repaints the panel at once. The commands that update or remove Cael are shown, not run.
- A one-time welcome page on the first opening, listing what was installed and how to switch a component off.
- Startup notices: legacy `piPrism.*` values still in effect point at `/cael`, and an old `pi-prism-status-bar` installed next to Cael is asked to update.
- The home page offers `Migrate` while legacy values are in effect: after a confirmation it copies them to their `cael` keys in the current scope and leaves the old keys in place.
- The `/cael` settings panel: home page with search, per-entry switch, the settings page of every component or plugin that answers the protocol, and the About page. `/cael <id>` opens one entry directly. An unparsable settings file opens it read-only and names the file.
- Editing in the panel: a boolean flips on Enter, an enum is chosen from a list, a number steps by its declared step or is typed and checked against its range and pair constraints, a string is typed with its format checked, and a multi-line text points at its file. `Ctrl+R` clears a setting in the current scope after a confirmation that names the value it falls back to; the last row of a page resets the whole entry.
- `Ctrl+L` reloads pi after listing the consequences, and asks to reload after the run while an agent is working. An entry's own actions, such as the sound previews, are a row of buttons on its page.
- `cael.panel.welcomeShown` — set once the one-time welcome page has been seen, user scope only.
- `cael.panel.language` — the language of Cael's notifications and the settings panel (`en` or `zh`), user scope only.

### Changed

### Removed

### Fixed

### Internal

- `scripts/generate.mjs`: the setting tables of both READMEs and `schemas/settings.schema.json` are generated from the declaration tables; `npm run gen:check` fails when one drifted.
- `scripts/measure.mjs`: the startup and render measurements of N3.
- `src/core`: the declaration tables, per-leaf resolution across scopes and legacy `piPrism.*` keys, the safe settings store that writes under pi's lock, the `cael:*` protocol, the feature host, the entry guard and the shared theme/text/segments/thinking/timers/agents modules moved from the status bar.
- `scripts/sync-core.mjs`: copies `src/core` into the status-bar plugin with a manifest of line-ending-normalised hashes; `--check` refuses a drifted copy.
