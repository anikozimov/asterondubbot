const { Markup } = require('telegraf');
const db = require('../services/db');
const { adminMenuKeyboard, cancelAdminKeyboard } = require('../keyboards/menus');

const adminStates = new Map();

async function isAdmin(userId) {
  const admins = await db.getAdminIds();
  return admins.includes(Number(userId));
}

async function isAdminInFlow(userId) {
  return (await isAdmin(userId)) && adminStates.has(userId);
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseFastCaption(caption = '') {
  const clean = caption.trim();
  if (!clean) return null;

  let parts = clean.split('|').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) {
    parts = clean.split(/\s+/).filter(Boolean);
  }
  if (parts.length < 2) return null;

  const code = parts[0];
  const epNum = Number(parts[1]);
  const quality = parts[2] || '720p';

  if (!code || !Number.isInteger(epNum) || epNum <= 0) return null;
  return { code, epNum, quality };
}

async function sendChannelReadyPost(ctx, anime) {
  const botUsername = ctx.botInfo?.username || '';
  const deepLink = botUsername
    ? `https://t.me/${botUsername}?start=${encodeURIComponent(anime.code)}`
    : null;

  const text =
    `🎬 <b>${escapeHtml(anime.title)}</b>\n\n` +
    `🔢 <b>Kod:</b> <code>${escapeHtml(anime.code)}</code>\n` +
    `🎭 <b>Janr:</b> ${escapeHtml(anime.genre || 'Noma’lum')}\n` +
    `📌 <b>Holati:</b> ${escapeHtml(anime.status || 'Ongoing')}\n` +
    `🎞 <b>Qismlar:</b> ${(anime.episodes || []).length} ta\n` +
    (anime.description ? `\n📝 ${escapeHtml(anime.description)}\n` : '') +
    `\n👇 Tomosha qilish uchun tugmani bosing:`;

  const buttons = deepLink
    ? Markup.inlineKeyboard([[Markup.button.url('🎬 Tomosha qilish', deepLink)]])
    : undefined;

  await ctx.reply('👇 <b>Kanalingizga forward qilish uchun tayyor post:</b>', {
    parse_mode: 'HTML',
  });

  if (anime.posterFileId) {
    await ctx.replyWithPhoto(anime.posterFileId, {
      caption: text,
      parse_mode: 'HTML',
      ...(buttons || {}),
    });
  } else {
    await ctx.reply(text, {
      parse_mode: 'HTML',
      ...(buttons || {}),
    });
  }
}

