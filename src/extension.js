'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
const { LocalMediaServer, clearCacheDir, VIDEO_EXTENSIONS } = require('./mediaServer');
const { getWebviewHtml } = require('./webviewHtml');

const VIEW_TYPE = 'reelpane.player';
const POSITIONS_KEY = 'reelpane.positions';
const PREFS_KEY = 'reelpane.prefs';
const MAX_REMEMBERED = 200;

function positionKey(filePath) {
  return process.platform === 'win32' ? filePath.toLowerCase() : filePath;
}

function getResumeTime(context, filePath) {
  const all = context.globalState.get(POSITIONS_KEY, {});
  const entry = all[positionKey(filePath)];
  return entry && typeof entry.t === 'number' ? entry.t : 0;
}

async function savePlaybackState(context, filePath, msg) {
  const t = Number(msg.time);
  const d = Number(msg.duration);
  if (Number.isFinite(t) && Number.isFinite(d) && d > 0) {
    const all = { ...context.globalState.get(POSITIONS_KEY, {}) };
    const key = positionKey(filePath);
    // Forget the position near the very start or end so the video opens from the top.
    if (t > 3 && t < d - 3) all[key] = { t, at: Date.now() };
    else delete all[key];
    const keys = Object.keys(all);
    if (keys.length > MAX_REMEMBERED) {
      keys.sort((a, b) => (all[a].at || 0) - (all[b].at || 0));
      for (const k of keys.slice(0, keys.length - MAX_REMEMBERED)) delete all[k];
    }
    await context.globalState.update(POSITIONS_KEY, all);
  }
  const volume = Number(msg.volume);
  const rate = Number(msg.rate);
  if (Number.isFinite(volume) && Number.isFinite(rate)) {
    await context.globalState.update(PREFS_KEY, { volume, rate });
  }
}

class ReelPaneDocument {
  constructor(uri) {
    this.uri = uri;
  }
  dispose() {}
}

class ReelPaneEditorProvider {
  constructor(context, mediaServer) {
    this.context = context;
    this.mediaServer = mediaServer;
  }

  async openCustomDocument(uri) {
    return new ReelPaneDocument(uri);
  }

  async resolveCustomEditor(document, webviewPanel) {
    const filePath = document.uri.fsPath;
    const fileName = path.basename(filePath);
    let disposed = false;
    webviewPanel.onDidDispose(() => { disposed = true; });

    const port = await this.mediaServer.start();
    if (disposed) return;

    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [],
      portMapping: [{ webviewPort: port, extensionHostPort: port }],
    };

    const post = (payload) => {
      if (!disposed) {
        webviewPanel.webview.postMessage(payload);
      }
    };

