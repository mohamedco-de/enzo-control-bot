const {
  AttachmentBuilder, ContainerBuilder, TextDisplayBuilder, SeparatorBuilder,
  SeparatorSpacingSize, MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');
const config = require('../config');

// أزرار روابط (زر تحميل): [{ label, url, emoji }]
function linkRow(buttons) {
  const row = new ActionRowBuilder();
  for (const b of buttons.slice(0, 5)) {
    const btn = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(b.label).setURL(b.url);
    if (b.emoji) btn.setEmoji(b.emoji);
    row.addComponents(btn);
  }
  return row;
}

function cardMessage({ title, buffer, filename, accent = config.colors.accent, note, badgeLine, brandEmoji, buttons }) {
  // بدون كونتنر: كل شي (العنوان + الصورة + النص) مباشرة بالرسالة
  const parts = [];
  // عرض العنوان فقط بدون سطر اسم البوت أو أيقونة السيرفر.
  if (title) parts.push(new TextDisplayBuilder().setContent(`## ${title}`));
  parts.push(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${filename}`)));
  if (note) parts.push(new TextDisplayBuilder().setContent(note));
  // سطر الإيموجي (أيقونة السيرفر) + شارات العضو، بدون اسم البوت
  const footer = badgeLine || ''; // بدون أيقونة السيرفر
  // خط فاصل تحت الصورة، وتحته البدجات
  if (footer) {
    parts.push(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
    parts.push(new TextDisplayBuilder().setContent(footer));
  }
  if (buttons?.length) parts.push(linkRow(buttons));

  return {
    flags: MessageFlags.IsComponentsV2,
    components: parts,
    files: [new AttachmentBuilder(buffer, { name: filename })],
    allowedMentions: { repliedUser: false },
  };
}

function simpleMessage(text, accent = 0xed4245) {
  const container = new ContainerBuilder()
    .setAccentColor(accent)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
  return { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: { repliedUser: false } };
}

// رسالة "اشحت" + gif (الـ gif اختياري: لو ما فيه رابط تطلع الرسالة نص بس)
function gifMessage(text, gifUrl, accent = 0xed4245) {
  const container = new ContainerBuilder()
    .setAccentColor(accent)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
  if (gifUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(gifUrl)),
    );
  }
  return { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: { repliedUser: false } };
}

module.exports = { cardMessage, simpleMessage, gifMessage };
