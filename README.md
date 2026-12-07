<div align="center">
  <img src="https://raw.githubusercontent.com/hungson1002/VideoPlayer/main/media/icon-128.png" alt="Video Player" width="72">
  <h1>Video Player</h1>
  <p><strong>A minimalist native-audio video player inside VS Code-compatible editors.</strong></p>
  <p>Watch, scrub frame-by-frame, verify 9:16 safe zones, loop A–B cuts, and capture lossless PNG frames without leaving your workspace.</p>
  <p>
    <a href="https://github.com/hungson1002/VideoPlayer/releases">Releases</a> ·
    <a href="https://github.com/hungson1002/VideoPlayer/issues">Issues</a> ·
    <a href="README.vi.md">Tiếng Việt</a>
  </p>
</div>

<p align="center">
  <img src="https://raw.githubusercontent.com/hungson1002/VideoPlayer/main/docs/assets/video-player-hero.png" alt="Video Player inside editor workspace" width="720">
</p>

## Overview

VS Code and Electron-based IDEs ship without proprietary AAC/HEVC decoders, leaving many `.mp4`, `.mov`, and `.mkv` files silent when opened inside the editor. **Video Player** solves this cleanly with an automatic local HTTP Range streaming server (`127.0.0.1`) that losslessly copies your original video stream (`-c:v copy`) while remuxing unsupported audio codecs into clean 192 kbps MP3 on first load.

Designed in matte obsidian monochrome with container-query breakpoints, the interface scales cleanly from a narrow `320px` side-by-side split pane to distraction-free Theater mode.

## Highlights

- **Reliable native audio** — automatically detects AAC, AC3, FLAC, or unsupported containers (`MOV`, `MKV`, `AVI`, `FLV`) via `ffprobe` and remuxes audio to MP3 while keeping video frames untouched (`-c:v copy` whenever H.264/VP9/AV1).
- **Local Range streaming** — serves files with authenticated `206 Partial Content` byte ranges for instant seeking across multi-gigabyte clips without blocking the extension host.
- **Open from anywhere** — launch via the **Open Video** status bar button, `Ctrl+Alt+V`, Command Palette, Explorer context menu, or clicking any supported video file (`.mp4`, `.webm`, `.mov`, `.mkv`, `.m4v`, `.avi`, `.ogv`, `.flv`).
- **Frame-accurate inspection** — step backward or forward by individual frames (`,` / `.`), view live `HH:MM:SS.mmm` timecode and exact frame index (`F126`).
- **200% volume boost** — push quiet dialogue or mixes up to `200%` using Web Audio API gain amplification (double-click the slider to snap back to `100%`).
- **A–B segment looping & 9:16 guide** — loop continuous review ranges (`A` / `B` / `Esc`) and toggle a precision TikTok/Reels `9:16` UI safe-zone overlay (`T`).
- **Lossless PNG frame capture** — export the full-resolution decoded frame (`S`) straight next to the source video with one click to open or reveal in Explorer.
- **Container-responsive minimal UI** — collapses secondary buttons automatically into the `⋯` menu on narrow split panes without clipping controls.

<p align="center">
  <img src="https://raw.githubusercontent.com/hungson1002/VideoPlayer/main/docs/assets/video-player-tools.png" alt="9:16 safe-zone guide and responsive split-pane tools menu" width="720">
</p>

## Quick Start

1. Download the latest `.vsix` from [Releases](https://github.com/hungson1002/VideoPlayer/releases) (or build from source below).
2. Install via **Extensions: Install from VSIX...** or CLI:
   ```powershell
   code --install-extension huxon-video-player-1.2.0.vsix
   ```
3. Click any `.mp4`, `.mov`, `.mkv`, or `.webm` file in the Explorer, press `Ctrl+Alt+V`, or click **Open Video** in the bottom status bar.

> **FFmpeg note:** For automatic AAC/MOV/MKV audio compatibility, make sure `ffmpeg` / `ffprobe` are installed (auto-detected on `PATH`, WinGet, Scoop, Chocolatey, or configured via `huxonVideo.ffmpegPath`). Standard MP3/Opus/Vorbis WebM/MP4 files play natively without FFmpeg.

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` / `K` | Play / Pause |
| `←` / `→` | Seek 5 seconds (`Shift` + arrow for 1 second) |
| `,` / `.` | Step back / forward 1 frame |
| `↑` / `↓` | Adjust volume (`0%` – `200%`) or mouse wheel over stage |
| `M` | Mute / Unmute |
| `[` / `]` | Decrease / Increase playback speed (`0.25×` – `2×`) |
| `L` | Toggle full-video loop |
| `A` / `B` / `Esc` | Set loop start (`A`), loop end (`B`), or clear A–B loop |
| `T` | Toggle `9:16` TikTok/Reels safe-zone overlay |
| `Z` | Toggle Fit / Fill frame scaling |
| `S` | Save current frame as lossless PNG |
| `R` | Reload video file from disk |
| `F` | Toggle Theater mode (auto-hides chrome when idle) |
| `Ctrl+Alt+V` | Open local video file picker |
| `?` | Show or hide Keyboard Shortcuts panel |

## Settings

| Setting | Default | Description |
| :--- | :--- | :--- |
| `huxonVideo.autoPlay` | `false` | Automatically start playback when opening a video file. |
| `huxonVideo.autoTranscodeAudio` | `true` | Automatically remux incompatible audio streams (`AAC`/`AC3`/`FLAC`) or containers to MP3 with lossless video copy. |
| `huxonVideo.ffmpegPath` | `""` | Custom path to `ffmpeg` executable when not in standard system paths. |
| `huxonVideo.showStatusBarButton` | `true` | Show the **Open Video** quick-launch button in the status bar. |

## Building from Source

Requires **Node.js 18+** and **Python 3.10+** with **Pillow** (only needed to regenerate `icon.png`):

```powershell
python scripts/build_vsix.py
```

This generates `huxon-video-player-1.2.0.vsix` ready for installation in VS Code, Antigravity IDE, Cursor, and other compatible editors.

## Author & License

Created and maintained by **Huxon** ([hungson1002](https://github.com/hungson1002)).  
Released under the [MIT License](LICENSE).
