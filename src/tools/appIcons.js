// أيقونات التطبيقات (تيك توك، يوتيوب...) للسلكت منيو داخل مودال Download Video.
// مرسومة بالكنفا وتنرفع كإيموجيات للبوت (Application Emoji) مرة وحدة.
const { loadImage } = require('@napi-rs/canvas');
const C = require('../utils/canvas');
const { ensure } = require('../utils/emojis');

const S = 128;
const VERSION = 'v2';

const sq = (x, fill, r = 30) => { C.rr(x, 4, 4, S - 8, S - 8, r); x.fillStyle = fill; x.fill(); };
const circle = (x, cx, cy, r, fill) => { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fillStyle = fill; x.fill(); };

const note = (x, dx, dy, color) => {
  x.save();
  x.translate(dx, dy);
  x.strokeStyle = color;
  x.fillStyle = color;
  x.lineWidth = 11;
  x.lineCap = 'round';
  x.beginPath(); x.moveTo(70, 30); x.lineTo(70, 86); x.stroke();
  x.beginPath(); x.moveTo(70, 30); x.quadraticCurveTo(74, 50, 94, 50); x.stroke();
  x.beginPath(); x.arc(56, 90, 14, 0, Math.PI * 2); x.fill();
  x.restore();
};

// رسم احتياطي بسيط (حرف داخل مربع) للتطبيقات اللي ما نرسمها يدوياً؛ الأساس هو اللوقو الأصلي من BRANDS
const letter = (bg, fg, ch) => (x) => {
  sq(x, bg);
  x.fillStyle = fg;
  x.font = `bold 92px ${C.FONT}`;
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  try { x.direction = 'ltr'; } catch { /* ignore */ }
  x.fillText(ch, 64, 96);
};

