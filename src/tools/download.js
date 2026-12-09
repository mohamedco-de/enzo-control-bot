// أداة Download Video: مودال فيه سلكت منيو (التطبيق + أيقونته) + خانة الرابط، والتحميل عن طريق yt-dlp
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  ModalBuilder, TextInputBuilder, TextInputStyle, LabelBuilder, StringSelectMenuBuilder, MessageFlags,
  ContainerBuilder, SectionBuilder, TextDisplayBuilder, ThumbnailBuilder, SeparatorBuilder, SeparatorSpacingSize,
  MediaGalleryBuilder, MediaGalleryItemBuilder, FileBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder,
} = require('discord.js');
const core = require('../utils/downloader');
const { appEmojis, loadingEmoji } = require('./appIcons');
const { errorMessage } = require('./ui');

// [الاسم، القيمة، الدومينات المسموحة] (other = أي موقع ثاني يدعمه yt-dlp)
const PLATFORMS = [
  ['TikTok', 'tiktok', ['tiktok.com']],
  ['YouTube', 'youtube', ['youtube.com', 'youtu.be']],
  ['Instagram', 'instagram', ['instagram.com']],
  ['Snapchat', 'snapchat', ['snapchat.com']],
  ['Twitter / X', 'twitter', ['twitter.com', 'x.com', 't.co']],
  ['Facebook', 'facebook', ['facebook.com', 'fb.watch', 'fb.com']],
  ['Reddit', 'reddit', ['reddit.com', 'redd.it']],
  ['Twitch', 'twitch', ['twitch.tv']],
  ['Pinterest', 'pinterest', ['pinterest.com', 'pin.it']],
  ['Threads', 'threads', ['threads.net', 'threads.com']],
  ['Vimeo', 'vimeo', ['vimeo.com']],
  ['Dailymotion', 'dailymotion', ['dailymotion.com', 'dai.ly']],
  ['SoundCloud', 'soundcloud', ['soundcloud.com']],
  ['Other', 'other', null],
];

const hostMatches = (url, domains) => {
  if (!domains) return true;
  const h = new URL(url).hostname.toLowerCase();
  return domains.some((d) => h === d || h.endsWith(`.${d}`));
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// رسالة النتيجة كلها داخل كونتينر: أيقونة التطبيق + العنوان، فاصل، الفيديو، فاصل، زر الرابط الأصلي
const VIDEO_EXT = /\.(mp4|mov|webm|m4v)$/i;
const divider = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

const fmtTime = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

// رسالة الانتظار: إيموجي متحرك + اسم التطبيق + عداد الوقت (ينحدّث كل 3 ثواني)
function waitingMessage({ entry, icon, spinner, elapsed }) {
  const head = `${spinner ? `${spinner} ` : ''}**Downloading...**\n-# ${entry[0]} • Elapsed ${fmtTime(elapsed)}`;
  const c = new ContainerBuilder();
  if (icon) {
    c.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(head))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(`https://cdn.discordapp.com/emojis/${icon.id}.png?size=128`)),
    );
  } else {
    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(head));
  }
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(new TextDisplayBuilder().setContent('-# Please wait, the video will appear here when it is ready.'));
  return { flags: MessageFlags.IsComponentsV2, components: [c], allowedMentions: { parse: [] } };
}

function resultMessage({ entry, url, file, size, icon }) {
  const name = path.basename(file);
  const head = `**Download complete**\n-# ${entry[0]} • ${(size / 1048576).toFixed(1)} MB`;
  const c = new ContainerBuilder();
  if (icon) {
    c.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(head))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(`https://cdn.discordapp.com/emojis/${icon.id}.png?size=128`)),
    );
  } else {
    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(head));
  }
  c.addSeparatorComponents(divider());
  if (VIDEO_EXT.test(name)) {
    c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${name}`)));
  } else {
    c.addFileComponents(new FileBuilder().setURL(`attachment://${name}`));
  }
  c.addSeparatorComponents(divider());
  c.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Original link').setURL(url.slice(0, 512)),
    ),
  );
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [c],
    files: [new AttachmentBuilder(file, { name })],
    allowedMentions: { parse: [] },
  };
}

