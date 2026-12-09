// إيموجيات الأدوات: كل أيقونة مرسومة بالكنفا وتنرفع كإيموجي للبوت (Application Emoji)
// وبكذا تشتغل بأي سيرفر بدون ما البوت يحتاج يكون فيه إيموجيات.
const fs = require('fs');
const path = require('path');
const { Path2D, Image } = require('@napi-rs/canvas');
const C = require('../utils/canvas');
const { ensure } = require('../utils/emojis');

const S = 128;

// ===== صور الأدوات المخصصة =====
// حط صورة باسم مفتاح الأداة داخل assets/tools (مثال: assets/tools/qr.png) وتحل محل الأيقونة المرسومة،
// بالبنر وبإيموجي القائمة. الأفضل PNG شفاف مربع (128×128 أو أكبر)، ويتصغّر تلقائياً.
const CUSTOM_DIR = path.join(__dirname, '..', '..', 'assets', 'tools');
function customFile(key) {
  try {
    const p = path.join(CUSTOM_DIR, `${key}.png`);
    return fs.existsSync(p) ? p : null;
  } catch { return null; }
}
const hasCustom = (key) => !!customFile(key);
// وسم يتغير لما تتغير الصورة، عشان ينرفع إيموجي جديد بدل القديم المحفوظ بنفس الاسم
function customTag(key) {
  const p = customFile(key);
  if (!p) return '';
  try {
    const st = fs.statSync(p);
    return `c${(st.size % 46656).toString(36)}${(Math.floor(st.mtimeMs / 1000) % 46656).toString(36)}`;
  } catch { return ''; }
}
function drawCustom(key) {
  const p = customFile(key);
  if (!p) return null;
  try {
    const img = new Image();
    img.src = fs.readFileSync(p);
    const c = C.createCanvas(S, S);
    const x = c.getContext('2d');
    const k = Math.min(S / img.width, S / img.height);
    const w = img.width * k, h = img.height * k;
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
    return c.toBuffer('image/png');
  } catch (e) {
    console.warn(`[tools] صورة مخصصة تالفة (${key}):`, e.message);
    return null;
  }
}

// قائمة مفاتيح الأدوات اللي إلها أيقونة (تُستخدم هنا وبـ panel.js)
const THEME = {
  ascii: 1, removebg: 1, obfuscate: 1, palette: 1,
  upload: 1, download: 1, json: 1, password: 1, qr: 1,
  reminder: 1, timestamp: 1, refresh: 1,
  // أيقونات خيارات السلكت مينيو داخل المودالات
  lower: 1, upper: 1, num: 1, sym: 1, js: 1, python: 1, node: 1,
  gen: 1, read: 1, strong: 1, simple: 1, custom: 1,
};
// أيقونات معلومات الصورة بعد الرفع: تنرسم داخل الصورة بالكنفا بس (draw)، وما تنرفع كإيموجيات
// الإصدار يتغيّر لو عدّلنا الألوان/التصميم، عشان ينشئ إيموجيات جديدة بدل القديمة المحفوظة بالاسم
const ICON_VERSION = 'v4';
// لوقوهات اللغات ملوّنة وتغيّرت، فنعطيها إصدار جديد بس (الباقي يبقى على القديم بدون إعادة رفع)
const KEY_VERSION = { js: 'v5', python: 'v6' };
// لون الخط (الأيقونات بدون خلفية، أبيض)
const ICON_COLOR = '#ffffff';

