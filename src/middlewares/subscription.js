const { Markup } = require('telegraf');
const { ENV_CHANNELS } = require('../config');
const db = require('../services/db');

async function getRequiredChannelsList() {
  const dbChannels = await db.getChannels();
  const map = new Map();

  for (const ch of ENV_CHANNELS) {
    map.set(ch, {
      chatId: ch,
      title: ch,
      inviteLink: ch.startsWith('@') ? `https://t.me/${ch.slice(1)}` : '',
    });
  }
  for (const ch of dbChannels) {
    map.set(String(ch.chatId), ch);
  }
  return Array.from(map.values());
}

async function checkUserSubscriptions(ctx) {
  const channels = await getRequiredChannelsList();
  if (channels.length === 0) {
    return { subscribed: true, missing: [] };
  }

  const userId = ctx.from?.id;
  if (!userId) return { subscribed: true, missing: [] };

  const missing = [];
  const allowedStatuses = new Set(['member', 'administrator', 'creator']);

  for (const ch of channels) {
    try {
      const member = await ctx.telegram.getChatMember(ch.chatId, userId);
      if (!allowedStatuses.has(member.status)) {
        missing.push(ch);
      }
    } catch (err) {
      console.warn(`⚠️ Obuna tekshirishda xato (${ch.chatId}):`, err.message);
    }
  }

  return {
    subscribed: missing.length === 0,
    missing,
  };
}

async function sendSubscriptionPrompt(ctx, missingChannels) {
  const buttons = [];

  for (let i = 0; i < missingChannels.length; i++) {
    const ch = missingChannels[i];
    const label =
      ch.title && ch.title !== ch.chatId ? `📢 ${ch.title}` : `📢 ${i + 1}-kanalga obuna bo‘lish`;
    if (ch.inviteLink) {
      buttons.push([Markup.button.url(label, ch.inviteLink)]);
    }
  }

  buttons.push([Markup.button.callback('✅ Tekshirish', 'check_sub')]);

  const text =
    '🔒 <b>Botdan foydalanish uchun quyidagi kanal(lar)ga obuna bo‘ling:</b>\n\n' +
    'Obuna bo‘lgach, <b>«✅ Tekshirish»</b> tugmasini bosing.';

  if (ctx.callbackQuery) {
    try {
      await ctx.editMessageText(text, {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard(buttons),
      });
    } catch {
      await ctx.reply(text, {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard(buttons),
      });
    }
  } else {
    await ctx.reply(text, {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard(buttons),
    });
  }
}

async function ensureSubscribed(ctx) {
  const { subscribed, missing } = await checkUserSubscriptions(ctx);
  if (!subscribed) {
    await sendSubscriptionPrompt(ctx, missing);
    return false;
  }
  return true;
}

module.exports = {
  getRequiredChannelsList,
  checkUserSubscriptions,
  sendSubscriptionPrompt,
  ensureSubscribed,
};