const GLYPH = {
  pinterest: letter('#e60023', '#ffffff', 'P'),
  threads: letter('#000000', '#ffffff', '@'),
  vimeo: letter('#1ab7ea', '#ffffff', 'v'),
  dailymotion: letter('#0066dc', '#ffffff', 'd'),
  soundcloud: letter('#ff5500', '#ffffff', 'S'),
  tiktok(x) {
    sq(x, '#000000');
    note(x, 3, 3, '#fe2c55');
    note(x, -3, -3, '#25f4ee');
    note(x, 0, 0, '#ffffff');
  },
  youtube(x) {
    C.rr(x, 4, 24, 120, 80, 24);
    x.fillStyle = '#ff0000';
    x.fill();
    x.fillStyle = '#ffffff';
    x.beginPath(); x.moveTo(52, 46); x.lineTo(52, 82); x.lineTo(84, 64); x.closePath(); x.fill();
  },
  instagram(x) {
    const g = x.createLinearGradient(0, S, S, 0);
    g.addColorStop(0, '#feda75');
    g.addColorStop(0.35, '#fa7e1e');
    g.addColorStop(0.65, '#d62976');
    g.addColorStop(1, '#4f5bd5');
    sq(x, g);
    x.strokeStyle = '#ffffff';
    x.lineWidth = 9;
    C.rr(x, 28, 28, 72, 72, 22); x.stroke();
    x.beginPath(); x.arc(64, 64, 17, 0, Math.PI * 2); x.stroke();
    circle(x, 85, 43, 5, '#ffffff');
  },
  snapchat(x) {
    sq(x, '#fffc00');
    x.beginPath();
    x.arc(64, 58, 24, Math.PI, 0);
    x.lineTo(88, 84); x.lineTo(100, 90); x.lineTo(76, 98); x.lineTo(64, 92);
    x.lineTo(52, 98); x.lineTo(28, 90); x.lineTo(40, 84);
    x.closePath();
    x.fillStyle = '#ffffff';
    x.fill();
    x.strokeStyle = '#000000';
    x.lineWidth = 5;
    x.lineJoin = 'round';
    x.stroke();
    circle(x, 55, 58, 3.5, '#000000');
    circle(x, 73, 58, 3.5, '#000000');
  },
  twitter(x) {
    sq(x, '#000000');
    x.strokeStyle = '#ffffff';
    x.lineCap = 'round';
    x.lineWidth = 11;
    x.beginPath(); x.moveTo(36, 34); x.lineTo(92, 94); x.stroke();
    x.lineWidth = 8;
    x.beginPath(); x.moveTo(92, 34); x.lineTo(36, 94); x.stroke();
  },
  facebook(x) {
    sq(x, '#1877f2');
    x.fillStyle = '#ffffff';
    x.font = `bold 100px ${C.FONT}`;
    x.textAlign = 'center';
    x.textBaseline = 'alphabetic';
    try { x.direction = 'ltr'; } catch { /* ignore */ }
    x.fillText('f', 72, 112);
  },
  reddit(x) {
    circle(x, 64, 64, 60, '#ff4500');
    x.strokeStyle = '#ffffff';
    x.lineWidth = 5;
    x.lineCap = 'round';
    x.beginPath(); x.moveTo(64, 52); x.lineTo(72, 32); x.lineTo(86, 36); x.stroke();
    circle(x, 90, 38, 7, '#ffffff');
    circle(x, 32, 62, 8, '#ffffff');
    circle(x, 96, 62, 8, '#ffffff');
    x.beginPath(); x.ellipse(64, 76, 32, 22, 0, 0, Math.PI * 2); x.fillStyle = '#ffffff'; x.fill();
    circle(x, 52, 72, 6, '#ff4500');
    circle(x, 76, 72, 6, '#ff4500');
    x.strokeStyle = '#ff4500';
    x.lineWidth = 4;
    x.beginPath(); x.arc(64, 78, 14, 0.2 * Math.PI, 0.8 * Math.PI); x.stroke();
  },
  twitch(x) {
    sq(x, '#9146ff');
    x.fillStyle = '#ffffff';
    x.beginPath();
    x.moveTo(32, 28); x.lineTo(98, 28); x.lineTo(98, 78); x.lineTo(80, 96);
    x.lineTo(64, 96); x.lineTo(50, 108); x.lineTo(50, 96); x.lineTo(32, 96);
    x.closePath(); x.fill();
    x.fillStyle = '#9146ff';
    x.fillRect(60, 44, 8, 24);
    x.fillRect(80, 44, 8, 24);
  },
  other(x) {
    circle(x, 64, 64, 60, '#5865f2');
    x.strokeStyle = '#ffffff';
    x.lineWidth = 7;
    x.lineCap = 'round';
    x.beginPath(); x.arc(64, 64, 34, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.ellipse(64, 64, 14, 34, 0, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(30, 64); x.lineTo(98, 64); x.stroke();
  },
};

// رسم احتياطي (لو ما قدرنا نجيب اللوقو الأصلي)
function draw(key) {
  const c = C.createCanvas(S, S);
  GLYPH[key](c.getContext('2d'));
  return c.toBuffer('image/png');
}

// اللوقوهات الأصلية من simple-icons (SVG): لوقو أبيض/أسود داخل مربع بلون التطبيق
const BRANDS = {
  tiktok: { slug: 'tiktok', bg: '#000000', fg: '#ffffff' },
  youtube: { slug: 'youtube', bg: '#ff0000', fg: '#ffffff' },
  instagram: { slug: 'instagram', bg: 'insta', fg: '#ffffff' },
  snapchat: { slug: 'snapchat', bg: '#fffc00', fg: '#000000' },
  twitter: { slug: 'x', bg: '#000000', fg: '#ffffff' },
  facebook: { slug: 'facebook', bg: '#1877f2', fg: '#ffffff' },
  reddit: { slug: 'reddit', bg: '#ff4500', fg: '#ffffff' },
  twitch: { slug: 'twitch', bg: '#9146ff', fg: '#ffffff' },
  pinterest: { slug: 'pinterest', bg: '#e60023', fg: '#ffffff' },
  threads: { slug: 'threads', bg: '#000000', fg: '#ffffff' },
  vimeo: { slug: 'vimeo', bg: '#1ab7ea', fg: '#ffffff' },
  dailymotion: { slug: 'dailymotion', bg: '#0066dc', fg: '#ffffff' },
  soundcloud: { slug: 'soundcloud', bg: '#ff5500', fg: '#ffffff' },
};

async function fetchText(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) return null;
    const s = await r.text();
    return s.includes('<svg') ? s : null;
  } catch { return null; } finally { clearTimeout(t); }
}

