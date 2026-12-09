// إيموجيات خاصة بالبوت (Application Emojis): تُنشأ تلقائياً من صور الشارات وأيقونة السيرفر
const path = require('path');
const fs = require('fs');
const { collectBadgeEntries } = require('./badges');
const { computeTiers } = require('./tiers');
const { parseDate } = require('./discordApi');
const config = require('../../config');

const ASSETS = path.join(__dirname, '..', '..', 'assets');
const cache = new Map();   // اسم الإيموجي -> النص الجاهز <:name:id>
const pending = new Map(); // لمنع إنشاء نفس الإيموجي مرتين بنفس الوقت
let loaded = null;

const cdn = (hash) => `https://cdn.discordapp.com/badge-icons/${hash}.png`;
const asset = (...p) => {
  const rel = p.join('/');
  const local = path.join(ASSETS, ...p);
  try { if (fs.existsSync(local)) return local; } catch { /* ignore */ }
  return require('./canvas').assetUrl(rel) || local;
};
const clean = (n) => String(n).replace(/[^A-Za-z0-9_]/g, '_').slice(0, 32).padEnd(2, '_');

function load(client) {
  if (!loaded) {
    loaded = (async () => {
      try {
        const all = await client.application.emojis.fetch();
        for (const e of all.values()) cache.set(e.name, e.toString());
      } catch (err) {
        console.warn('[emoji] ما قدرت أجلب إيموجيات البوت:', err.message);
      }
    })();
  }
  return loaded;
}

// يرجّع نص الإيموجي، وينشئه لو مو موجود (يجرّب المصادر بالترتيب)
async function ensure(client, rawName, sources) {
  const name = clean(rawName);
  await load(client);
  if (cache.has(name)) return cache.get(name);
  if (pending.has(name)) return pending.get(name);
  const p = (async () => {
    let lastErr = null;
    for (const src of sources.filter(Boolean)) {
      try {
        const e = await client.application.emojis.create({ attachment: src, name });
        cache.set(name, e.toString());
        return e.toString();
      } catch (err) { lastErr = err; }
    }
    console.warn(`[emoji] فشل إنشاء ${name}: ${lastErr?.message || 'لا يوجد مصدر'}`);
    return null;
  })().finally(() => pending.delete(name));
  pending.set(name, p);
  return p;
}

function badgeSpec(k, iconOf) {
  if (k.startsWith('nitro:')) return { name: `nitro_${k.slice(6)}`, sources: [asset('badges', 'nitro', `${k.slice(6)}.png`)] };
  if (k.startsWith('boost:')) return { name: `boost_${k.slice(6)}`, sources: [asset('badges', 'boost', `${k.slice(6)}.png`)] };
  if (k.startsWith('cdn:')) {
    const h = k.slice(4);
    return { name: `c_${h.slice(0, 28)}`, sources: [cdn(h)] };
  }
  const local = k.startsWith('misc:')
    ? asset('badges', 'misc', `${k.slice(5)}.png`)
    : asset('badges', 'profile', `${k}.png`);
  const h = iconOf[k];
  return { name: `b_${k.replace('misc:', 'm_')}`, sources: [h ? cdn(h) : null, local] };
}

// سطر إيموجيات فيه كل شارات العضو (الشارات + النيترو + البوست)
async function profileBadgeLine(client, user, profile, now = new Date()) {
  const { keys, iconOf } = collectBadgeEntries(user, profile, now);
  const out = [];
  for (const k of keys) {
    const s = badgeSpec(k, iconOf);
    const e = await ensure(client, s.name, s.sources);
    if (e) out.push(e);
  }
  return out.join(' ');
}

// إيموجي أيقونة السيرفر (يتغير اسمه لو تغيرت الأيقونة)
async function guildIconEmoji(client, guild) {
  if (!guild?.icon) return null;
  const url = guild.iconURL({ extension: 'png', size: 128, forceStatic: true });
  return ensure(client, `g_${guild.icon.slice(0, 28)}`, [url]);
}

// أيقونة تحميل مرسومة بالكنفا (سهم نازل داخل مربع متدرج) وتنرفع كإيموجي للبوت
function drawDownloadIcon() {
  const C = require('./canvas');
  const S = 128;
  const c = C.createCanvas(S, S);
  const x = c.getContext('2d');
  // خلفية مربع دائري بتدرج بنفسجي -> سماوي
  const g = x.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, '#7c5cff');
  g.addColorStop(1, '#22e5ff');
  C.rr(x, 4, 4, S - 8, S - 8, 34);
  x.fillStyle = g;
  x.fill();
  // لمعة خفيفة من فوق
  const sh = x.createLinearGradient(0, 4, 0, S / 2);
  sh.addColorStop(0, 'rgba(255,255,255,0.28)');
  sh.addColorStop(1, 'rgba(255,255,255,0)');
  C.rr(x, 4, 4, S - 8, S - 8, 34);
  x.fillStyle = sh;
  x.fill();
  // السهم + الصينية
  x.strokeStyle = '#ffffff';
  x.lineWidth = 11;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  x.beginPath();
  x.moveTo(64, 28);
  x.lineTo(64, 74);
  x.moveTo(42, 54);
  x.lineTo(64, 76);
  x.lineTo(86, 54);
  x.stroke();
  x.beginPath();
  x.moveTo(34, 92);
  x.lineTo(94, 92);
  x.stroke();
  return c.toBuffer('image/png');
}

// يرجّع { id, name } لإيموجي زر التحميل (للأزرار)
async function downloadEmoji(client) {
  const str = await ensure(client, 'dl_icon', [drawDownloadIcon()]).catch(() => null);
  const m = str && str.match(/^<(a?):(\w+):(\d+)>$/);
  return m ? { id: m[3], name: m[2], animated: !!m[1] } : null;
}

// إيموجي "الاشحت": ملف assets/emojis/beg.gif ينرفع كإيموجي للبوت (بدون ما يدخل أي سيرفر)
async function begEmoji(client) {
  return ensure(client, 'beg', [asset('emojis', 'beg.gif')]).catch(() => null);
}

module.exports = { ensure, profileBadgeLine, guildIconEmoji, begEmoji, downloadEmoji };
