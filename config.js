module.exports = {
  prefix: process.env.PREFIX || '-',
  brand: 'Control',

  // التوقيت، تقدر تغيره من .env بـ TIMEZONE
  timezone: process.env.TIMEZONE || 'Asia/Riyadh',

  colors: {
    accent: 0x2f6fe4,
    nitro: '#b6ff3b',
    boost: '#ff6bf0',
    cyan: '#22e5ff',
  },

  // البوت يشتغل بس بهذا السيرفر وهذي الروم
  // لو تبيه يشتغل بكل مكان خلهم فاضيين
  allowedGuildId: process.env.ALLOWED_GUILD_ID || '1439008276892221460',
  allowedChannelIds: (process.env.ALLOWED_CHANNEL_IDS || '1577404341692932106,1559299372431441952').split(',').map((x) => x.trim()).filter(Boolean),

  // روم الفيدباك
  feedbackChannelId: process.env.FEEDBACK_CHANNEL_ID || '1559302353868562564',

  // كم ثانية تنتظر اللعبة بالانضمام، اذا ما بدأت بهالوقت تتوقف وتنتهي
  lobbyTimeout: {
    duel: 120, // الثنائية (xo, شطرنج, حجره, توصيل)
    group: 180, // الجماعية
  },

  // gif يطلع لمن ما عنده نيترو او بوست (لازم رابط مباشر وينتهي بـ .gif)
  noNitroGif: process.env.NO_NITRO_GIF || '',
  noBoostGif: process.env.NO_BOOST_GIF || process.env.NO_NITRO_GIF || '',

  // شارات النيترو، الاشهر من اول اشتراك
  nitroTiers: [
    { key: 'stone', label: 'Stone', months: 0 },
    { key: 'bronze', label: 'Bronze', months: 1 },
    { key: 'silver', label: 'Silver', months: 3 },
    { key: 'gold', label: 'Gold', months: 6 },
    { key: 'platinum', label: 'Platinum', months: 12 },
    { key: 'diamond', label: 'Diamond', months: 24 },
    { key: 'emerald', label: 'Emerald', months: 36 },
    { key: 'ruby', label: 'Ruby', months: 60 },
    { key: 'opal', label: 'Opal', months: 72 },
  ],

  // شارات البوست
  boostTiers: [
    { key: '1m', label: '1 Month', months: 0 },
    { key: '2m', label: '2 Months', months: 2 },
    { key: '3m', label: '3 Months', months: 3 },
    { key: '6m', label: '6 Months', months: 6 },
    { key: '9m', label: '9 Months', months: 9 },
    { key: '12m', label: '12 Months', months: 12 },
    { key: '15m', label: '15 Months', months: 15 },
    { key: '18m', label: '18 Months', months: 18 },
    { key: '24m', label: '24 Months', months: 24 },
  ],

  // شارات النشاط الجديدة (أوامر: ساعات / لعب / بث). الحدود تقريبية، تعدّلها من هنا لو عرفت الأرقام الرسمية
  // key = اسم ملف الصورة بـ assets/badges/misc ، label = الاسم بالعربي ، min = الحد الأدنى للمستوى
  levelBadges: {
    gameTime: {
      title: 'Game Time', tag: 'PLAY TIME BADGES', color: '#3bd6ff', unit: 'ساعة',
      tiers: [
        { key: 'casual', label: 'Casual', min: 1 }, { key: 'recreational', label: 'Recreational', min: 5 },
        { key: 'dedicated', label: 'Dedicated', min: 20 }, { key: 'committed', label: 'Committed', min: 75 },
        { key: 'serious', label: 'Serious', min: 150 }, { key: 'devoted', label: 'Devoted', min: 300 },
        { key: 'seasoned', label: 'Seasoned', min: 500 }, { key: 'ironclad', label: 'Ironclad', min: 1000 },
        { key: 'unshakeable', label: 'Unshakeable', min: 2000 }, { key: 'eternal', label: 'Eternal', min: 5000 },
      ],
    },
    gameVariety: {
      title: 'Game Variety', tag: 'GAME VARIETY BADGES', color: '#ffb23b', unit: 'لعبة',
      tiers: [
        { key: 'sampler', label: 'Sampler', min: 2 }, { key: 'dabbler', label: 'Dabbler', min: 5 },
        { key: 'enthusiast', label: 'Enthusiast', min: 10 }, { key: 'ranger', label: 'Ranger', min: 15 },
        { key: 'explorer', label: 'Explorer', min: 20 }, { key: 'adventurer', label: 'Adventurer', min: 30 },
        { key: 'voyager', label: 'Voyager', min: 40 }, { key: 'maverick', label: 'Maverick', min: 60 },
        { key: 'polymath', label: 'Polymath', min: 80 }, { key: 'universalist', label: 'Universalist', min: 100 },
      ],
    },
    streaming: {
      title: 'Streaming', tag: 'STREAMING BADGES', color: '#b06bff', unit: 'ساعة',
      tiers: [
        { key: 'newcomer', label: 'Newcomer', min: 1 }, { key: 'fledgling', label: 'Fledgling', min: 5 },
        { key: 'breakout', label: 'Breakout', min: 20 }, { key: 'standout', label: 'Standout', min: 75 },
        { key: 'trendsetter', label: 'Trendsetter', min: 150 }, { key: 'headliner', label: 'Headliner', min: 300 },
        { key: 'star', label: 'Star', min: 500 }, { key: 'sensation', label: 'Sensation', min: 1000 },
        { key: 'visionary', label: 'Visionary', min: 2000 }, { key: 'phenomenon', label: 'Phenomenon', min: 5000 },
      ],
    },
    gifting: {
      title: 'Gifting', tag: 'GIFTING BADGES', color: '#ff6b8a', unit: 'هدية',
      tiers: [
        { key: 'patron', label: 'Patron', min: 1 }, { key: 'champion', label: 'Champion', min: 2 },
        { key: 'luminary', label: 'Luminary', min: 3 }, { key: 'icon', label: 'Icon', min: 6 },
        { key: 'hero', label: 'Hero', min: 10 }, { key: 'legend', label: 'Legend', min: 20 },
      ],
    },
  },
};
