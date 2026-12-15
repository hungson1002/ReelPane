# Changelog

All notable changes to **ReelPane (`huxon.reelpane`)** will be documented in this file.

## [1.5.0] - 2026-12-15

### Added
- Opens virtually every video format: WMV, ASF, MPG/MPEG, VOB, MPEG-TS (TS/MTS/M2TS), 3GP, RM/RMVB, MXF, DV, F4V, DivX, OGM, raw H.264/HEVC/AV1 streams and more, on top of MP4, MKV, MOV, WEBM, AVI, OGV and FLV. Anything the editor cannot play natively is converted with ffmpeg (H.264 + MP3, cached).
- Automatic conversion on playback failure: if the player cannot decode a file it was given (or decodes the sound but not the picture), ReelPane converts it once and resumes at the same position. The error box only appears if conversion also fails.

### Fixed
- 10-bit, 4:2:2 and 4:4:4 videos (HEVC, H.264 High 10, VP9 profile 2, common from cameras and screen recorders), which loaded with a black picture or failed, are now detected and converted.
- Extensions shared with other file types (`.ts` TypeScript, `.mod`, `.ogg`, `.tod`) do not make ReelPane their default editor; open them with **Open with ReelPane** or by drag & drop.

## [1.4.0] - 2026-12-12

### Added
- Seek optimization for videos with sparse keyframes (`reelpane.optimizeSeeking`, on by default). When keyframes are more than 2.5 s apart (x264's default of one every 250 frames, typical for renders and screen recordings), a copy with a keyframe every second is built in the background and the player switches to it without losing position or play state. Seeks drop from roughly 150–590 ms to 16–83 ms on a 1080×1920 test render. The copy is cached, so later opens use it immediately. Applies to videos up to 30 minutes.

## [1.3.1] - 2026-12-12

### Fixed
- Timeline hover previews appear instantly: ffmpeg now builds a cached thumbnail contact sheet in the background (keyframes only, about 1–2 s for a 10-minute 1080p file) instead of decoding a frame from the video on every hover. The live frame preview is kept only as a fallback until the sheet is ready.

## [1.3.0] - 2026-12-12

### Added
- Frame thumbnail preview while hovering or dragging the timeline.
- Resume playback where you left off per file, and remember the last volume and speed (`reelpane.rememberPlayback`, on by default).
- Follows the VS Code colour theme: light, dark and high-contrast variants; focus rings use the theme focus colour.
- Labelled **A** / **B** markers on the timeline for the A–B loop, with a hatched loop region.
- Drag & drop a video file onto the player to open it (hold Shift while dropping in VS Code).
- Volume above 100% is shown in amber on the slider and percentage.
- Accessible names for icon buttons, a keyboard-focusable timeline (`Home` / `End`), and a hidden cursor in idle theater mode.

### Fixed
- Double-clicking the video toggles theater mode without also pausing and resuming playback.
- The speed control is a compact pill instead of a wide native dropdown with a detached arrow.
- Thicker timeline with an always-visible handle, easier to grab.
- In narrow panes the file name keeps priority over the media details; "Open file" is now an icon button.

## [1.2.1] - 2026-12-12

### Fixed
- Seeking is much faster: scrubbing and held arrow keys now coalesce into one in-flight seek instead of restarting decoding on every pointer move or key repeat.
- Already-fetched ranges are reused by the player cache (`Cache-Control: private, no-cache` + `ETag` instead of `no-store`), so seeking back no longer re-reads the file.
- Full transcodes (HEVC/MKV/AVI → H.264) now place a keyframe about every second (`-g <fps>`), so a seek decodes at most ~1s of video. Existing full-transcode cache entries are rebuilt once.

### Added
- A "Buffering..." indicator appears when a seek or playback stalls for more than 350 ms.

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
