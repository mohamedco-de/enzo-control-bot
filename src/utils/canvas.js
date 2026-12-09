const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', '..', 'assets');
// الخطوط الاحتياطية (Noto...) تشتغل تلقائياً لو حطيت ملفاتها في assets/fonts؛ اللي مو موجود يتجاهله
const FONT = 'Alexandria, DejaVuSans, NotoSansSymbols2, NotoSansSymbols, NotoSansMath, NotoSansCJKsc, NotoSansJP, NotoSansKR, sans-serif';

function registerFonts() {
  const dir = path.join(ASSETS, 'fonts');
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    if (!/\.(ttf|otf)$/i.test(f)) continue;
    const family = f.replace(/\.(ttf|otf)$/i, '').split(/[-_]/)[0];
    GlobalFonts.registerFromPath(path.join(dir, f), family);
  }
}

const assetCache = new Map();
// خريطة الصور الثابتة على الاستضافة (img.svif.cloud): الاسم النسبي -> الرابط
// الملفات المحلية تُفضل لو موجودة، وإلا تتحمل من الرابط
let REMOTE = {};
try { REMOTE = require('./assets.remote.json'); } catch { REMOTE = {}; }

function assetUrl(rel) { return REMOTE[rel] || null; }

// مسار محلي لو الملف موجود، وإلا الرابط المستضاف (للأدوات اللي تحتاج رابط أو ملف)
function assetSource(rel) {
  const local = path.join(ASSETS, rel);
  try { if (fs.existsSync(local)) return local; } catch { /* ignore */ }
  return REMOTE[rel] || local;
}

async function loadAsset(rel) {
  if (assetCache.has(rel)) return assetCache.get(rel);
  let img = null;
  const local = path.join(ASSETS, rel);
  try { if (fs.existsSync(local)) img = await loadImage(local); } catch { /* missing */ }
  if (!img && REMOTE[rel]) {
    try {
      const r = await fetch(REMOTE[rel]);
      if (r.ok) img = await loadImage(Buffer.from(await r.arrayBuffer()));
    } catch { /* offline */ }
  }
  assetCache.set(rel, img);
  return img;
}

// كاش الصور الديناميكية (أفتار / بنر / ديكور / ايقونات CDN): TTL + سقف بالحجم (بالبايت المفكوكة) + دمج الطلبات المتزامنة
const urlCache = new Map(); // url -> { t, img, bytes } أو { p } لو لسا يتحمل
const URL_TTL = 10 * 60 * 1000;
const URL_MAX_BYTES = 200 * 1024 * 1024; // ~200MB
let urlBytes = 0;
function evictUrls(need = 0) {
  const now = Date.now();
  for (const [k, v] of urlCache) {
    if (v.p) continue;
    if (now - v.t > URL_TTL) { urlBytes -= v.bytes; urlCache.delete(k); }
  }
  for (const [k, v] of urlCache) { // Map بترتيب الإدخال: الأقدم أول
    if (urlBytes + need <= URL_MAX_BYTES) break;
    if (v.p) continue;
    urlBytes -= v.bytes; urlCache.delete(k);
  }
}
async function loadUrl(url) {
  if (!url) return null;
  const hit = urlCache.get(url);
  if (hit) {
    if (hit.p) return hit.p;
    if (Date.now() - hit.t < URL_TTL) { urlCache.delete(url); urlCache.set(url, hit); return hit.img; } // يتحدّث ترتيبه (LRU)
    urlBytes -= hit.bytes; urlCache.delete(url);
  }
  const p = (async () => {
    let img = null;
    try { img = await loadImage(url); } catch { img = null; }
    urlCache.delete(url);
    if (img) {
      const bytes = (img.width || 256) * (img.height || 256) * 4;
      evictUrls(bytes);
      urlCache.set(url, { t: Date.now(), img, bytes });
      urlBytes += bytes;
    }
    return img;
  })();
  urlCache.set(url, { p });
  return p;
}

// تحميل الصور الثابتة الأساسية مرة وحدة عند التشغيل (البانر، الخلفية، اللوقو، التذكرة)
// الشارات والأيقونات تتحمل عند الطلب وتنكاش (كاش) أول ما تستخدم
const PRELOAD = ['bg-wave-mono.png', 'logo-shield.png', 'panel-logo.png', 'ticket.png', 'info.png'];
async function preloadAssets() {
  const t0 = Date.now();
  const rels = PRELOAD.filter((r) => REMOTE[r] || fs.existsSync(path.join(ASSETS, r)));
  await Promise.all(rels.map((r) => loadAsset(r).catch(() => null)));
  console.log(`[preload] ${rels.length} صورة ثابتة جاهزة بالذاكرة (${Date.now() - t0}ms)`);
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function cover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height);
  const dw = img.width * s, dh = img.height * s;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h); // قص الزايد عشان الصورة ما تطلع برا الصندوق
  ctx.clip();
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

