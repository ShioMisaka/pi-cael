# Changelog

## [Unreleased]

### Added

- The `/cael` settings panel: home page with search, per-entry switch, the settings page of every component or plugin that answers the protocol, and the About page. `/cael <id>` opens one entry directly. An unparsable settings file opens it read-only and names the file.
- `cael.panel.welcomeShown` — set once the one-time welcome page has been seen, user scope only.
- `cael.panel.language` — the language of Cael's notifications and the settings panel (`en` or `zh`), user scope only.

### Changed

### Removed

### Fixed

### Internal

- `src/core`: the declaration tables, per-leaf resolution across scopes and legacy `piPrism.*` keys, the safe settings store that writes under pi's lock, the `cael:*` protocol, the feature host, the entry guard and the shared theme/text/segments/thinking/timers/agents modules moved from the status bar.
- `scripts/sync-core.mjs`: copies `src/core` into the status-bar plugin with a manifest of line-ending-normalised hashes; `--check` refuses a drifted copy.
