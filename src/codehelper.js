// فاحص الكود (بدون AI)، تلقائي وبدون أوامر، بروم الفاحص
// العضو يرسل كود (كتلة ```، ملف أو أكثر، أو كود ملصوق):
//   1) البوت يقرأه ويحفظ نسخة (الأسرار مخفية) بـ data/codechecks.json ويحذف رسالة العضو
//   2) يرسل ملخص قصير: سليم · مشتبه · غير مفحوص (بأيقونات مخصصة)، وتحته سطر لكل ملف فيه مشكلة
//   3) العضو يعدّل كوده ويرسله من جديد
// الكود ما ينشغل أبداً، يتفحص كنص بس. ملفات .env والمفاتيح ما تنقرأ ولا تنحفظ (مستثناة).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const config = require('../config');
const { simpleMessage } = require('./ui');

const CHECKER_CHANNEL = process.env.CODE_CHECKER_CHANNEL_ID || '';
const STORE = path.join(__dirname, '..', 'data', 'codechecks.json');
const KEEP = 100;
const MAX_CODE = 200000;
const MAX_FILE = 300 * 1024;
const MAX_LINES = 15;
const TEXT_EXT = /\.(js|mjs|cjs|ts|jsx|tsx|json|py|txt|html|css|java|c|cpp|cs|go|rs|php|rb|sh|sql|lua|kt|swift|vue|dart|yml|yaml|md)$/i;
const EXCLUDE = /^\.?env(\.[\w.-]+)?$|\.env$|\.(pem|key|p12|pfx)$|^package-lock\.json$|^yarn\.lock$|^pnpm-lock\.yaml$/i;
const PLACEHOLDER = /your|token_here|xxxx|\*{3}|example|changeme|<.*>|process\.env|^\.{3}$|^\[مخفي\]$/i;

// ---------- قراءة المدخلات ----------
async function readAttachment(a) {
  const res = await fetch(a.url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.text()).replace(/\s+$/, '');
}

