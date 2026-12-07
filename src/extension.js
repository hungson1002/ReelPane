'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
const { LocalMediaServer, clearCacheDir } = require('./mediaServer');
const { getWebviewHtml } = require('./webviewHtml');

const VIEW_TYPE = 'huxonVideo.player';
const VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov', 'mkv', 'm4v', 'avi', 'ogv', 'flv'];

class HuxonVideoDocument {
  constructor(uri) {
    this.uri = uri;
  }
  dispose() {}
}

class HuxonVideoEditorProvider {
  constructor(context, mediaServer) {
    this.context = context;
    this.mediaServer = mediaServer;
  }

  async openCustomDocument(uri) {
    return new HuxonVideoDocument(uri);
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

    const loadVideo = async (preserveTime = null) => {
      if (disposed) return;
      if (!fs.existsSync(filePath)) {
        post({ type: 'status', text: 'File not found: ' + fileName });
        vscode.window.showErrorMessage(`Video file not found: ${filePath}`);
        return;
      }

      post({ type: 'status', text: 'Preparing playback...' });
      const cfg = vscode.workspace.getConfiguration('huxonVideo');
      const autoPlay = cfg.get('autoPlay', false);
      const autoTranscodeAudio = cfg.get('autoTranscodeAudio', true);
      const ffmpegPath = cfg.get('ffmpegPath', '');

      try {
        const result = await this.mediaServer.prepareMedia(
          filePath,
          { autoTranscodeAudio, ffmpegPath },
          (statusMsg) => post({ type: 'status', text: statusMsg })
        );
        if (disposed) return;

        const externalUri = await vscode.env.asExternalUri(vscode.Uri.parse(result.streamUrl));
        post({
          type: 'load',
          src: externalUri.toString(true),
          fileName,
          filePath,
          info: result.info,
          transcodedMode: result.transcodedMode,
          autoPlay: preserveTime === null ? autoPlay : false,
          preserveTime,
        });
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
        case 'reload':
          await loadVideo(typeof msg.currentTime === 'number' ? msg.currentTime : 0);
          break;
        case 'openFile':
          await vscode.commands.executeCommand('huxonVideo.openFile');
          break;
        case 'revealInExplorer':
          await vscode.commands.executeCommand('revealFileInOS', document.uri);
          break;
        case 'clearCache':
          await vscode.commands.executeCommand('huxonVideo.clearCache');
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
  const provider = new HuxonVideoEditorProvider(context, sharedMediaServer);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, provider, {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false,
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('huxonVideo.openFile', async () => {
      const lastDir = context.globalState.get('huxonVideo.lastDir');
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
          'Video Files (MP4, MOV, MKV, WEBM, AVI...)': VIDEO_EXTENSIONS,
          'All Files': ['*'],
        },
      });

      if (!uris || uris.length === 0) return;
      try {
        await context.globalState.update('huxonVideo.lastDir', path.dirname(uris[0].fsPath));
      } catch {}

      for (const uri of uris) {
        await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('huxonVideo.openWithPlayer', async (uri) => {
      if (uri && uri.fsPath) {
        await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE);
      } else {
        await vscode.commands.executeCommand('huxonVideo.openFile');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('huxonVideo.clearCache', async () => {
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
  statusBar.tooltip = 'Open local video file (Ctrl+Alt+V) — Huxon';
  statusBar.command = 'huxonVideo.openFile';
  context.subscriptions.push(statusBar);

  const syncStatusBar = () => {
    const show = vscode.workspace.getConfiguration('huxonVideo').get('showStatusBarButton', true);
    if (show) statusBar.show();
    else statusBar.hide();
  };
  syncStatusBar();

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('huxonVideo.showStatusBarButton')) {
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
