'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');

const CACHE_DIR = path.join(os.tmpdir(), 'reelpane-cache');
const MAX_CACHE_BYTES = 1500 * 1024 * 1024; // 1.5 GB auto-prune cap

// Every container ffmpeg can read that people actually keep video in. Anything the editor's
// Chromium cannot play natively is converted (audio remux or full H.264/MP3 transcode).
const VIDEO_EXTENSIONS = [
  'mp4', 'm4v', 'webm', 'mov', 'qt', 'mkv', 'mk3d', 'avi', 'divx', 'ogv', 'ogm', 'ogg', 'flv', 'f4v',
  'wmv', 'asf', 'wtv', 'dvr-ms', 'mpg', 'mpeg', 'mpe', 'm1v', 'm2v', 'mpv', 'vob', 'ts', 'mts', 'm2ts', 'm2t', 'tod', 'mod',
  '3gp', '3g2', 'rm', 'rmvb', 'mxf', 'dv', 'nut', 'nsv', 'amv', 'y4m', 'ivf', 'h264', '264', 'h265', '265', 'hevc', 'obu',
];
// Extensions other kinds of files also use (TypeScript .ts, tracker modules .mod, Ogg audio):
// ReelPane must not become their default editor; they open via "Open with ReelPane" / drag & drop.
const SHARED_EXTENSIONS = new Set(['ts', 'mod', 'ogg', 'tod']);
const MIME_MAP = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mov': 'video/mp4',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.flv': 'video/x-flv',
};

// Audio codecs reliably decoded with sound by open-source Electron/Chromium inside VS Code / Antigravity
const NATIVE_AUDIO_CODECS = new Set(['mp3', 'opus', 'vorbis', 'flac', 'pcm_s16le', 'pcm_s24le', 'pcm_f32le', 'pcm_u8']);
const NATIVE_VIDEO_CODECS = new Set(['h264', 'vp8', 'vp9', 'av1', 'theora']);
const NATIVE_CONTAINERS = new Set(['.mp4', '.m4v', '.webm', '.ogv']);
// Chromium decodes 8-bit 4:2:0 only; 10-bit, 4:2:2 and 4:4:4 streams (common from cameras and
// screen recorders) load but show a black picture or fail, so they are transcoded too.
const NATIVE_PIX_FMTS = new Set(['yuv420p', 'yuvj420p', 'nv12', '']);

function findBinary(binName, customPath) {
  if (customPath && fs.existsSync(customPath)) return customPath;
  const isWin = process.platform === 'win32';
  const exe = isWin && !binName.endsWith('.exe') ? `${binName}.exe` : binName;

  // 1. Search PATH
  const envPath = (process.env.PATH || '').split(path.delimiter);
  for (const dir of envPath) {
    if (!dir) continue;
    const cand = path.join(dir, exe);
    if (fs.existsSync(cand)) return cand;
  }

  // 2. Search common Windows WinGet / Scoop / Chocolatey / system locations
  if (isWin) {
    const localApp = process.env.LOCALAPPDATA || '';
    const wingetPkgs = path.join(localApp, 'Microsoft', 'WinGet', 'Packages');
    if (fs.existsSync(wingetPkgs)) {
      try {
        for (const pkg of fs.readdirSync(wingetPkgs)) {
          if (!/ffmpeg/i.test(pkg)) continue;
          const pkgDir = path.join(wingetPkgs, pkg);
          const stack = [pkgDir];
          while (stack.length) {
            const cur = stack.pop();
            let entries = [];
            try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
            for (const e of entries) {
              const full = path.join(cur, e.name);
              if (e.isFile() && e.name.toLowerCase() === exe.toLowerCase()) return full;
              if (e.isDirectory()) stack.push(full);
            }
          }
        }
      } catch { /* ignore */ }
    }
    const commonDirs = [
      'C:\\ffmpeg\\bin',
      'C:\\Program Files\\ffmpeg\\bin',
      path.join(os.homedir(), 'scoop', 'shims'),
      'C:\\ProgramData\\chocolatey\\bin',
    ];
    for (const d of commonDirs) {
      const cand = path.join(d, exe);
      if (fs.existsSync(cand)) return cand;
    }
  }
  return binName; // fallback to bare command name
}

