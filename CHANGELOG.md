# Changelog

## [Unreleased]

### Added

- The attention alerts component as its own entry: the same synthesised sounds and title dots as the old status bar, driven by `cael.attention.*` with the old `piPrism.attention.*` keys as fallback, and four actions (three sound previews and clearing the dot) for the panel.
- `cael.panel.language` — the language of Cael's notifications and the settings panel (`en` or `zh`), user scope only.

### Changed

### Removed

### Fixed

### Internal

- `src/core`: the declaration tables, per-leaf resolution across scopes and legacy `piPrism.*` keys, the safe settings store that writes under pi's lock, the `cael:*` protocol, the feature host, the entry guard and the shared theme/text/segments/thinking/timers/agents modules moved from the status bar.
- `scripts/sync-core.mjs`: copies `src/core` into the status-bar plugin with a manifest of line-ending-normalised hashes; `--check` refuses a drifted copy.
