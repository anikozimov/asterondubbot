const { Markup } = require('telegraf');
const { BOT_NAME, ABOUT_TEXT } = require('../config');
const db = require('../services/db');
const { ensureSubscribed } = require('../middlewares/subscription');
const {
  MENU_BUTTONS,
  mainMenuKeyboard,
  buildAnimeListKeyboard,
  buildEpisodesKeyboard,
  buildQualityKeyboard,
  buildGenresKeyboard,
} = require('../keyboards/menus');

const userSupportStates = new Set();

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatAnimeCaption(anime) {
  const episodes = anime.episodes || [];
  const epCount = episodes.length;
  const qualities = new Set();
  episodes.forEach((ep) => ep.qualities.forEach((q) => qualities.add(q.quality)));
  const qualityText = qualities.size > 0 ? Array.from(qualities).join(', ') : 'Hali qo‘shilmagan';

  return (
    `🎬 <b>${escapeHtml(anime.title)}</b>\n` +
    `🔢 <b>Kod:</b> <code>${escapeHtml(anime.code)}</code>\n` +
    `🎭 <b>Janr:</b> ${escapeHtml(anime.genre || 'Noma’lum')}\n` +
    `📌 <b>Holati:</b> ${escapeHtml(anime.status || 'Ongoing')}\n` +
    `🎞 <b>Qismlar soni:</b> ${epCount} ta\n` +
    `📺 <b>Sifatlar:</b> ${escapeHtml(qualityText)}\n` +
    `👁 <b>Ko‘rishlar:</b> ${anime.views || 0}\n` +
    (anime.description ? `\n📝 ${escapeHtml(anime.description)}\n` : '') +
    `\n` +
    (epCount > 0 ? '👇 Kerakli qismni tanlang:' : '⏳ Tez orada qismlar qo‘shiladi.')
  );
}

async function showAnimeCard(ctx, anime, page = 0, edit = false) {
  const userId = ctx.from?.id;
  const [isFav, lastEp] = userId
    ? await Promise.all([
        db.isFavorite(userId, anime.code),
        db.getLastWatchedEpisode(userId, anime.code),
      ])
    : [false, null];

  const caption = formatAnimeCaption(anime);
  const keyboard = buildEpisodesKeyboard(anime, page, { isFav, lastEp });

  if (edit && ctx.callbackQuery) {
    try {
      if (ctx.callbackQuery.message?.photo) {
        await ctx.editMessageCaption(caption, { parse_mode: 'HTML', ...keyboard });
        return;
      }
      await ctx.editMessageText(caption, { parse_mode: 'HTML', ...keyboard });
      return;
    } catch {}
  }

  if (anime.posterFileId) {
    await ctx.replyWithPhoto(anime.posterFileId, {
      caption,
      parse_mode: 'HTML',
      ...keyboard,
    });
  } else {
    await ctx.reply(caption, {
      parse_mode: 'HTML',
      ...keyboard,
    });
  }
}

async function sendEpisodeVideo(ctx, anime, ep, qualityIdx = 0) {
  const q = ep.qualities[qualityIdx] || ep.qualities[0];
  if (!q) {
    return ctx.answerCbQuery('Bu qism uchun video topilmadi.', { show_alert: true });
  }

  if (ctx.from?.id) {
    await db.setWatchHistory(ctx.from.id, anime.code, ep.number);
  }
  await db.incrementAnimeViews(anime.code);

  const navButtons = [];
  const prevEp = anime.episodes.find((e) => e.number === ep.number - 1);
  const nextEp = anime.episodes.find((e) => e.number === ep.number + 1);

  if (prevEp) {
    navButtons.push(
      Markup.button.callback(`⬅️ ${prevEp.number}-qism`, `ep:${anime.code}:${prevEp.number}`)
    );
  }
  if (nextEp) {
    navButtons.push(
      Markup.button.callback(`${nextEp.number}-qism ➡️`, `ep:${anime.code}:${nextEp.number}`)
    );
  }

  const rows = [];
  if (navButtons.length > 0) rows.push(navButtons);
  rows.push([
    Markup.button.callback('⚠️ Xato haqida xabar', `report:${anime.code}:${ep.number}`),
    Markup.button.callback('🔙 Anime menyusi', `anime:${anime.code}`),
  ]);

  const caption =
    `🎬 <b>${escapeHtml(anime.title)}</b>\n` +
    `📌 <b>${ep.number}-qism</b> | 📺 <b>${escapeHtml(q.quality)}</b>\n` +
    `🔢 Kod: <code>${escapeHtml(anime.code)}</code>`;

  const { protectContent } = await db.getSettings();

  await ctx.replyWithVideo(q.fileId, {
    caption,
    parse_mode: 'HTML',
    supports_streaming: true,
    protect_content: protectContent,
    ...Markup.inlineKeyboard(rows),
  });
}