function contain(ctx, img, cx, cy, size) {
  const s = Math.min(size / img.width, size / img.height);
  const w = img.width * s, h = img.height * s;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
}

const hasArabic = (t) => /[\u0600-\u06FF]/.test(t);

// يحوّل الحروف المزخرفة (𝓗𝓮𝓵𝓵𝓸 / ｆｕｌｌ / ⓒⓘⓡ / ﷲ ...) لحروفها العادية عشان ما تطلع مربعات
const norm = (s) => String(s ?? '').normalize('NFKC');

function text(ctx, str, x, y, { size = 24, weight = 'normal', color = '#fff', align = 'left' } = {}) {
  str = norm(str);
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  try { ctx.direction = hasArabic(str) ? 'rtl' : 'ltr'; } catch { /* ignore */ }
  ctx.fillText(str, x, y);
}

function fitText(ctx, str, x, y, maxW, opts) {
  str = norm(str);
  let size = opts.size;
  ctx.font = `${opts.weight || 'normal'} ${size}px ${FONT}`;
  const minSize = opts.minSize || 18;
  while (ctx.measureText(str).width > maxW && size > minSize) {
    size -= 2;
    ctx.font = `${opts.weight || 'normal'} ${size}px ${FONT}`;
  }
  let out = String(str);
  while (out.length > 1 && ctx.measureText(out).width > maxW) out = out.slice(0, -1); // قص بنقاط لو لسا طويل
  if (out.length < String(str).length) out = out.slice(0, -1) + '…';
  text(ctx, out, x, y, { ...opts, size });
}

function wrapLines(ctx, str, maxW, maxLines, size) {
  str = norm(str);
  ctx.font = `normal ${size}px ${FONT}`;
  const words = String(str).replace(/\s+/g, ' ').trim().split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    } else cur = test;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  const used = lines.join(' ').length;
  if (used < String(str).trim().length && lines.length) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

// سطر "عنوان + قيمة": القيمة (تاريخ مثلاً) ترسم لحالها عشان ما ينعكس ترتيبها داخل النص العربي
function pair(ctx, label, value, cx, y, lo = {}, vo = {}) {
  label = norm(label); value = norm(value);
  const gap = 10;
  const font = (o) => `${o.weight || 'normal'} ${o.size || 24}px ${FONT}`;
  ctx.font = font(lo); const wl = ctx.measureText(label).width;
  ctx.font = font(vo); const wv = ctx.measureText(value).width;
  const xr = cx + (wl + gap + wv) / 2;
  text(ctx, label, xr, y, { ...lo, align: 'right' });
  if (hasArabic(value)) text(ctx, value, xr - wl - gap, y, { ...vo, align: 'right' });
  else text(ctx, value, xr - wl - gap - wv, y, { ...vo, align: 'left' });
}

function glass(ctx, x, y, w, h, r = 20, alpha = 0.06) {
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

// نسخة رمادية معتمة للشارة المقفلة
function lockedImage(img, size) {
  const c = createCanvas(size, size);
  const x = c.getContext('2d');
  contain(x, img, size / 2, size / 2, size);
  const d = x.getImageData(0, 0, size, size);
  const p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const g = p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11;
    const v = g * 0.5;
    p[i] = p[i + 1] = p[i + 2] = v;
    p[i + 3] = p[i + 3] * 0.7;
  }
  x.putImageData(d, 0, 0);
  return c;
}

function drawLock(ctx, cx, cy, s = 1, color = 'rgba(255,255,255,0.55)') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, -3, 6, Math.PI, 0);
  ctx.stroke();
  rr(ctx, -9, -3, 18, 13, 3);
  ctx.fill();
  ctx.restore();
}

async function drawLogo(ctx, cx, cy, size, alpha = 1) {
  const logo = await loadAsset('logo.png');
  if (!logo) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  contain(ctx, logo, cx, cy, size);
  ctx.restore();
}