function probeMedia(filePath, ffprobeBin) {
  return new Promise((resolve) => {
    const args = [
      '-v', 'error',
      '-show_entries', 'format=duration,size,bit_rate,format_name:stream=index,codec_type,codec_name,profile,pix_fmt,width,height,r_frame_rate,avg_frame_rate,sample_rate,channels,bit_rate',
      '-of', 'json',
      filePath,
    ];
    execFile(ffprobeBin, args, { timeout: 12000, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) {
        let size = 0;
        try { size = fs.statSync(filePath).size; } catch { /* ignore */ }
        return resolve({
          probed: false,
          width: 0, height: 0, fps: 30, duration: 0, size,
          videoCodec: '', audioCodec: '', sampleRate: 0, channels: 0, hasAudio: false,
        });
      }
      try {
        const data = JSON.parse(stdout);
        const streams = Array.isArray(data.streams) ? data.streams : [];
        const fmt = data.format || {};
        const v = streams.find((s) => s.codec_type === 'video');
        const a = streams.find((s) => s.codec_type === 'audio');
        let fps = 30;
        const rateStr = (v && (v.avg_frame_rate || v.r_frame_rate)) || '30/1';
        if (rateStr.includes('/')) {
          const [num, den] = rateStr.split('/').map(Number);
          if (num > 0 && den > 0) fps = Math.round((num / den) * 100) / 100;
        } else if (Number(rateStr) > 0) {
          fps = Number(rateStr);
        }
        resolve({
          probed: true,
          width: v ? Number(v.width || 0) : 0,
          height: v ? Number(v.height || 0) : 0,
          fps: fps > 1 && fps <= 240 ? fps : 30,
          duration: Number(fmt.duration || (v && v.duration) || 0),
          size: Number(fmt.size || 0),
          videoCodec: v ? String(v.codec_name || '').toLowerCase() : '',
          pixFmt: v ? String(v.pix_fmt || '').toLowerCase() : '',
          audioCodec: a ? String(a.codec_name || '').toLowerCase() : '',
          sampleRate: a ? Number(a.sample_rate || 0) : 0,
          channels: a ? Number(a.channels || 0) : 0,
          audioBitrate: a ? Number(a.bit_rate || 0) : 0,
          hasAudio: !!a,
        });
      } catch {
        resolve({ probed: false, width: 0, height: 0, fps: 30, duration: 0, size: 0, videoCodec: '', audioCodec: '', hasAudio: false });
      }
    });
  });
}

/**
 * Largest gap (seconds) between video keyframes in the first 90 s, including
 * the tail after the last keyframe. Reads packet flags only (no decoding).
 */
