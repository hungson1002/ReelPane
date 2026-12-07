# Changelog

All notable changes to **ReelPane (`huxon.reelpane`)** will be documented in this file.

## [1.2.0] - 2026-12-07

### Changed
- Rebranded to **ReelPane** (`huxon.reelpane`) in a dedicated standalone repository (`hungson1002/ReelPane`) under publisher **Huxon** (`huxon`).
- Localized all UI labels, tooltips, notifications, command titles, settings (`reelpane.*`), and cache storage (`reelpane-cache`) into clean English.
- Updated `README.md` (English) and added `README.vi.md` (Vietnamese) with product showcase screenshots matching the `RelayCode` repository structure.

## [1.1.0] - 2026-12-07

### Changed
- Migrated extension publisher/author ID to `huxon.video-player`.
- Redesigned interface in matte obsidian monochrome with container-query responsive breakpoints (`320px` narrow splits to theater mode) and minimal icon glyph geometry.
- Updated rounded monochrome app icon (`128x128`).

## [1.0.0] - 2026-12-07

### Added
- Native local HTTP `206 Partial Content` streaming server with lossless FFmpeg audio remuxing (`-c:v copy` to MP3 192k) for AAC/MOV/MKV compatibility in VS Code and Antigravity IDE.
- Custom editor integration, `Ctrl+Alt+V` local file picker, Explorer context menu, and status bar trigger.
- Frame stepping (`,` / `.`), `200%` WebAudio volume boost, A-B loop points, `9:16` safe-zone overlay, and lossless PNG frame export.
