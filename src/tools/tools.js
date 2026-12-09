// Tools: every tool has a start() (opens a modal or an ephemeral menu) and one or more modal handlers.
// Component ids:  t:<group>:<action>[:args]   modal ids:  modal:<id>[:args]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  ModalBuilder, TextInputBuilder, TextInputStyle, LabelBuilder, FileUploadBuilder,
  StringSelectMenuBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
} = require('discord.js');
const { loadImage, createCanvas } = require('@napi-rs/canvas');
const figlet = require('figlet');
const QRCode = require('qrcode');
const jsQR = require('jsqr');
const { jsonrepair } = require('jsonrepair');
const JavaScriptObfuscator = require('javascript-obfuscator');
const C = require('../utils/canvas');
const config = require('../../config');
const { build, toMessage, ephemeral } = require('./ui');
const { toolEmojis, fileEmojis, draw } = require('./icons');
const { renderPalette } = require('./palette');

const MAX_FILE = 8 * 1024 * 1024;
const TZ_OFFSET = Number(process.env.TZ_OFFSET ?? 3); // hours from UTC, used for "tomorrow 3pm" style reminders

// modal / component helpers
const textInput = (id, { long = false, placeholder, value, required = true, max } = {}) => {
  const t = new TextInputBuilder().setCustomId(id)
    .setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short).setRequired(required);
  if (placeholder) t.setPlaceholder(placeholder);
  if (value) t.setValue(value);
  if (max) t.setMaxLength(max);
  return t;
};
const textLabel = (label, id, opts, desc) => {
  const l = new LabelBuilder().setLabel(label).setTextInputComponent(textInput(id, opts));
  if (desc) l.setDescription(desc);
  return l;
};
// File upload field inside a modal
const fileLabel = (label, id, required = true, desc) => {
  const l = new LabelBuilder().setLabel(label).setFileUploadComponent(
    new FileUploadBuilder().setCustomId(id).setRequired(required)
      .setMinValues(required ? 1 : 0).setMaxValues(1));
  if (desc) l.setDescription(desc);
  return l;
};
const selectLabel = (label, id, options, { multi = false, emojis } = {}) =>
  new LabelBuilder().setLabel(label).setStringSelectMenuComponent(
    new StringSelectMenuBuilder().setCustomId(id).setMinValues(1).setMaxValues(multi ? options.length : 1)
      .addOptions(options.map(([l, v, d]) => {
        const o = { label: l, value: v, default: !!d };
        if (emojis?.[v]) o.emoji = emojis[v];
        return o;
      })));
const modal = (id, title, ...labels) =>
  new ModalBuilder().setCustomId(`modal:${id}`).setTitle(title).addLabelComponents(...labels);

const btn = (id, label, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(disabled);
const row = (...components) => new ActionRowBuilder().addComponents(...components);
const menu = (id, placeholder, options) =>
  new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder).addOptions(options);

async function download(att) {
  if (att.size > MAX_FILE) throw new Error('File is larger than 8MB');
  const r = await fetch(att.url);
  if (!r.ok) throw new Error('Failed to download the file');
  return Buffer.from(await r.arrayBuffer());
}
const getFile = (i, id) => i.fields.getUploadedFiles(id)?.first();

// نص معلومات الصورة بعد الرفع: إيموجي مخصص قبل كل سطر (بدون صورة)
async function uploadInfoText(i, { name, ext, dims, ratio, size, url }) {
  const em = await fileEmojis(i.client).catch(() => ({}));
  const line = (key, label, value) => `${em[key] ? em[key] + ' ' : ''}**${label}:** ${value}`;
  return [
    line('file_name', 'Name', name),
    line('file_type', 'Type', ext),
    line('file_dims', 'Dimensions', dims || 'unknown'),
    line('file_ratio', 'Aspect Ratio', ratio || 'unknown'),
    line('file_size', 'Size', size),
    line('file_user', 'Uploaded by', `<@${i.user.id}>`),
    line('file_link', 'Link', url),
  ].join('\n');
}

