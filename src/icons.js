// سجل الأيقونات المخصصة: كل أيقونة تنرسم بالكانفا من src/iconset.js وتنرفع مرة وحدة كإيموجي للبوت.
// ما فيه أي إيموجي عادي: لو الأيقونة ما جهزت ترجع نص فاضي (أو undefined للأزرار).
const { createCanvas, Path2D } = require('@napi-rs/canvas');
const emojis = require('./utils/emojis');
const { ICONS, TINT } = require('./iconset');

const S = 128;
const VER = 'ic1';
const map = new Map(); // المفتاح -> { id, name, animated }
let started = null;

function draw(key) {
  const c = createCanvas(S, S);
  const x = c.getContext('2d');
  x.scale(S / 24, S / 24);
  x.strokeStyle = TINT[key] || '#ffffff';
  x.lineWidth = 2;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  for (const d of ICONS[key]) x.stroke(new Path2D(d));
  return c.toBuffer('image/png');
}

function init(client) {
  if (!started) {
    started = (async () => {
      for (const key of Object.keys(ICONS)) {
        try {
          const str = await emojis.ensure(client, `${VER}_${key}`, [draw(key)]);
          const m = str && str.match(/^<(a?):(\w+):(\d+)>$/);
          if (m) map.set(key, { id: m[3], name: m[2], animated: !!m[1] });
        } catch (e) { console.warn(`[icons] ${key}:`, e.message); }
      }
      console.log(`[icons] جاهز: ${map.size}/${Object.keys(ICONS).length}`);
    })();
  }
  return started;
}

// ينتظر رفع الأيقونات (لو init ما انندى يرجع فوراً)
const ready = () => started || Promise.resolve();
// نص للرسائل: <:name:id> أو '' لو مو جاهزة
const e = (key) => { const m = map.get(key); return m ? `<${m.animated ? 'a' : ''}:${m.name}:${m.id}>` : ''; };
// كائن للأزرار والقوائم: { id, name, animated } أو undefined
const btn = (key) => map.get(key);
// نص + أيقونة بدون فراغ زايد لو الأيقونة مو جاهزة
const t = (key, text) => (e(key) ? `${e(key)} ${text}` : text);

module.exports = { init, ready, e, btn, t, keys: () => Object.keys(ICONS) };