    let forced = false;
    const loadVideo = async (preserveTime = null, forceTranscode = false) => {
      if (disposed) return;
      if (!fs.existsSync(filePath)) {
        post({ type: 'status', text: 'File not found: ' + fileName });
        vscode.window.showErrorMessage(`Video file not found: ${filePath}`);
        return;
      }

      post({ type: 'status', text: 'Preparing playback...' });
      const cfg = vscode.workspace.getConfiguration('reelpane');
      const autoPlay = cfg.get('autoPlay', false);
      const autoTranscodeAudio = cfg.get('autoTranscodeAudio', true);
      const ffmpegPath = cfg.get('ffmpegPath', '');
      const optimizeSeeking = cfg.get('optimizeSeeking', true);

      try {
        const result = await this.mediaServer.prepareMedia(
          filePath,
          { autoTranscodeAudio, ffmpegPath, optimizeSeeking, forceTranscode: forceTranscode || forced },
          (statusMsg) => post({ type: 'status', text: statusMsg })
        );
        if (disposed) return;

        const externalUri = await vscode.env.asExternalUri(vscode.Uri.parse(result.streamUrl));
        const remember = cfg.get('rememberPlayback', true);
        post({
          type: 'load',
          src: externalUri.toString(true),
          fileName,
          filePath,
          info: result.info,
          transcodedMode: result.transcodedMode,
          autoPlay: preserveTime === null ? autoPlay : false,
          preserveTime,
          resumeTime: remember && preserveTime === null ? getResumeTime(this.context, filePath) : 0,
          prefs: remember ? this.context.globalState.get(PREFS_KEY, null) : null,
        });

        // Build the hover-preview contact sheet in the background.
        this.mediaServer.prepareThumbnails(filePath, result.info, { ffmpegPath })
          .then(async (thumbs) => {
            if (!thumbs || disposed) return;
            const thumbUri = await vscode.env.asExternalUri(vscode.Uri.parse(thumbs.src));
            post({ type: 'thumbs', ...thumbs, src: thumbUri.toString(true) });
          })
          .catch(() => { /* hover falls back to live frame preview */ });

        // Sparse keyframes make seeking slow: build a seek-friendly copy and hot-swap to it.
        if (result.transcodedMode !== 'seek-proxy') {
          this.mediaServer.prepareSeekProxy(filePath, result.info, { ffmpegPath, optimizeSeeking },
            () => post({ type: 'optimizing', on: true }))
            .then(async (proxy) => {
              if (!proxy || disposed) return;
              const proxyUri = await vscode.env.asExternalUri(vscode.Uri.parse(proxy.streamUrl));
              post({ type: 'load', swap: true, src: proxyUri.toString(true), info: result.info, transcodedMode: 'seek-proxy' });
            })
            .catch(() => post({ type: 'optimizing', on: false }));
        }
      } catch (err) {
        if (!disposed) {
          vscode.window.showErrorMessage(`Failed to open video ${fileName}: ${err.message || err}`);
        }
      }
    };

    webviewPanel.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || !msg.type) return;
      switch (msg.type) {
        case 'ready':
          await loadVideo(null);
          break;
        case 'playbackFailed':
          // The editor's player could not decode what it was given: convert once, then give up.
          if (forced) {
            post({ type: 'failed', text: 'This file could not be played, even after converting it with ffmpeg.' });
            break;
          }
          forced = true;
          post({ type: 'status', text: 'Converting to a playable format...' });
          await loadVideo(typeof msg.currentTime === 'number' ? msg.currentTime : 0, true);
          break;
        case 'reload':
          await loadVideo(typeof msg.currentTime === 'number' ? msg.currentTime : 0);
          break;
        case 'openFile':
          await vscode.commands.executeCommand('reelpane.openFile');
          break;
        case 'revealInExplorer':
          await vscode.commands.executeCommand('revealFileInOS', document.uri);
          break;
        case 'persist':
          if (vscode.workspace.getConfiguration('reelpane').get('rememberPlayback', true)) {
            try { await savePlaybackState(this.context, filePath, msg); } catch { /* ignore */ }
          }
          break;
        case 'openUris': {
          const list = Array.isArray(msg.uris) ? msg.uris : [];
          let opened = 0;
          for (const raw of list.slice(0, 10)) {
            let uri;
            try {
              uri = /^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[a-z]:[\\/]/i.test(raw)
                ? vscode.Uri.parse(raw)
                : vscode.Uri.file(raw);
            } catch { continue; }
            const ext = path.extname(uri.path).slice(1).toLowerCase();
            if (!VIDEO_EXTENSIONS.includes(ext)) continue;
            await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE);
            opened++;
          }
          if (!opened) vscode.window.showWarningMessage('ReelPane: drop a video file (MP4, MKV, MOV, WEBM, AVI, WMV, MPG, TS...).');
          break;
        }
        case 'clearCache':
          await vscode.commands.executeCommand('reelpane.clearCache');
          break;
        case 'showError':
          if (msg.message) vscode.window.showErrorMessage(String(msg.message));
          break;
        case 'saveSnapshot': {
          try {
            const raw = String(msg.dataUrl || '');
            const base64 = raw.replace(/^data:image\/png;base64,/, '');
            if (!base64) return;
            const buf = Buffer.from(base64, 'base64');
            const dir = path.dirname(filePath);
            const stem = path.basename(filePath, path.extname(filePath));
            const sec = Number(msg.timeSec || 0);
            const mm = String(Math.floor(sec / 60)).padStart(2, '0');
            const ss = String(Math.floor(sec % 60)).padStart(2, '0');
            const frameTag = `F${Number(msg.frame || 0)}`;
            const outName = `${stem}_${mm}m${ss}s_${frameTag}.png`;
            const outPath = path.join(dir, outName);
            fs.writeFileSync(outPath, buf);
            post({ type: 'snapshotSaved', fileName: outName, outPath });
            const revealLabel = process.platform === 'darwin' ? 'Reveal in Finder' : 'Reveal in File Explorer';
            const choice = await vscode.window.showInformationMessage(
              `Saved frame (${msg.width}×${msg.height}): ${outName}`,
              'Open Image',
              revealLabel
            );
            if (choice === 'Open Image') {
              await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(outPath));
            } else if (choice === revealLabel) {
              await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(outPath));
            }
          } catch (err) {
            vscode.window.showErrorMessage(`Failed to save video frame: ${err.message || err}`);
          }
          break;
        }
        default:
          break;
      }
    });

    webviewPanel.webview.html = getWebviewHtml(webviewPanel.webview, fileName, filePath);
  }
}

