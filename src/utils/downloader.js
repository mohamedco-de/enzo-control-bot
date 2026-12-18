const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, execFileSync } = require('child_process');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

// محرك التحميل (yt-dlp): يُستخدم من أداة Download Video داخل بنل الأدوات.
// أول مرة يحمّل yt-dlp تلقائياً داخل مجلد bin (ما يحتاج بايثون).

const BIN_DIR = path.join(__dirname, '..', '..', 'bin');
// الهوست Alpine (musl)، فنحتاج نسخة musllinux (نسخة glibc العادية ما تشتغل وتعطي ENOENT)
const MUSL_NAME = process.arch === 'arm64' ? 'yt-dlp_musllinux_aarch64' : 'yt-dlp_musllinux';
const BIN = path.join(BIN_DIR, 'yt-dlp-musl');
const STAMP = path.join(BIN_DIR, '.updated-musl');
const COOKIES = path.join(__dirname, '..', '..', 'cookies.txt'); // اختياري (انستا/سناب أحياناً تحتاجه)
const BIN_URL = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${MUSL_NAME}`;
const TIMEOUT_MS = 120000;
// ffmpeg: اختياري، يستخدمه yt-dlp بس لدمج الصوت مع الفيديو (أعلى جودة).
// لو مو موجود ننزّل صيغة جاهزة بدل ما يفشل التحميل.
const FFMPEG = path.join(BIN_DIR, 'ffmpeg');
let ffmpegCache = null;
function hasFfmpeg() {
  if (ffmpegCache !== null) return ffmpegCache;
  if (fs.existsSync(FFMPEG)) return (ffmpegCache = true);
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore', timeout: 8000 }); ffmpegCache = true; } catch { ffmpegCache = false; }
  return ffmpegCache;
}

const busy = new Set();
let installing = null;

function run(args, timeout = TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(BIN, args, { timeout, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        err.stderr = stderr;
        return reject(err);
      }
      resolve(stdout);
    });
  });
}

async function ensureBinary() {
  if (!fs.existsSync(BIN)) {
    installing ||= (async () => {
      fs.mkdirSync(BIN_DIR, { recursive: true });
      const res = await fetch(BIN_URL, { redirect: 'follow' });
      if (!res.ok) throw new Error(`فشل تحميل yt-dlp (${res.status})`);
      const tmp = `${BIN}.part`;
      await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
      fs.chmodSync(tmp, 0o755);
      fs.renameSync(tmp, BIN);
      fs.writeFileSync(STAMP, String(Date.now()));
    })().finally(() => { installing = null; });
    await installing;
  }
}

// تحديث تلقائي مرة كل 3 أيام (المنصات تغيّر أشياء وتخرب التحميل)
async function maybeUpdate() {
  let last = 0;
  try { last = Number(fs.readFileSync(STAMP, 'utf8')) || 0; } catch { /* ignore */ }
  if (Date.now() - last < 3 * 24 * 3600 * 1000) return;
  fs.writeFileSync(STAMP, String(Date.now()));
  await run(['-U'], 60000).catch(() => {});
}

function maxMB(message) {
  if (process.env.DL_MAX_MB) return Number(process.env.DL_MAX_MB);
  const tier = message.guild?.premiumTier || 0;
  return tier >= 3 ? 100 : tier === 2 ? 50 : 10;
}

function parseUrl(text) {
  const m = (text || '').match(/https?:\/\/[^\s<>]+/i);
  if (!m) return null;
  let u;
  try { u = new URL(m[0]); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol)) return null;
  const h = u.hostname.toLowerCase();
  // نمنع الروابط الداخلية
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')
    || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$|\[?f[cd])/i.test(h)) return null;
  return u.toString();
}

function friendlyError(err) {
  if (err && err.userMessage) return err.userMessage;
  const s = `${err.stderr || ''} ${err.message || ''}`;
  if (/needs an API key|LOADER_API_KEY|api-key-required/i.test(s)) {
    return 'تحميل يوتيوب يحتاج مفتاح LOADER_API_KEY صالح من video-download-api.com. باقي المواقع تشتغل بدونه.';
  }
  if (/Unsupported URL/i.test(s)) return 'هذا الرابط مو مدعوم.';
  if (/No video formats found|no video could be found/i.test(s)) return 'هذا الرابط ما فيه فيديو (يمكن صورة أو منشور نصي).';
  if (/login|cookies|private|sign in|\bage[- ]restricted|age verification/i.test(s)) return 'هذا المحتوى خاص أو يحتاج تسجيل دخول، ما أقدر أحمله.';
  if (/larger than max-filesize|File is larger/i.test(s)) return 'الفيديو أكبر من الحد المسموح للرفع بهذا السيرفر.';
  if (/timed out|ETIMEDOUT/i.test(s) || err.killed) return 'أخذ وقت طويل وانلغى التحميل.';
  return 'ما قدرت أحمل هذا الرابط. تأكد إنه عام وجرّب مرة ثانية.';
}

async function downloadOnce(url, limitMB, dir, fmt) {
  const args = [
    '--no-playlist', '--no-warnings', '-q', '--restrict-filenames',
    '-f', fmt,
    '-o', path.join(dir, '%(id)s.%(ext)s'),
    '--print', 'after_move:filepath',
  ];
  // الدمج يحتاج ffmpeg. بدونه ما نطلب دمج أصلاً (الصيغ تحت تختار ملف جاهز).
  if (hasFfmpeg()) {
    args.push('--merge-output-format', 'mp4');
    if (fs.existsSync(FFMPEG)) args.push('--ffmpeg-location', FFMPEG);
  }
  if (fs.existsSync(COOKIES)) args.push('--cookies', COOKIES);
  args.push('--', url);
  const out = await run(args);
  const file = out.trim().split('\n').pop();
  if (!file || !fs.existsSync(file)) throw new Error('no file');
  return file;
}

async function download(url, limitMB, dir) {
  const merge = hasFfmpeg();
  const fmts = [720, 480, 360, 240, 144].map((h) => (merge ? 'bv*[height<=' + h + ']+ba[ext=m4a]/b[height<=' + h + ']' : 'b[height<=' + h + ']'));
  fmts.push(merge ? 'best' : 'b');
  let lastErr;
  for (const f of fmts) {
    try {
      const file = await downloadOnce(url, limitMB, dir, f);
      if (fs.statSync(file).size <= limitMB * 1024 * 1024) return file;
      fs.unlinkSync(file);
      lastErr = Object.assign(new Error('File is larger than max-filesize'), { stderr: 'File is larger than max-filesize' });
    } catch (e) { lastErr = e; if (/Unsupported URL|login|private/i.test(String(e.stderr))) throw e; }
  }
  throw lastErr;
}

// تحميل ذكي: يوتيوب يبدأ بـ loader.to (yt-dlp غالباً ينحظر من الهوست)، وباقي المواقع yt-dlp ولو فشل نجرب loader.to
const loader = require('./loader');
const YT_HOST = /(^|\.)(youtube\.com|youtu\.be)$/i;

async function viaYtdlp(url, limitMB, dir) {
  try {
    return await download(url, limitMB, dir);
  } catch (e) {
    if (/Unsupported URL|larger|login|private/i.test(`${e.stderr}`)) throw e;
    await run(['-U'], 60000).catch(() => {}); // نحدّث yt-dlp ونعيد المحاولة مرة وحدة
    return download(url, limitMB, dir);
  }
}

async function smartDownload(url, limitMB, dir) {
  let isYt = false;
  try { isYt = YT_HOST.test(new URL(url).hostname); } catch { /* ignore */ }
  if (isYt) {
    let loaderErr = null;
    try {
      return await loader.download(url, limitMB, dir);
    } catch (e) {
      loaderErr = e;
      console.warn('[download] loader failed, trying yt-dlp:', e.message);
      try {
        return await viaYtdlp(url, limitMB, dir);
      } catch (e2) {
        // يوتيوب صار يطلب مفتاح شخصي: نوضّح السبب بدل خطأ عام
        if (loaderErr && (loaderErr.code === 'LOADER_KEY' || /api key|api-key-required/i.test(loaderErr.message))) {
          const msg = 'تحميل يوتيوب يحتاج مفتاح LOADER_API_KEY صالح من video-download-api.com. باقي المواقع تشتغل بدونه.';
          throw Object.assign(new Error(msg), { userMessage: msg, code: 'LOADER_KEY' });
        }
        if (!process.env.LOADER_API_KEY) {
          const msg = 'تحميل يوتيوب يحتاج LOADER_API_KEY في الإعدادات — باقي المواقع تشتغل بدونه';
          throw Object.assign(new Error(msg), { userMessage: msg });
        }
        throw e2;
      }
    }
  }
  try {
    return await viaYtdlp(url, limitMB, dir);
  } catch (e) {
    if (/larger/i.test(`${e.stderr}`)) throw e;
    try {
      return await loader.download(url, limitMB, dir);
    } catch (e2) {
      console.warn('[download] loader fallback failed:', e2.message);
      throw e; // نرجّع خطأ yt-dlp لأنه أوضح للمستخدم
    }
  }
}

module.exports = { ensureBinary, maybeUpdate, download, smartDownload, parseUrl, maxMB, friendlyError, busy, run, hasFfmpeg, tmpdir: os.tmpdir };