// (قديم، ما عاد ينستخدم) بطاقة معلومات الصورة بعد الرفع: الأيقونات والنص كلها مرسومة بالكنفا داخل صورة
async function renderUploadInfo({ name, ext, dims, ratio, size, uploader, url }) {
  const rows = [
    ['file_name', 'Name', name], ['file_type', 'Type', ext], ['file_dims', 'Dimensions', dims || 'unknown'],
    ['file_ratio', 'Aspect Ratio', ratio || 'unknown'], ['file_size', 'Size', size],
    ['file_user', 'Uploaded by', uploader], ['file_link', 'Link', url],
  ];
  const W = 760, RH = 60, PAD = 20, H = PAD * 2 + RH * rows.length;
  const c = C.createCanvas(W, H);
  const x = c.getContext('2d');
  C.rr(x, 0, 0, W, H, 28);
  x.fillStyle = '#16161a';
  x.fill();
  const VX = 270, maxW = W - VX - 28;
  for (let k = 0; k < rows.length; k++) {
    const [key, label, raw] = rows[k];
    const cy = PAD + k * RH + RH / 2;
    const img = await loadImage(draw(key)).catch(() => null);
    if (img) x.drawImage(img, 28, cy - 22, 44, 44);
    C.text(x, label, 92, cy + 9, { size: 26, weight: 'bold', color: 'rgba(255,255,255,0.6)' });
    let v = String(raw);
    x.font = `26px ${C.FONT}`;
    if (x.measureText(v).width > maxW) {
      while (v.length > 1 && x.measureText(v + '…').width > maxW) v = v.slice(0, -1);
      v += '…';
    }
    C.text(x, v, VX, cy + 9, { size: 26, color: '#ffffff' });
  }
  return c.toBuffer('image/png');
}
async function imageBuffer(i, id = 'file') {
  const f = getFile(i, id);
  if (!f) throw new Error('No file selected');
  if (f.contentType && !f.contentType.startsWith('image/')) throw new Error('Please upload an image file');
  return download(f);
}
const hex = ([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

async function readPixels(buf, max) {
  const img = await loadImage(buf);
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * s));
  const h = Math.max(1, Math.round(img.height * s));
  const c = createCanvas(w, h);
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0, w, h);
  return x.getImageData(0, 0, w, h);
}

// stats (saved in a file)
const STATS_FILE = path.join(__dirname, '..', '..', 'data', 'stats.json');
let stats = { removebg: { users: [], uses: 0 } };
try { stats = { ...stats, ...JSON.parse(fs.readFileSync(STATS_FILE, 'utf8')) }; } catch { /* first run */ }
const saveStats = () => {
  fs.mkdirSync(path.dirname(STATS_FILE), { recursive: true });
  fs.writeFileSync(STATS_FILE, JSON.stringify(stats));
};
function recordUse(tool, userId) {
  const s = (stats[tool] ||= { users: [], uses: 0 });
  s.uses++;
  if (!s.users.includes(userId)) s.users.push(userId);
  saveStats();
}
const usageLabel = (tool) => {
  const s = stats[tool] || { users: [], uses: 0 };
  return `${s.uses} uses`;
};

// image upload (img.svif.cloud, no key needed)
const SVIF_ENDPOINT = 'https://img.svif.cloud/api/upload';