function registerAdminHandlers(bot) {
  bot.command('admin', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) {
      return ctx.reply('⛔️ Sizda admin huquqi yo‘q.');
    }
    adminStates.delete(ctx.from.id);
    await ctx.reply(
      '🛠 <b>Admin panel (MongoDB)</b>\n\n' +
        '💡 <i>Tezkor yuklash: videoni <code>101 | 1 | 1080p</code> caption bilan yuborishingiz ham mumkin.</i>',
      {
        parse_mode: 'HTML',
        ...adminMenuKeyboard(),
      }
    );
  });

  bot.action('adm:cancel', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.delete(ctx.from.id);
    await ctx.answerCbQuery('Bekor qilindi');
    await ctx.editMessageText('🛠 <b>Admin panel</b>\nAmal bekor qilindi:', {
      parse_mode: 'HTML',
      ...adminMenuKeyboard(),
    }).catch(() => {});
  });

  bot.action('adm:back', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.delete(ctx.from.id);
    await ctx.answerCbQuery();
    await ctx.editMessageText('🛠 <b>Admin panel</b>\nKerakli bo‘limni tanlang:', {
      parse_mode: 'HTML',
      ...adminMenuKeyboard(),
    }).catch(() => {});
  });

  // --- Statistika va Top animelar ---
  bot.action('adm:stats', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const [s, settings, top] = await Promise.all([
      db.getStats(),
      db.getSettings(),
      db.getTopAnimes(5),
    ]);

    const topText =
      top.length > 0
        ? top
            .map(
              (a, i) =>
                `${i + 1}. <b>${escapeHtml(a.title)}</b> [<code>${escapeHtml(a.code)}</code>] — 👁 ${a.views || 0}`
            )
            .join('\n')
        : 'Hali ma’lumot yo‘q';

    await ctx.answerCbQuery();
    await ctx.editMessageText(
      `📊 <b>Bot statistikasi</b>\n\n` +
        `👥 Jami foydalanuvchilar: <b>${s.totalUsers}</b>\n` +
        `🟢 Bugun faol: <b>${s.activeToday}</b>\n` +
        `🚫 Bloklanganlar: <b>${s.bannedUsers}</b>\n` +
        `🎬 Jami animelar: <b>${s.totalAnimes}</b>\n` +
        `🎞 Jami qismlar: <b>${s.totalEpisodes}</b>\n` +
        `👁 Jami ko‘rishlar: <b>${s.totalViews}</b>\n` +
        `🛡 Himoya: <b>${settings.protectContent ? 'Yoqilgan' : 'O‘chirilgan'}</b>\n` +
        `🚧 Texnik rejim: <b>${settings.maintenanceMode ? 'Yoqilgan' : 'O‘chirilgan'}</b>\n\n` +
        `🏆 <b>Top 5 anime:</b>\n${topText}`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('🔙 Orqaga', 'adm:back')]]),
      }
    );
  });

  // --- MongoDB Backup (JSON eksport) ---
  bot.action('adm:backup', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    await ctx.answerCbQuery('💾 Backup tayyorlanmoqda...');
    const data = await db.exportBackup();
    const dateStr = new Date().toISOString().slice(0, 10);
    await ctx.replyWithDocument(
      {
        source: Buffer.from(JSON.stringify(data, null, 2), 'utf8'),
        filename: `asteron-mongo-backup-${dateStr}.json`,
      },
      {
        caption: `💾 <b>MongoDB zaxira nusxasi</b>\n📅 Sana: <code>${dateStr}</code>\n🎬 Animelar: ${data.animes.length} ta | 👥 Userlar: ${data.users.length} ta`,
        parse_mode: 'HTML',
      }
    );
  });

  // --- Kontent himoyasi ---
  bot.action('adm:protect', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const current = (await db.getSettings()).protectContent;
    const updated = await db.setProtectContent(!current);
    await ctx.answerCbQuery(updated.protectContent ? '🛡 Himoya yoqildi!' : '🔓 Himoya o‘chirildi!');
    await ctx.editMessageText(
      `🛡 <b>Kontent himoyasi:</b> ${updated.protectContent ? '<b>YOQILGAN</b> (saqlash/forward cheklangan)' : '<b>O‘CHIRILGAN</b>'}`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('🔙 Orqaga', 'adm:back')]]),
      }
    );
  });

  // --- Texnik ishlar rejimi ---
  bot.action('adm:maintenance', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const current = (await db.getSettings()).maintenanceMode;
    const updated = await db.setMaintenanceMode(!current);
    await ctx.answerCbQuery(
      updated.maintenanceMode ? '🚧 Texnik rejim yoqildi!' : '✅ Bot odatiy rejimga qaytdi!'
    );
    await ctx.editMessageText(
      `🚧 <b>Texnik ishlar rejimi:</b> ${updated.maintenanceMode ? '<b>YOQILGAN</b> (foydalanuvchilar uchun vaqtincha yopiq)' : '<b>O‘CHIRILGAN</b> (hammaga ochiq)'}`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('🔙 Orqaga', 'adm:back')]]),
      }
    );
  });

  // --- Baza-kanal sozlash ---
  bot.action('adm:base_ch', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const current = (await db.getSettings()).baseChannelId;
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      `🗄 <b>Maxfiy baza-kanal</b>\n\n` +
        `Hozirgi ID: ${current ? `<code>${escapeHtml(current)}</code>` : '<i>O‘rnatilmagan</i>'}\n\n` +
        `Bu kanalga <code>101 | 1 | 1080p</code> izoh bilan video tashlasangiz, bot avtomatik saqlaydi.`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('✏️ Baza-kanalni o‘rnatish', 'adm:set_base_ch')],
          ...(current ? [[Markup.button.callback('🗑 O‘chirish', 'adm:clear_base_ch')]] : []),
          [Markup.button.callback('🔙 Orqaga', 'adm:back')],
        ]),
      }
    );
  });

  bot.action('adm:set_base_ch', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'set_base_ch', step: 'input' });
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      '🗄 Baza-kanal ID sini yuboring (masalan: <code>-1001234567890</code>). Bot ushbu kanalga admin bo‘lishi kerak:',
      { parse_mode: 'HTML', ...cancelAdminKeyboard() }
    );
  });

  bot.action('adm:clear_base_ch', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    await db.setBaseChannelId('');
    await ctx.answerCbQuery('Baza-kanal o‘chirildi');
    await ctx.editMessageText('🗄 Baza-kanal o‘chirildi.', {
      ...Markup.inlineKeyboard([[Markup.button.callback('🔙 Orqaga', 'adm:back')]]),
    });
  });

  // --- Admin / Ban boshqaruvi ---
  bot.action('adm:users_admins', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const admins = await db.getAdminIds();
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      `👥 <b>Adminlar va Foydalanuvchilar</b>\n\n` +
        `🛡 Hozirgi adminlar:\n${admins.map((id) => `• <code>${id}</code>`).join('\n')}`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [
            Markup.button.callback('➕ Admin qo‘shish', 'adm:add_admin'),
            Markup.button.callback('➖ Admin o‘chirish', 'adm:rm_admin'),
          ],
          [
            Markup.button.callback('🚫 Userni Ban qilish', 'adm:ban_user'),
            Markup.button.callback('✅ Bandan chiqarish', 'adm:unban_user'),
          ],
          [Markup.button.callback('🔙 Orqaga', 'adm:back')],
        ]),
      }
    );
  });

  bot.action('adm:add_admin', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'add_admin' });
    await ctx.answerCbQuery();
    await ctx.editMessageText('➕ Yangi adminning Telegram ID sini yuboring:', cancelAdminKeyboard());
  });

  bot.action('adm:rm_admin', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'rm_admin' });
    await ctx.answerCbQuery();
    await ctx.editMessageText('➖ O‘chiriladigan adminning Telegram ID sini yuboring:', cancelAdminKeyboard());
  });

  bot.action('adm:ban_user', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'ban_user', ban: true });
    await ctx.answerCbQuery();
    await ctx.editMessageText('🚫 Bloklanadigan foydalanuvchi ID sini yuboring:', cancelAdminKeyboard());
  });

  bot.action('adm:unban_user', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'ban_user', ban: false });
    await ctx.answerCbQuery();
    await ctx.editMessageText('✅ Bandan chiqariladigan foydalanuvchi ID sini yuboring:', cancelAdminKeyboard());
  });

  bot.action(/^adm:reply_user:(\d+)$/, async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const targetId = Number(ctx.match[1]);
    adminStates.set(ctx.from.id, { action: 'reply_user', targetId });
    await ctx.answerCbQuery();
    await ctx.reply(
      `✍️ <code>${targetId}</code> foydalanuvchiga yuboriladigan javob matnini yozing:`,
      { parse_mode: 'HTML', ...cancelAdminKeyboard() }
    );
  });

  // --- Kanalga tayyor post ---
  bot.action('adm:channel_post', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'channel_post', step: 'code' });
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      '📢 <b>Kanalga tayyor post yaratish</b>\n\nAnime <b>kodini</b> yuboring (masalan: <code>101</code>):',
      { parse_mode: 'HTML', ...cancelAdminKeyboard() }
    );
  });

  // --- Yangi anime qo'shish ---
  bot.action('adm:add_anime', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'add_anime', step: 'code', data: {} });
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      '➕ <b>Yangi anime qo‘shish</b>\n\n1/5. Anime uchun qisqa <b>kod</b> kiriting (masalan: <code>101</code>):',
      { parse_mode: 'HTML', ...cancelAdminKeyboard() }
    );
  });

  bot.action(/^adm:set_status:(Ongoing|Tugallangan)$/, async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const state = adminStates.get(ctx.from.id);
    if (!state || state.action !== 'add_anime' || state.step !== 'status') {
      return ctx.answerCbQuery();
    }
    state.data.status = ctx.match[1];
    state.step = 'poster';
    await ctx.answerCbQuery(`Holati: ${state.data.status}`);
    await ctx.editMessageText(
      '5/5. Anime <b>muqova rasmini</b> yuboring (yoki rasm shart bo‘lmasa <code>skip</code> deb yozing):',
      { parse_mode: 'HTML', ...cancelAdminKeyboard() }
    );
  });

  // --- Animeni tahrirlash ---
  bot.action('adm:edit_anime', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'edit_anime', step: 'code', data: {} });
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      '✏️ <b>Animeni tahrirlash</b>\n\nTahrirlamoqchi bo‘lgan anime <b>kodini</b> yuboring:',
      { parse_mode: 'HTML', ...cancelAdminKeyboard() }
    );
  });

  bot.action(/^adm:edit_field:(title|genre|status|posterFileId|description)$/, async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const state = adminStates.get(ctx.from.id);
    if (!state || state.action !== 'edit_anime') return ctx.answerCbQuery();

    const field = ctx.match[1];
    state.step = 'value';
    state.data.field = field;
    await ctx.answerCbQuery();

    if (field === 'status') {
      return ctx.editMessageText('Yangi holatni tanlang:', {
        ...Markup.inlineKeyboard([
          [
            Markup.button.callback('🟢 Ongoing', 'adm:apply_status:Ongoing'),
            Markup.button.callback('✅ Tugallangan', 'adm:apply_status:Tugallangan'),
          ],
          [Markup.button.callback('❌ Bekor qilish', 'adm:cancel')],
        ]),
      });
    }

    const prompts = {
      title: 'Yangi <b>nomni</b> yuboring:',
      genre: 'Yangi <b>janrni</b> yuboring:',
      posterFileId: 'Yangi <b>muqova rasmini</b> yuboring:',
      description: 'Anime uchun qisqa <b>tavsif</b> yuboring:',
    };

    await ctx.editMessageText(prompts[field], {
      parse_mode: 'HTML',
      ...cancelAdminKeyboard(),
    });
  });

  bot.action(/^adm:apply_status:(Ongoing|Tugallangan)$/, async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const state = adminStates.get(ctx.from.id);
    if (!state || state.action !== 'edit_anime') return ctx.answerCbQuery();

    const res = await db.updateAnimeField(state.data.code, 'status', ctx.match[1]);
    adminStates.delete(ctx.from.id);
    await ctx.answerCbQuery('Yangilandi!');
    await ctx.editMessageText(
      res.ok ? `✅ <b>${escapeHtml(res.anime.title)}</b> holati «${ctx.match[1]}» ga o‘zgartirildi.` : `❌ ${res.error}`,
      { parse_mode: 'HTML', ...adminMenuKeyboard() }
    );
  });

  // --- Qism qo'shish ---
  bot.action('adm:add_ep', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'add_ep', step: 'code', data: {} });
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      '🎞 <b>Qism qo‘shish</b>\n\n1/4. Qaysi animega qism qo‘shmoqchisiz? <b>Kodini</b> yuboring (masalan: <code>101</code>):',
      { parse_mode: 'HTML', ...cancelAdminKeyboard() }
    );
  });

  // --- Seriyalab yuklash ---
  bot.action('adm:bulk_ep', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'bulk_ep', step: 'code', data: { count: 0 } });
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      '📦 <b>Seriyalab yuklash (Bulk Upload)</b>\n\n1/3. Anime <b>kodini</b> yuboring:',
      { parse_mode: 'HTML', ...cancelAdminKeyboard() }
    );
  });

  bot.action('adm:bulk_done', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const state = adminStates.get(ctx.from.id);
    adminStates.delete(ctx.from.id);
    await ctx.answerCbQuery('Yakunlandi!');

    if (state && state.action === 'bulk_ep' && state.data.code) {
      return ctx.editMessageText(
        `🏁 <b>Seriyalab yuklash yakunlandi!</b>\n\n🎬 ${escapeHtml(state.data.title)}\n📦 Jami yuklandi: <b>${state.data.count} ta qism</b>`,
        {
          parse_mode: 'HTML',
          ...Markup.inlineKeyboard([
            [Markup.button.callback('🔔 Saqlaganlarga xabar berish', `adm:notify_fav:${state.data.code}`)],
            [Markup.button.callback('🔙 Admin menyu', 'adm:back')],
          ]),
        }
      );
    }
    return ctx.editMessageText('🛠 <b>Admin panel</b>', { parse_mode: 'HTML', ...adminMenuKeyboard() });
  });

  // --- Saqlaganlarga avto-xabar ---
  bot.action(/^adm:notify_fav:(.+)$/, async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const code = ctx.match[1];
    const anime = await db.getAnimeByCode(code);
    if (!anime) return ctx.answerCbQuery('❌ Anime topilmadi', { show_alert: true });

    const fans = await db.getUsersWhoFavorited(anime.code);
    if (fans.length === 0) {
      return ctx.answerCbQuery('Bu animeni hali hech kim saqlamagan.', { show_alert: true });
    }

    await ctx.answerCbQuery(`🔔 ${fans.length} ta obunachiga xabar yuborilmoqda...`);
    const botUsername = ctx.botInfo?.username || '';
    const deepLink = botUsername
      ? `https://t.me/${botUsername}?start=${encodeURIComponent(anime.code)}`
      : null;

    let sent = 0;
    for (const u of fans) {
      try {
        await ctx.telegram.sendMessage(
          u.id,
          `🔔 <b>Yangi qism qo‘shildi!</b>\n\n🎬 <b>${escapeHtml(anime.title)}</b>\n🎞 Jami qismlar: ${anime.episodes.length} ta`,
          {
            parse_mode: 'HTML',
            ...(deepLink
              ? Markup.inlineKeyboard([[Markup.button.url('🎬 Tomosha qilish', deepLink)]])
              : {}),
          }
        );
        sent++;
      } catch {}
      await new Promise((r) => setTimeout(r, 35));
    }

    await ctx.reply(`✅ Saqlaganlardan <b>${sent}</b> kishiga bildirishnoma yuborildi.`, {
      parse_mode: 'HTML',
    });
  });

  // --- O'chirish ---
  bot.action('adm:delete', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    await ctx.answerCbQuery();
    await ctx.editMessageText('🗑 <b>Nimani o‘chirmoqchisiz?</b>', {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback('🎬 Animeni o‘chirish', 'adm:del_anime'),
          Markup.button.callback('🎞 Qismni o‘chirish', 'adm:del_ep'),
        ],
        [Markup.button.callback('🔙 Orqaga', 'adm:back')],
      ]),
    });
  });

  bot.action('adm:del_anime', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'del_anime', step: 'code' });
    await ctx.answerCbQuery();
    await ctx.editMessageText('🗑 O‘chirmoqchi bo‘lgan anime <b>kodini</b> yuboring:', {
      parse_mode: 'HTML',
      ...cancelAdminKeyboard(),
    });
  });

  bot.action('adm:del_ep', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'del_ep', step: 'code', data: {} });
    await ctx.answerCbQuery();
    await ctx.editMessageText('🗑 Qaysi animening qismini o‘chirmoqchisiz? <b>Kodini</b> yuboring:', {
      parse_mode: 'HTML',
      ...cancelAdminKeyboard(),
    });
  });

  // --- Majburiy obuna ---
  bot.action('adm:channels', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const channels = await db.getChannels();
    await ctx.answerCbQuery();

    const listText =
      channels.length > 0
        ? channels
            .map((c, i) => `${i + 1}. <b>${escapeHtml(c.title)}</b> (<code>${escapeHtml(c.chatId)}</code>)`)
            .join('\n')
        : 'Bazaga kanal qo‘shilmagan.';

    const buttons = channels.map((c) => [
      Markup.button.callback(`❌ O‘chirish: ${c.title}`, `adm:rm_ch:${c.chatId}`),
    ]);
    buttons.push([Markup.button.callback('➕ Kanal qo‘shish', 'adm:add_ch')]);
    buttons.push([Markup.button.callback('🔙 Orqaga', 'adm:back')]);

    await ctx.editMessageText(
      `🔒 <b>Majburiy obuna kanallari</b>\n\n${listText}\n\n<i>Eslatma: Bot kanalga admin qilingan bo‘lishi kerak.</i>`,
      { parse_mode: 'HTML', ...Markup.inlineKeyboard(buttons) }
    );
  });

  bot.action('adm:add_ch', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'add_ch', step: 'input' });
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      '🔒 Kanal <b>@username</b> yoki <b>ID</b> sini yuboring (masalan: <code>@asteron_dub</code>):',
      { parse_mode: 'HTML', ...cancelAdminKeyboard() }
    );
  });

  bot.action(/^adm:rm_ch:(.+)$/, async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    await db.removeChannel(ctx.match[1]);
    await ctx.answerCbQuery('Kanal o‘chirildi');
    ctx.callbackQuery.data = 'adm:channels';
    return bot.handleUpdate({ ...ctx.update, callback_query: ctx.callbackQuery });
  });

  // --- Broadcast ---
  bot.action('adm:broadcast', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    adminStates.set(ctx.from.id, { action: 'broadcast', step: 'message' });
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      '📣 <b>Barcha foydalanuvchilarga xabar yuborish</b>\n\nYubormoqchi bo‘lgan xabaringizni (matn, rasm yoki video) yuboring:',
      { parse_mode: 'HTML', ...cancelAdminKeyboard() }
    );
  });

  bot.action('adm:broadcast_confirm', async (ctx) => {
    if (!(await isAdmin(ctx.from.id))) return ctx.answerCbQuery();
    const state = adminStates.get(ctx.from.id);
    if (!state || state.action !== 'broadcast' || !state.messageId) {
      return ctx.answerCbQuery('Xabar topilmadi', { show_alert: true });
    }
    const { chatId, messageId } = state;
    adminStates.delete(ctx.from.id);

    const users = (await db.getAllUsers()).filter((u) => !u.banned);
    await ctx.answerCbQuery('Yuborish boshlandi');
    await ctx.editMessageText(`📣 ${users.length} ta foydalanuvchiga yuborilmoqda...`);

    let success = 0;
    let failed = 0;
    for (const u of users) {
      try {
        await ctx.telegram.copyMessage(u.id, chatId, messageId);
        success++;
      } catch {
        failed++;
      }
      await new Promise((r) => setTimeout(r, 35));
    }

    await ctx.reply(
      `✅ <b>Xabar yuborish yakunlandi!</b>\n\n📬 Yetkazildi: <b>${success}</b>\n❌ Xato (bloklagan): <b>${failed}</b>`,
      { parse_mode: 'HTML', ...adminMenuKeyboard() }
    );
  });

  // --- Baza-kanaldan avtomatik qism qo'shish ---
  bot.on('channel_post', async (ctx) => {
    const baseChannelId = (await db.getSettings()).baseChannelId;
    if (!baseChannelId || String(ctx.chat.id) !== String(baseChannelId)) return;

    const msg = ctx.channelPost;
    const video =
      msg.video || (msg.document?.mime_type?.startsWith('video/') ? msg.document : null);
    if (!video || !msg.caption) return;

    const parsed = parseFastCaption(msg.caption);
    if (!parsed) return;

    const res = await db.addEpisode(parsed.code, {
      number: parsed.epNum,
      quality: parsed.quality,
      fileId: video.file_id,
    });

    if (res.ok) {
      await ctx.reply(
        `✅ Avto-saqlandi: <b>${escapeHtml(res.anime.title)}</b> — ${parsed.epNum}-qism (${escapeHtml(parsed.quality)})`,
        { parse_mode: 'HTML' }
      ).catch(() => {});
    }
  });

  // --- Admin xabarlarini qayta ishlash ---
  bot.on('message', async (ctx, next) => {
    const userId = ctx.from?.id;
    if (!userId || !(await isAdmin(userId))) return next();

    if (!(await isAdminInFlow(userId))) {
      const video =
        ctx.message.video ||
        (ctx.message.document?.mime_type?.startsWith('video/') ? ctx.message.document : null);

      if (video && ctx.message.caption) {
        const parsed = parseFastCaption(ctx.message.caption);
        if (parsed) {
          const res = await db.addEpisode(parsed.code, {
            number: parsed.epNum,
            quality: parsed.quality,
            fileId: video.file_id,
          });
          if (res.ok) {
            return ctx.reply(
              `⚡️ <b>Tezkor saqlandi!</b>\n\n🎬 ${escapeHtml(res.anime.title)}\n📌 ${parsed.epNum}-qism (${escapeHtml(parsed.quality)})`,
              {
                parse_mode: 'HTML',
                ...Markup.inlineKeyboard([
                  [Markup.button.callback('🔔 Saqlaganlarga xabar berish', `adm:notify_fav:${res.anime.code}`)],
                ]),
              }
            );
          }
          return ctx.reply(`❌ Xato: ${res.error}`);
        }
      }
      return next();
    }

    const state = adminStates.get(userId);
    const text = ctx.message.text?.trim();

    if (text === '/cancel') {
      adminStates.delete(userId);
      return ctx.reply('❌ Bekor qilindi.', adminMenuKeyboard());
    }

    if (state.action === 'add_anime') {
      if (state.step === 'code') {
        if (!text) return ctx.reply('Iltimos, matn ko‘rinishida kod yuboring.');
        if (await db.getAnimeByCode(text)) {
          return ctx.reply('⚠️ Bu kod band! Boshqa kod kiriting:', cancelAdminKeyboard());
        }
        state.data.code = text;
        state.step = 'title';
        return ctx.reply('2/5. Anime <b>nomini</b> kiriting:', {
          parse_mode: 'HTML',
          ...cancelAdminKeyboard(),
        });
      }

      if (state.step === 'title') {
        if (!text) return ctx.reply('Iltimos, anime nomini matn bilan yuboring.');
        state.data.title = text;
        state.step = 'genre';
        return ctx.reply('3/5. <b>Janrini</b> kiriting (masalan: Jangari, Fantastika):', {
          parse_mode: 'HTML',
          ...cancelAdminKeyboard(),
        });
      }

      if (state.step === 'genre') {
        if (!text) return ctx.reply('Iltimos, janrni matn bilan yuboring.');
        state.data.genre = text;
        state.step = 'status';
        return ctx.reply('4/5. Anime <b>holatini (status)</b> tanlang:', {
          parse_mode: 'HTML',
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback('🟢 Ongoing', 'adm:set_status:Ongoing'),
              Markup.button.callback('✅ Tugallangan', 'adm:set_status:Tugallangan'),
            ],
            [Markup.button.callback('❌ Bekor qilish', 'adm:cancel')],
          ]),
        });
      }

      if (state.step === 'poster') {
        let posterFileId = null;
        if (ctx.message.photo && ctx.message.photo.length > 0) {
          posterFileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
        } else if (text?.toLowerCase() !== 'skip') {
          return ctx.reply('Iltimos, rasm yuboring yoki <code>skip</code> deb yozing.', {
            parse_mode: 'HTML',
            ...cancelAdminKeyboard(),
          });
        }

        const res = await db.addAnime({ ...state.data, posterFileId });
        adminStates.delete(userId);
        if (!res.ok) return ctx.reply(`❌ Xato: ${res.error}`);

        await ctx.reply(
          `✅ <b>Anime qo‘shildi!</b>\n\n🎬 ${escapeHtml(res.anime.title)}\n🔢 Kod: <code>${escapeHtml(res.anime.code)}</code>`,
          { parse_mode: 'HTML', ...adminMenuKeyboard() }
        );
        return sendChannelReadyPost(ctx, res.anime);
      }
    }

    if (state.action === 'edit_anime') {
      if (state.step === 'code' && text) {
        const anime = await db.getAnimeByCode(text);
        if (!anime) return ctx.reply('❌ Anime topilmadi. Kodni qayta kiriting:', cancelAdminKeyboard());
        state.data.code = anime.code;
        state.step = 'choose';
        return ctx.reply(
          `✏️ <b>${escapeHtml(anime.title)}</b>\nNimani o‘zgartirmoqchisiz?`,
          {
            parse_mode: 'HTML',
            ...Markup.inlineKeyboard([
              [
                Markup.button.callback('📝 Nom', 'adm:edit_field:title'),
                Markup.button.callback('🎭 Janr', 'adm:edit_field:genre'),
              ],
              [
                Markup.button.callback('📌 Holat', 'adm:edit_field:status'),
                Markup.button.callback('🖼 Rasm', 'adm:edit_field:posterFileId'),
              ],
              [Markup.button.callback('📄 Tavsif', 'adm:edit_field:description')],
              [Markup.button.callback('❌ Bekor qilish', 'adm:cancel')],
            ]),
          }
        );
      }

      if (state.step === 'value') {
        const field = state.data.field;
        let val = text;
        if (field === 'posterFileId') {
          if (!ctx.message.photo?.length) {
            return ctx.reply('Iltimos, rasm yuboring!', cancelAdminKeyboard());
          }
          val = ctx.message.photo[ctx.message.photo.length - 1].file_id;
        } else if (!val) {
          return ctx.reply('Iltimos, matn yuboring!', cancelAdminKeyboard());
        }

        const res = await db.updateAnimeField(state.data.code, field, val);
        adminStates.delete(userId);
        return ctx.reply(
          res.ok ? `✅ <b>${escapeHtml(res.anime.title)}</b> yangilandi!` : `❌ ${res.error}`,
          { parse_mode: 'HTML', ...adminMenuKeyboard() }
        );
      }
    }

    if (state.action === 'add_ep') {
      if (state.step === 'code') {
        if (!text) return ctx.reply('Anime kodini yuboring.');
        const anime = await db.getAnimeByCode(text);
        if (!anime) {
          return ctx.reply('❌ Bunday kodli anime topilmadi. Qayta urining:', cancelAdminKeyboard());
        }
        state.data.code = anime.code;
        state.data.title = anime.title;
        state.step = 'number';
        return ctx.reply(
          `🎬 <b>${escapeHtml(anime.title)}</b> tanlandi.\n\n2/4. Qism <b>raqamini</b> kiriting (masalan: <code>1</code>):`,
          { parse_mode: 'HTML', ...cancelAdminKeyboard() }
        );
      }

      if (state.step === 'number') {
        const epNum = Number(text);
        if (!Number.isInteger(epNum) || epNum <= 0) {
          return ctx.reply('Iltimos, musbat butun son kiriting (masalan: 1):', cancelAdminKeyboard());
        }
        state.data.number = epNum;
        state.step = 'quality';
        return ctx.reply('3/4. Video <b>sifatini</b> kiriting (masalan: <code>720p</code> yoki <code>1080p</code>):', {
          parse_mode: 'HTML',
          ...cancelAdminKeyboard(),
        });
      }

      if (state.step === 'quality') {
        if (!text) return ctx.reply('Sifatni kiriting (masalan: 720p):', cancelAdminKeyboard());
        state.data.quality = text;
        state.step = 'video';
        return ctx.reply(
          '4/4. Endi <b>videoni</b> shu yerga yuboring (yoki baza-kanaldan forward qiling):',
          { parse_mode: 'HTML', ...cancelAdminKeyboard() }
        );
      }

      if (state.step === 'video') {
        const video =
          ctx.message.video ||
          (ctx.message.document?.mime_type?.startsWith('video/') ? ctx.message.document : null);
        if (!video) {
          return ctx.reply('⚠️ Iltimos, video fayl yuboring!', cancelAdminKeyboard());
        }
        const res = await db.addEpisode(state.data.code, {
          number: state.data.number,
          quality: state.data.quality,
          fileId: video.file_id,
        });
        adminStates.delete(userId);
        if (!res.ok) return ctx.reply(`❌ Xato: ${res.error}`);
        return ctx.reply(
          `✅ <b>Qism saqlandi!</b>\n\n🎬 ${escapeHtml(state.data.title)}\n📌 ${state.data.number}-qism (${escapeHtml(state.data.quality)})`,
          {
            parse_mode: 'HTML',
            ...Markup.inlineKeyboard([
              [Markup.button.callback('🔔 Saqlaganlarga xabar berish', `adm:notify_fav:${state.data.code}`)],
              [Markup.button.callback('🔙 Admin menyu', 'adm:back')],
            ]),
          }
        );
      }
    }

    if (state.action === 'bulk_ep') {
      if (state.step === 'code' && text) {
        const anime = await db.getAnimeByCode(text);
        if (!anime) return ctx.reply('❌ Anime topilmadi. Kodni qayta kiriting:', cancelAdminKeyboard());
        state.data.code = anime.code;
        state.data.title = anime.title;
        state.step = 'start_num';
        const nextEp =
          anime.episodes.length > 0 ? anime.episodes[anime.episodes.length - 1].number + 1 : 1;
        return ctx.reply(
          `🎬 <b>${escapeHtml(anime.title)}</b>\n\n2/3. Nechanchi qismdan boshlab yuklaysiz? (Masalan: <code>${nextEp}</code>):`,
          { parse_mode: 'HTML', ...cancelAdminKeyboard() }
        );
      }

      if (state.step === 'start_num' && text) {
        const startNum = Number(text);
        if (!Number.isInteger(startNum) || startNum <= 0) {
          return ctx.reply('Musbat butun son kiriting:', cancelAdminKeyboard());
        }
        state.data.nextNum = startNum;
        state.step = 'quality';
        return ctx.reply('3/3. Barcha videolar uchun <b>sifatni</b> kiriting (masalan: <code>1080p</code>):', {
          parse_mode: 'HTML',
          ...cancelAdminKeyboard(),
        });
      }

      if (state.step === 'quality' && text) {
        state.data.quality = text;
        state.step = 'videos';
        return ctx.reply(
          `📦 <b>Tayyor!</b> Endi videolarni ketma-ket yuboring (<b>${state.data.nextNum}-qismdan</b> boshlanadi).\nTugatgach «🏁 Tugatish» tugmasini bosing:`,
          {
            parse_mode: 'HTML',
            ...Markup.inlineKeyboard([[Markup.button.callback('🏁 Tugatish', 'adm:bulk_done')]]),
          }
        );
      }

      if (state.step === 'videos') {
        const video =
          ctx.message.video ||
          (ctx.message.document?.mime_type?.startsWith('video/') ? ctx.message.document : null);
        if (!video) {
          return ctx.reply('⚠️ Video yuboring yoki «🏁 Tugatish» tugmasini bosing.');
        }

        const currentEp = state.data.nextNum;
        const res = await db.addEpisode(state.data.code, {
          number: currentEp,
          quality: state.data.quality,
          fileId: video.file_id,
        });
        if (!res.ok) return ctx.reply(`❌ Xato: ${res.error}`);

        state.data.nextNum++;
        state.data.count++;

        return ctx.reply(
          `✅ <b>${currentEp}-qism (${escapeHtml(state.data.quality)})</b> saqlandi! Keyingisi: <b>${state.data.nextNum}-qism</b>`,
          {
            parse_mode: 'HTML',
            ...Markup.inlineKeyboard([[Markup.button.callback('🏁 Tugatish', 'adm:bulk_done')]]),
          }
        );
      }
    }

    if (state.action === 'channel_post' && text) {
      const anime = await db.getAnimeByCode(text);
      if (!anime) return ctx.reply('❌ Anime topilmadi. Qayta kiriting:', cancelAdminKeyboard());
      adminStates.delete(userId);
      return sendChannelReadyPost(ctx, anime);
    }

    if (state.action === 'del_anime' && text) {
      const ok = await db.deleteAnime(text);
      adminStates.delete(userId);
      return ctx.reply(
        ok ? `🗑 <code>${escapeHtml(text)}</code> kodli anime o‘chirildi.` : '❌ Bunday kodli anime topilmadi.',
        { parse_mode: 'HTML', ...adminMenuKeyboard() }
      );
    }

    if (state.action === 'del_ep') {
      if (state.step === 'code' && text) {
        const anime = await db.getAnimeByCode(text);
        if (!anime) return ctx.reply('❌ Anime topilmadi. Kodni qayta kiriting:', cancelAdminKeyboard());
        state.data.code = anime.code;
        state.step = 'number';
        return ctx.reply('O‘chirmoqchi bo‘lgan qism <b>raqamini</b> kiriting:', {
          parse_mode: 'HTML',
          ...cancelAdminKeyboard(),
        });
      }
      if (state.step === 'number' && text) {
        const ok = await db.deleteEpisode(state.data.code, Number(text));
        adminStates.delete(userId);
        return ctx.reply(
          ok ? `🗑 ${escapeHtml(text)}-qism o‘chirildi.` : '❌ Bunday qism topilmadi.',
          { parse_mode: 'HTML', ...adminMenuKeyboard() }
        );
      }
    }

    if (state.action === 'add_ch' && text) {
      let title = text;
      let inviteLink = text.startsWith('@') ? `https://t.me/${text.slice(1)}` : '';
      try {
        const chat = await ctx.telegram.getChat(text);
        title = chat.title || text;
        if (chat.username) inviteLink = `https://t.me/${chat.username}`;
      } catch {}
      const res = await db.addChannel({ chatId: text, title, inviteLink });
      adminStates.delete(userId);
      return ctx.reply(
        res.ok ? `✅ Kanal qo‘shildi: <b>${escapeHtml(title)}</b>` : `⚠️ ${res.error}`,
        { parse_mode: 'HTML', ...adminMenuKeyboard() }
      );
    }

    if (state.action === 'set_base_ch' && text) {
      await db.setBaseChannelId(text);
      adminStates.delete(userId);
      return ctx.reply(`✅ Baza-kanal o‘rnatildi: <code>${escapeHtml(text)}</code>`, {
        parse_mode: 'HTML',
        ...adminMenuKeyboard(),
      });
    }

    if (state.action === 'add_admin' && text) {
      const res = await db.addExtraAdmin(text);
      adminStates.delete(userId);
      return ctx.reply(
        res.ok ? `✅ <code>${escapeHtml(text)}</code> admin qilindi.` : `❌ ${res.error}`,
        { parse_mode: 'HTML', ...adminMenuKeyboard() }
      );
    }

    if (state.action === 'rm_admin' && text) {
      const res = await db.removeExtraAdmin(text);
      adminStates.delete(userId);
      return ctx.reply(
        res.ok ? `✅ <code>${escapeHtml(text)}</code> adminlikdan olindi.` : `❌ ${res.error}`,
        { parse_mode: 'HTML', ...adminMenuKeyboard() }
      );
    }

    if (state.action === 'ban_user' && text) {
      const target = Number(text);
      if (Number.isNaN(target) || target <= 0) {
        return ctx.reply('To‘g‘ri Telegram ID kiriting:', cancelAdminKeyboard());
      }
      await db.setUserBanned(target, state.ban);
      adminStates.delete(userId);
      return ctx.reply(
        state.ban
          ? `🚫 <code>${target}</code> bloklandi.`
          : `✅ <code>${target}</code> bandan chiqarildi.`,
        { parse_mode: 'HTML', ...adminMenuKeyboard() }
      );
    }

    if (state.action === 'reply_user' && text) {
      const targetId = state.targetId;
      adminStates.delete(userId);
      try {
        await ctx.telegram.sendMessage(
          targetId,
          `📩 <b>Admin javobi:</b>\n\n${escapeHtml(text)}`,
          { parse_mode: 'HTML' }
        );
        return ctx.reply(`✅ Javob <code>${targetId}</code> ga yuborildi.`, { parse_mode: 'HTML' });
      } catch {
        return ctx.reply('❌ Foydalanuvchiga xabar yuborib bo‘lmadi (botni bloklagan bo‘lishi mumkin).');
      }
    }

    if (state.action === 'broadcast' && state.step === 'message') {
      state.chatId = ctx.chat.id;
      state.messageId = ctx.message.message_id;
      state.step = 'confirm';
      const count = (await db.getAllUsers()).filter((u) => !u.banned).length;
      return ctx.reply(
        `📣 Ushbu xabar <b>${count}</b> ta foydalanuvchiga yuborilsinmi?`,
        {
          parse_mode: 'HTML',
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback('✅ Ha, yuborish', 'adm:broadcast_confirm'),
              Markup.button.callback('❌ Bekor qilish', 'adm:cancel'),
            ],
          ]),
        }
      );
    }
  });
}

module.exports = {
  registerAdminHandlers,
  isAdminInFlow,
};