module.exports = ({ recordUse } = {}) => {
  const tool = {
    label: 'Download Video',
    desc: 'Download a video from TikTok, YouTube, Instagram, Snapchat and more',
    start: async (i) => {
      // المودال لازم يفتح خلال 3 ثواني: لو الإيموجيات ما جهزت نفتحه بدونها (وتكمل ترفع بالخلفية)
      const em = await Promise.race([appEmojis(i.client).catch(() => ({})), sleep(1500).then(() => ({}))]);
      return i.showModal(
        new ModalBuilder().setCustomId('modal:download').setTitle('Download Video').addLabelComponents(
          new LabelBuilder().setLabel('App').setStringSelectMenuComponent(
            new StringSelectMenuBuilder().setCustomId('platform').setPlaceholder('Select an app...')
              .setMinValues(1).setMaxValues(1)
              .addOptions(PLATFORMS.map(([label, value]) => {
                const o = { label, value };
                if (em[value]) o.emoji = em[value];
                return o;
              })),
          ),
          new LabelBuilder().setLabel('Video link').setTextInputComponent(
            new TextInputBuilder().setCustomId('link').setStyle(TextInputStyle.Short)
              .setRequired(true).setPlaceholder('https://...').setMaxLength(500),
          ),
        ),
      );
    },
  };

  async function onSubmit(i) {
    const eph = MessageFlags.Ephemeral;
    let platform = 'other';
    try { platform = i.fields.getStringSelectValues('platform')?.[0] || 'other'; } catch { /* ignore */ }
    const entry = PLATFORMS.find((p) => p[1] === platform) || PLATFORMS[PLATFORMS.length - 1];

    const url = core.parseUrl(i.fields.getTextInputValue('link'));
    if (!url) {
      await i.reply({ content: 'Please send a valid public link (starting with https://).', flags: eph });
      return true;
    }
    if (!hostMatches(url, entry[2])) {
      await i.reply({ content: `This link doesn't look like a **${entry[0]}** link. Pick the right app or choose **Other**.`, flags: eph });
      return true;
    }
    if (core.busy.has(i.user.id)) {
      await i.reply({ content: 'You already have a download running, wait for it to finish.', flags: eph });
      return true;
    }

    core.busy.add(i.user.id);
    await i.deferReply({ flags: eph });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-'));

    // رسالة انتظار فيها إيموجي متحرك وعداد، عشان الرد ما يبقى فاضي لين يخلص التحميل
    const started = Date.now();
    const [icons, spinner] = await Promise.all([
      Promise.race([appEmojis(i.client).catch(() => ({})), sleep(1200).then(() => ({}))]),
      Promise.race([loadingEmoji(i.client).catch(() => null), sleep(1200).then(() => null)]),
    ]);
    const view = () => waitingMessage({ entry, icon: icons[entry[1]], spinner, elapsed: Date.now() - started });
    let stopped = false;
    let inflight = Promise.resolve();
    const tick = () => { if (!stopped) inflight = i.editReply(view()).catch(() => {}); };
    const timer = setInterval(tick, 3000);
    const stop = async () => { stopped = true; clearInterval(timer); await inflight; };
    await i.editReply(view()).catch(() => {});
    try {
      await core.ensureBinary().catch(() => {}); // لو فشل تحميل yt-dlp يظل loader.to يشتغل
      core.maybeUpdate();
      const limit = core.maxMB({ guild: i.guild });
      const file = await core.smartDownload(url, limit, dir);
      await stop();
      const size = fs.statSync(file).size;
      if (size > limit * 1024 * 1024) {
        await i.editReply(errorMessage(`The video (${(size / 1048576).toFixed(1)}MB) is larger than the upload limit (${limit}MB).`));
      } else {
        const em = await Promise.race([appEmojis(i.client).catch(() => ({})), sleep(3000).then(() => ({}))]);
        await i.editReply(resultMessage({ entry, url, file, size, icon: em[entry[1]] }));
        try { recordUse?.('download', i.user.id); } catch { /* ignore */ }
      }
    } catch (err) {
      console.error('[download]', err.stderr || err.message);
      await stop();
      await i.editReply(errorMessage(core.friendlyError(err))).catch(() => {});
    } finally {
      stopped = true;
      clearInterval(timer);
      core.busy.delete(i.user.id);
      fs.rm(dir, { recursive: true, force: true }, () => {});
    }
    return true;
  }

  // يرفع أيقونات التطبيقات مسبقاً عند تشغيل البوت
  const warm = (client) => appEmojis(client).catch((e) => console.warn('[download] icons:', e.message));

  return { tool, onSubmit, warm };
};