async function uploadToSvif(buffer, filename = 'image.png') {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const form = new FormData();
    form.append('file', new Blob([buffer]), filename);

    let res;
    try {
      res = await fetch(SVIF_ENDPOINT, { method: 'POST', body: form, signal: controller.signal });
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('The upload timed out');
      throw new Error('Could not reach the upload service');
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Upload failed (HTTP ${res.status})${body ? ': ' + body.slice(0, 200) : ''}`);
    }
    let data;
    try { data = await res.json(); } catch { throw new Error('The upload service returned an invalid response'); }
    if (!data?.success) throw new Error('Upload failed: ' + (data?.error || data?.message || 'unexpected response'));
    const url = data.direct_url || data.url;
    if (!url) throw new Error('The response had no image link');
    return url;
  } finally {
    clearTimeout(timeout);
  }
}

// remove.bg
// The key comes from the REMOVEBG_API_KEY environment variable (never put it in code)
const REMOVEBG_ENDPOINT = 'https://api.remove.bg/v1.0/removebg';
const OWNER_ID = '1251047404636078112'; // gets a DM when the API limit is reached
let lastOwnerAlert = 0;
async function notifyOwner(text) {
  if (Date.now() - lastOwnerAlert < 3600e3) return; // one alert per hour at most
  lastOwnerAlert = Date.now();
  try {
    const u = await botClient.users.fetch(OWNER_ID);
    await u.send(text);
  } catch (e) {
    console.error('[removebg] could not DM the owner:', e.message);
  }
}

async function removeBackgroundApi(buf) {
  const key = process.env.REMOVEBG_API_KEY;
  if (!key) {
    await notifyOwner('أداة Remove Background: ما لقيت `REMOVEBG_API_KEY` بالإعدادات، حط المفتاح وسوّ رستارت.');
    throw new Error('Background removal is not enabled right now');
  }
  const form = new FormData();
  form.append('image_file', new Blob([buf]), 'image.png');
  form.append('size', 'auto');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  let res;
  try {
    res = await fetch(REMOVEBG_ENDPOINT, { method: 'POST', headers: { 'X-Api-Key': key }, body: form, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Background removal timed out');
    throw new Error('Could not reach the background removal service');
  } finally {
    clearTimeout(timeout);
  }

  if (res.ok) return Buffer.from(await res.arrayBuffer());

  const body = await res.json().catch(() => null);
  const detail = body?.errors?.[0]?.title || `HTTP ${res.status}`;
  console.error('[removebg] API error', res.status, detail);

  if (res.status === 402 || res.status === 403) { // credits finished or the key has a problem
    await notifyOwner(
      `أداة Remove Background توقفت (HTTP ${res.status}): ${detail}\n`
      + `${res.status === 402 ? 'وصلت الحد / الرصيد خلص.' : 'المفتاح غير صالح أو الحساب فيه مشكلة.'}\n`
      + `الإحصائيات: ${usageLabel('removebg')}`,
    );
    throw new Error('This tool reached its limit, the owner has been notified. Try again later');
  }
  if (res.status === 429) throw new Error('The tool is busy right now, try again in a moment');
  throw new Error(`Background removal failed: ${detail}`);
}

// time parsing
const UNITS = { y: 365 * 864e5, mo: 30 * 864e5, d: 864e5, h: 36e5, m: 6e4, s: 1e3 };

// "1h30m", "2y", "45m", "1y2mo" → { ms, label } or null
function parseDuration(input) {
  const s = input.toLowerCase().replace(/\s+/g, '');
  if (!/^(\d+(mo|y|d|h|m|s))+$/.test(s)) return null;
  let ms = 0;
  const parts = [];
  for (const [, n, u] of s.matchAll(/(\d+)(mo|y|d|h|m|s)/g)) {
    ms += +n * UNITS[u];
    parts.push(`${n}${u}`);
  }
  return ms > 0 ? { ms, label: parts.join(' ') } : null;
}

// "30m", "2h", "tomorrow 3pm", "today 18:30", "2026-07-15 14:30" → timestamp in ms or null
function parseWhen(input) {
  const s = input.trim().toLowerCase();
  const rel = parseDuration(s);
  if (rel) return Date.now() + rel.ms;

  const local = new Date(Date.now() + TZ_OFFSET * 36e5);
  let y = local.getUTCFullYear(), mo = local.getUTCMonth(), d = local.getUTCDate();
  let rest;
  let m;
  if ((m = s.match(/^(today|tomorrow)\b\s*(.*)$/))) {
    if (m[1] === 'tomorrow') d += 1;
    rest = m[2];
  } else if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+|t)?(.*)$/))) {
    y = +m[1]; mo = +m[2] - 1; d = +m[3];
    rest = m[4];
  } else return null;

  let h = 9, mi = 0; // default time when none is given
  if (rest) {
    const t = rest.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
    if (!t) return null;
    h = +t[1]; mi = +(t[2] || 0);
    if (t[3]) {
      if (h < 1 || h > 12) return null;
      h = (h % 12) + (t[3] === 'pm' ? 12 : 0);
    } else if (h > 23) return null;
    if (mi > 59) return null;
  }
  return Date.UTC(y, mo, d, h, mi) - TZ_OFFSET * 36e5;
}

// reminders (saved in a file)
const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const FILE = path.join(DATA_DIR, 'reminders.json');
const MAX_REMINDERS_PER_USER = 25;
let reminders = [];
let botClient = null;
const saveReminders = () => {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(reminders));
};
function schedule(r) {
  const fire = async () => {
    const text = `<@${r.user}> **Reminder:** ${r.msg}`;
    let sent = false;
    try {
      const u = await botClient.users.fetch(r.user);
      await u.send(text); // DM first
      sent = true;
    } catch { /* DMs closed */ }
    if (!sent) { // fallback: the channel where it was created, pinging only the owner of the reminder
      try {
        const ch = await botClient.channels.fetch(r.channel);
        await ch.send({ content: `${text} _(could not send you a DM)_`, allowedMentions: { users: [r.user] } });
      } catch (e) { console.warn('[reminder] could not deliver:', e.message); }
    }
    reminders = reminders.filter((x) => x.id !== r.id);
    saveReminders();
  };
  const left = r.at - Date.now();
  if (left > 2 ** 31 - 1) setTimeout(() => schedule(r), 2 ** 30); // setTimeout has a maximum delay
  else setTimeout(fire, Math.max(0, left));
}
function initReminders(client) {
  botClient = client;
  try { reminders = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { reminders = []; }
  reminders.forEach(schedule);
}

// helpers
const CHARSETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  num: '0123456789',
  sym: '!@#$%^&*()-_=+[]{};:,.?',
};
function makePassword(len, keys) {
  const chosen = keys.map((k) => CHARSETS[k]);
  const all = chosen.join('');
  const pw = chosen.map((s) => s[crypto.randomInt(s.length)]); // at least one char of each kind
  while (pw.length < len) pw.push(all[crypto.randomInt(all.length)]);
  for (let k = pw.length - 1; k > 0; k--) { // Fisher-Yates shuffle
    const j = crypto.randomInt(k + 1);
    [pw[k], pw[j]] = [pw[j], pw[k]];
  }
  return pw.slice(0, len).join('');
}
const passwordMessage = (pw) => build(['**Generated Password**', { sep: true }, { code: pw }]);

const ASCII_PAGES = [['Ogre', 'Slant', 'Small'], ['Standard', 'ANSI Compact', 'ANSI Shadow'], ['Coder Mini', 'Future']];
function asciiPage(text, page) {
  const fonts = ASCII_PAGES[page - 1];
  const budget = Math.floor(3200 / fonts.length); // Components V2 allows ~4000 characters of text in total
  const blocks = [`**ASCII Art — "${text.replace(/`/g, "'")}"**`, { sep: true }];
  for (const font of fonts) {
    let art;
    try { art = figlet.textSync(text, { font }).replace(/\s+$/, ''); } catch { art = ''; }
    if (art.length > budget) art = 'Too long for this font, try shorter text';
    blocks.push(`**${font}**`, { code: art || ' ' });
  }
  const total = ASCII_PAGES.length;
  const nav = [btn(`t:asc:prev:${Math.max(1, page - 1)}:${text}`, 'Prev', ButtonStyle.Secondary, page === 1)];
  for (let p = 1; p <= total; p++) {
    nav.push(btn(`t:asc:go:${p}:${text}`, String(p), p === page ? ButtonStyle.Primary : ButtonStyle.Secondary));
  }
  nav.push(btn(`t:asc:next:${Math.min(total, page + 1)}:${text}`, 'Next', ButtonStyle.Secondary, page === total));
  return build(blocks, { outer: [row(...nav)] });
}

const LANGS = { js: 'JavaScript', python: 'Python' };

// Python has no safe code-structure obfuscator available here, so we wrap the source
// as a base64-encoded payload that decodes and runs itself (exec). Hides the source
// from a casual look; it is not equivalent in strength to the JS obfuscator.
function obfuscatePython(code) {
  const b64 = Buffer.from(code, 'utf8').toString('base64');
  const chunks = (b64.match(/.{1,76}/g) || [b64]).map((c) => `    "${c}"`).join('\n');
  const out = [
    'import base64',
    '',
    '_p = (',
    chunks,
    ')',
    'exec(base64.b64decode(_p).decode())',
  ].join('\n');
  return build(['**Obfuscated Code**', { sep: true }, { file: { buffer: Buffer.from(out), name: 'obfuscated.py' } }]);
}

function obfuscate(code, lang) {
  if (!code) throw new Error('Provide some code first');
  if (lang === 'python') return obfuscatePython(code);
  let out;
  try {
    out = JavaScriptObfuscator.obfuscate(code, {
      compact: true, controlFlowFlattening: true, stringArray: true, stringArrayEncoding: ['base64'],
    }).getObfuscatedCode();
  } catch (e) {
    throw new Error('Could not obfuscate this code: ' + String(e.message).slice(0, 200));
  }
  return build(['**Obfuscated Code**', { sep: true }, { file: { buffer: Buffer.from(out), name: 'obfuscated.js' } }]);
}

function repairJson(src) {
  if (!src) throw new Error('Paste some JSON or upload a file');
  let fixed;
  try { fixed = JSON.stringify(JSON.parse(jsonrepair(src)), null, 2); } catch { throw new Error('Could not repair this JSON'); }
  if (fixed.length <= 3000) return build(['**Repaired JSON**', { sep: true }, { code: fixed, lang: 'json' }]);
  return build(['**Repaired JSON**', { sep: true }, { file: { buffer: Buffer.from(fixed), name: 'repaired.json' } }]);
}

// tools list (panel menu)
const TOOLS = {
  ascii: {
    label: 'Text to ASCII Art', desc: 'Transform text into styled ASCII art',
    start: (i) => i.showModal(modal('ascii', 'Text to ASCII Art',
      textLabel('Text to convert', 'text', { placeholder: 'Type your text here...', max: 15 }))),
  },
  removebg: {
    label: 'Remove Background', desc: 'Upload an image and remove its background',
    start: (i) => i.showModal(modal('removebg', 'Remove Background',
      fileLabel('Image File', 'file', true, 'Select an image (PNG, JPG, JPEG, WEBP). The background will be removed automatically.'))),
  },
  obfuscate: {
    label: 'Obfuscate Code', desc: 'Protect your source code through obfuscation',
    start: (i) => i.reply(ephemeral(build([
      '**Code Obfuscator**', { sep: true }, 'Select the programming language of your code.',
      { row: row(menu('t:obf:lang', 'Choose a programming language', [
        { label: 'JavaScript', description: 'Obfuscate JavaScript code', value: 'js' },
        { label: 'Node.js', description: 'Obfuscate Node.js code', value: 'node' },
      ])) },
    ]))),
  },
  palette: {
    label: 'Extract Palette', desc: 'Upload an image and extract its dominant colors',
    start: (i) => i.showModal(modal('palette', 'Extract Palette',
      fileLabel('Image File', 'file', true, 'Select an image (PNG, JPG, JPEG, WEBP)'))),
  },
  upload: {
    label: 'Upload Image', desc: 'Upload an image to the hosting provider and get a link',
    start: (i) => i.showModal(modal('upload', 'Upload Image',
      fileLabel('Image File', 'file', true, 'Select an image (PNG, JPG, JPEG, WEBP, GIF)'))),
  },
  json: {
    label: 'Repair JSON', desc: 'Fix broken JSON by pasting or uploading a file',
    start: (i) => i.reply(ephemeral(build([
      'Choose how you want to provide broken JSON:', { sep: true },
      { row: row(btn('t:json:paste', 'Paste JSON'), btn('t:json:file', 'Upload File')) },
    ]))),
  },
  password: {
    label: 'Generate Password', desc: 'Create a secure password with customizable options',
    start: (i) => i.reply(ephemeral(build([
      '**Password Generator**', { sep: true }, 'Choose a preset or customize:', { sep: true },
      { row: row(btn('t:pw:strong', 'Strong (16)', ButtonStyle.Primary), btn('t:pw:simple', 'Simple (12)'), btn('t:pw:custom', 'Custom')) },
    ]))),
  },
  qr: {
    label: 'QR Code', desc: 'Generate or read QR codes',
    start: (i) => i.reply(ephemeral(build([
      'What would you like to do?', { sep: true },
      { row: row(btn('t:qr:gen', 'Generate QR Code', ButtonStyle.Primary), btn('t:qr:read', 'Read QR Code')) },
    ]))),
  },
  reminder: {
    label: 'Create Reminder', desc: 'Set a reminder and get pinged at the right time',
    start: (i) => i.showModal(modal('reminder', 'Create Reminder',
      textLabel('What to remind you about?', 'msg', { max: 200, placeholder: 'e.g. Check the pizza in the oven' }),
      textLabel('When?', 'when', { placeholder: 'e.g. 30m, 2h, tomorrow 3pm, 2026-07-15 14:30' }))),
  },
  timestamp: {
    label: 'Generate Timestamp', desc: 'Create a dynamic Discord timestamp from a date',
    start: (i) => i.showModal(modal('timestamp', 'Timestamp Generator',
      textLabel('When? (e.g. 1h30m, 2y, 45m, 1y2mo)', 'when', { placeholder: '1h30m = 1 hour 30 minutes from now', max: 40 }))),
  },
};

// buttons and menus, ids: t:<group>:<action>[:args]
const COMPONENTS = {
  'qr:gen': (i) => i.showModal(modal('qr_gen', 'Generate QR Code',
    textLabel('Text or link', 'text', { placeholder: 'https://example.com', max: 1000 }))),
  'qr:read': (i) => i.showModal(modal('qr_read', 'Read QR Code',
    fileLabel('QR image', 'file', true, 'Select an image that contains a QR code'))),

  'pw:strong': async (i) => {
    recordUse('password', i.user.id);
    await i.update(passwordMessage(makePassword(16, ['lower', 'upper', 'num', 'sym'])));
  },
  'pw:simple': async (i) => {
    recordUse('password', i.user.id);
    await i.update(passwordMessage(makePassword(12, ['lower', 'upper', 'num'])));
  },
  'pw:custom': async (i) => { const em = await toolEmojis(i.client).catch(() => ({})); return i.showModal(modal('pw_custom', 'Custom Password',
    textLabel('Length (8-64)', 'len', { value: '16', max: 2 }),
    selectLabel('Characters', 'sets', [['Lowercase', 'lower', true], ['Uppercase', 'upper', true], ['Numbers', 'num', true], ['Symbols', 'sym', true]], { multi: true, emojis: em }))); },

  'json:paste': (i) => i.showModal(modal('json_paste', 'Paste JSON',
    textLabel('Broken JSON', 'text', { long: true, placeholder: '{name: "x", }' }))),
  'json:file': (i) => i.showModal(modal('json_file', 'Upload JSON File',
    fileLabel('JSON file', 'file', true, 'Select the file that contains the broken JSON'))),

  'obf:lang': (i) => {
    const lang = i.values[0];
    return i.update(build([
      `**Code Obfuscator — ${LANGS[lang] || lang}**`, { sep: true }, 'How would you like to provide your code?',
      { row: row(menu(`t:obf:method:${lang}`, 'Choose input method', [
        { label: 'Write Code', description: 'Type your code directly in a modal', value: 'write' },
        { label: 'Upload File', description: 'Upload a code file', value: 'file' },
      ])) },
    ]));
  },
  'obf:method': (i, [lang]) => (i.values[0] === 'write'
    ? i.showModal(modal(`obf_write:${lang}`, 'Write Code',
      textLabel('Code', 'code', { long: true, placeholder: 'Paste your code here' })))
    : i.showModal(modal(`obf_file:${lang}`, 'Upload Code File',
      fileLabel('Code file', 'file', true, 'Select a .js file')))),

  // ASCII pagination: t:asc:<prev|go|next>:<page>:<text>
  'asc:go': (i, [page, ...text]) => i.update(asciiPage(text.join(':'), +page)),
  'asc:prev': (i, [page, ...text]) => i.update(asciiPage(text.join(':'), +page)),
  'asc:next': (i, [page, ...text]) => i.update(asciiPage(text.join(':'), +page)),
};

// modal submits, ids: modal:<id>[:args]
// single-modal flows: select menu + inputs in one modal (old step-by-step menus are gone)
// text from the text box, or from the uploaded file when the box is empty
const flowText = async (i) => {
  const t = (i.fields.getTextInputValue('text') || '').trim();
  if (t) return t;
  const f = getFile(i, 'file');
  return f ? (await download(f)).toString('utf8').trim() : '';
};
const flowSelect = (i, id) => i.fields.getStringSelectValues(id)?.[0];

// Download Video (yt-dlp + loader.to): الأداة في ملف مستقل، هنا نسجلها بالقائمة
const dlTool = require('./download')({ recordUse });
TOOLS.download = dlTool.tool;

TOOLS.obfuscate.start = async (i) => {
  const em = await toolEmojis(i.client).catch(() => ({}));
  i.showModal(modal('obf', 'Code Obfuscator',
    selectLabel('Language', 'lang', [['JavaScript', 'js', true], ['Python', 'python']], { emojis: em }),
    textLabel('Code', 'text', { long: true, required: false, placeholder: 'Paste your code here...' }),
    fileLabel('Or upload a file', 'file', false, 'Used only when the code box is empty')));
};

TOOLS.qr.start = async (i) => {
  const em = await toolEmojis(i.client).catch(() => ({}));
  i.showModal(modal('qr', 'QR Code',
    selectLabel('What do you want to do?', 'mode', [['Generate QR Code', 'gen', true], ['Read QR Code', 'read']], { emojis: em }),
    textLabel('Text or link (Generate)', 'text', { long: true, required: false, placeholder: 'https://example.com' }),
    fileLabel('QR image (Read)', 'file', false, 'PNG, JPG, JPEG or WEBP')));
};

TOOLS.json.start = (i) => i.showModal(modal('json', 'Repair JSON',
  textLabel('Paste JSON', 'text', { long: true, required: false, placeholder: '{ "broken": true, }' }),
  fileLabel('Or upload a file', 'file', false, 'Used only when the box above is empty')));

TOOLS.password.start = async (i) => {
  const em = await toolEmojis(i.client).catch(() => ({}));
  i.showModal(modal('pw', 'Password Generator',
    selectLabel('Preset', 'preset', [['Strong (16 characters)', 'strong', true], ['Simple (12 characters)', 'simple'], ['Custom', 'custom']], { emojis: em }),
    selectLabel('Characters (Custom only)', 'sets', [['Lowercase', 'lower', true], ['Uppercase', 'upper', true], ['Numbers', 'num', true], ['Symbols', 'sym']], { multi: true, emojis: em }),
    textLabel('Length (Custom only)', 'len', { required: false, placeholder: '8 - 64', max: 2 })));
};

const MODALS = {
  obf: {
    tool: 'obfuscate',
    run: async (i) => i.editReply(obfuscate(await flowText(i), flowSelect(i, 'lang') || 'js')),
  },
  qr: {
    tool: 'qr',
    run: async (i) => {
      if (flowSelect(i, 'mode') === 'read') {
        if (!getFile(i, 'file')) throw new Error('Upload the image that contains the QR code');
        const px = await readPixels(await imageBuffer(i), 1200);
        const res = jsQR(px.data, px.width, px.height);
        if (!res?.data) throw new Error('No QR code found in this image');
        return i.editReply(build(['**QR Code Content**', { sep: true }, { code: res.data.slice(0, 3000).replace(/```/g, "'''") }]));
      }
      const t = (i.fields.getTextInputValue('text') || '').trim();
      if (!t) throw new Error('Enter the text or link you want to turn into a QR code');
      const png = await QRCode.toBuffer(t, { width: 512, margin: 2 });
      return i.editReply(build(['**QR Code**', { sep: true }, { image: { buffer: png, name: 'qr.png' } }]));
    },
  },
  json: {
    tool: 'json',
    run: async (i) => i.editReply(repairJson(await flowText(i))),
  },
  pw: {
    tool: 'password',
    run: (i) => {
      const preset = flowSelect(i, 'preset');
      let len = 16;
      let keys = ['lower', 'upper', 'num', 'sym'];
      if (preset === 'simple') { len = 12; keys = ['lower', 'upper', 'num']; }
      else if (preset === 'custom') {
        len = Math.min(64, Math.max(8, parseInt(i.fields.getTextInputValue('len'), 10) || 16));
        keys = i.fields.getStringSelectValues('sets');
      }
      return i.editReply(passwordMessage(makePassword(len, keys)));
    },
  },
  ascii: {
    tool: 'ascii',
    run: (i) => {
      const text = i.fields.getTextInputValue('text').trim();
      if (!text) throw new Error('Type some text first');
      return i.editReply(asciiPage(text, 1));
    },
  },

  removebg: {
    tool: 'removebg',
    run: async (i) => {
      const out = await removeBackgroundApi(await imageBuffer(i));
      return i.editReply(build([{ image: { buffer: out, name: 'no-bg.png' } }]));
    },
  },

  upload: {
    tool: 'upload',
    run: async (i) => {
      const f = getFile(i, 'file');
      const buf = await imageBuffer(i);
      const name = f.name || 'image.png';
      const url = await uploadToSvif(buf, name);
      let dims = null;
      let ratio = null;
    try {
      const img = await loadImage(buf);
      dims = `${img.width}×${img.height}`;
      const gcd = (a, b) => (b ? gcd(b, a % b) : a);
      const g = gcd(img.width, img.height) || 1;
      ratio = `${img.width / g}:${img.height / g}`;
    } catch { /* unreadable image, skip dimensions/ratio */ }
      const kb = buf.length / 1024;
      const size = kb > 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${kb.toFixed(1)} KB`;
      const ext = (name.split('.').pop() || 'png').toUpperCase();
      return i.editReply(build([
        '**Image Uploaded**',
        { sep: true },
        await uploadInfoText(i, { name, ext, dims, ratio, size, url }),
        { imageUrl: url },
      ]));
    },
  },

  palette: {
    tool: 'palette',
    run: async (i) => {
      const { buffer, colors } = await renderPalette(await imageBuffer(i));
      await i.editReply(toMessage({
        text: colors.map((c) => '`' + hex(c.rgb) + '`').join('  '),
        image: { buffer, name: 'palette.png' },
      }));
    },
  },
  palette_legacy: { // النسخة القديمة (ما عاد تُستخدم، تقدر تحذفها)
    tool: 'palette',
    run: async (i) => {
      const { data } = await readPixels(await imageBuffer(i), 100);
      const buckets = new Map();
      for (let p = 0; p < data.length; p += 4) {
        if (data[p + 3] < 128) continue; // ignore transparent pixels
        const key = (data[p] >> 4) << 8 | (data[p + 1] >> 4) << 4 | (data[p + 2] >> 4);
        const b = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        b.n++; b.r += data[p]; b.g += data[p + 1]; b.b += data[p + 2];
        buckets.set(key, b);
      }
      const colors = [];
      for (const b of [...buckets.values()].sort((a, c) => c.n - a.n)) {
        const c = [b.r, b.g, b.b].map((v) => Math.round(v / b.n));
        if (colors.every((o) => Math.hypot(o[0] - c[0], o[1] - c[1], o[2] - c[2]) > 50)) colors.push(c);
        if (colors.length === 6) break;
      }
      if (!colors.length) throw new Error('No colors found in this image');
      const W = 150, H = 190;
      const cv = createCanvas(W * colors.length, H);
      const x = cv.getContext('2d');
      colors.forEach((c, k) => {
        x.fillStyle = hex(c);
        x.fillRect(k * W, 0, W, H - 44);
        x.fillStyle = '#10131d';
        x.fillRect(k * W, H - 44, W, 44);
        C.text(x, hex(c).toUpperCase(), k * W + W / 2, H - 15, { size: 22, weight: 'bold', align: 'center' });
      });
      return i.editReply(toMessage({
        text: colors.map((c) => '`' + hex(c) + '`').join('  '),
        image: { buffer: cv.toBuffer('image/png'), name: 'palette.png' },
      }));
    },
  },

  qr_gen: {
    tool: 'qr',
    run: async (i) => {
      const t = i.fields.getTextInputValue('text').trim();
      if (!t) throw new Error('Type some text or a link first');
      const png = await QRCode.toBuffer(t, { width: 512, margin: 2 });
      return i.editReply(build([{ image: { buffer: png, name: 'qr.png' } }]));
    },
  },
  qr_read: {
    tool: 'qr',
    run: async (i) => {
      const { data, width, height } = await readPixels(await imageBuffer(i), 1000);
      const res = jsQR(new Uint8ClampedArray(data), width, height);
      if (!res) throw new Error('Could not read a QR code from this image');
      return i.editReply(build(['**QR Code Content**', { sep: true }, { code: res.data.slice(0, 3000) }]));
    },
  },

  pw_custom: {
    tool: 'password',
    run: (i) => {
      const len = Math.min(64, Math.max(8, parseInt(i.fields.getTextInputValue('len'), 10) || 16));
      return i.editReply(passwordMessage(makePassword(len, i.fields.getStringSelectValues('sets'))));
    },
  },

  json_paste: { tool: 'json', run: (i) => i.editReply(repairJson(i.fields.getTextInputValue('text'))) },
  json_file: {
    tool: 'json',
    run: async (i) => {
      const f = getFile(i, 'file');
      if (!f) throw new Error('No file selected');
      return i.editReply(repairJson((await download(f)).toString('utf8')));
    },
  },

  obf_write: { tool: 'obfuscate', run: (i, [lang]) => i.editReply(obfuscate(i.fields.getTextInputValue('code'), lang)) },
  obf_file: {
    tool: 'obfuscate',
    run: async (i, [lang]) => {
      const f = getFile(i, 'file');
      if (!f) throw new Error('No file selected');
      return i.editReply(obfuscate((await download(f)).toString('utf8'), lang));
    },
  },

  timestamp: {
    tool: 'timestamp',
    run: (i) => {
      const p = parseDuration(i.fields.getTextInputValue('when'));
      if (!p) throw new Error('Invalid format. Examples: 1h30m, 2y, 45m, 1y2mo');
      const at = new Date(Date.now() + p.ms);
      const pretty = new Intl.DateTimeFormat('en-US', { timeZone: config.timezone, dateStyle: 'full', timeStyle: 'medium' }).format(at);
      return i.editReply(build([
        `**Timestamp — ${p.label} from now**`, { sep: true }, pretty, { sep: true },
        { code: `<t:${Math.floor(at.getTime() / 1000)}:R>` },
      ]));
    },
  },

  reminder: {
    tool: 'reminder',
    run: (i) => {
      const at = parseWhen(i.fields.getTextInputValue('when'));
      if (!at) throw new Error('Invalid time. Examples: 30m, 2h, tomorrow 3pm, 2026-07-15 14:30');
      if (at <= Date.now()) throw new Error('That time is in the past');
      if (reminders.filter((x) => x.user === i.user.id).length >= MAX_REMINDERS_PER_USER) {
        throw new Error(`You already have ${MAX_REMINDERS_PER_USER} active reminders`);
      }
      const r = {
        id: crypto.randomUUID(), user: i.user.id, channel: i.channelId,
        msg: i.fields.getTextInputValue('msg'), at,
      };
      reminders.push(r); saveReminders(); schedule(r);
      const ts = Math.floor(at / 1000);
      return i.editReply(build(['**Reminder Set**', { sep: true }, `I'll remind you <t:${ts}:R> (<t:${ts}:F>):\n${r.msg}`]));
    },
  },
};

// entry point, returns true if the interaction is ours
async function handle(i) {
  if (i.isStringSelectMenu() && i.customId === 'tool_select') {
    const tool = TOOLS[i.values[0]];
    if (!tool) return false;
    await tool.start(i);
    return true;
  }
  if ((i.isButton() || i.isStringSelectMenu()) && i.customId.startsWith('t:')) {
    const [, group, action, ...args] = i.customId.split(':');
    const fn = COMPONENTS[`${group}:${action}`];
    if (!fn) return false;
    await fn(i, args);
    return true;
  }
  if (i.isModalSubmit() && i.customId === 'modal:download') return dlTool.onSubmit(i);
  if (i.isModalSubmit() && i.customId.startsWith('modal:')) {
    const [, id, ...args] = i.customId.split(':');
    const m = MODALS[id];
    if (!m) return false;
    await i.deferReply({ flags: MessageFlags.Ephemeral }); // only the person who used the tool sees the result
    await m.run(i, args);
    recordUse(m.tool, i.user.id); // recorded only when the tool succeeded
    return true;
  }
  return false;
}

module.exports = { TOOLS, initReminders, recordUse, usageLabel, handle };
