// Extract Palette: يطلع ألوان الصورة المسيطرة (k-means بفضاء Lab) ويرسم بطاقة بالألوان + كود الهكس
// كل لون له نقطة على الصورة (مكانه الفعلي) وسهم يوصل منها لكرت اللون (كروت فوق الصورة وتحتها)
const { loadImage } = require('@napi-rs/canvas');
const C = require('../utils/canvas');
const config = require('../../config');

const MAX_COLORS = 10;   // أقصى عدد ألوان يطلع
const MERGE_DELTA = 26;  // ألوان أقرب من كذا (ΔE) تندمج بلون واحد عشان ما تتكرر (كان 14 ويطلع درجات متشابهة كثيرة)
const MIN_SHARE = 0.008; // نتجاهل الألوان الي أقل من 0.8% من الصورة

// قياسات البطاقة
const SW_H = 100;  // ارتفاع مربع اللون
const CH = 196;    // ارتفاع الكرت كامل (المربع + النصوص)
const LANE = 74;   // مسافة بين الكروت والصورة (يمر فيها السهم)

const hex = ([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();

// lab
const toLinear = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
function rgb2lab([r, g, b]) {
  const R = toLinear(r), G = toLinear(g), B = toLinear(b);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((R * 0.4124564 + G * 0.3575761 + B * 0.1804375) / 0.95047);
  const y = f(R * 0.2126729 + G * 0.7151522 + B * 0.072175);
  const z = f((R * 0.0193339 + G * 0.119192 + B * 0.9503041) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

// استخراج الالوان
function extractColors(data, max = MAX_COLORS) {
  // 1) نجمّع البكسلات بسلال (5 بت لكل قناة) ونتجاهل الشفاف
  const buckets = new Map();
  let total = 0;
  for (let p = 0; p < data.length; p += 4) {
    if (data[p + 3] < 128) continue;
    const key = ((data[p] >> 3) << 10) | ((data[p + 1] >> 3) << 5) | (data[p + 2] >> 3);
    let b = buckets.get(key);
    if (!b) { b = { n: 0, r: 0, g: 0, b: 0 }; buckets.set(key, b); }
    b.n++; b.r += data[p]; b.g += data[p + 1]; b.b += data[p + 2];
    total++;
  }
  if (!total) return [];

  const pts = [...buckets.values()].map((b) => {
    const rgb = [b.r / b.n, b.g / b.n, b.b / b.n];
    return { rgb, lab: rgb2lab(rgb), w: b.n };
  });

  // 2) نقاط البداية (k-means++ بشكل ثابت): أول واحدة الأكثر ظهوراً، والباقي الأبعد × الوزن
  const k = Math.min(max + 4, pts.length);
  const centers = [pts.reduce((a, p) => (p.w > a.w ? p : a), pts[0]).lab.slice()];
  const d = pts.map((p) => dist2(p.lab, centers[0]));
  while (centers.length < k) {
    let best = -1, bestScore = 0;
    for (let i = 0; i < pts.length; i++) {
      const s = pts[i].w * d[i];
      if (s > bestScore) { bestScore = s; best = i; }
    }
    if (best < 0) break;
    centers.push(pts[best].lab.slice());
    for (let i = 0; i < pts.length; i++) d[i] = Math.min(d[i], dist2(pts[i].lab, pts[best].lab));
  }

  // 3) k-means بفضاء Lab (يعني المسافة قريبة من نظر العين)
  let clusters = [];
  for (let it = 0; it < 12; it++) {
    clusters = centers.map(() => ({ w: 0, lab: [0, 0, 0], rgb: [0, 0, 0] }));
    for (const p of pts) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < centers.length; i++) {
        const dd = dist2(p.lab, centers[i]);
        if (dd < bd) { bd = dd; bi = i; }
      }
      const cl = clusters[bi];
      cl.w += p.w;
      for (let j = 0; j < 3; j++) { cl.lab[j] += p.lab[j] * p.w; cl.rgb[j] += p.rgb[j] * p.w; }
    }
    clusters.forEach((cl, i) => {
      if (cl.w) for (let j = 0; j < 3; j++) centers[i][j] = cl.lab[j] / cl.w;
    });
  }

  // 4) ندمج الألوان المتقاربة، ونرتب بالأكثر ظهوراً
  const list = clusters.filter((c) => c.w > 0).map((c) => ({
    w: c.w, lab: c.lab.map((v) => v / c.w), rgb: c.rgb.map((v) => v / c.w),
  })).sort((a, b) => b.w - a.w);

  const kept = [];
  for (const c of list) {
    const near = kept.find((x) => dist2(x.lab, c.lab) < MERGE_DELTA * MERGE_DELTA);
    if (near) {
      const t = near.w + c.w;
      for (let j = 0; j < 3; j++) {
        near.lab[j] = (near.lab[j] * near.w + c.lab[j] * c.w) / t;
        near.rgb[j] = (near.rgb[j] * near.w + c.rgb[j] * c.w) / t;
      }
      near.w = t;
    } else kept.push(c);
  }
  kept.sort((a, b) => b.w - a.w);

  let out = kept.filter((c) => c.w / total >= MIN_SHARE);
  if (out.length < Math.min(3, kept.length)) out = kept.slice(0, Math.min(3, kept.length));
  out = out.slice(0, max);

  return out.map((c) => ({
    rgb: c.rgb.map((v) => Math.max(0, Math.min(255, Math.round(v)))),
    share: c.w / total,
  }));
}

// مكان كل لون بالصورة
// يرجع لكل لون نقطة (x, y) بإحداثيات صورة التحليل. النقطة بكسل حقيقي من أنقى بكسلات هذا اللون
// وقريب من وسط منطقته، وبعيد عن نقاط الألوان الثانية. نبحث بس داخل الجزء الظاهر من الصورة (win).
function locateColors(data, sw, sh, colors, win) {
  const labs = colors.map((c) => rgb2lab(c.rgb));
  const x0 = Math.max(0, Math.floor(win.x0)), x1 = Math.min(sw, Math.ceil(win.x1));
  const y0 = Math.max(0, Math.floor(win.y0)), y1 = Math.min(sh, Math.ceil(win.y1));
  const cands = colors.map(() => []);
  const best = colors.map(() => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, d: Infinity }));

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const p = (y * sw + x) * 4;
      if (data[p + 3] < 128) continue;
      const lab = rgb2lab([data[p], data[p + 1], data[p + 2]]);
      let bi = 0, bd = Infinity;
      for (let i = 0; i < labs.length; i++) {
        const dd = dist2(lab, labs[i]);
        if (dd < bd) { bd = dd; bi = i; }
        if (dd < best[i].d) best[i] = { x, y, d: dd };
      }
      cands[bi].push({ x, y, d: bd });
    }
  }

  // لكل لون: أنقى 20% من بكسلاته، مرتبة من الأقرب لمركزها
  const lists = cands.map((list, i) => {
    if (!list.length) return [best[i]];
    list.sort((a, b) => a.d - b.d);
    const pure = list.slice(0, Math.max(1, Math.ceil(list.length * 0.2)));
    let mx = 0, my = 0;
    for (const q of pure) { mx += q.x; my += q.y; }
    mx /= pure.length; my /= pure.length;
    pure.sort((a, b) => ((a.x - mx) ** 2 + (a.y - my) ** 2) - ((b.x - mx) ** 2 + (b.y - my) ** 2));
    return pure;
  });

  // نختار النقاط مع مسافة بينها (الألوان الأقل خيارات تختار أول)
  const minGap = 0.07 * Math.max(x1 - x0, y1 - y0);
  const chosen = new Array(colors.length);
  const placed = [];
  const order = lists.map((_, i) => i).sort((a, b) => lists[a].length - lists[b].length);
  for (const i of order) {
    const pick = lists[i].find((q) => placed.every((p) => Math.hypot(p.x - q.x, p.y - q.y) >= minGap)) || lists[i][0];
    chosen[i] = pick;
    placed.push(pick);
  }
  return chosen;
}

