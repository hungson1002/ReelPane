'use strict';

const crypto = require('node:crypto');

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getWebviewHtml(webview, fileName, filePath) {
  const nonce = crypto.randomBytes(16).toString('hex');
  const cspSource = webview.cspSource || '';
  const safeName = escapeHtml(fileName);
  const safePath = escapeHtml(filePath);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${cspSource} data: blob:; media-src http://127.0.0.1:* http://localhost:* https: blob: data: ${cspSource}; connect-src http://127.0.0.1:* http://localhost:* https:; style-src 'unsafe-inline' ${cspSource}; script-src 'nonce-${nonce}';" />
  <title>${safeName} — Video Player</title>
  <style>
    :root {
      --bg: #0b0b0d;
      --surface: rgba(16, 16, 19, 0.90);
      --surface-solid: #141418;
      --surface-hover: rgba(255, 255, 255, 0.08);
      --surface-active: rgba(255, 255, 255, 0.14);
      --border: rgba(255, 255, 255, 0.08);
      --border-strong: rgba(255, 255, 255, 0.16);
      --text: #f4f4f5;
      --text-muted: #8e8e98;
      --text-subtle: #63636e;
      --accent: #ffffff;
      --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
      --font-mono: ui-monospace, "Cascadia Code", Consolas, monospace;
    }

    * { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
    html, body {
      margin: 0; padding: 0; width: 100%; height: 100%;
      overflow: hidden; background: var(--bg); color: var(--text);
      font-family: var(--font-sans); font-size: 12.5px;
      -webkit-font-smoothing: antialiased;
    }

    .app {
      display: flex; flex-direction: column; width: 100vw; height: 100vh;
      background: var(--bg); position: relative;
      container-type: inline-size;
    }

    /* ---------- HEADER (WHISPER-QUIET MINIMAL) ---------- */
    .topbar {
      height: 42px; min-height: 42px; padding: 0 12px;
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      backdrop-filter: blur(12px);
      z-index: 30;
      transition: transform 0.2s ease, opacity 0.2s ease;
    }
    .app.theater .topbar { position: absolute; top: 0; left: 0; right: 0; }
    .app.theater.idle .topbar { transform: translateY(-100%); opacity: 0; pointer-events: none; }

    .meta-left {
      display: flex; align-items: baseline; gap: 10px; min-width: 0; flex: 1; overflow: hidden;
    }
    .file-title {
      font-weight: 500; font-size: 13px; color: var(--text);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      letter-spacing: -0.01em;
    }
    .file-spec {
      font-family: var(--font-mono); font-size: 11px; color: var(--text-muted);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      flex-shrink: 1;
    }

    .top-actions {
      display: flex; align-items: center; gap: 4px; flex-shrink: 0;
    }

    /* ---------- BUTTONS (CLEAN MONOCHROME) ---------- */
    .btn {
      appearance: none; border: 1px solid transparent;
      background: transparent; color: var(--text-muted);
      border-radius: 6px; height: 28px; padding: 0 8px;
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      font-size: 12px; font-weight: 500; font-family: var(--font-sans);
      cursor: pointer; transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
      white-space: nowrap; flex-shrink: 0;
    }
    .btn:hover { background: var(--surface-hover); color: var(--text); }
    .btn:active { background: var(--surface-active); }
    .btn:focus-visible { outline: 1.5px solid rgba(255,255,255,0.4); outline-offset: 1px; }
    .btn.icon { width: 28px; padding: 0; }
    .btn.primary {
      background: var(--accent); color: #0b0b0d; font-weight: 600;
    }
    .btn.primary:hover { background: #e4e4e7; color: #0b0b0d; }
    .btn.subtle-fill {
      background: rgba(255, 255, 255, 0.06); color: var(--text);
      border-color: var(--border);
    }
    .btn.subtle-fill:hover {
      background: rgba(255, 255, 255, 0.11); border-color: var(--border-strong);
    }
    .btn.active {
      background: rgba(255, 255, 255, 0.14); color: var(--text);
      border-color: rgba(255, 255, 255, 0.22);
    }
    .btn.mono { font-family: var(--font-mono); font-size: 11px; padding: 0 6px; }
    .btn svg {
      width: 15px; height: 15px; flex-shrink: 0;
      stroke-width: 1.65; stroke-linecap: round; stroke-linejoin: round;
    }

    /* ---------- STAGE ---------- */
    .stage {
      flex: 1; min-height: 0; position: relative;
      display: flex; align-items: center; justify-content: center;
      padding: 12px; overflow: hidden; background: var(--bg);
    }
    .app.theater .stage { padding: 0; }

    .video-shell {
      position: relative; display: flex; align-items: center; justify-content: center;
      width: 100%; height: 100%;
    }
    video#vid {
      max-width: 100%; max-height: 100%; width: auto; height: auto;
      display: block; border-radius: 4px; background: #000;
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.06);
      cursor: pointer; outline: none;
    }
    .stage.fill-mode video#vid {
      width: 100%; height: 100%; object-fit: cover; border-radius: 0; box-shadow: none;
    }
    .app.theater video#vid { border-radius: 0; box-shadow: none; }

    /* Minimal Precision TikTok 9:16 Safe-Zone Guide */
    #safeZoneOverlay {
      position: absolute; pointer-events: none; display: none;
      overflow: hidden; border-radius: 4px; z-index: 10;
    }
    #safeZoneOverlay.visible { display: block; }
    .sz-top {
      position: absolute; top: 0; left: 0; right: 0; height: 12.5%;
      background: rgba(0, 0, 0, 0.28);
      border-bottom: 1px dashed rgba(255, 255, 255, 0.55);
      display: flex; align-items: flex-end; justify-content: center; padding-bottom: 4px;
    }
    .sz-right {
      position: absolute; top: 44%; right: 0; width: 16.5%; bottom: 18%;
      background: rgba(0, 0, 0, 0.24);
      border-left: 1px dashed rgba(255, 255, 255, 0.5);
      border-top: 1px dashed rgba(255, 255, 255, 0.5);
      display: flex; flex-direction: column; align-items: center; justify-content: space-evenly;
    }
    .sz-dot {
      width: 38%; aspect-ratio: 1; border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.45);
    }
    .sz-bottom {
      position: absolute; left: 0; right: 0; bottom: 0; height: 18%;
      background: rgba(0, 0, 0, 0.30);
      border-top: 1px dashed rgba(255, 255, 255, 0.55);
      display: flex; align-items: flex-start; padding: 6px 8px;
    }
    .sz-safe {
      position: absolute; top: 12.5%; left: 4%; right: 17%; bottom: 18.5%;
      border: 1px solid rgba(255, 255, 255, 0.35);
    }
    .sz-lbl {
      font-family: var(--font-mono); font-size: 9.5px; letter-spacing: 0.06em;
      color: rgba(255, 255, 255, 0.8); text-transform: uppercase;
    }

    /* Quiet Monochrome HUD Toast */
    #hudToast {
      position: absolute; top: 50%; left: 50%;
      transform: translate(-50%, -50%) scale(0.96);
      padding: 7px 14px; border-radius: 8px;
      background: rgba(14, 14, 17, 0.88);
      border: 1px solid var(--border-strong);
      backdrop-filter: blur(8px);
      color: var(--text); font-weight: 500; font-size: 12.5px;
      pointer-events: none; opacity: 0; z-index: 25;
      transition: opacity 0.14s ease, transform 0.14s ease;
      white-space: nowrap;
    }
    #hudToast.show { opacity: 1; transform: translate(-50%, -50%) scale(1); }

    #loadingOverlay {
      position: absolute; inset: 0; z-index: 22;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
      background: rgba(11, 11, 13, 0.84); backdrop-filter: blur(6px);
      transition: opacity 0.18s ease;
    }
    #loadingOverlay.hidden { opacity: 0; pointer-events: none; }
    .spinner {
      width: 22px; height: 22px; border-radius: 50%;
      border: 2px solid rgba(255, 255, 255, 0.14);
      border-top-color: var(--text);
      animation: spin 0.7s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    #loadingText {
      font-size: 12px; color: var(--text-muted); max-width: 340px; text-align: center; line-height: 1.45;
    }

    #errorBox {
      position: absolute; z-index: 26; max-width: 380px; width: calc(100% - 32px);
      padding: 16px 18px; border-radius: 10px;
      background: var(--surface-solid); border: 1px solid var(--border-strong);
      display: none; flex-direction: column; gap: 10px; text-align: center;
    }
    #errorBox.show { display: flex; }

    /* Popover Panels (More Tools & Shortcuts) */
    .popover {
      position: absolute; z-index: 45;
      background: var(--surface-solid);
      border: 1px solid var(--border-strong);
      border-radius: 10px; padding: 6px;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.65);
      display: none; flex-direction: column; gap: 2px;
    }
    .popover.show { display: flex; }

    #moreMenu {
      bottom: 66px; right: 12px; width: 215px;
    }
    .menu-item {
      appearance: none; border: none; background: transparent; color: var(--text);
      width: 100%; height: 30px; padding: 0 9px; border-radius: 6px;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      font-family: var(--font-sans); font-size: 12px; cursor: pointer; text-align: left;
    }
    .menu-item:hover { background: var(--surface-hover); }
    .menu-item.active { background: var(--surface-active); }
    .menu-item .mi-left { display: inline-flex; align-items: center; gap: 8px; }
    .menu-item .mi-key { font-family: var(--font-mono); font-size: 10.5px; color: var(--text-subtle); }
    .menu-item svg { width: 14px; height: 14px; stroke-width: 1.65; color: var(--text-muted); }
    .menu-sep { height: 1px; background: var(--border); margin: 4px 2px; }

    #shortcutsModal {
      top: 50px; right: 12px; width: 276px; max-width: calc(100vw - 24px); padding: 12px 14px;
    }
    .sc-head {
      display: flex; align-items: center; justify-content: space-between;
      margin-bottom: 8px; font-size: 12px; font-weight: 600; color: var(--text);
    }
    .sc-grid {
      display: grid; grid-template-columns: 1fr auto; gap: 5px 10px; font-size: 11.5px;
    }
    .sc-grid span { color: var(--text-muted); }
    kbd {
      background: rgba(255, 255, 255, 0.06); border: 1px solid var(--border);
      border-radius: 4px; padding: 1px 5px; font-family: var(--font-mono); font-size: 10.5px;
      color: var(--text);
    }

    /* ---------- BOTTOM DOCK (SINGLE-ROW MINIMAL & RESPONSIVE) ---------- */
    .dock {
      background: var(--surface);
      border-top: 1px solid var(--border);
      backdrop-filter: blur(12px);
      padding: 4px 12px 9px;
      z-index: 30;
      transition: transform 0.2s ease, opacity 0.2s ease;
    }
    .app.theater .dock { position: absolute; left: 0; right: 0; bottom: 0; }
    .app.theater.idle .dock { transform: translateY(100%); opacity: 0; pointer-events: none; }

    /* Hairline Precision Scrubber */
    .scrub-wrap {
      position: relative; height: 18px; display: flex; align-items: center;
      cursor: pointer; margin-bottom: 4px;
    }
    .scrub-track {
      position: relative; width: 100%; height: 3px; border-radius: 999px;
      background: rgba(255, 255, 255, 0.14); transition: height 0.12s ease;
    }
    .scrub-wrap:hover .scrub-track, .scrub-wrap.dragging .scrub-track { height: 5px; }
    .scrub-buf {
      position: absolute; left: 0; top: 0; bottom: 0; width: 0%;
      background: rgba(255, 255, 255, 0.22); border-radius: 999px;
    }
    .scrub-ab {
      position: absolute; top: -1px; bottom: -1px; display: none;
      background: rgba(255, 255, 255, 0.34);
      border-left: 1.5px solid #fff; border-right: 1.5px solid #fff;
      pointer-events: none; z-index: 2;
    }
    .scrub-fill {
      position: absolute; left: 0; top: 0; bottom: 0; width: 0%;
      background: var(--accent); border-radius: 999px; z-index: 3;
    }
    .scrub-thumb {
      position: absolute; top: 50%; left: 0%;
      width: 11px; height: 11px; border-radius: 50%;
      background: #fff;
      transform: translate(-50%, -50%) scale(0);
      transition: transform 0.12s ease; z-index: 4;
    }
    .scrub-wrap:hover .scrub-thumb, .scrub-wrap.dragging .scrub-thumb {
      transform: translate(-50%, -50%) scale(1);
    }
    #scrubTip {
      position: absolute; bottom: 20px; left: 0; transform: translateX(-50%);
      padding: 2px 6px; border-radius: 5px;
      background: var(--surface-solid); border: 1px solid var(--border-strong);
      color: var(--text); font-family: var(--font-mono); font-size: 10.5px;
      pointer-events: none; opacity: 0; white-space: nowrap; z-index: 15;
    }
    .scrub-wrap:hover #scrubTip, .scrub-wrap.dragging #scrubTip { opacity: 1; }

    /* Single-Row Controls */
    .controls-row {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      flex-wrap: nowrap; min-width: 0;
    }
    .ctrl-group {
      display: flex; align-items: center; gap: 3px; min-width: 0;
    }
    .sep {
      width: 1px; height: 14px; background: var(--border); margin: 0 3px; flex-shrink: 0;
    }

    .time-text {
      font-family: var(--font-mono); font-variant-numeric: tabular-nums;
      font-size: 11.5px; color: var(--text); padding: 0 5px;
      white-space: nowrap; display: inline-flex; align-items: center; gap: 4px;
    }
    .time-muted { color: var(--text-muted); }
    .frame-info { color: var(--text-subtle); font-size: 10.5px; margin-left: 4px; }

    /* Minimal Volume Slider (0..200%) */
    .vol-wrap {
      display: inline-flex; align-items: center; gap: 4px;
    }
    .vol-track {
      position: relative; width: 72px; display: flex; align-items: center;
    }
    .vol-tick {
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
      width: 1px; height: 9px; background: rgba(255, 255, 255, 0.35); pointer-events: none;
    }
    input[type="range"]#volSlider {
      -webkit-appearance: none; appearance: none; width: 100%; height: 3px;
      background: rgba(255, 255, 255, 0.22); border-radius: 999px; outline: none; cursor: pointer;
    }
    input[type="range"]#volSlider::-webkit-slider-thumb {
      -webkit-appearance: none; appearance: none;
      width: 10px; height: 10px; border-radius: 50%;
      background: #fff; cursor: pointer;
    }
    #volPct {
      font-family: var(--font-mono); font-size: 10.5px; min-width: 31px;
      color: var(--text-muted); text-align: right;
    }
    #volPct.boosted { color: var(--text); font-weight: 600; }

    select#speedSelect {
      height: 28px; border-radius: 6px; padding: 0 5px;
      background: transparent; color: var(--text-muted);
      border: 1px solid transparent;
      font-family: var(--font-mono); font-size: 11px; cursor: pointer; outline: none;
    }
    select#speedSelect:hover { background: var(--surface-hover); color: var(--text); }
    select#speedSelect option { background: #141418; color: #f4f4f5; }

    /* ---------- TRUE CONTAINER RESPONSIVE BREAKPOINTS ---------- */
    /* Medium pane (< 780px): tuck secondary tools into ⋯ menu, hide frame counter */
    @container (max-width: 780px) {
      .hide-md { display: none !important; }
    }
    /* Narrow split pane (< 540px — e.g. 9:16 side-by-side preview!) */
    @container (max-width: 540px) {
      .hide-sm { display: none !important; }
      .topbar { padding: 0 8px; }
      .dock { padding: 4px 8px 8px; }
      .stage { padding: 6px; }
      .vol-track { width: 50px; }
      .btn .lbl { display: none; }
    }
    /* Ultra-narrow pane (< 380px): keep Play, Time, Mute, Speed, ⋯ completely clean */
    @container (max-width: 380px) {
      .hide-xs { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="app" id="app">
    <!-- MINIMAL HEADER -->
    <header class="topbar">
      <div class="meta-left">
        <div class="file-title" id="fileTitle" title="${safePath}">${safeName}</div>
        <div class="file-spec hide-sm" id="fileSpec"></div>
      </div>

      <div class="top-actions">
        <button class="btn subtle-fill" id="btnOpenFile" title="Open video file from disk (Ctrl+Alt+V)">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.8l1.4 1.5h4.8A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z"/></svg>
          <span class="lbl">Open file</span>
        </button>
        <button class="btn icon hide-xs" id="btnReload" title="Reload from disk (R)">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7L13.5 5.8"/><path d="M13.5 2.5v3.3h-3.3"/></svg>
        </button>
        <button class="btn icon hide-sm" id="btnReveal" title="Reveal in File Explorer">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M9.5 2.5h4v4"/><path d="M6.5 9.5l7-7"/><path d="M12.5 9v3.5a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1H7"/></svg>
        </button>
        <button class="btn icon hide-xs" id="btnHelp" title="Keyboard Shortcuts (?)">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><circle cx="8" cy="8" r="6"/><path d="M6.3 6.3a1.8 1.8 0 0 1 3.4.7c0 1.1-1.7 1.4-1.7 2.4"/><circle cx="8" cy="11.5" r="0.5" fill="currentColor" stroke="none"/></svg>
        </button>
      </div>
    </header>

    <!-- CLEAN VIDEO STAGE -->
    <main class="stage" id="stage">
      <div class="video-shell" id="videoShell">
        <video id="vid" preload="auto" playsinline crossorigin="anonymous"></video>

        <div id="safeZoneOverlay">
          <div class="sz-top"><span class="sz-lbl">Top UI</span></div>
          <div class="sz-safe"></div>
          <div class="sz-right">
            <div class="sz-dot"></div>
            <div class="sz-dot"></div>
            <div class="sz-dot"></div>
          </div>
          <div class="sz-bottom"><span class="sz-lbl">Caption / Audio</span></div>
        </div>
      </div>

      <div id="hudToast"></div>

      <div id="loadingOverlay">
        <div class="spinner"></div>
        <div id="loadingText">Loading video...</div>
      </div>

      <div id="errorBox">
        <div style="font-weight:600;font-size:13px;">Unable to play video file</div>
        <div id="errorDetail" style="color:var(--text-muted);font-size:12px;line-height:1.45;"></div>
        <div style="display:flex;justify-content:center;gap:6px;">
          <button class="btn primary" id="btnRetry">Retry</button>
          <button class="btn subtle-fill" id="btnErrOpen">Open Another File</button>
        </div>
      </div>

      <!-- MORE TOOLS POPOVER (always reachable on any viewport size) -->
      <div class="popover" id="moreMenu">
        <button class="menu-item" id="miPrevF"><span class="mi-left">Previous frame</span><span class="mi-key">,</span></button>
        <button class="menu-item" id="miNextF"><span class="mi-left">Next frame</span><span class="mi-key">.</span></button>
        <div class="menu-sep"></div>
        <button class="menu-item" id="miLoop"><span class="mi-left">Loop video</span><span class="mi-key">L</span></button>
        <button class="menu-item" id="miLoopA"><span class="mi-left">Set loop start (A)</span><span class="mi-key">A</span></button>
        <button class="menu-item" id="miLoopB"><span class="mi-left">Set loop end (B)</span><span class="mi-key">B</span></button>
        <button class="menu-item" id="miLoopClear"><span class="mi-left">Clear A–B loop</span><span class="mi-key">Esc</span></button>
        <div class="menu-sep"></div>
        <button class="menu-item" id="miSafeZone"><span class="mi-left">9:16 safe-zone guide</span><span class="mi-key">T</span></button>
        <button class="menu-item" id="miFit"><span class="mi-left">Fit / Fill frame</span><span class="mi-key">Z</span></button>
        <button class="menu-item" id="miSnap"><span class="mi-left">Save frame as PNG</span><span class="mi-key">S</span></button>
        <button class="menu-item" id="miTheater"><span class="mi-left">Theater mode</span><span class="mi-key">F</span></button>
        <div class="menu-sep"></div>
        <button class="menu-item" id="miReload"><span class="mi-left">Reload from disk</span><span class="mi-key">R</span></button>
        <button class="menu-item" id="miReveal"><span class="mi-left">Reveal in Explorer</span><span class="mi-key"></span></button>
      </div>

      <!-- SHORTCUTS POPOVER -->
      <div class="popover" id="shortcutsModal">
        <div class="sc-head">
          <span>Keyboard Shortcuts</span>
          <button class="btn icon" id="btnCloseHelp" style="height:22px;width:22px;" title="Close">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M4 4l8 8M12 4l-8 8"/></svg>
          </button>
        </div>
        <div class="sc-grid">
          <span>Play / Pause</span><kbd>Space</kbd>
          <span>Seek 5s (1s + Shift)</span><div><kbd>←</kbd> <kbd>→</kbd></div>
          <span>Step 1 frame</span><div><kbd>,</kbd> <kbd>.</kbd></div>
          <span>Volume (up to 200%)</span><div><kbd>↑</kbd> <kbd>↓</kbd></div>
          <span>Mute / Unmute</span><kbd>M</kbd>
          <span>Playback speed</span><div><kbd>[</kbd> <kbd>]</kbd></div>
          <span>Loop video / A–B segment</span><div><kbd>L</kbd> <kbd>A</kbd> <kbd>B</kbd></div>
          <span>9:16 safe-zone guide</span><kbd>T</kbd>
          <span>Save lossless PNG frame</span><kbd>S</kbd>
          <span>Reload video file</span><kbd>R</kbd>
          <span>Theater mode</span><kbd>F</kbd>
          <span>Open video from disk</span><kbd>Ctrl+Alt+V</kbd>
        </div>
      </div>
    </main>

    <!-- SINGLE-ROW MINIMAL CONTROL DOCK -->
    <footer class="dock">
      <div class="scrub-wrap" id="scrubWrap">
        <div id="scrubTip">00:00</div>
        <div class="scrub-track" id="scrubTrack">
          <div class="scrub-buf" id="scrubBuf"></div>
          <div class="scrub-ab" id="scrubAb"></div>
          <div class="scrub-fill" id="scrubFill"></div>
          <div class="scrub-thumb" id="scrubThumb"></div>
        </div>
      </div>

      <div class="controls-row">
        <div class="ctrl-group">
          <button class="btn primary icon" id="btnPlay" title="Play / Pause (Space)" style="width:30px;">
            <svg id="iconPlay" viewBox="0 0 16 16" fill="currentColor" stroke="none"><path d="M4.5 3.2v9.6a.6.6 0 0 0 .92.51l7.6-4.8a.6.6 0 0 0 0-1.02l-7.6-4.8a.6.6 0 0 0-.92.51z"/></svg>
            <svg id="iconPause" viewBox="0 0 16 16" fill="currentColor" stroke="none" style="display:none;"><rect x="3.8" y="3" width="3" height="10" rx="0.8"/><rect x="9.2" y="3" width="3" height="10" rx="0.8"/></svg>
          </button>

          <button class="btn icon hide-xs" id="btnBack5" title="Seek backward 5s (←)">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M7.5 4L3.5 8l4 4"/><path d="M12.5 4L8.5 8l4 4"/></svg>
          </button>
          <button class="btn icon hide-xs" id="btnFwd5" title="Seek forward 5s (→)">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M8.5 4l4 4-4 4"/><path d="M3.5 4l4 4-4 4"/></svg>
          </button>

          <button class="btn mono hide-md" id="btnPrevFrame" title="Previous frame (,)">-1F</button>
          <button class="btn mono hide-md" id="btnNextFrame" title="Next frame (.)">+1F</button>

          <div class="time-text">
            <span id="curTime">00:00</span>
            <span class="time-muted">/</span>
            <span id="durTime" class="time-muted">00:00</span>
            <span class="frame-info hide-md" id="frameCounter"></span>
          </div>
        </div>

        <div class="ctrl-group">
          <div class="vol-wrap" title="Volume up to 200% (double-click slider to reset to 100%)">
            <button class="btn icon" id="btnMute" title="Mute / Unmute (M)">
              <svg id="iconVolOn" viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M2.5 6h2.8L9 3v10l-3.7-3H2.5z"/><path d="M11.3 5.7a3.2 3.2 0 0 1 0 4.6"/><path d="M13.2 3.8a5.8 5.8 0 0 1 0 8.4"/></svg>
              <svg id="iconVolOff" viewBox="0 0 16 16" fill="none" stroke="currentColor" style="display:none;"><path d="M2.5 6h2.8L9 3v10l-3.7-3H2.5z"/><path d="M11.5 6l3 4M14.5 6l-3 4"/></svg>
            </button>
            <div class="vol-track hide-xs">
              <div class="vol-tick"></div>
              <input type="range" id="volSlider" min="0" max="200" step="2" value="100" />
            </div>
            <span id="volPct" class="hide-sm">100%</span>
          </div>

          <select id="speedSelect" title="Playback speed ([ / ])">
            <option value="0.25">0.25×</option>
            <option value="0.5">0.5×</option>
            <option value="0.75">0.75×</option>
            <option value="1" selected>1×</option>
            <option value="1.25">1.25×</option>
            <option value="1.5">1.5×</option>
            <option value="2">2×</option>
          </select>

          <div class="sep hide-md"></div>

          <button class="btn icon hide-md" id="btnLoop" title="Loop video (L)">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M11.5 2.5l2 2-2 2"/><path d="M2.5 8V6.5a2 2 0 0 1 2-2h9"/><path d="M4.5 13.5l-2-2 2-2"/><path d="M13.5 8v1.5a2 2 0 0 1-2 2h-9"/></svg>
          </button>

          <button class="btn icon hide-md" id="btnSafeZone" title="9:16 safe-zone guide (T)">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><rect x="4.5" y="1.8" width="7" height="12.4" rx="1.4"/><path d="M4.5 4.2h7M4.5 11.4h7"/></svg>
          </button>

          <button class="btn icon hide-md" id="btnSnap" title="Save lossless PNG frame (S)">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M2.2 5.2A1.4 1.4 0 0 1 3.6 3.8h1.5l.9-1.3h4l.9 1.3h1.5a1.4 1.4 0 0 1 1.4 1.4v6.6a1.4 1.4 0 0 1-1.4 1.4H3.6a1.4 1.4 0 0 1-1.4-1.4z"/><circle cx="8" cy="8.4" r="2.2"/></svg>
          </button>

          <button class="btn icon hide-sm" id="btnTheater" title="Theater mode (F)">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M2.5 6V2.5H6M13.5 6V2.5H10M2.5 10v3.5H6M13.5 10v3.5H10"/></svg>
          </button>

          <button class="btn icon" id="btnMore" title="More tools">
            <svg viewBox="0 0 16 16" fill="currentColor" stroke="none"><circle cx="3.5" cy="8" r="1.2"/><circle cx="8" cy="8" r="1.2"/><circle cx="12.5" cy="8" r="1.2"/></svg>
          </button>
        </div>
      </div>
    </footer>
  </div>

  <script nonce="${nonce}">
    (function () {
      const vscode = acquireVsCodeApi();

      const app = document.getElementById('app');
      const stage = document.getElementById('stage');
      const vid = document.getElementById('vid');
      const safeZone = document.getElementById('safeZoneOverlay');
      const hudToast = document.getElementById('hudToast');
      const loadingOverlay = document.getElementById('loadingOverlay');
      const loadingText = document.getElementById('loadingText');
      const errorBox = document.getElementById('errorBox');
      const errorDetail = document.getElementById('errorDetail');
      const fileSpec = document.getElementById('fileSpec');
      const moreMenu = document.getElementById('moreMenu');
      const shortcutsModal = document.getElementById('shortcutsModal');

      const scrubWrap = document.getElementById('scrubWrap');
      const scrubTrack = document.getElementById('scrubTrack');
      const scrubBuf = document.getElementById('scrubBuf');
      const scrubAb = document.getElementById('scrubAb');
      const scrubFill = document.getElementById('scrubFill');
      const scrubThumb = document.getElementById('scrubThumb');
      const scrubTip = document.getElementById('scrubTip');

      const btnPlay = document.getElementById('btnPlay');
      const iconPlay = document.getElementById('iconPlay');
      const iconPause = document.getElementById('iconPause');
      const curTimeEl = document.getElementById('curTime');
      const durTimeEl = document.getElementById('durTime');
      const frameCounterEl = document.getElementById('frameCounter');

      const btnMute = document.getElementById('btnMute');
      const iconVolOn = document.getElementById('iconVolOn');
      const iconVolOff = document.getElementById('iconVolOff');
      const volSlider = document.getElementById('volSlider');
      const volPct = document.getElementById('volPct');
      const speedSelect = document.getElementById('speedSelect');

      const btnLoop = document.getElementById('btnLoop');
      const btnSafeZone = document.getElementById('btnSafeZone');
      const btnTheater = document.getElementById('btnTheater');
      const btnMore = document.getElementById('btnMore');

      const miLoop = document.getElementById('miLoop');
      const miLoopA = document.getElementById('miLoopA');
      const miLoopB = document.getElementById('miLoopB');
      const miSafeZone = document.getElementById('miSafeZone');
      const miFit = document.getElementById('miFit');
      const miTheater = document.getElementById('miTheater');

      let fps = 30;
      let loopA = null;
      let loopB = null;
      let isDragging = false;
      let hudTimer = null;
      let idleTimer = null;
      let savedVolume = 100;
      let pendingSeekTime = null;
      let shouldAutoPlay = false;

      let audioCtx = null;
      let mediaSource = null;
      let gainNode = null;

      function ensureAudioBoostGraph() {
        if (gainNode) return true;
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return false;
          audioCtx = new AC();
          mediaSource = audioCtx.createMediaElementSource(vid);
          gainNode = audioCtx.createGain();
          mediaSource.connect(gainNode);
          gainNode.connect(audioCtx.destination);
          return true;
        } catch {
          return false;
        }
      }

      function applyVolume(pct) {
        const clamped = Math.max(0, Math.min(200, Math.round(pct)));
        volSlider.value = String(clamped);
        volPct.textContent = clamped + '%';
        volPct.classList.toggle('boosted', clamped > 100);
        if (clamped > 0) savedVolume = clamped;
        vid.muted = clamped === 0;
        const muted = vid.muted || clamped === 0;
        iconVolOn.style.display = muted ? 'none' : '';
        iconVolOff.style.display = muted ? '' : 'none';

        if (clamped > 100) {
          if (ensureAudioBoostGraph()) {
            if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
            vid.volume = 1;
            gainNode.gain.value = clamped / 100;
          } else {
            vid.volume = 1;
          }
        } else {
          if (gainNode) {
            if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
            gainNode.gain.value = 1;
          }
          vid.volume = clamped / 100;
        }
      }

      function showHud(text) {
        hudToast.textContent = text;
        hudToast.classList.add('show');
        clearTimeout(hudTimer);
        hudTimer = setTimeout(() => hudToast.classList.remove('show'), 850);
      }

      function fmtTime(sec, withMs) {
        if (!Number.isFinite(sec) || sec < 0) sec = 0;
        const hrs = Math.floor(sec / 3600);
        const mins = Math.floor((sec % 3600) / 60);
        const secs = Math.floor(sec % 60);
        const p2 = (n) => String(n).padStart(2, '0');
        let out = hrs > 0 ? p2(hrs) + ':' + p2(mins) + ':' + p2(secs) : p2(mins) + ':' + p2(secs);
        if (withMs) {
          const ms = Math.floor((sec - Math.floor(sec)) * 1000);
          out += '.' + String(ms).padStart(3, '0');
        }
        return out;
      }

      function fmtBytes(bytes) {
        if (!bytes) return '';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
        if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
        return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
      }

      function syncSafeZoneRect() {
        const shellRect = document.getElementById('videoShell').getBoundingClientRect();
        const vRect = vid.getBoundingClientRect();
        if (vRect.width > 10 && vRect.height > 10) {
          safeZone.style.left = (vRect.left - shellRect.left) + 'px';
          safeZone.style.top = (vRect.top - shellRect.top) + 'px';
          safeZone.style.width = vRect.width + 'px';
          safeZone.style.height = vRect.height + 'px';
        }
      }

      function updatePlayState() {
        const playing = !vid.paused && !vid.ended;
        iconPlay.style.display = playing ? 'none' : '';
        iconPause.style.display = playing ? '' : 'none';
      }

      function updateAbVisual() {
        const dur = vid.duration || 0;
        miLoopA.classList.toggle('active', loopA !== null);
        miLoopB.classList.toggle('active', loopB !== null);
        if (dur > 0 && loopA !== null && loopB !== null && loopB > loopA) {
          scrubAb.style.display = 'block';
          scrubAb.style.left = ((loopA / dur) * 100) + '%';
          scrubAb.style.width = (((loopB - loopA) / dur) * 100) + '%';
        } else {
          scrubAb.style.display = 'none';
        }
      }

      function updateTimeline() {
        const dur = vid.duration || 0;
        const cur = vid.currentTime || 0;
        const paused = vid.paused || vid.ended;
        curTimeEl.textContent = fmtTime(cur, paused && dur > 0);
        durTimeEl.textContent = fmtTime(dur, false);
        frameCounterEl.textContent = dur > 0 ? ('F' + Math.round(cur * fps)) : '';
        if (!isDragging && dur > 0) {
          const pct = Math.max(0, Math.min(100, (cur / dur) * 100));
          scrubFill.style.width = pct + '%';
          scrubThumb.style.left = pct + '%';
        }
        if (vid.buffered && vid.buffered.length > 0 && dur > 0) {
          const bufEnd = vid.buffered.end(vid.buffered.length - 1);
          scrubBuf.style.width = Math.min(100, (bufEnd / dur) * 100) + '%';
        }
        updateAbVisual();
      }

      function closePopovers() {
        moreMenu.classList.remove('show');
        shortcutsModal.classList.remove('show');
      }

      function togglePlay() {
        if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        if (vid.paused || vid.ended) {
          vid.play().then(updatePlayState).catch(() => showHud('Click again to play'));
        } else {
          vid.pause();
          updatePlayState();
          updateTimeline();
        }
      }

      function seekBy(deltaSec, label) {
        if (!vid.duration) return;
        vid.currentTime = Math.max(0, Math.min(vid.duration, vid.currentTime + deltaSec));
        updateTimeline();
        if (label) showHud(label);
      }

      function stepFrame(dir) {
        if (!vid.duration) return;
        if (!vid.paused) vid.pause();
        const step = 1 / Math.max(1, fps);
        const nextF = Math.max(0, Math.round(vid.currentTime * fps) + dir);
        vid.currentTime = Math.min(vid.duration, nextF * step + 0.0005);
        updatePlayState();
        updateTimeline();
        showHud((dir > 0 ? '+1F' : '-1F') + ' · F' + nextF);
      }

      function takeSnapshot() {
        if (!vid.videoWidth || !vid.videoHeight) return;
        try {
          const canvas = document.createElement('canvas');
          canvas.width = vid.videoWidth;
          canvas.height = vid.videoHeight;
          canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);
          const cur = vid.currentTime || 0;
          vscode.postMessage({
            type: 'saveSnapshot',
            dataUrl: canvas.toDataURL('image/png'),
            timeSec: cur,
            frame: Math.round(cur * fps),
            width: canvas.width,
            height: canvas.height,
          });
          showHud('Saving PNG...');
        } catch (err) {
          vscode.postMessage({ type: 'showError', message: 'Snapshot failed: ' + err });
        }
      }

      function toggleLoop() {
        vid.loop = !vid.loop;
        btnLoop.classList.toggle('active', vid.loop);
        miLoop.classList.toggle('active', vid.loop);
        showHud(vid.loop ? 'Loop: On' : 'Loop: Off');
      }

      function setLoopA() {
        loopA = vid.currentTime;
        if (loopB !== null && loopB <= loopA) loopB = null;
        updateAbVisual();
        showHud('Loop A · ' + fmtTime(loopA, true));
      }

      function setLoopB() {
        if (loopA === null) loopA = 0;
        if (vid.currentTime <= loopA + 0.05) { showHud('Point B must be after Point A'); return; }
        loopB = vid.currentTime;
        vid.currentTime = loopA;
        if (vid.paused) vid.play().catch(() => {});
        updateAbVisual();
        showHud('A–B Loop · ' + fmtTime(loopA, false) + '–' + fmtTime(loopB, false));
      }

      function clearLoopAB() {
        loopA = null; loopB = null;
        updateAbVisual();
        showHud('A–B loop cleared');
      }

      function toggleSafeZone() {
        const on = !safeZone.classList.contains('visible');
        safeZone.classList.toggle('visible', on);
        btnSafeZone.classList.toggle('active', on);
        miSafeZone.classList.toggle('active', on);
        syncSafeZoneRect();
        showHud(on ? '9:16 Guide: On' : '9:16 Guide: Off');
      }

      function toggleFit() {
        const fill = !stage.classList.contains('fill-mode');
        stage.classList.toggle('fill-mode', fill);
        miFit.classList.toggle('active', fill);
        setTimeout(syncSafeZoneRect, 40);
        showHud(fill ? 'Fill Frame' : 'Fit Frame');
      }

      function toggleTheater() {
        const on = !app.classList.contains('theater');
        app.classList.toggle('theater', on);
        app.classList.remove('idle');
        btnTheater.classList.toggle('active', on);
        miTheater.classList.toggle('active', on);
        setTimeout(syncSafeZoneRect, 50);
      }

      function triggerReload() {
        closePopovers();
        loadingOverlay.classList.remove('hidden');
        loadingText.textContent = 'Reloading...';
        vscode.postMessage({ type: 'reload', currentTime: vid.currentTime || 0 });
      }

      function rafTick() {
        if (!vid.paused && !vid.ended) {
          if (loopA !== null && loopB !== null && loopB > loopA && vid.currentTime >= loopB) {
            vid.currentTime = loopA;
          }
          updateTimeline();
        }
        requestAnimationFrame(rafTick);
      }
      requestAnimationFrame(rafTick);

      // Scrubber
      function scrubFromX(clientX, commit) {
        const rect = scrubTrack.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
        const dur = vid.duration || 0;
        const target = ratio * dur;
        const tipX = Math.max(24, Math.min(rect.width - 24, ratio * rect.width));
        scrubTip.style.left = tipX + 'px';
        scrubTip.textContent = fmtTime(target, false);
        if (commit && dur > 0) {
          scrubFill.style.width = (ratio * 100) + '%';
          scrubThumb.style.left = (ratio * 100) + '%';
          vid.currentTime = target;
          curTimeEl.textContent = fmtTime(target, vid.paused);
        }
      }
      scrubWrap.addEventListener('pointerdown', (e) => {
        isDragging = true;
        scrubWrap.classList.add('dragging');
        scrubWrap.setPointerCapture(e.pointerId);
        scrubFromX(e.clientX, true);
      });
      scrubWrap.addEventListener('pointermove', (e) => scrubFromX(e.clientX, isDragging));
      scrubWrap.addEventListener('pointerup', (e) => {
        if (!isDragging) return;
        isDragging = false;
        scrubWrap.classList.remove('dragging');
        scrubFromX(e.clientX, true);
      });

      // Video events
      vid.addEventListener('click', () => { closePopovers(); togglePlay(); });
      vid.addEventListener('dblclick', toggleTheater);
      vid.addEventListener('play', updatePlayState);
      vid.addEventListener('pause', () => { updatePlayState(); updateTimeline(); });
      vid.addEventListener('ended', updatePlayState);
      vid.addEventListener('timeupdate', updateTimeline);
      vid.addEventListener('progress', updateTimeline);
      vid.addEventListener('loadedmetadata', () => {
        loadingOverlay.classList.add('hidden');
        errorBox.classList.remove('show');
        if (pendingSeekTime !== null && Number.isFinite(pendingSeekTime)) {
          vid.currentTime = Math.min(vid.duration || 0, Math.max(0, pendingSeekTime));
          pendingSeekTime = null;
        }
        updateTimeline();
        syncSafeZoneRect();
        if (shouldAutoPlay) {
          shouldAutoPlay = false;
          vid.play().catch(() => {});
        }
      });
      vid.addEventListener('error', () => {
        loadingOverlay.classList.add('hidden');
        const code = vid.error ? vid.error.code : 0;
        errorDetail.textContent = 'Media error #' + code + '. Click "Retry" or verify the file path.';
        errorBox.classList.add('show');
      });

      // Scroll wheel adjusts volume
      stage.addEventListener('wheel', (e) => {
        e.preventDefault();
        const next = Number(volSlider.value) + (e.deltaY < 0 ? 10 : -10);
        applyVolume(next);
        showHud(Math.max(0, Math.min(200, next)) + '%');
      }, { passive: false });

      // Click outside closes popovers
      document.addEventListener('click', (e) => {
        if (!moreMenu.contains(e.target) && e.target !== btnMore && !btnMore.contains(e.target)) {
          moreMenu.classList.remove('show');
        }
        const btnHelp = document.getElementById('btnHelp');
        if (!shortcutsModal.contains(e.target) && e.target !== btnHelp && !btnHelp.contains(e.target)) {
          shortcutsModal.classList.remove('show');
        }
      });

      // Bindings
      btnPlay.addEventListener('click', togglePlay);
      document.getElementById('btnBack5').addEventListener('click', () => seekBy(-5, '-5s'));
      document.getElementById('btnFwd5').addEventListener('click', () => seekBy(5, '+5s'));
      document.getElementById('btnPrevFrame').addEventListener('click', () => stepFrame(-1));
      document.getElementById('btnNextFrame').addEventListener('click', () => stepFrame(1));

      volSlider.addEventListener('input', () => applyVolume(Number(volSlider.value)));
      volSlider.addEventListener('dblclick', () => { applyVolume(100); showHud('100%'); });
      btnMute.addEventListener('click', () => {
        if (vid.muted || Number(volSlider.value) === 0) {
          applyVolume(savedVolume || 100);
          showHud((savedVolume || 100) + '%');
        } else {
          applyVolume(0);
          showHud('Muted');
        }
      });

      speedSelect.addEventListener('change', () => {
        vid.playbackRate = Number(speedSelect.value);
        showHud(speedSelect.value + '×');
      });

      btnLoop.addEventListener('click', toggleLoop);
      btnSafeZone.addEventListener('click', toggleSafeZone);
      document.getElementById('btnSnap').addEventListener('click', takeSnapshot);
      btnTheater.addEventListener('click', toggleTheater);

      btnMore.addEventListener('click', (e) => {
        e.stopPropagation();
        shortcutsModal.classList.remove('show');
        moreMenu.classList.toggle('show');
      });

      document.getElementById('miPrevF').addEventListener('click', () => stepFrame(-1));
      document.getElementById('miNextF').addEventListener('click', () => stepFrame(1));
      miLoop.addEventListener('click', () => { toggleLoop(); closePopovers(); });
      miLoopA.addEventListener('click', () => { setLoopA(); closePopovers(); });
      miLoopB.addEventListener('click', () => { setLoopB(); closePopovers(); });
      document.getElementById('miLoopClear').addEventListener('click', () => { clearLoopAB(); closePopovers(); });
      miSafeZone.addEventListener('click', () => { toggleSafeZone(); closePopovers(); });
      miFit.addEventListener('click', () => { toggleFit(); closePopovers(); });
      document.getElementById('miSnap').addEventListener('click', () => { closePopovers(); takeSnapshot(); });
      miTheater.addEventListener('click', () => { closePopovers(); toggleTheater(); });
      document.getElementById('miReload').addEventListener('click', triggerReload);
      document.getElementById('miReveal').addEventListener('click', () => { closePopovers(); vscode.postMessage({ type: 'revealInExplorer' }); });

      document.getElementById('btnOpenFile').addEventListener('click', () => vscode.postMessage({ type: 'openFile' }));
      document.getElementById('btnErrOpen').addEventListener('click', () => vscode.postMessage({ type: 'openFile' }));
      document.getElementById('btnReveal').addEventListener('click', () => vscode.postMessage({ type: 'revealInExplorer' }));
      document.getElementById('btnReload').addEventListener('click', triggerReload);
      document.getElementById('btnRetry').addEventListener('click', () => {
        errorBox.classList.remove('show');
        triggerReload();
      });
      document.getElementById('btnHelp').addEventListener('click', (e) => {
        e.stopPropagation();
        moreMenu.classList.remove('show');
        shortcutsModal.classList.toggle('show');
      });
      document.getElementById('btnCloseHelp').addEventListener('click', closePopovers);

      app.addEventListener('mousemove', () => {
        if (!app.classList.contains('theater')) return;
        app.classList.remove('idle');
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          if (app.classList.contains('theater') && !vid.paused) app.classList.add('idle');
        }, 2000);
      });

      if (window.ResizeObserver) {
        const ro = new ResizeObserver(syncSafeZoneRect);
        ro.observe(stage);
        ro.observe(vid);
      }
      window.addEventListener('resize', syncSafeZoneRect);

      const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
      window.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key.toLowerCase();
        if (k === ' ' || k === 'k') { e.preventDefault(); togglePlay(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); seekBy(e.shiftKey ? -1 : -5, e.shiftKey ? '-1s' : '-5s'); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); seekBy(e.shiftKey ? 1 : 5, e.shiftKey ? '+1s' : '+5s'); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); const v = Math.min(200, Number(volSlider.value) + 10); applyVolume(v); showHud(v + '%'); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); const v = Math.max(0, Number(volSlider.value) - 10); applyVolume(v); showHud(v + '%'); }
        else if (e.key === ',') { e.preventDefault(); stepFrame(-1); }
        else if (e.key === '.') { e.preventDefault(); stepFrame(1); }
        else if (k === 'm') { e.preventDefault(); btnMute.click(); }
        else if (k === 'l') { e.preventDefault(); toggleLoop(); }
        else if (k === 'a') { e.preventDefault(); setLoopA(); }
        else if (k === 'b') { e.preventDefault(); setLoopB(); }
        else if (e.key === 'Escape') {
          if (moreMenu.classList.contains('show') || shortcutsModal.classList.contains('show')) closePopovers();
          else if (loopA !== null || loopB !== null) clearLoopAB();
          else if (app.classList.contains('theater')) toggleTheater();
        }
        else if (k === 't') { e.preventDefault(); toggleSafeZone(); }
        else if (k === 'z') { e.preventDefault(); toggleFit(); }
        else if (k === 's') { e.preventDefault(); takeSnapshot(); }
        else if (k === 'f') { e.preventDefault(); toggleTheater(); }
        else if (k === 'r') { e.preventDefault(); triggerReload(); }
        else if (e.key === '?') { e.preventDefault(); shortcutsModal.classList.toggle('show'); }
        else if (e.key === '[') {
          const idx = Math.max(0, speeds.indexOf(Number(speedSelect.value)) - 1);
          speedSelect.value = String(speeds[idx]); vid.playbackRate = speeds[idx]; showHud(speeds[idx] + '×');
        }
        else if (e.key === ']') {
          const idx = Math.min(speeds.length - 1, speeds.indexOf(Number(speedSelect.value)) + 1);
          speedSelect.value = String(speeds[idx]); vid.playbackRate = speeds[idx]; showHud(speeds[idx] + '×');
        }
      });

      window.addEventListener('message', (event) => {
        const msg = event.data;
        if (!msg || !msg.type) return;

        if (msg.type === 'status') {
          loadingOverlay.classList.remove('hidden');
          loadingText.textContent = msg.text || 'Loading...';
        } else if (msg.type === 'load') {
          const info = msg.info || {};
          fps = info.fps && info.fps > 1 ? info.fps : 30;
          const parts = [];
          if (info.width && info.height) parts.push(info.width + '×' + info.height);
          if (fps) parts.push(fps + ' fps');
          if (info.probed) {
            if (!info.hasAudio) parts.push('No audio');
            else if (msg.transcodedMode === 'audio-remux') parts.push((info.audioCodec || 'AAC').toUpperCase() + '→MP3');
            else if (msg.transcodedMode === 'full-transcode') parts.push('H.264/MP3');
            else parts.push((info.audioCodec || 'MP3').toUpperCase());
          }
          const sz = fmtBytes(info.size);
          if (sz) parts.push(sz);
          fileSpec.textContent = parts.join(' · ');

          pendingSeekTime = typeof msg.preserveTime === 'number' ? msg.preserveTime : null;
          shouldAutoPlay = !!msg.autoPlay;
          errorBox.classList.remove('show');
          vid.src = msg.src;
          vid.load();
        } else if (msg.type === 'snapshotSaved') {
          showHud('Saved ' + msg.fileName);
        }
      });

      vscode.postMessage({ type: 'ready' });
    })();
  </script>
</body>
</html>`;
}

module.exports = { getWebviewHtml };
