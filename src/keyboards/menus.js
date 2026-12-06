const { Markup } = require('telegraf');

const MENU_BUTTONS = {
  SEARCH: '🔍 Qidiruv',
  ALL_ANIME: '🎬 Barcha animelar',
  RECENT: '🔥 Yangi qo‘shilganlar',
  TOP: '🏆 Top animelar',
  GENRES: '🎭 Janrlar / Status',
  FAVORITES: '⭐️ Saqlanganlar',
  SUPPORT: '📩 Murojaat / Buyurtma',
  ABOUT: 'ℹ️ Biz haqimizda',
};

function mainMenuKeyboard() {
  return Markup.keyboard([
    [MENU_BUTTONS.SEARCH, MENU_BUTTONS.ALL_ANIME],
    [MENU_BUTTONS.RECENT, MENU_BUTTONS.TOP],
    [MENU_BUTTONS.GENRES, MENU_BUTTONS.FAVORITES],
    [MENU_BUTTONS.SUPPORT, MENU_BUTTONS.ABOUT],
  ]).resize();
}

function adminMenuKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('➕ Yangi anime', 'adm:add_anime'),
      Markup.button.callback('✏️ Tahrirlash', 'adm:edit_anime'),
    ],
    [
      Markup.button.callback('🎞 Qism qo‘shish', 'adm:add_ep'),
      Markup.button.callback('📦 Seriyalab yuklash', 'adm:bulk_ep'),
    ],
    [
      Markup.button.callback('📢 Kanalga post', 'adm:channel_post'),
      Markup.button.callback('🗑 O‘chirish', 'adm:delete'),
    ],
    [
      Markup.button.callback('🔒 Majburiy obuna', 'adm:channels'),
      Markup.button.callback('🗄 Baza-kanal', 'adm:base_ch'),
    ],
    [
      Markup.button.callback('🛡 Himoya (Protect)', 'adm:protect'),
      Markup.button.callback('🚧 Texnik rejim', 'adm:maintenance'),
    ],
    [
      Markup.button.callback('👥 Admin / Ban', 'adm:users_admins'),
      Markup.button.callback('💾 Baza Backup', 'adm:backup'),
    ],
    [
      Markup.button.callback('📊 Statistika / Top', 'adm:stats'),
      Markup.button.callback('📣 Xabar yuborish', 'adm:broadcast'),
    ],
  ]);
}

function cancelAdminKeyboard() {
  return Markup.inlineKeyboard([[Markup.button.callback('❌ Bekor qilish', 'adm:cancel')]]);
}

function buildAnimeListKeyboard(animes, page = 0, pageSize = 8, prefix = 'catalog') {
  const totalPages = Math.max(1, Math.ceil(animes.length / pageSize));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = animes.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const rows = slice.map((a) => [
    Markup.button.callback(
      `🎬 ${a.title} [${a.code}] (${(a.episodes || []).length} qism)`,
      `anime:${a.code}`
    ),
  ]);

  if (totalPages > 1) {
    const navRow = [];
    if (safePage > 0) {
      navRow.push(Markup.button.callback('⬅️ Oldingi', `${prefix}:page:${safePage - 1}`));
    }
    navRow.push(Markup.button.callback(`${safePage + 1}/${totalPages}`, 'noop'));
    if (safePage < totalPages - 1) {
      navRow.push(Markup.button.callback('Keyingi ➡️', `${prefix}:page:${safePage + 1}`));
    }
    rows.push(navRow);
  }

  return Markup.inlineKeyboard(rows);
}

function buildEpisodesKeyboard(anime, page = 0, { isFav = false, lastEp = null } = {}, pageSize = 15) {
  const episodes = anime.episodes || [];
  const totalPages = Math.max(1, Math.ceil(episodes.length / pageSize));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = episodes.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const rows = [];

  if (lastEp && episodes.some((e) => e.number === lastEp)) {
    rows.push([
      Markup.button.callback(`▶️ Davom ettirish (${lastEp}-qism)`, `ep:${anime.code}:${lastEp}`),
    ]);
  }

  for (let i = 0; i < slice.length; i += 3) {
    const chunk = slice.slice(i, i + 3).map((ep) =>
      Markup.button.callback(`${ep.number}-qism`, `ep:${anime.code}:${ep.number}`)
    );
    rows.push(chunk);
  }

  if (totalPages > 1) {
    const navRow = [];
    if (safePage > 0) {
      navRow.push(Markup.button.callback('⬅️', `anime_page:${anime.code}:${safePage - 1}`));
    }
    navRow.push(Markup.button.callback(`${safePage + 1}/${totalPages}`, 'noop'));
    if (safePage < totalPages - 1) {
      navRow.push(Markup.button.callback('➡️', `anime_page:${anime.code}:${safePage + 1}`));
    }
    rows.push(navRow);
  }

  rows.push([
    Markup.button.callback(isFav ? '✅ Saqlangan' : '⭐️ Saqlash', `fav:${anime.code}`),
    Markup.button.callback('🔙 Barcha animelar', 'catalog:page:0'),
  ]);

  return Markup.inlineKeyboard(rows);
}

function buildQualityKeyboard(animeCode, ep) {
  const rows = ep.qualities.map((q, idx) => [
    Markup.button.callback(`📺 ${q.quality}`, `watch:${animeCode}:${ep.number}:${idx}`),
  ]);
  rows.push([Markup.button.callback('🔙 Qismlarga qaytish', `anime:${animeCode}`)]);
  return Markup.inlineKeyboard(rows);
}

function buildGenresKeyboard(genres) {
  const rows = [
    [
      Markup.button.callback('🟢 Ongoing (Davom etmoqda)', 'status:Ongoing'),
      Markup.button.callback('✅ Tugallangan', 'status:Tugallangan'),
    ],
  ];

  for (let i = 0; i < genres.length; i += 2) {
    const chunk = genres.slice(i, i + 2).map((g) =>
      Markup.button.callback(`🎭 ${g}`, `genre:${g}`)
    );
    rows.push(chunk);
  }

  return Markup.inlineKeyboard(rows);
}

module.exports = {
  MENU_BUTTONS,
  mainMenuKeyboard,
  adminMenuKeyboard,
  cancelAdminKeyboard,
  buildAnimeListKeyboard,
  buildEpisodesKeyboard,
  buildQualityKeyboard,
  buildGenresKeyboard,
};