// خلفية داكنة بتوهج نيون
function drawBackground(ctx, w, h, glowA = '#7c5cff', glowB = '#22e5ff') {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0b0d14');
  g.addColorStop(1, '#10131d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const r1 = ctx.createRadialGradient(w * 0.15, h * 0.1, 0, w * 0.15, h * 0.1, w * 0.55);
  r1.addColorStop(0, glowA + '33');
  r1.addColorStop(1, glowA + '00');
  ctx.fillStyle = r1;
  ctx.fillRect(0, 0, w, h);

  const r2 = ctx.createRadialGradient(w * 0.9, h * 0.95, 0, w * 0.9, h * 0.95, w * 0.5);
  r2.addColorStop(0, glowB + '26');
  r2.addColorStop(1, glowB + '00');
  ctx.fillStyle = r2;
  ctx.fillRect(0, 0, w, h);

  // شبكة نقاط خفيفة
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let x = 14; x < w; x += 28) for (let y = 14; y < h; y += 28) ctx.fillRect(x, y, 2, 2);
}

// خلفية الكروت: أسود غامق + خطوط كنتور متموجة + إطار أبيض مدوّر بلمعة + لوقو السيرفر خفيف باليمين
// الإحداثيات نسبية، فتشتغل بأي مقاس (الأساس 1040×400)
// طبقة "الحرير": تظليل ناعم + خطوط بيضاء رفيعة تتبع طيّات الحرير (كنتور لحقل متموّج)، تنرسم مرة وحدة وتنحفظ
const _silk = new Map();
function silkLayer(w, h, strength) {
  const key = `${w}x${h}x${strength}`;
  if (_silk.has(key)) return _silk.get(key);
  const c = createCanvas(w, h);
  const x = c.getContext('2d');
  const img = x.createImageData(w, h);
  const out = img.data;
  const kx = 1040 / w, ky = 400 / h, pxk = w / 1040; // نرسم بإحداثيات 1040×400 ونكبّر/نصغّر
  // طبقات الحرير: 9 منحنيات متوازية (تحت كل منحنى مساحة مظللة) + 3 أقواس دائرية تحت
  const K = 9;
  const cols = [];
  for (let px = 0; px < w; px++) {
    const s = (px * kx) / 1040;
    const arr = new Float32Array(K);
    for (let k = 0; k < K; k++) {
      arr[k] = (-70 + k * 34) + 420 * (s - 0.4) ** 2 + 26 * Math.sin(4.2 * s + k * 0.35 + 0.6)
        - 30 * Math.exp(-(((s - 0.35) / 0.2) ** 2)) * (1 - k / 9);
    }
    cols.push(arr);
  }
  const arcs = [[430, 470, 215], [425, 450, 160], [420, 440, 105]];
  for (let py = 0; py < h; py++) {
    const Y = py * ky;
    for (let px = 0; px < w; px++) {
      const X = px * kx, s = X / 1040;
      const V = 0.55 + 0.45 * Math.exp(-((((s - 0.45) / 0.55) ** 2) + (((Y / 400 - 0.3) / 0.7) ** 2)));
      let L = 5, add = 0;
      const lay = (d, peak, tau) => {
        if (d > 0) L = (peak * Math.exp(-d / tau) + 4) * V;
        const ln = Math.min(1, Math.max(0, 1.2 - Math.abs(d) * pxk));
        if (ln > 0) add += ln * 95 * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(s * 5 + d * 0.01)));
      };
      const ys = cols[px];
      for (let k = 0; k < K; k++) lay(Y - ys[k], 18, 70);
      for (const [cx, cy, r] of arcs) lay(r - Math.hypot(X - cx, Y - cy), 24, 60);
      const v = Math.min(255, L + add * strength);
      const o = (py * w + px) * 4;
      out[o] = out[o + 1] = out[o + 2] = v;
      out[o + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  _silk.set(key, c);
  return c;
}

function silkLayerOld(w, h, strength) {
  const key = `${w}x${h}x${strength}`;
  if (_silk.has(key)) return _silk.get(key);
  const c = createCanvas(w, h);
  const x = c.getContext('2d');
  const img = x.createImageData(w, h);
  const d = img.data;
  const f = (px, py) => {
    const u = px / h, v = py / h;
    return 0.55 * u - 0.95 * v + 0.55 * Math.sin(1.5 * u + 1.6 * v) + 0.28 * Math.sin(3.1 * u - 2.2 * v + 1.0)
      + 0.12 * Math.sin(5.2 * u + 1.7 * v) + 0.5 * Math.exp(-(((u - 0.75) ** 2) + ((v - 0.7) ** 2)) / 0.35);
  };
  const n = 3.2;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const fv = f(px, py);
      const gx = (f(px + 1, py) - f(px - 1, py)) / 2;
      const gy = (f(px, py + 1) - f(px, py - 1)) / 2;
      const g = Math.hypot(gx, gy) + 1e-6;
      const shade = Math.sin(fv * 2.4 + 0.8) * 0.5 + 0.5;
      const vig = Math.exp(-((((px / w) - 0.55) / 0.6) ** 2 + (((py / h) - 0.35) / 0.8) ** 2));
      let L = (3 + 30 * shade * shade) * (0.35 + 0.65 * vig);
      const ph = fv * n;
      const dist = Math.abs(ph - Math.round(ph)) / (g * n);
      const line = Math.min(1, Math.max(0, 1.15 - dist));
      const fade = 0.35 + 0.65 * (Math.sin((px / h) * 1.3 + (py / h) * 0.9 + 0.5) * 0.5 + 0.5);
      L = Math.min(255, L + line * fade * 120 * strength);
      const o = (py * w + px) * 4;
      d[o] = d[o + 1] = d[o + 2] = L;
      d[o + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  _silk.set(key, c);
  return c;
}

// خلفية الكروت: حرير أسود بخطوط بيضاء رفيعة + إطار مدوّر بلمعة + لوقو السيرفر خفيف باليمين
// lines = قوة الخطوط (1 = زي الصورة، أقل = أخف عشان النص يبان)
async function drawCardBackground(ctx, w, h, { logo = true, logoX = 0.78, logoY = 0.5, logoSize = 0.55, logoAlpha = 0.14, lines = 1, glow = true } = {}) {
  const k = w / 1040;
  ctx.save();
  rr(ctx, 0, 0, w, h, 34 * k);
  ctx.clip();
  ctx.drawImage(silkLayer(w, h, lines), 0, 0);
  if (logo) await drawLogo(ctx, w * logoX, h * logoY, h * logoSize, logoAlpha);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2 * k;
  if (glow) { // توهج خفيف حول الإطار (يتعطل بـ glow:false)
    ctx.shadowColor = 'rgba(255,255,255,0.5)';
    ctx.shadowBlur = 3 * k;
  }
  rr(ctx, 4 * k, 4 * k, w - 8 * k, h - 8 * k, 30 * k);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = k;
  rr(ctx, 10 * k, 10 * k, w - 20 * k, h - 20 * k, 26 * k);
  ctx.stroke();
}

// (النسخة القديمة، غير مستخدمة)
async function drawCardBackgroundOld(ctx, w, h, { logo = true, logoX = 0.78, logoY = 0.5, logoSize = 0.55, logoAlpha = 0.1, lines = 0.14 } = {}) {
  const k = w / 1040;
  ctx.save();
  rr(ctx, 0, 0, w, h, 34 * k);
  ctx.clip();
  ctx.fillStyle = '#080808';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w * 0.62, h * 0.5, 0, w * 0.62, h * 0.5, w * 0.6);
  g.addColorStop(0, 'rgba(255,255,255,0.07)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  if (logo) await drawLogo(ctx, w * logoX, h * logoY, h * logoSize, logoAlpha);
  ctx.lineWidth = Math.max(1, k);
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(255,255,255,${(lines * (0.6 + 0.4 * Math.sin(i * 0.7) ** 2)).toFixed(3)})`;
    ctx.beginPath();
    for (let x = 0; x <= w + 8; x += 8) {
      const t = x / w;
      const y = h * (0.08 + i * 0.036)
        + (70 * Math.sin(t * 5.2 + i * 0.33)
          + 38 * Math.sin(t * 11 + i * 0.21) * (0.4 + t * 0.6)
          - 60 * Math.exp(-((t - 0.28) ** 2) / 0.03) * (1 - i / 30)) * (h / 400);
      if (x) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
  // الإطار
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2 * k;
  ctx.shadowColor = 'rgba(255,255,255,0.5)';
  ctx.shadowBlur = 3 * k;
  rr(ctx, 4 * k, 4 * k, w - 8 * k, h - 8 * k, 30 * k);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = k;
  rr(ctx, 10 * k, 10 * k, w - 20 * k, h - 20 * k, 26 * k);
  ctx.stroke();
}

// خلفية سادة بسيطة: للألعاب فقط (البروفايل والنيترو والبوست والادوات تبقى على drawBackground)
function drawFlat(ctx, w, h) {
  ctx.fillStyle = '#0f1115';
  ctx.fillRect(0, 0, w, h);
}

module.exports = {
  pair, createCanvas, registerFonts, preloadAssets, loadAsset, loadUrl, assetUrl, assetSource, rr, cover, contain, text, fitText,
  wrapLines, glass, lockedImage, drawLock, drawLogo, drawBackground, drawCardBackground, drawFlat, FONT,
};