async function drawBrand(key) {
  const b = BRANDS[key];
  if (!b) return null;
  const raw = await fetchText(`https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/${b.slug}.svg`)
    || await fetchText(`https://cdn.simpleicons.org/${b.slug}/${b.fg.slice(1)}`);
  if (!raw) return null;
  try {
    const svg = raw.replace(/<svg /, `<svg width="256" height="256" fill="${b.fg}" `);
    const img = await loadImage(Buffer.from(svg));
    const c = C.createCanvas(S, S);
    const x = c.getContext('2d');
    if (b.bg === 'insta') {
      const g = x.createLinearGradient(0, S, S, 0);
      g.addColorStop(0, '#feda75');
      g.addColorStop(0.35, '#fa7e1e');
      g.addColorStop(0.65, '#d62976');
      g.addColorStop(1, '#4f5bd5');
      sq(x, g, 30);
    } else sq(x, b.bg, 30);
    const size = 76;
    x.drawImage(img, (S - size) / 2, (S - size) / 2, size, size);
    return c.toBuffer('image/png');
  } catch { return null; }
}

let cached = null;

// يرجّع { tiktok: {id,name,animated}, ... } وينشئ الإيموجيات الناقصة
function appEmojis(client) {
  if (cached) return cached;
  cached = (async () => {
    const out = {};
    for (const key of Object.keys(GLYPH)) {
      // اللوقو الأصلي أول، ولو فشل (ما فيه نت/اللوقو غير موجود) نستخدم الرسم الاحتياطي باسم ثاني (يتجدد بالتشغيل الجاي)
      const brand = await drawBrand(key).catch(() => null);
      const str = brand
        ? await ensure(client, `app_${VERSION}_${key}`, [brand]).catch(() => null)
        : await ensure(client, `app_${VERSION}f_${key}`, [draw(key)]).catch(() => null);
      const m = str && str.match(/^<(a?):(\w+):(\d+)>$/);
      if (m) out[key] = { id: m[3], name: m[2], animated: !!m[1] };
    }
    if (Object.keys(out).length < Object.keys(GLYPH).length) cached = null; // نعيد المحاولة بالمرة الجاية
    return out;
  })();
  return cached;
}

// إيموجي متحرك (GIF) لحالة التحميل: سهم ينزل داخل مربع متدرج (نفس ألوان أيقونة التحميل)
function loadingGif() {
  const { GIFEncoder, quantize, applyPalette } = require('gifenc');
  const N = 14;
  const gif = GIFEncoder();
  for (let f = 0; f < N; f++) {
    const c = C.createCanvas(S, S);
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#7c5cff');
    g.addColorStop(1, '#22e5ff');
    C.rr(x, 4, 4, S - 8, S - 8, 34);
    x.fillStyle = g;
    x.fill();
    x.strokeStyle = '#ffffff';
    x.lineWidth = 11;
    x.lineCap = 'round';
    x.lineJoin = 'round';
    x.beginPath(); x.moveTo(34, 100); x.lineTo(94, 100); x.stroke(); // الصينية
    const p = f / N;
    const dy = p * 26 - 6; // السهم ينزل ويتلاشى بالنص
    x.globalAlpha = Math.min(1, Math.sin(Math.PI * p) * 1.6 + 0.15);
    x.beginPath();
    x.moveTo(64, 24 + dy); x.lineTo(64, 66 + dy);
    x.moveTo(42, 46 + dy); x.lineTo(64, 68 + dy); x.lineTo(86, 46 + dy);
    x.stroke();
    x.globalAlpha = 1;
    const { data } = x.getImageData(0, 0, S, S);
    const palette = quantize(data, 256, { format: 'rgba4444', oneBitAlpha: true });
    const index = applyPalette(data, palette, 'rgba4444');
    const t = palette.findIndex((p4) => p4[3] === 0);
    gif.writeFrame(index, S, S, { palette, delay: 70, transparent: t >= 0, transparentIndex: Math.max(t, 0), dispose: 2 });
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

// يرجّع نص الإيموجي المتحرك <a:name:id> (أو null لو ما انرفع)
let loadingCached = null;
async function loadingEmoji(client) {
  if (loadingCached) return loadingCached;
  let str = null;
  try { str = await ensure(client, 'dl_loading_v1', [loadingGif()]); } catch (e) { console.warn('[download] loading gif:', e.message); }
  if (str && /^<a?:\w+:\d+>$/.test(str)) loadingCached = str; // نخزنه عشان ما نرسم الـ GIF كل مرة
  return loadingCached;
}

module.exports = { appEmojis, loadingEmoji };
