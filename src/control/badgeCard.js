// Control badge tracker card (1800x750): layout copied from the original Control bot cards.
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const FD = path.join(__dirname, '..', '..', 'assets', 'fonts');
for (const [f, fam] of [['NotoSansCtl-Regular.ttf', 'CtlN'], ['IBMPlexSansArabic-Light.ttf', 'CtlL'], ['IBMPlexSansArabic-Regular.ttf', 'CtlR'], ['IBMPlexSansArabic-Medium.ttf', 'CtlM'], ['Alexandria-Regular.ttf', 'Alex'], ['Alexandria-Bold.ttf', 'AlexB']]) {
  try { GlobalFonts.registerFromPath(path.join(FD, f), fam); } catch { /* ignore */ }
}
const ASSETS = path.join(__dirname, '..', '..', 'assets');
const C = require('../utils/canvas');
const { addMonths, diffMonthsDays } = require('../utils/time');
const GREEN = '#9cc3e3';
const NEST_ACCENT = '#5f9be0';

function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function cover(c, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height); const dw = img.width * s; const dh = img.height * s;
  c.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
function contain(c, img, cx, cy, size) {
  const s = Math.min(size / img.width, size / img.height); const w = img.width * s; const h = img.height * s;
  c.drawImage(img, cx - w / 2, cy - h / 2, w, h);
}
function txt(c, s, x, y, font, color, align = 'right', spacing) {
  c.font = font; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle';
  if (spacing !== undefined) c.letterSpacing = spacing;
  c.fillText(s, x, y);
  if (spacing !== undefined) c.letterSpacing = '0px';
}
// كلمات عربية للمدة المتبقية
function word(n, one, two, few, many) {
  if (n === 1) return one; if (n === 2) return two;
  if (n >= 3 && n <= 10) return few; return many;
}
function runsRemain(months, days) {
  const r = [];
  if (months >= 12) {
    const y = Math.floor(months / 12); const m = months % 12;
    r.push(['باقي لك ', '#ffffff'], [String(y), GREEN], [' ' + word(y, 'سنة', 'سنتين', 'سنوات', 'سنة'), '#ffffff']);
    if (m > 0) r.push([' و', '#ffffff'], [String(m), GREEN], [' ' + word(m, 'شهر', 'شهرين', 'أشهر', 'شهر'), '#ffffff']);
    return r;
  }
  r.push(['باقي لك ', '#ffffff'], [String(months), GREEN], [' ' + word(months, 'شهر', 'شهرين', 'أشهر', 'شهر'), '#ffffff']);
  if (days > 0) r.push([' و', '#ffffff'], [String(days), GREEN], [' ' + word(days, 'يوم', 'يومين', 'أيام', 'يوماً'), '#ffffff']);
  return r;
}

