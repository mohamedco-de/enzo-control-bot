// تعطيل إضافة اسم البوت وأيقونة السيرفر تلقائيًا إلى الرسائل.
// تبقى العلامات التجارية المكتوبة يدويًا داخل التصاميم كما هي.
const config = require('../config');
const state = { iconUrl: null, emoji: null };

function install() {
  // لا نعدّل EmbedBuilder أو ContainerBuilder على مستوى المشروع.
}

async function init() {
  state.iconUrl = null;
  state.emoji = null;
}

function line() {
  return '';
}

module.exports = { install, init, line, state };