function looksLikeCode(content) {
  if (/```/.test(content)) return true;
  if (detect('', content) === 'other') return false;
  return content.includes('\n') || /[(){};=]/.test(content);
}

// يرجّع قائمة وحدات: { name, lang, code } أو { name, skip: 'السبب' }
async function gather(message) {
  const units = [];
  for (const a of message.attachments.values()) {
    const name = a.name || 'file';
    if (EXCLUDE.test(name)) { units.push({ name, skip: 'مستثنى', env: /env/i.test(name) }); continue; }
    if (!TEXT_EXT.test(name) && !(a.contentType || '').startsWith('text/')) continue; // صور وغيرها: نتجاهلها
    if (a.size > MAX_FILE) { units.push({ name, skip: 'كبير (+300KB)' }); continue; }
    try {
      const code = await readAttachment(a);
      if (code) units.push({ name, lang: (name.split('.').pop() || '').toLowerCase(), code });
    } catch (e) {
      console.error('[codehelper] attachment:', e.message);
      units.push({ name, skip: 'تعذّرت القراءة' });
    }
  }
  const content = message.content || '';
  if (content && looksLikeCode(content)) {
    const blocks = [...content.matchAll(/```([\w+#-]*)\n?([\s\S]*?)```/g)].filter((b) => b[2].trim());
    if (blocks.length) {
      blocks.forEach((b, i) => units.push({
        name: blocks.length > 1 ? `كتلة ${i + 1}` : 'الكود', lang: b[1] || '', code: b[2].replace(/\s+$/, ''),
      }));
    } else units.push({ name: 'الكود', lang: '', code: content.trim() });
  }
  return units;
}

// ---------- تحديد اللغة ----------
function detect(lang, code) {
  const l = String(lang || '').toLowerCase();
  if (['js', 'javascript', 'mjs', 'cjs', 'node', 'nodejs', 'jsx'].includes(l)) return 'js';
  if (l === 'json') return 'json';
  if (['py', 'python'].includes(l)) return 'py';
  if (l) return 'other';
  if (/^\s*[[{]/.test(code)) { try { JSON.parse(code); return 'json'; } catch { /* مو جيسون */ } }
  if (/\b(const|let|function|require\(|=>|console\.log|module\.exports)\b/.test(code)) return 'js';
  if (/^\s*(def |from \w+ import |import \w+\s*$|print\()/m.test(code)) return 'py';
  return 'other';
}

// ---------- فحص الصياغة ----------
function jsAttempt(src) {
  try { new vm.Script(src, { filename: 'code.js' }); return null; } catch (e) { return e; }
}

function jsCheck(code) {
  let err = jsAttempt(code);
  if (!err) return { ok: true };
  // import/export أو await برا دالة: نجرب نلفّها بدالة async (بدون ما نغيّر ترقيم الأسطر)
  if (/import|export|await|reserved/i.test(err.message)) {
    const blank = (m) => m.replace(/[^\n]/g, '');
    const src = code
      .replace(/^\s*import\s[\s\S]*?from\s*['"][^'"]+['"];?/gm, blank)
      .replace(/^\s*import\s*['"][^'"]+['"];?/gm, blank)
      .replace(/\bexport\s+default\s+/g, '')
      .replace(/\bexport\s+(?=(?:const|let|var|function|class|async)\b)/g, '');
    const err2 = jsAttempt(`(async()=>{${src}\n})`);
    if (!err2) return { ok: true };
    err = err2;
  }
  const m = String(err.stack || '').match(/^code\.js:(\d+)/m);
  return { ok: false, line: m ? Number(m[1]) : null };
}

function jsonCheck(code) {
  try { JSON.parse(code); return { ok: true }; } catch (e) {
    let line = null;
    const a = e.message.match(/line (\d+)/i);
    const b = e.message.match(/position (\d+)/i);
    if (a) line = Number(a[1]);
    else if (b) line = code.slice(0, Number(b[1])).split('\n').length;
    return { ok: false, line };
  }
}

function pyCheck(code) {
  const script = 'import ast,sys\ntry:\n    ast.parse(sys.stdin.read())\nexcept SyntaxError as e:\n    print(e.lineno)';
  const r = spawnSync('python3', ['-c', script], { input: code, encoding: 'utf8', timeout: 4000 });
  if (r.error || r.status !== 0) return null; // python مو موجود: نتخطى الصياغة
  const out = (r.stdout || '').trim();
  return out ? { ok: false, line: Number(out) || null } : { ok: true };
}

// ---------- القواعد ----------
// lvl: 3 خطير، 2 تحذير، 1 ملاحظة | secret: نخفيه من النسخة المحفوظة | skipIf: لا تنطبق لو قاعدة ثانية انطبقت على نفس السطر
const RULES = [
  { id: 'discord-token', lvl: 3, secret: true, short: 'توكن بوت ظاهر', re: /[MNO][A-Za-z\d_-]{23,25}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,40}/ },
  { id: 'webhook', lvl: 3, secret: true, short: 'ويب هوك مكشوف', re: /discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+/i },
  { id: 'gemini-key', lvl: 3, secret: true, short: 'مفتاح Gemini ظاهر', re: /AIza[\w-]{35}/ },
  { id: 'openai-key', lvl: 3, secret: true, short: 'مفتاح API ظاهر', re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/ },
  { id: 'github-token', lvl: 3, secret: true, short: 'توكن GitHub ظاهر', re: /\bgh[pousr]_[A-Za-z0-9]{30,}/ },
  { id: 'mongo-uri', lvl: 3, secret: true, short: 'رابط قاعدة بيانات فيه باسوورد', re: /mongodb(?:\+srv)?:\/\/[^:\s'"`]+:[^@\s'"`]+@/i },
  { id: 'login-literal', lvl: 3, secret: true, skipIf: 'discord-token', short: 'توكن مكتوب بـ login()', val: 1,
    re: /\.login\(\s*['"`]([^'"`]{20,})['"`]\s*\)/, ok: (m) => !PLACEHOLDER.test(m[1]) },
  { id: 'grabber', lvl: 3, short: 'نمط سرقة توكنات', re: /leveldb|Local Storage|Login Data|User Data[\\/]Default|discord[\\/]Local/i },
  { id: 'iplogger', lvl: 3, short: 'رابط تتبع IP', re: /grabify|iplogger|2no\.co|yip\.su|blasze|stopify\.co|leancoding/i },
  { id: 'rm-rf', lvl: 3, short: 'أمر حذف خطير', re: /rm\s+-rf|format\s+c:|del\s+\/[fsq]/i },
  { id: 'hard-secret', lvl: 2, secret: true, skipIf: 'discord-token', short: 'سر مكتوب بالكود', val: 1,
    re: /\b(?:token|secret|password|passwd|api[_-]?key|apikey)\b\s*[:=]\s*['"`]([^'"`\s]{8,})['"`]/i, ok: (m) => !PLACEHOLDER.test(m[1]) },
  { id: 'eval', lvl: 2, short: 'eval', re: /\beval\s*\(|new\s+Function\s*\(/ },
  { id: 'child-process', lvl: 2, short: 'تشغيل أوامر نظام', re: /child_process|\bexecSync\s*\(|\bspawnSync\s*\(/ },
  { id: 'obfuscated', lvl: 2, short: 'كود مشفّر', re: /\b_0x[a-f\d]{4,}/i },
  { id: 'token-log', lvl: 2, short: 'يطبع التوكن', re: /console\.\w+\(.*(?:client\.token|process\.env\.\w*TOKEN)/i },
  { id: 'admin-invite', lvl: 2, short: 'دعوة بوت Administrator', re: /oauth2\/authorize[^\s'"`]*permissions=(?:8|2147483647)\b/i },
  { id: 'old-message-event', lvl: 2, short: "حدث 'message' قديم", re: /\.on\(\s*['"]message['"]/ },
  { id: 'v13-names', lvl: 2, short: 'أسماء v13 قديمة', re: /\bMessageEmbed\b|\bMessageActionRow\b|\bMessageButton\b|\bMessageSelectMenu\b/ },
  { id: 'old-intents', lvl: 2, short: 'Intents.FLAGS قديم', re: /Intents\.FLAGS/ },
  { id: 'client-no-intents', lvl: 2, short: 'Client بدون intents', re: /new\s+(?:Discord\.)?Client\(\s*\)/ },
  { id: 'invite', lvl: 1, short: 'رابط دعوة سيرفر', re: /(?:discord\.gg|discord(?:app)?\.com\/invite)\/[\w-]+/i },
  { id: 'shortener', lvl: 1, short: 'رابط مختصر', re: /\b(?:bit\.ly|tinyurl\.com|cutt\.ly|is\.gd|shorturl\.at|t\.ly|rb\.gy)\/\S+/i },
  { id: 'file-delete', lvl: 1, short: 'حذف ملفات', re: /\b(?:rmSync|rmdirSync|unlinkSync|rmdir|unlink)\s*\(/ },
];

// يخفي الأسرار من النسخة المحفوظة
function redact(code) {
  return code.split('\n').map((line) => {
    if (line.length > 5000) return line;
    let l = line;
    for (const r of RULES) {
      if (!r.secret) continue;
      const m = l.match(r.re);
      if (!m || (r.ok && !r.ok(m))) continue;
      const raw = m[r.val || 0];
      if (raw && l.includes(raw)) l = l.split(raw).join('[مخفي]');
    }
    return l;
  }).join('\n');
}

function scan(code, kind) {
  const found = new Map(); // id -> { rule, lines:[] }
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 5000) continue;
    const fired = new Set();
    for (const r of RULES) {
      if (r.skipIf && fired.has(r.skipIf)) continue;
      const m = line.match(r.re);
      if (!m || (r.ok && !r.ok(m))) continue;
      fired.add(r.id);
      if (!found.has(r.id)) found.set(r.id, { rule: r, lines: [] });
      found.get(r.id).lines.push(i + 1);
    }
  }
  // فحوصات على الكود كامل (الناقص المهم بس)
  const whole = [];
  if (kind === 'js' && /GatewayIntentBits/.test(code)) {
    if (/(?:message|msg|m)\.content\b/.test(code) && !/MessageContent/.test(code)) whole.push('MessageContent intent ناقص');
    if (/messageCreate|MessageCreate/.test(code) && !/GuildMessages/.test(code)) whole.push('GuildMessages intent ناقص');
  }
  return { found: [...found.values()], whole };
}

// تحليل وحدة وحدة
function analyze(u) {
  if (u.skip) return u;
  const code = u.code.length > MAX_CODE ? u.code.slice(0, MAX_CODE) : u.code;
  const kind = detect(u.lang, code);
  let syn = null;
  if (kind === 'js') syn = jsCheck(code);
  else if (kind === 'json') syn = jsonCheck(code);
  else if (kind === 'py') syn = pyCheck(code);

  const issues = [];
  if (syn && syn.ok === false) issues.push(`خطأ صياغة${syn.line ? ` (س${syn.line})` : ''}`);
  const { found, whole } = scan(code, kind);
  found.sort((a, b) => b.rule.lvl - a.rule.lvl || a.lines[0] - b.lines[0]);
  for (const f of found) issues.push(`${f.rule.short} (س${f.lines.slice(0, 3).join('،')})`);
  issues.push(...whole);

  return {
    name: u.name, kind, total: code.split('\n').length, issues,
    secret: found.some((f) => f.rule.secret && f.rule.lvl === 3),
    safe: redact(code),
  };
}

// ---------- الحفظ ----------
function keep(entries) {
  try {
    let list = [];
    try { list = JSON.parse(fs.readFileSync(STORE, 'utf8')); } catch { /* أول مرة */ }
    list.push(...entries);
    if (list.length > KEEP) list = list.slice(-KEEP);
    fs.mkdirSync(path.dirname(STORE), { recursive: true });
    const tmp = `${STORE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(list));
    fs.renameSync(tmp, STORE);
  } catch (e) { console.error('[codehelper] keep:', e.message); }
}

// ---------- التقرير ----------
const fmt = (n) => `\`${String(n).replace(/`/g, "'")}\``;

function buildText(userId, res, deleted) {
  const done = res.filter((r) => !r.skip);
  const bad = done.filter((r) => r.issues.length);
  const skipped = res.filter((r) => r.skip);
  const okCount = done.length - bad.length;

  const I = require('./icons');
  let text = `<@${userId}>\n${I.t('ok', `${okCount} سليم`)}  ·  ${I.t('no', `${bad.length} مشتبه`)}  ·  ${I.t('warn', `${skipped.length} غير مفحوص`)}`;

  const detail = [
    ...bad.map((r) => I.t('no', `${fmt(r.name)} — ${r.issues.slice(0, 4).join('، ')}${r.issues.length > 4 ? ` +${r.issues.length - 4}` : ''}`)),
    ...skipped.map((r) => I.t('warn', `${fmt(r.name)} — ${r.skip}`)),
  ];
  if (detail.length) {
    text += `\n\n${detail.slice(0, MAX_LINES).join('\n')}`;
    if (detail.length > MAX_LINES) text += `\n+${detail.length - MAX_LINES} غيرها`;
  }

  if (done.some((r) => r.secret)) text += `\n\n${I.t('key', 'فيه سر ظاهر، اعتبره مسرّب وسوّ له Reset.')}`;
  else if (skipped.some((r) => r.env)) text += `\n\n${I.t('key', 'رفعت ملف .env: لو فيه أسرار حقيقية اعتبرها مسرّبة وسوّ لها Reset.')}`;
  if (!deleted) text += '\n-# ما قدرت أحذف رسالتك (أحتاج صلاحية Manage Messages).';
  return text;
}

// ---------- المعالج ----------
async function onMessage(message) {
  if (!message.guild || message.author.bot || message.system) return false;
  if (config.allowedGuildId && message.guildId !== config.allowedGuildId) return false;
  if (!CHECKER_CHANNEL || message.channelId !== CHECKER_CHANNEL) return false;

  let units;
  try {
    units = await gather(message);
  } catch (e) {
    console.error('[codehelper] gather:', e.message);
    return false;
  }
  if (!units.length) return false; // سوالف عادية، ما نتدخل

  // نحذف رسالة العضو بعد ما قرأنا الملفات (مرفقات ديسكورد تموت مع حذف الرسالة)
  const deleted = await message.delete().then(() => true).catch(() => false);
  const res = units.map(analyze);

  keep(res.filter((r) => !r.skip).map((r) => ({
    at: new Date().toISOString(), user: message.author.id, name: message.author.username,
    file: r.name, lang: r.kind, lines: r.total, issues: r.issues, code: r.safe.slice(0, 50000),
  })));

  try {
    const payload = { ...simpleMessage(buildText(message.author.id, res, deleted)), allowedMentions: { users: [message.author.id], repliedUser: false } };
    if (deleted) await message.channel.send(payload);
    else await message.reply(payload);
  } catch (e) {
    console.error('[codehelper] send:', e);
  }
  return true;
}

module.exports = { onMessage };