// رسم الرمز نفسه (أبيض فوق الخلفية المتدرجة)
const GLYPH = {
  // حرف A
  ascii(x) {
    x.beginPath(); x.moveTo(38, 94); x.lineTo(64, 32); x.lineTo(90, 94); x.stroke();
    x.beginPath(); x.moveTo(49, 74); x.lineTo(79, 74); x.stroke();
  },
  // مقص
  removebg(x) {
    x.beginPath(); x.moveTo(48, 80); x.lineTo(88, 32); x.stroke();
    x.beginPath(); x.moveTo(80, 80); x.lineTo(40, 32); x.stroke();
    x.beginPath(); x.arc(44, 92, 11, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.arc(84, 92, 11, 0, Math.PI * 2); x.stroke();
  },
  // درع مشطوب
  obfuscate(x) {
    x.beginPath();
    x.moveTo(64, 30); x.lineTo(92, 40); x.lineTo(92, 68);
    x.quadraticCurveTo(92, 90, 64, 102);
    x.quadraticCurveTo(36, 90, 36, 68);
    x.lineTo(36, 40); x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(30, 30); x.lineTo(98, 100); x.stroke();
  },
  // مربعات ألوان
  palette(x) {
    const cells = [[34, 34, 1], [72, 34, 0.75], [34, 72, 0.55], [72, 72, 0.35]];
    for (const [px, py, a] of cells) {
      C.rr(x, px, py, 24, 24, 7);
      x.fillStyle = `rgba(255,255,255,${a})`;
      x.fill();
    }
  },
  // سهم لفوق + صينية
  upload(x) {
    x.beginPath(); x.moveTo(64, 78); x.lineTo(64, 30); x.stroke();
    x.beginPath(); x.moveTo(42, 52); x.lineTo(64, 30); x.lineTo(86, 52); x.stroke();
    x.beginPath(); x.moveTo(34, 96); x.lineTo(94, 96); x.stroke();
  },
  // أقواس { }
  // سهم لتحت داخل إطار فيديو (تحميل فيديو)
  download(x) {
    C.rr(x, 28, 30, 72, 50, 12); x.stroke();
    x.beginPath(); x.moveTo(64, 44); x.lineTo(64, 70); x.stroke();
    x.beginPath(); x.moveTo(50, 58); x.lineTo(64, 72); x.lineTo(78, 58); x.stroke();
    x.beginPath(); x.moveTo(36, 100); x.lineTo(92, 100); x.stroke();
  },
  json(x) {
    const brace = (m) => {
      const X = (v) => (m ? 128 - v : v);
      x.beginPath();
      x.moveTo(X(54), 32);
      x.quadraticCurveTo(X(42), 32, X(42), 44);
      x.lineTo(X(42), 55);
      x.quadraticCurveTo(X(42), 64, X(32), 64);
      x.quadraticCurveTo(X(42), 64, X(42), 73);
      x.lineTo(X(42), 84);
      x.quadraticCurveTo(X(42), 96, X(54), 96);
      x.stroke();
    };
    brace(false); brace(true);
  },
  // مفتاح
  password(x) {
    x.beginPath(); x.arc(44, 64, 17, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(61, 64); x.lineTo(98, 64); x.stroke();
    x.beginPath(); x.moveTo(84, 64); x.lineTo(84, 80); x.stroke();
    x.beginPath(); x.moveTo(98, 64); x.lineTo(98, 78); x.stroke();
  },
  // QR
  qr(x) {
    x.lineWidth = 7;
    for (const [px, py] of [[30, 30], [72, 30], [30, 72]]) {
      x.strokeRect(px, py, 26, 26);
      x.fillRect(px + 8, py + 8, 10, 10);
    }
    x.fillRect(72, 72, 11, 11);
    x.fillRect(89, 72, 11, 11);
    x.fillRect(72, 89, 11, 11);
    x.fillRect(89, 89, 11, 11);
  },
  // جرس
  reminder(x) {
    x.beginPath();
    x.moveTo(40, 84);
    x.quadraticCurveTo(46, 76, 46, 58);
    x.quadraticCurveTo(46, 38, 64, 38);
    x.quadraticCurveTo(82, 38, 82, 58);
    x.quadraticCurveTo(82, 76, 88, 84);
    x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(64, 28); x.lineTo(64, 38); x.stroke();
    x.beginPath(); x.arc(64, 96, 7, 0, Math.PI); x.stroke();
  },
  // ساعة
  timestamp(x) {
    x.beginPath(); x.arc(64, 64, 36, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(64, 64); x.lineTo(64, 42); x.stroke();
    x.beginPath(); x.moveTo(64, 64); x.lineTo(82, 74); x.stroke();
  },
  // سهم دائري (تحديث)
  refresh(x) {
    const R = 30, a1 = 1.75 * Math.PI;
    x.beginPath(); x.arc(64, 64, R, 0.35 * Math.PI, a1); x.stroke();
    const px = 64 + R * Math.cos(a1), py = 64 + R * Math.sin(a1);
    const bx = Math.sin(a1), by = -Math.cos(a1); // عكس اتجاه الحركة
    const head = (ang) => {
      const c = Math.cos(ang), s = Math.sin(ang);
      return [px + 18 * (bx * c - by * s), py + 18 * (bx * s + by * c)];
    };
    x.beginPath();
    x.moveTo(...head(0.6)); x.lineTo(px, py); x.lineTo(...head(-0.6));
    x.stroke();
  },
  // حرف a صغير (خيار: حروف صغيرة)
  lower(x) {
    x.beginPath(); x.arc(58, 70, 22, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(90, 40); x.lineTo(90, 92); x.stroke();
  },
  // حرف A كبير (خيار: حروف كبيرة)
  upper(x) {
    x.beginPath(); x.moveTo(36, 96); x.lineTo(64, 32); x.lineTo(92, 96); x.stroke();
    x.beginPath(); x.moveTo(47, 76); x.lineTo(81, 76); x.stroke();
  },
  // أرقام
  num(x) {
    x.beginPath(); x.moveTo(44, 32); x.lineTo(44, 96); x.stroke();
    x.beginPath(); x.moveTo(84, 32); x.lineTo(84, 96); x.stroke();
    x.beginPath(); x.moveTo(30, 56); x.lineTo(98, 56); x.stroke();
    x.beginPath(); x.moveTo(30, 80); x.lineTo(98, 80); x.stroke();
  },
  // رموز
  sym(x) {
    x.beginPath(); x.arc(50, 50, 12, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.arc(78, 78, 12, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(40, 88); x.lineTo(88, 40); x.stroke();
  },
  // لوقو JavaScript: مربع أصفر وفيه JS بالأسود
  js(x) {
    C.rr(x, 6, 6, 116, 116, 14);
    x.fillStyle = '#F7DF1E';
    x.fill();
    x.fillStyle = '#000000';
    x.font = `bold 64px ${C.FONT}`;
    x.textAlign = 'right';
    x.textBaseline = 'alphabetic';
    try { x.direction = 'ltr'; } catch { /* ignore */ }
    x.fillText('JS', 112, 112);
  },
  // لوقو Python: أفعيتين (زرقا + صفرا)، الصفرا هي الزرقا مقلوبة 180°
  python(x) {
    // لوقو بايثون الرسمي (مسار SVG بمقاس 24): الزرقا فوق، والصفرا نفس الشكل مقلوب 180°
    const SNAKE = new Path2D('M14.25.18l.9.2.73.26.59.3.45.32.34.34.25.34.16.33.1.3.04.26.02.2-.01.13V8.5l-.05.63-.13.55-.21.46-.26.38-.3.31-.33.25-.35.19-.35.14-.33.1-.3.07-.26.04-.21.02H8.77l-.69.05-.59.14-.5.22-.41.27-.33.32-.27.35-.2.36-.15.37-.1.35-.07.32-.04.27-.02.21v3.06H3.17l-.21-.03-.28-.07-.32-.12-.35-.18-.36-.26-.36-.36-.35-.46-.32-.59-.28-.73-.21-.88-.14-1.05-.05-1.23.06-1.22.16-1.04.24-.87.32-.71.36-.57.4-.44.42-.33.42-.24.4-.16.36-.1.32-.05.24-.01h.16l.06.01h8.16v-.83H6.18l-.01-2.75-.02-.37.05-.34.11-.31.17-.28.25-.26.31-.23.38-.2.44-.18.51-.15.58-.12.64-.1.71-.06.77-.04.84-.02 1.27.05z');
    const k = (128 / 24) * 0.94;
    const off = (128 - 24 * k) / 2;
    const paint = (fill, flip) => {
      x.save();
      x.translate(off, off);
      x.scale(k, k);
      if (flip) { x.translate(24, 24); x.scale(-1, -1); } // قلب 180° حول المركز
      x.fillStyle = fill;
      x.fill(SNAKE);
      x.globalCompositeOperation = 'destination-out'; // العين (فتحة شفافة)
      x.beginPath(); x.arc(8.77, 2.99, 0.85, 0, Math.PI * 2); x.fill();
      x.restore();
    };
    paint('#3D7AB5', false);
    paint('#FFD43B', true);
  },
  // Node.js (سداسي أخضر)
  node(x) {
    const cx = 64, cy = 66, r = 50;
    x.beginPath();
    for (let k = 0; k < 6; k++) {
      const ang = Math.PI / 6 + k * Math.PI / 3;
      const px = cx + r * Math.cos(ang), py = cy + r * Math.sin(ang);
      if (k === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
    x.closePath();
    x.fillStyle = '#539E43';
    x.fill();
    x.fillStyle = '#ffffff';
    x.font = `bold 52px ${C.FONT}`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('JS', cx, cy + 2);
  },
  // ملف (الاسم)
  file_name(x) {
    x.lineWidth = 8;
    x.beginPath(); x.moveTo(40, 28); x.lineTo(70, 28); x.lineTo(90, 48); x.lineTo(90, 100); x.lineTo(40, 100); x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(70, 28); x.lineTo(70, 48); x.lineTo(90, 48); x.stroke();
    x.beginPath(); x.moveTo(52, 70); x.lineTo(78, 70); x.stroke();
    x.beginPath(); x.moveTo(52, 86); x.lineTo(78, 86); x.stroke();
  },
  // قطعة بزل (النوع)
  file_type(x) {
    x.lineWidth = 8;
    C.rr(x, 32, 44, 56, 56, 8); x.stroke();
    x.beginPath(); x.arc(60, 38, 10, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.arc(96, 72, 10, 0, Math.PI * 2); x.fill();
  },
  // مثلث قياس (الأبعاد)
  file_dims(x) {
    x.lineWidth = 8;
    x.beginPath(); x.moveTo(36, 96); x.lineTo(36, 34); x.lineTo(96, 96); x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(36, 56); x.lineTo(50, 56); x.stroke();
    x.beginPath(); x.moveTo(36, 76); x.lineTo(50, 76); x.stroke();
    x.beginPath(); x.moveTo(58, 96); x.lineTo(58, 84); x.stroke();
  },
  // فلوبي (الحجم)
  file_size(x) {
    x.lineWidth = 8;
    x.beginPath(); x.moveTo(34, 32); x.lineTo(86, 32); x.lineTo(96, 42); x.lineTo(96, 96); x.lineTo(34, 96); x.closePath(); x.stroke();
    x.strokeRect(46, 32, 30, 20);
    x.strokeRect(46, 68, 36, 28);
  },
  // سلسلة (الرابط)
  file_link(x) {
    x.lineWidth = 9;
    x.save();
    x.translate(64, 64);
    x.rotate(-Math.PI / 4);
    C.rr(x, -42, -13, 50, 26, 13); x.stroke();
    C.rr(x, -8, -13, 50, 26, 13); x.stroke();
    x.restore();
  },
  // شخص (رفعها مين)
  file_user(x) {
    x.lineWidth = 8;
    x.beginPath(); x.arc(64, 46, 20, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(30, 100); x.quadraticCurveTo(30, 70, 64, 70); x.quadraticCurveTo(98, 70, 98, 100); x.stroke();
  },
  // نسبة الأبعاد (مستطيلين)
  file_ratio(x) {
    x.lineWidth = 8;
    x.strokeRect(26, 40, 44, 44);
    x.strokeRect(80, 54, 24, 30);
  },
  // توليد QR (علامة +)
  gen(x) {
    x.beginPath(); x.moveTo(64, 34); x.lineTo(64, 94); x.stroke();
    x.beginPath(); x.moveTo(34, 64); x.lineTo(94, 64); x.stroke();
  },
  // قراءة QR (عدسة تكبير)
  read(x) {
    x.beginPath(); x.arc(56, 56, 24, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(74, 74); x.lineTo(96, 96); x.stroke();
  },
  // قفل قوي (صح داخل درع)
  strong(x) {
    x.beginPath();
    x.moveTo(64, 30); x.lineTo(92, 40); x.lineTo(92, 64);
    x.quadraticCurveTo(92, 86, 64, 100);
    x.quadraticCurveTo(36, 86, 36, 64);
    x.lineTo(36, 40); x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(52, 66); x.lineTo(60, 76); x.lineTo(78, 52); x.stroke();
  },
  // بسيط (نقطة)
  simple(x) {
    x.beginPath(); x.arc(64, 64, 14, 0, Math.PI * 2); x.fill();
  },
  // مخصص (شرائح إعدادات)
  custom(x) {
    x.beginPath(); x.moveTo(32, 44); x.lineTo(96, 44); x.stroke();
    x.beginPath(); x.arc(70, 44, 9, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.moveTo(32, 76); x.lineTo(96, 76); x.stroke();
    x.beginPath(); x.arc(52, 76, 9, 0, Math.PI * 2); x.fill();
  },
};

function draw(key) {
  const custom = drawCustom(key); // صورتك من assets/tools لو موجودة
  if (custom) return custom;
  const c = C.createCanvas(S, S); // خلفية شفافة (ما نرسم أي مربع/تدرج)
  const x = c.getContext('2d');
  x.strokeStyle = ICON_COLOR;
  x.fillStyle = ICON_COLOR;
  x.lineWidth = 10;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  GLYPH[key](x);
  return c.toBuffer('image/png');
}

let cached = null;

// يرجّع { ascii: {id,name,animated}, ... } وينشئ الإيموجيات الناقصة
function toolEmojis(client) {
  if (cached) return cached;
  cached = (async () => {
    const out = {};
    for (const key of Object.keys(THEME)) {
      const str = await ensure(client, `tool_${KEY_VERSION[key] || ICON_VERSION}${customTag(key)}_${key}`, [draw(key)]).catch(() => null);
      const m = str && str.match(/^<(a?):(\w+):(\d+)>$/);
      if (m) out[key] = { id: m[3], name: m[2], animated: !!m[1] };
    }
    // لو فيه إيموجي ما انرفع نعيد المحاولة بالمرة الجاية (اللي انرفع محفوظ)
    if (Object.keys(out).length < Object.keys(THEME).length) cached = null;
    return out;
  })();
  return cached;
}

// إيموجيات معلومات الصورة بعد الرفع (الاسم، النوع، الأبعاد...): تنرفع كإيموجيات للبوت وتنكتب قبل النص
const FILE_KEYS = ['file_name', 'file_type', 'file_dims', 'file_ratio', 'file_size', 'file_user', 'file_link'];
let fileCached = null;

// يرجّع { file_name: '<:name:id>', ... } وينشئ الناقص
function fileEmojis(client) {
  if (fileCached) return fileCached;
  fileCached = (async () => {
    const out = {};
    for (const key of FILE_KEYS) {
      const str = await ensure(client, `tool_${ICON_VERSION}${customTag(key)}_${key}`, [draw(key)]).catch(() => null);
      if (str) out[key] = str;
    }
    // لو فيه إيموجي ما انرفع نعيد المحاولة بالمرة الجاية (اللي انرفع محفوظ)
    if (Object.keys(out).length < FILE_KEYS.length) fileCached = null;
    return out;
  })();
  return fileCached;
}

module.exports = { toolEmojis, fileEmojis, THEME, draw, hasCustom };