async function notifyAdmins(ctx, text, userId) {
  const admins = await db.getAdminIds();
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('✍️ Javob yozish', `adm:reply_user:${userId}`)],
  ]);
  for (const adminId of admins) {
    await ctx.telegram.sendMessage(adminId, text, { parse_mode: 'HTML', ...kb }).catch(() => {});
  }
}

function registerUserHandlers(bot, isAdminInFlow) {
  bot.start(async (ctx) => {
    userSupportStates.delete(ctx.from.id);
    await db.upsertUser(ctx.from);
    const ok = await ensureSubscribed(ctx);
    if (!ok) return;

    const payload = ctx.startPayload?.trim();
    if (payload) {
      const anime = await db.getAnimeByCode(payload);
      if (anime) {
        return showAnimeCard(ctx, anime);
      }
    }

    await ctx.reply(
      `👋 Salom, <b>${escapeHtml(ctx.from.first_name)}</b>!\n\n` +
        `<b>${escapeHtml(BOT_NAME)}</b> botiga xush kelibsiz!\n` +
        `Anime yoki serial topish uchun uning <b>kodini</b> (masalan: <code>101</code>) yoki <b>nomini</b> yuboring yoxud quyidagi menyudan foydalaning:`,
      {
        parse_mode: 'HTML',
        ...mainMenuKeyboard(),
      }
    );
  });

  bot.on('inline_query', async (ctx) => {
    const query = ctx.inlineQuery.query.trim();
    const list = query ? await db.searchAnimes(query) : await db.getRecentAnimes(15);
    const botUsername = ctx.botInfo?.username || '';

    const results = list.slice(0, 20).map((anime) => {
      const deepLink = botUsername
        ? `https://t.me/${botUsername}?start=${encodeURIComponent(anime.code)}`
        : undefined;

      const messageText =
        `🎬 <b>${escapeHtml(anime.title)}</b>\n` +
        `🔢 <b>Kod:</b> <code>${escapeHtml(anime.code)}</code>\n` +
        `🎭 <b>Janr:</b> ${escapeHtml(anime.genre || 'Noma’lum')}\n` +
        `📌 <b>Holati:</b> ${escapeHtml(anime.status || 'Ongoing')}\n` +
        `🎞 <b>Qismlar:</b> ${(anime.episodes || []).length} ta`;

      return {
        type: 'article',
        id: `anime_${anime.code}`,
        title: `${anime.title} [${anime.code}]`,
        description: `${anime.genre || 'Anime'} • ${(anime.episodes || []).length} qism • 👁 ${anime.views || 0}`,
        input_message_content: {
          message_text: messageText,
          parse_mode: 'HTML',
        },
        reply_markup: deepLink
          ? { inline_keyboard: [[{ text: '🎬 Tomosha qilish', url: deepLink }]] }
          : undefined,
      };
    });

    await ctx.answerInlineQuery(results, { cache_time: 10 }).catch(() => {});
  });

  bot.action('check_sub', async (ctx) => {
    await db.upsertUser(ctx.from);
    const ok = await ensureSubscribed(ctx);
    if (!ok) {
      return ctx.answerCbQuery('❌ Hali barcha kanallarga obuna bo‘lmadingiz!', {
        show_alert: true,
      });
    }
    await ctx.answerCbQuery('✅ Obuna tasdiqlandi!');
    try {
      await ctx.deleteMessage();
    } catch {}
    await ctx.reply(
      `🎉 Rahmat! Endi botdan bemalol foydalanishingiz mumkin.\nKod yoki anime nomini yuboring:`,
      mainMenuKeyboard()
    );
  });

  bot.action('noop', (ctx) => ctx.answerCbQuery());

  bot.action(/^report:([^:]+):(\d+)$/, async (ctx) => {
    const code = ctx.match[1];
    const epNum = ctx.match[2];
    const anime = await db.getAnimeByCode(code);
    const userLabel = ctx.from.username ? `@${ctx.from.username}` : ctx.from.first_name;

    await notifyAdmins(
      ctx,
      `⚠️ <b>Video xatosi haqida xabar!</b>\n\n` +
        `👤 Foydalanuvchi: ${escapeHtml(userLabel)} (<code>${ctx.from.id}</code>)\n` +
        `🎬 Anime: <b>${escapeHtml(anime?.title || code)}</b> [<code>${escapeHtml(code)}</code>]\n` +
        `📌 Qism: <b>${escapeHtml(epNum)}-qism</b>`,
      ctx.from.id
    );

    await ctx.answerCbQuery('✅ Xabar adminlarga yuborildi! Tez orada tuzatamiz.', {
      show_alert: true,
    });
  });

  bot.hears(MENU_BUTTONS.SEARCH, async (ctx) => {
    userSupportStates.delete(ctx.from.id);
    if (!(await ensureSubscribed(ctx))) return;
    await ctx.reply(
      '🔍 <b>Qidiruv</b>\n\nAnime <b>kodini</b> (masalan: <code>101</code>) yoki <b>nomini</b> yozib yuboring:',
      { parse_mode: 'HTML' }
    );
  });

  bot.hears(MENU_BUTTONS.ALL_ANIME, async (ctx) => {
    userSupportStates.delete(ctx.from.id);
    if (!(await ensureSubscribed(ctx))) return;
    const animes = await db.getAllAnimes();
    if (animes.length === 0) return ctx.reply('📭 Hozircha katalogda anime yo‘q.');
    await ctx.reply(`🎬 <b>Barcha animelar (${animes.length} ta):</b>`, {
      parse_mode: 'HTML',
      ...buildAnimeListKeyboard(animes, 0, 8, 'catalog'),
    });
  });

  bot.hears(MENU_BUTTONS.RECENT, async (ctx) => {
    userSupportStates.delete(ctx.from.id);
    if (!(await ensureSubscribed(ctx))) return;
    const recent = await db.getRecentAnimes(8);
    if (recent.length === 0) return ctx.reply('📭 Hozircha yangi qo‘shilgan animelar yo‘q.');
    await ctx.reply('🔥 <b>Yangi qo‘shilganlar:</b>', {
      parse_mode: 'HTML',
      ...buildAnimeListKeyboard(recent, 0, 8, 'recent'),
    });
  });

  bot.hears(MENU_BUTTONS.TOP, async (ctx) => {
    userSupportStates.delete(ctx.from.id);
    if (!(await ensureSubscribed(ctx))) return;
    const top = await db.getTopAnimes(10);
    if (top.length === 0) return ctx.reply('📭 Hozircha katalogda anime yo‘q.');
    await ctx.reply('🏆 <b>Eng ko‘p tomosha qilingan animelar:</b>', {
      parse_mode: 'HTML',
      ...buildAnimeListKeyboard(top, 0, 10, 'top'),
    });
  });

  bot.hears(MENU_BUTTONS.GENRES, async (ctx) => {
    userSupportStates.delete(ctx.from.id);
    if (!(await ensureSubscribed(ctx))) return;
    const genres = await db.getAllGenres();
    await ctx.reply('🎭 <b>Janr yoki holat bo‘yicha tanlang:</b>', {
      parse_mode: 'HTML',
      ...buildGenresKeyboard(genres),
    });
  });

  bot.hears(MENU_BUTTONS.FAVORITES, async (ctx) => {
    userSupportStates.delete(ctx.from.id);
    await db.upsertUser(ctx.from);
    if (!(await ensureSubscribed(ctx))) return;
    const favs = await db.getUserFavorites(ctx.from.id);
    if (favs.length === 0) {
      return ctx.reply(
        '⭐️ <b>Saqlanganlar bo‘sh</b>\n\nAnime kartasi ostidagi «⭐️ Saqlash» tugmasini bosib saqlab qo‘yishingiz mumkin.',
        { parse_mode: 'HTML' }
      );
    }
    await ctx.reply(`⭐️ <b>Saqlangan animelaringiz (${favs.length} ta):</b>`, {
      parse_mode: 'HTML',
      ...buildAnimeListKeyboard(favs, 0, 8, 'favs'),
    });
  });

  bot.hears(MENU_BUTTONS.SUPPORT, async (ctx) => {
    if (!(await ensureSubscribed(ctx))) return;
    userSupportStates.add(ctx.from.id);
    await ctx.reply(
      '📩 <b>Murojaat / Anime buyurtmasi</b>\n\nTaklif, savol yoki dublyaj uchun anime nomini yozib yuboring (bekor qilish uchun <code>/cancel</code>):',
      { parse_mode: 'HTML' }
    );
  });

  bot.hears(MENU_BUTTONS.ABOUT, async (ctx) => {
    userSupportStates.delete(ctx.from.id);
    await ctx.reply(
      `ℹ️ <b>${escapeHtml(BOT_NAME)}</b>\n\n${escapeHtml(ABOUT_TEXT)}`,
      { parse_mode: 'HTML' }
    );
  });

  bot.action(/^genre:(.+)$/, async (ctx) => {
    if (!(await ensureSubscribed(ctx))) return;
    const genre = ctx.match[1];
    const list = await db.getAnimesByGenre(genre);
    await ctx.answerCbQuery();
    if (list.length === 0) {
      return ctx.reply(`📭 «${escapeHtml(genre)}» janrida anime topilmadi.`);
    }
    await ctx.reply(`🎭 <b>${escapeHtml(genre)} (${list.length} ta):</b>`, {
      parse_mode: 'HTML',
      ...buildAnimeListKeyboard(list, 0, 8, 'catalog'),
    });
  });

  bot.action(/^status:(.+)$/, async (ctx) => {
    if (!(await ensureSubscribed(ctx))) return;
    const status = ctx.match[1];
    const list = await db.getAnimesByStatus(status);
    await ctx.answerCbQuery();
    if (list.length === 0) {
      return ctx.reply(`📭 «${escapeHtml(status)}» holatida anime topilmadi.`);
    }
    await ctx.reply(`📌 <b>${escapeHtml(status)} (${list.length} ta):</b>`, {
      parse_mode: 'HTML',
      ...buildAnimeListKeyboard(list, 0, 8, 'catalog'),
    });
  });

  bot.action(/^fav:(.+)$/, async (ctx) => {
    await db.upsertUser(ctx.from);
    if (!(await ensureSubscribed(ctx))) return;
    const code = ctx.match[1];
    const anime = await db.getAnimeByCode(code);
    if (!anime) return ctx.answerCbQuery('❌ Anime topilmadi.', { show_alert: true });

    const added = await db.toggleFavorite(ctx.from.id, anime.code);
    await ctx.answerCbQuery(added ? '⭐️ Saqlanganlarga qo‘shildi!' : '🗑 Saqlanganlardan o‘chirildi.');
    await showAnimeCard(ctx, anime, 0, true);
  });

  bot.action(/^(catalog|recent|favs|top):page:(\d+)$/, async (ctx) => {
    if (!(await ensureSubscribed(ctx))) return;
    const prefix = ctx.match[1];
    const page = Number(ctx.match[2]);
    let list = [];
    let title = '';

    if (prefix === 'recent') {
      list = await db.getRecentAnimes(24);
      title = '🔥 <b>Yangi qo‘shilganlar:</b>';
    } else if (prefix === 'top') {
      list = await db.getTopAnimes(24);
      title = '🏆 <b>Eng ko‘p tomosha qilingan animelar:</b>';
    } else if (prefix === 'favs') {
      list = await db.getUserFavorites(ctx.from.id);
      title = `⭐️ <b>Saqlangan animelaringiz (${list.length} ta):</b>`;
    } else {
      list = await db.getAllAnimes();
      title = `🎬 <b>Barcha animelar (${list.length} ta):</b>`;
    }

    await ctx.answerCbQuery();
    try {
      await ctx.editMessageText(title, {
        parse_mode: 'HTML',
        ...buildAnimeListKeyboard(list, page, 8, prefix),
      });
    } catch {
      await ctx.reply(title, {
        parse_mode: 'HTML',
        ...buildAnimeListKeyboard(list, page, 8, prefix),
      });
    }
  });

  bot.action(/^anime:(.+)$/, async (ctx) => {
    if (!(await ensureSubscribed(ctx))) return;
    const code = ctx.match[1];
    const anime = await db.getAnimeByCode(code);
    if (!anime) {
      return ctx.answerCbQuery('❌ Anime topilmadi.', { show_alert: true });
    }
    await ctx.answerCbQuery();
    await showAnimeCard(ctx, anime, 0, Boolean(ctx.callbackQuery.message?.photo));
  });

  bot.action(/^anime_page:([^:]+):(\d+)$/, async (ctx) => {
    if (!(await ensureSubscribed(ctx))) return;
    const code = ctx.match[1];
    const page = Number(ctx.match[2]);
    const anime = await db.getAnimeByCode(code);
    if (!anime) return ctx.answerCbQuery('❌ Anime topilmadi.', { show_alert: true });

    await ctx.answerCbQuery();
    await showAnimeCard(ctx, anime, page, true);
  });

  bot.action(/^ep:([^:]+):(\d+)$/, async (ctx) => {
    if (!(await ensureSubscribed(ctx))) return;
    const code = ctx.match[1];
    const epNum = Number(ctx.match[2]);
    const anime = await db.getAnimeByCode(code);
    if (!anime) return ctx.answerCbQuery('❌ Anime topilmadi.', { show_alert: true });

    const ep = anime.episodes.find((e) => e.number === epNum);
    if (!ep || ep.qualities.length === 0) {
      return ctx.answerCbQuery('❌ Bu qism topilmadi.', { show_alert: true });
    }

    await ctx.answerCbQuery();
    if (ep.qualities.length === 1) {
      return sendEpisodeVideo(ctx, anime, ep, 0);
    }

    await ctx.reply(
      `📺 <b>${escapeHtml(anime.title)} — ${ep.number}-qism</b>\nSifatni tanlang:`,
      {
        parse_mode: 'HTML',
        ...buildQualityKeyboard(anime.code, ep),
      }
    );
  });

  bot.action(/^watch:([^:]+):(\d+):(\d+)$/, async (ctx) => {
    if (!(await ensureSubscribed(ctx))) return;
    const code = ctx.match[1];
    const epNum = Number(ctx.match[2]);
    const qIdx = Number(ctx.match[3]);

    const anime = await db.getAnimeByCode(code);
    if (!anime) return ctx.answerCbQuery('❌ Anime topilmadi.', { show_alert: true });
    const ep = anime.episodes.find((e) => e.number === epNum);
    if (!ep) return ctx.answerCbQuery('❌ Qism topilmadi.', { show_alert: true });

    await ctx.answerCbQuery('📤 Video yuborilmoqda...');
    await sendEpisodeVideo(ctx, anime, ep, qIdx);
  });

  bot.on('text', async (ctx, next) => {
    if (await isAdminInFlow(ctx.from.id)) return next();

    const text = ctx.message.text.trim();
    if (text === '/cancel' && userSupportStates.has(ctx.from.id)) {
      userSupportStates.delete(ctx.from.id);
      return ctx.reply('❌ Murojaat bekor qilindi.', mainMenuKeyboard());
    }
    if (text.startsWith('/')) return next();

    await db.upsertUser(ctx.from);
    if (!(await ensureSubscribed(ctx))) return;

    if (userSupportStates.has(ctx.from.id)) {
      userSupportStates.delete(ctx.from.id);
      const userLabel = ctx.from.username ? `@${ctx.from.username}` : ctx.from.first_name;
      await notifyAdmins(
        ctx,
        `📩 <b>Yangi murojaat / buyurtma!</b>\n\n` +
          `👤 Kimdan: ${escapeHtml(userLabel)} (<code>${ctx.from.id}</code>)\n` +
          `💬 Xabar:\n${escapeHtml(text)}`,
        ctx.from.id
      );
      return ctx.reply('✅ Murojaatingiz adminlarga yuborildi! Tez orada javob berishadi.', mainMenuKeyboard());
    }

    const exactByCode = await db.getAnimeByCode(text);
    if (exactByCode) {
      return showAnimeCard(ctx, exactByCode);
    }

    const results = await db.searchAnimes(text);
    if (results.length === 0) {
      return ctx.reply(
        `😔 <b>«${escapeHtml(text)}»</b> bo‘yicha hech narsa topilmadi.\nBoshqa kod yoki nom bilan urinib ko‘ring.`,
        { parse_mode: 'HTML' }
      );
    }

    if (results.length === 1) {
      return showAnimeCard(ctx, results[0]);
    }

    await ctx.reply(`🔎 <b>«${escapeHtml(text)}»</b> bo‘yicha natijalar (${results.length} ta):`, {
      parse_mode: 'HTML',
      ...buildAnimeListKeyboard(results, 0, 8, 'catalog'),
    });
  });
}

module.exports = {
  registerUserHandlers,
};