async function render(kind, user, st, opts = {}) {
  const K = opts.kind || {};
  const accent = NEST_ACCENT; // لون Nest موحّد للكروت، أيقونات الشارات تبقى بألوانها
  const W = 1661; const H = 692; const S = 1800 / W;
  const nextTier0 = st.tiers[st.cur + 1] || null;
  const folder = opts.folder || 'misc';
  if (!K.big && st.cur >= 0) K.big = await C.loadAsset(`badges/${folder}/${st.tiers[st.cur].key}.png`);
  if (!K.next && nextTier0) K.next = await C.loadAsset(`badges/${folder}/${nextTier0.key}.png`);
  const cv = createCanvas(1800, Math.round(H * S)); const c = cv.getContext('2d');
  c.scale(S, S);
  const bg = c.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0c1d31'); bg.addColorStop(1, '#05090f');
  rr(c, 0, 0, W, H, 46); c.fillStyle = bg; c.fill();
  c.save(); rr(c, 0, 0, W, H, 46); c.clip();
  const glow = c.createRadialGradient(W * 0.75, 0, 20, W * 0.75, 0, 520);
  glow.addColorStop(0, 'rgba(70,140,220,0.12)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = glow; c.fillRect(0, 0, W, H); c.restore();

  // left panel: wave + current badge in a dark circle + name pill
  const wave = await C.loadAsset('nest-bg-wave.png');
  c.save(); rr(c, 25, 25, 609, 642, 30); c.clip();
  if (wave) cover(c, wave, 25, 25, 609, 642); else { c.fillStyle = '#0e1d30'; c.fillRect(25, 25, 609, 642); }
  const mark = await C.loadAsset('nest-wordmark.png');
  if (mark) { const lh = 104; c.drawImage(mark, 52, 44, lh * mark.width / mark.height, lh); }
  c.restore();
  rr(c, 25, 25, 609, 642, 30); c.lineWidth = 2; c.strokeStyle = 'rgba(70,140,220,0.12)'; c.stroke();

  c.beginPath(); c.arc(329, 287, 140, 0, Math.PI * 2); c.fillStyle = '#16324f'; c.fill();
  c.beginPath(); c.arc(329, 287, 112, 0, Math.PI * 2); c.fillStyle = '#0d2136'; c.fill();
  const bigImg = K.big;
  if (bigImg) contain(c, bigImg, 329, 287, 176);

  rr(c, 176, 518, 310, 130, 34); c.fillStyle = '#122a45'; c.fill();
  c.lineWidth = 1.5; c.strokeStyle = 'rgba(120,180,240,0.16)'; c.stroke();
  const curLabel = st.cur >= 0 ? st.tiers[st.cur].label : (K.locked || 'Locked');
  txt(c, String(curLabel).toUpperCase(), 329, 557, '40px CtlN, CtlR', '#ffffff', 'center');
  txt(c, 'المستوى الحالي', 329, 596, '22px Alex', '#8fa9c7', 'center');

  // header
  const years = Math.floor((Date.now() - user.createdTimestamp) / (365.25 * 86400000));
  const big = years >= 1 ? String(years) : String(Math.max(1, Math.floor((Date.now() - user.createdTimestamp) / (30.44 * 86400000))));
  txt(c, big, 715, 89, '84px CtlN, CtlR', '#ffffff', 'left');
  const bw = c.measureText(big).width;
  txt(c, years >= 1 ? 'سنة' : 'شهر', 715 + bw + 16, 79, '20px Alex', '#8fa9c7', 'left');
  txt(c, 'عمر الحساب', 715 + bw + 16, 107, '17px Alex', '#6d87a6', 'left');
  txt(c, K.title || 'شارة عمر الحساب', 1587, 95, '43px Alex', '#ffffff');
  txt(c, K.tag || 'ACCOUNT AGE BADGE TRACKER', 1589, 137, '20px CtlM', accent, 'right', '5px');
  c.fillStyle = 'rgba(120,180,240,0.16)'; c.fillRect(712, 183, 876, 2);

  // big percent
  const pct = st.cur < 0 ? 0 : Math.round((st.progress || 0) * 100);
  const maxed = st.cur >= 0 && st.cur === st.tiers.length - 1;
  if (maxed && K.maxText) {
    txt(c, K.maxText, 709, 306, '160px CtlN, CtlR', '#ffffff', 'left');
  } else {
    txt(c, String(pct), 709, 306, '160px CtlN, CtlR', '#ffffff', 'left');
    const pw = c.measureText(String(pct)).width;
    txt(c, '%', 709 + pw + 6, 300, '64px CtlN, CtlR', accent, 'left');
  }

  // next tier block
  const nextTier = nextTier0;
  let nextNote = K.nextNote || '';
  let remainRuns = K.remain || null;
  if (kind === 'age' && nextTier) {
    const months = 12 * (st.cur + 2);
    const target = addMonths(new Date(user.createdTimestamp), months);
    const rem = diffMonthsDays(new Date(), target);
    remainRuns = runsRemain(rem.months, rem.days);
    nextNote = `بعد ${Math.round(months / 12)} سنوات`;
  }
  txt(c, 'الشارة القادمة', 1462, 224, '19px Alex', '#6d87a6');
  txt(c, nextTier ? String(nextTier.label).toUpperCase() : 'MAX', 1462, 262, '62px CtlN, CtlR', '#ffffff');
  txt(c, nextNote, 1462, 308, '20px Alex', '#6d87a6');
  if (nextTier) {
    rr(c, 1485, 212, 108, 108, 26); c.fillStyle = 'rgba(60,130,210,0.10)'; c.fill();
    c.lineWidth = 1.5; c.strokeStyle = 'rgba(120,180,240,0.14)'; c.stroke();
    if (K.next) contain(c, K.next, 1539, 266, 76);
  }

  // progress bar
  const bx = 715; const bR = 1592; const bwid = bR - bx; const by = 420;
  rr(c, bx, by, bwid, 9, 4.5); c.fillStyle = 'rgba(120,180,240,0.14)'; c.fill();
  const knob = bR - bwid * (st.cur < 0 ? 0 : (st.progress || 0));
  if (st.cur >= 0 && st.progress > 0) { rr(c, knob, by, bR - knob, 9, 4.5); c.fillStyle = accent; c.fill(); }
  c.beginPath(); c.arc(knob, by + 4.5, 12, 0, Math.PI * 2); c.fillStyle = '#0b1a2c'; c.fill();
  c.lineWidth = 3; c.strokeStyle = accent; c.stroke();
  txt(c, nextTier ? String(nextTier.label).toUpperCase() : 'MAX', bx, 474, '20px CtlM', '#6d87a6', 'left', '3px');
  txt(c, String(curLabel).toUpperCase(), bR, 474, '20px CtlM', '#6d87a6', 'right', '3px');
  c.fillStyle = 'rgba(120,180,240,0.16)'; c.fillRect(712, 532, 876, 2);

  // bottom row
  txt(c, `@${user.username}`, 715, 595, '26px CtlR', '#5f7b99', 'left');
  if (st.cur < 0) {
    c.font = '30px Alex'; c.fillStyle = '#ffffff'; c.textAlign = 'right'; c.textBaseline = 'middle';
    c.fillText(K.noneText || 'ما وصلت لأي مستوى بعد', bR, 587, 820);
  } else if (!nextTier) {
    txt(c, 'وصلت لأعلى مستوى للشارة', bR, 587, '32px Alex', '#ffffff');
  } else if (remainRuns) {
    let x = bR; c.direction = 'rtl';
    for (const [s, col] of remainRuns) { txt(c, s, x, 587, '36px Alex', col, 'right'); x -= c.measureText(s).width; }
    c.direction = 'ltr';
  } else {
    txt(c, st.line2 || '', bR, 592, '28px CtlR', '#ffffff');
  }
  return cv.toBuffer('image/png');
}

module.exports = { render, runsRemain };