// السهم والنقطة
// السهم يبدأ من النقطة على الصورة (x1,y1) وينتهي برأس عند الكرت (x2,y2)
function drawArrow(ctx, x1, y1, x2, y2) {
  const HEAD = 13;
  const dir = y2 > y1 ? 1 : -1; // الرأس يشاور لتحت أو لفوق
  const my = (y1 + y2) / 2;
  const ey = y2 - dir * HEAD * 0.9;
  const curve = () => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.bezierCurveTo(x1, my, x2, my, x2, ey); };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  curve(); ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 7; ctx.stroke();
  curve(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - HEAD * 0.7, y2 - dir * HEAD);
  ctx.lineTo(x2 + HEAD * 0.7, y2 - dir * HEAD);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.restore();
}

function drawDot(ctx, x, y, color) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, 10.5, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, 7.5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  ctx.restore();
}

// الكروت العلوية: النص فوق والمربع تحت (جنب الصورة). الكروت السفلية: المربع فوق والنص تحت.
function drawCard(ctx, it) {
  const { x, y, w, top } = it;
  const swY = top ? y + CH - SW_H : y;

  C.rr(ctx, x, swY, w, SW_H, 22);
  ctx.fillStyle = it.hex;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const off = top ? [28, 54, 78] : [SW_H + 36, SW_H + 62, SW_H + 86];
  const cx = x + w / 2;
  C.text(ctx, it.hex, cx, y + off[0], { size: 26, weight: 'bold', color: '#ffffff', align: 'center' });
  C.text(ctx, `rgb(${it.c.rgb.join(', ')})`, cx, y + off[1], { size: 16, color: 'rgba(255,255,255,0.6)', align: 'center' });
  const pct = it.c.share < 0.01 ? '<1%' : `${Math.round(it.c.share * 100)}%`;
  C.text(ctx, pct, cx, y + off[2], { size: 16, color: 'rgba(255,255,255,0.4)', align: 'center' });
}