let sharedMediaServer = null;

function activate(context) {
  sharedMediaServer = new LocalMediaServer();
  const provider = new ReelPaneEditorProvider(context, sharedMediaServer);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, provider, {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false,
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('reelpane.openFile', async () => {
      const lastDir = context.globalState.get('reelpane.lastDir');
      const wsDir = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0]
        ? vscode.workspace.workspaceFolders[0].uri.fsPath
        : undefined;
      const startDir = (lastDir && fs.existsSync(lastDir)) ? lastDir : wsDir;

      const uris = await vscode.window.showOpenDialog({
        title: 'Select Video File',
        openLabel: 'Open Video',
        canSelectFiles: true,
        canSelectFolders: false,
        canSelectMany: true,
        defaultUri: startDir ? vscode.Uri.file(startDir) : undefined,
        filters: {
          'Video Files (MP4, MKV, MOV, WEBM, AVI, WMV, MPG, TS...)': VIDEO_EXTENSIONS,
          'All Files': ['*'],
        },
      });

      if (!uris || uris.length === 0) return;
      try {
        await context.globalState.update('reelpane.lastDir', path.dirname(uris[0].fsPath));
      } catch {}

      for (const uri of uris) {
        await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('reelpane.openWithPlayer', async (uri) => {
      if (uri && uri.fsPath) {
        await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE);
      } else {
        await vscode.commands.executeCommand('reelpane.openFile');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('reelpane.clearCache', async () => {
      const removed = clearCacheDir();
      vscode.window.showInformationMessage(
        removed > 0
          ? `Cleared ${removed} cached media file${removed === 1 ? '' : 's'}.`
          : 'Audio remux cache is already empty.'
      );
    })
  );

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.text = '$(play) Open Video';
  statusBar.tooltip = 'Open local video file in ReelPane (Ctrl+Alt+V) — Huxon';
  statusBar.command = 'reelpane.openFile';
  context.subscriptions.push(statusBar);

  const syncStatusBar = () => {
    const show = vscode.workspace.getConfiguration('reelpane').get('showStatusBarButton', true);
    if (show) statusBar.show();
    else statusBar.hide();
  };
  syncStatusBar();

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('reelpane.showStatusBarButton')) {
        syncStatusBar();
      }
    })
  );
}

function deactivate() {
  if (sharedMediaServer) {
    sharedMediaServer.dispose();
    sharedMediaServer = null;
  }
}

module.exports = { activate, deactivate };