function probeKeyframeGap(filePath, ffprobeBin, duration) {
  return new Promise((resolve) => {
    const args = [
      '-v', 'error', '-select_streams', 'v:0', '-read_intervals', '%+90',
      '-show_entries', 'packet=pts_time,flags', '-of', 'csv=p=0', filePath,
    ];
    execFile(ffprobeBin, args, { timeout: 15000, windowsHide: true, maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => {
      if (err || !stdout) return resolve(0);
      const keys = [];
      let lastPts = 0;
      for (const line of stdout.split(/\r?\n/)) {
        const [ptsStr, flags] = line.split(',');
        const pts = Number(ptsStr);
        if (!Number.isFinite(pts)) continue;
        if (pts > lastPts) lastPts = pts;
        if (flags && flags.includes('K')) keys.push(pts);
      }
      if (!keys.length) return resolve(0);
      keys.sort((a, b) => a - b);
      const end = Math.min(duration > 0 ? duration : lastPts, Math.max(lastPts, keys[keys.length - 1]));
      let gap = 0;
      for (let i = 1; i < keys.length; i++) gap = Math.max(gap, keys[i] - keys[i - 1]);
      gap = Math.max(gap, end - keys[keys.length - 1]);
      resolve(gap);
    });
  });
}

function seekProxyPath(filePath, stat) {
  const hash = crypto.createHash('sha1').update(`${filePath}|${stat.size}|${stat.mtimeMs}|seek-v1`).digest('hex').slice(0, 16);
  return path.join(CACHE_DIR, `${hash}.seek.mp4`);
}

function pruneCacheIfNeeded() {
  try {
    if (!fs.existsSync(CACHE_DIR)) return;
    const files = fs.readdirSync(CACHE_DIR)
      .map((name) => {
        const fp = path.join(CACHE_DIR, name);
        const st = fs.statSync(fp);
        return { fp, size: st.size, mtime: st.mtimeMs };
      })
      .sort((a, b) => a.mtime - b.mtime);
    let total = files.reduce((acc, f) => acc + f.size, 0);
    while (total > MAX_CACHE_BYTES && files.length > 1) {
      const oldest = files.shift();
      try { fs.unlinkSync(oldest.fp); total -= oldest.size; } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

function clearCacheDir() {
  try {
    if (!fs.existsSync(CACHE_DIR)) return 0;
    const files = fs.readdirSync(CACHE_DIR);
    let count = 0;
    for (const f of files) {
      try { fs.unlinkSync(path.join(CACHE_DIR, f)); count++; } catch { /* ignore */ }
    }
    return count;
  } catch {
    return 0;
  }
}

class LocalMediaServer {
  constructor() {
    this.token = crypto.randomBytes(20).toString('hex');
    this.port = 0;
    this.server = null;
    this.registry = new Map(); // id -> { playPath, origPath, mime }
    this.activeJobs = new Map(); // cacheKey -> Promise<string>
  }

  async start() {
    if (this.server && this.port) return this.port;
    this.server = http.createServer((req, res) => this._handleRequest(req, res));
    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => {
        const addr = this.server.address();
        this.port = addr.port;
        resolve();
      });
    });
    return this.port;
  }

  dispose() {
    if (this.server) {
      try { this.server.close(); } catch { /* ignore */ }
      this.server = null;
      this.port = 0;
    }
    this.registry.clear();
  }

  _handleRequest(req, res) {
    try {
      const urlObj = new URL(req.url, `http://127.0.0.1:${this.port}`);
      const tok = urlObj.searchParams.get('token');
      const id = urlObj.searchParams.get('id');
      if (tok !== this.token || !id || !this.registry.has(id)) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('Forbidden');
        return;
      }
      const entry = this.registry.get(id);
      if (!fs.existsSync(entry.playPath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('File not found');
        return;
      }

      const stat = fs.statSync(entry.playPath);
      const total = stat.size;
      const etag = `"${total.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
      const mime = entry.mime || 'video/mp4';
      const commonHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Range',
        'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length, ETag',
        'Accept-Ranges': 'bytes',
        // 'no-store' stopped Chromium's media cache from keeping already
        // fetched ranges, so seeking back re-read the file. Revalidation via
        // ETag keeps it correct if the file behind the URL changes.
        'Cache-Control': 'private, no-cache',
        'ETag': etag,
        'Last-Modified': new Date(stat.mtimeMs).toUTCString(),
        'Content-Type': mime,
      };

      if (req.method === 'OPTIONS') {
        res.writeHead(204, commonHeaders);
        res.end();
        return;
      }

      if (req.method === 'HEAD') {
        res.writeHead(200, { ...commonHeaders, 'Content-Length': total });
        res.end();
        return;
      }

      const range = req.headers.range;
      if (range) {
        const match = /bytes=(\d*)-(\d*)/.exec(range);
        if (!match) {
          res.writeHead(416, { ...commonHeaders, 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }
        let start = match[1] ? parseInt(match[1], 10) : 0;
        let end = match[2] ? parseInt(match[2], 10) : total - 1;
        if (Number.isNaN(start) || start < 0) start = 0;
        if (Number.isNaN(end) || end >= total) end = total - 1;
        if (start > end || start >= total) {
          res.writeHead(416, { ...commonHeaders, 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }
        const chunkSize = end - start + 1;
        res.writeHead(206, {
          ...commonHeaders,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': chunkSize,
        });
        const stream = fs.createReadStream(entry.playPath, { start, end });
        req.on('close', () => { try { stream.destroy(); } catch { /* ignore */ } });
        stream.on('error', () => { try { res.end(); } catch { /* ignore */ } });
        stream.pipe(res);
      } else {
        res.writeHead(200, { ...commonHeaders, 'Content-Length': total });
        const stream = fs.createReadStream(entry.playPath);
        req.on('close', () => { try { stream.destroy(); } catch { /* ignore */ } });
        stream.on('error', () => { try { res.end(); } catch { /* ignore */ } });
        stream.pipe(res);
      }
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(String(e));
    }
  }

  _bins(opts = {}) {
    const customFfmpeg = (opts.ffmpegPath || '').trim();
    return {
      ffmpegBin: findBinary('ffmpeg', customFfmpeg),
      ffprobeBin: findBinary('ffprobe', customFfmpeg ? path.join(path.dirname(customFfmpeg), path.basename(customFfmpeg).replace(/ffmpeg/i, 'ffprobe')) : ''),
    };
  }

  /**
   * Build a JPEG contact sheet of evenly spaced thumbnails for instant timeline
   * hover previews. Only keyframes are decoded (-skip_frame nokey), so even long
   * or 4K files finish in a few seconds. Cached next to the remux cache.
   */
  async prepareThumbnails(filePath, info, opts = {}) {
    await this.start();
    const duration = Number(info && info.duration) || 0;
    const vw = Number(info && info.width) || 0;
    const vh = Number(info && info.height) || 0;
    if (!(duration > 0) || !vw || !vh) return null;

    const { ffmpegBin } = this._bins(opts);
    const stat = fs.statSync(filePath);
    const MAX_THUMBS = 120;
    const cols = 10;
    const interval = Math.max(1, duration / MAX_THUMBS);
    const count = Math.max(1, Math.min(MAX_THUMBS, Math.ceil(duration / interval)));
    const rows = Math.ceil(count / cols);
    let tw = 160, th = Math.round((160 * vh / vw) / 2) * 2;
    if (th > 120) { th = 120; tw = Math.round((120 * vw / vh) / 2) * 2; }

    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const hash = crypto.createHash('sha1').update(`${filePath}|${stat.size}|${stat.mtimeMs}|thumbs-v1|${tw}x${th}`).digest('hex').slice(0, 16);
    const sprite = path.join(CACHE_DIR, `${hash}.thumbs.jpg`);

    if (!(fs.existsSync(sprite) && fs.statSync(sprite).size > 512)) {
      const jobKey = `thumbs:${hash}`;
      if (!this.activeJobs.has(jobKey)) {
        const tmpOut = `${sprite}.tmp.jpg`;
        const args = [
          '-y', '-v', 'error',
          '-skip_frame', 'nokey',
          '-i', filePath,
          '-an', '-sn', '-dn',
          '-vf', `fps=1/${interval.toFixed(4)},scale=${tw}:${th}:flags=fast_bilinear,tile=${cols}x${rows}`,
          '-frames:v', '1', '-q:v', '5',
          tmpOut,
        ];
        const job = new Promise((resolve, reject) => {
          const child = spawn(ffmpegBin, args, { windowsHide: true });
          let errText = '';
          child.stderr.on('data', (d) => { errText += d.toString(); });
          child.on('error', reject);
          child.on('close', (code) => {
            if (code === 0 && fs.existsSync(tmpOut)) {
              try { fs.renameSync(tmpOut, sprite); resolve(sprite); } catch (e) { reject(e); }
            } else {
              try { if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut); } catch { /* ignore */ }
              reject(new Error(`ffmpeg thumbnails exited ${code}: ${errText.slice(0, 200)}`));
            }
          });
        }).finally(() => this.activeJobs.delete(jobKey));
        this.activeJobs.set(jobKey, job);
      }
      await this.activeJobs.get(jobKey);
    }

    const id = `t${hash}`;
    this.registry.set(id, { playPath: sprite, origPath: filePath, mime: 'image/jpeg' });
    return {
      src: `http://127.0.0.1:${this.port}/thumbs?id=${id}&token=${this.token}`,
      cols, rows, count, interval, tw, th,
    };
  }

  /**
   * Files with sparse keyframes (common for renders and screen recordings:
   * x264 defaults to one every 250 frames) make every seek decode seconds of
   * video. Build a copy with a keyframe every second in the background.
   * Resolves to null when not needed; calls onStart before encoding begins.
   */
  async prepareSeekProxy(filePath, info, opts = {}, onStart = null) {
    if (opts.optimizeSeeking === false) return null;
    if (!info || !info.probed || !info.videoCodec || !(info.duration > 0)) return null;
    if (info.duration > 30 * 60) return null; // keep background work bounded
    await this.start();
    const { ffmpegBin, ffprobeBin } = this._bins(opts);
    const stat = fs.statSync(filePath);
    const out = seekProxyPath(filePath, stat);

    if (!(fs.existsSync(out) && fs.statSync(out).size > 1024)) {
      const gap = await probeKeyframeGap(filePath, ffprobeBin, info.duration);
      if (!(gap > 2.5)) return null;
      const jobKey = `seek:${out}`;
      if (!this.activeJobs.has(jobKey)) {
        if (onStart) onStart(gap);
        fs.mkdirSync(CACHE_DIR, { recursive: true });
        const gop = String(Math.max(12, Math.round(info.fps || 30)));
        const tmpOut = `${out}.tmp.mp4`;
        const args = [
          '-y', '-v', 'error', '-i', filePath,
          '-map', '0:v:0', '-map', '0:a:0?',
          '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
          '-g', gop, '-keyint_min', gop, '-sc_threshold', '0',
          '-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '48000', '-ac', '2',
          '-movflags', '+faststart',
          tmpOut,
        ];
        const job = new Promise((resolve, reject) => {
          const child = spawn(ffmpegBin, args, { windowsHide: true });
          let errText = '';
          child.stderr.on('data', (d) => { errText += d.toString(); });
          child.on('error', reject);
          child.on('close', (code) => {
            if (code === 0 && fs.existsSync(tmpOut)) {
              try { fs.renameSync(tmpOut, out); pruneCacheIfNeeded(); resolve(out); } catch (e) { reject(e); }
            } else {
              try { if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut); } catch { /* ignore */ }
              reject(new Error(`ffmpeg seek proxy exited ${code}: ${errText.slice(0, 200)}`));
            }
          });
        }).finally(() => this.activeJobs.delete(jobKey));
        this.activeJobs.set(jobKey, job);
      }
      await this.activeJobs.get(jobKey);
    }

    const id = crypto.createHash('sha1').update(`${filePath}|${stat.mtimeMs}|seek`).digest('hex').slice(0, 16);
    this.registry.set(id, { playPath: out, origPath: filePath, mime: 'video/mp4' });
    return { streamUrl: `http://127.0.0.1:${this.port}/video?id=${id}&token=${this.token}&v=seek-${Math.floor(stat.mtimeMs)}` };
  }

  async prepareMedia(filePath, opts = {}, onStatus = null) {
    await this.start();
    const { ffmpegBin, ffprobeBin } = this._bins(opts);

    const stat = fs.statSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const info = await probeMedia(filePath, ffprobeBin);
    info.size = stat.size;
    info.mtimeMs = stat.mtimeMs;

    let playPath = filePath;
    let playMime = MIME_MAP[ext] || 'video/mp4';
    let transcodedMode = 'native'; // 'native' | 'audio-remux' | 'full-transcode'

    const audioOk = !info.hasAudio || NATIVE_AUDIO_CODECS.has(info.audioCodec);
    const videoOk = !info.videoCodec || (NATIVE_VIDEO_CODECS.has(info.videoCodec) && NATIVE_PIX_FMTS.has(info.pixFmt || ''));
    const containerOk = NATIVE_CONTAINERS.has(ext);
    // forceTranscode: the webview could not play the file it was given (an unusual profile,
    // a broken index...), so make a clean H.264/MP3 copy whatever the probe said.
    const force = opts.forceTranscode === true;
    const needConvert = force || (opts.autoTranscodeAudio !== false && info.probed && (!audioOk || !videoOk || !containerOk));
    const cachedSeek = seekProxyPath(filePath, stat);

    if (opts.optimizeSeeking !== false && fs.existsSync(cachedSeek) && fs.statSync(cachedSeek).size > 1024) {
      playPath = cachedSeek;
      playMime = 'video/mp4';
      transcodedMode = 'seek-proxy';
    } else if (needConvert) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      const mode = !force && (videoOk && (!info.videoCodec || info.videoCodec === 'h264')) ? 'audio-remux' : 'full-transcode';
      // v2 for full transcodes: denser keyframes (faster seeking) than v1 outputs.
      const cacheVer = mode === 'full-transcode' ? 'v2' : 'v1';
      const hash = crypto.createHash('sha1').update(`${filePath}|${stat.size}|${stat.mtimeMs}|${cacheVer}`).digest('hex').slice(0, 16);
      const cachedMp4 = path.join(CACHE_DIR, `${hash}.mp4`);
      // Keyframe every ~1s so a seek never has to decode more than ~1s of frames
      // (x264 default is 250 frames, i.e. up to 8-10s of decoding per seek).
      const gop = String(Math.max(12, Math.round(info.fps || 30)));

      if (fs.existsSync(cachedMp4) && fs.statSync(cachedMp4).size > 1024) {
        playPath = cachedMp4;
        playMime = 'video/mp4';
        transcodedMode = mode;
      } else {
        if (onStatus) {
          onStatus(mode === 'audio-remux'
            ? `Remuxing audio (${(info.audioCodec || 'AAC').toUpperCase()} → MP3, lossless video copy)...`
            : `Converting to compatible stream (${(info.videoCodec || 'video').toUpperCase()} → H.264 + MP3)...`);
        }
        if (!this.activeJobs.has(hash)) {
          const tmpOut = `${cachedMp4}.tmp.mp4`;
          const ffArgs = mode === 'audio-remux'
            ? [
                '-y', '-v', 'error', '-i', filePath,
                '-map', '0:v:0', '-map', '0:a:0?',
                '-c:v', 'copy',
                '-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '48000', '-ac', '2',
                '-movflags', '+faststart',
                tmpOut,
              ]
            : [
                '-y', '-v', 'error', '-fflags', '+genpts', '-i', filePath,
                '-map', '0:v:0', '-map', '0:a:0?',
                '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
                '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
                '-g', gop, '-keyint_min', gop, '-sc_threshold', '0',
                '-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '48000', '-ac', '2',
                '-movflags', '+faststart',
                tmpOut,
              ];
          const job = new Promise((resolve, reject) => {
            const child = spawn(ffmpegBin, ffArgs, { windowsHide: true });
            let errText = '';
            child.stderr.on('data', (d) => { errText += d.toString(); });
            child.on('error', reject);
            child.on('close', (code) => {
              if (code === 0 && fs.existsSync(tmpOut)) {
                try {
                  fs.renameSync(tmpOut, cachedMp4);
                  pruneCacheIfNeeded();
                  resolve(cachedMp4);
                } catch (e) { reject(e); }
              } else {
                try { if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut); } catch { /* ignore */ }
                reject(new Error(`ffmpeg exited ${code}: ${errText.slice(0, 300)}`));
              }
            });
          }).finally(() => {
            this.activeJobs.delete(hash);
          });
          this.activeJobs.set(hash, job);
        }
        try {
          playPath = await this.activeJobs.get(hash);
          playMime = 'video/mp4';
          transcodedMode = mode;
        } catch (err) {
          // Fallback cleanly to original file if ffmpeg failed
          playPath = filePath;
          playMime = MIME_MAP[ext] || 'video/mp4';
          transcodedMode = 'fallback-error';
          info.convertError = String(err.message || err);
        }
      }
    }

    // The play mode is part of the id and URL: a converted copy must never share a URL (and so a
    // media-cache entry) with the original file the player just failed on.
    const id = crypto.createHash('sha1').update(`${filePath}|${stat.mtimeMs}|${transcodedMode}`).digest('hex').slice(0, 16);
    this.registry.set(id, { playPath, origPath: filePath, mime: playMime });
    const streamUrl = `http://127.0.0.1:${this.port}/video?id=${id}&token=${this.token}&v=${Math.floor(stat.mtimeMs)}-${stat.size}-${transcodedMode}`;
    return { streamUrl, info, transcodedMode, port: this.port };
  }
}

module.exports = { LocalMediaServer, clearCacheDir, findBinary, VIDEO_EXTENSIONS, SHARED_EXTENSIONS };