// رسم البطاقة
async function renderPalette(buf) {
  const img = await loadImage(buf);

  // نصغّر الصورة للتحليل (أسرع وكافي)
  const s = Math.min(1, 200 / Math.max(img.width, img.height));
  const sw = Math.max(1, Math.round(img.width * s));
  const sh = Math.max(1, Math.round(img.height * s));
  const sc = C.createCanvas(sw, sh);
  const sctx = sc.getContext('2d');
  sctx.drawImage(img, 0, 0, sw, sh);
  const data = sctx.getImageData(0, 0, sw, sh).data;
  const colors = extractColors(data);
  if (!colors.length) throw new Error('No colors found in this image');

  const W = 1200, M = 40, GAP = 20, TOP = 118;
  const IMG_W = W - M * 2, IMG_H = 340;
  const n = colors.length;

  // وين تنرسم الصورة داخل الصندوق (نفس حساب C.cover) + الجزء الظاهر منها بإحداثيات التحليل
  const k = Math.max(IMG_W / img.width, IMG_H / img.height);
  const dw = img.width * k, dh = img.height * k;
  const offX = (IMG_W - dw) / 2, offY = (IMG_H - dh) / 2;
  const ax = dw / sw, ay = dh / sh;
  const win = { x0: -offX / ax, x1: (IMG_W - offX) / ax, y0: -offY / ay, y1: (IMG_H - offY) / ay };

  const spots = locateColors(data, sw, sh, colors, win);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const items = colors.map((c, i) => ({
    c,
    hex: hex(c.rgb),
    dx: clamp(offX + (spots[i].x + 0.5) * ax, 16, IMG_W - 16), // مكان النقطة داخل صندوق الصورة
    dy: clamp(offY + (spots[i].y + 0.5) * ay, 16, IMG_H - 16),
  }));

  // نوزّع الألوان: الأعلى بالصورة → كروت فوق، والباقي → كروت تحت. وكل صف يترتب يسار→يمين عشان الأسهم ما تتقاطع
  const byY = [...items].sort((a, b) => a.dy - b.dy);
  const nTop = Math.floor(n / 2);
  const topRow = byY.slice(0, nTop).sort((a, b) => a.dx - b.dx);
  const botRow = byY.slice(nTop).sort((a, b) => a.dx - b.dx);

  let y = TOP;
  const topY = y;
  if (topRow.length) y += CH + LANE;
  const imgY = y;
  y += IMG_H;
  let botY = 0;
  if (botRow.length) { y += LANE; botY = y; y += CH; }
  const H = y + 36;

  const place = (row, rowY, isTop) => {
    const m = row.length;
    const tw = Math.min(210, (W - M * 2 - GAP * (m - 1)) / m);
    const x0 = (W - (m * tw + GAP * (m - 1))) / 2;
    row.forEach((it, i) => { it.x = x0 + i * (tw + GAP); it.y = rowY; it.w = tw; it.top = isTop; });
  };
  place(topRow, topY, true);
  place(botRow, botY, false);

  const cv = C.createCanvas(W, H);
  const ctx = cv.getContext('2d');
  C.drawBackground(ctx, W, H, '#7c5cff', '#22e5ff');

  // العنوان
  C.text(ctx, 'COLOR PALETTE', M, 66, { size: 34, weight: 'bold', color: '#ffffff' });
  C.text(ctx, `${n} colors`, M, 92, { size: 18, color: 'rgba(255,255,255,0.55)' });

  // الصورة الأصلية
  ctx.save();
  C.rr(ctx, M, imgY, IMG_W, IMG_H, 28);
  ctx.clip();
  C.cover(ctx, img, M, imgY, IMG_W, IMG_H);
  ctx.restore();
  C.rr(ctx, M, imgY, IMG_W, IMG_H, 28);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // الأسهم (من اللون على الصورة → لكرته)، بعدها النقاط، بعدها الكروت
  for (const it of items) {
    const tipY = it.top ? it.y + CH + 3 : it.y - 3;
    drawArrow(ctx, M + it.dx, imgY + it.dy, it.x + it.w / 2, tipY);
  }
  for (const it of items) drawDot(ctx, M + it.dx, imgY + it.dy, it.hex);
  for (const it of items) drawCard(ctx, it);

  return { buffer: cv.toBuffer('image/png'), colors };
}

module.exports = { renderPalette, extractColors };
