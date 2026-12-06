const db = require('../services/db');

const lastActionMap = new Map();
const COOLDOWN_MS = 700;

function antiSpamMiddleware() {
  return async (ctx, next) => {
    const userId = ctx.from?.id;
    if (!userId) return next();

    const adminIds = await db.getAdminIds();
    const isAdmin = adminIds.includes(Number(userId));

    if (!isAdmin && (await db.isUserBanned(userId))) {
      if (ctx.callbackQuery) {
        return ctx.answerCbQuery('⛔️ Siz botdan bloklangansiz.', { show_alert: true }).catch(() => {});
      }
      return ctx.reply('⛔️ Siz botdan bloklangansiz.').catch(() => {});
    }

    const settings = await db.getSettings();
    if (!isAdmin && settings.maintenanceMode) {
      if (ctx.inlineQuery) return ctx.answerInlineQuery([]).catch(() => {});
      if (ctx.callbackQuery) {
        return ctx
          .answerCbQuery('🚧 Botda texnik ishlar ketmoqda. Tez orada qaytamiz!', {
            show_alert: true,
          })
          .catch(() => {});
      }
      return ctx
        .reply('🚧 <b>Botda texnik ishlar olib borilmoqda.</b>\nTez orada qaytamiz!', {
          parse_mode: 'HTML',
        })
        .catch(() => {});
    }

    if (isAdmin || ctx.inlineQuery) {
      return next();
    }

    const now = Date.now();
    const last = lastActionMap.get(userId) || 0;
    if (now - last < COOLDOWN_MS) {
      if (ctx.callbackQuery) {
        return ctx.answerCbQuery('⏳ Biroz sekinroq bosing...').catch(() => {});
      }
      return;
    }

    lastActionMap.set(userId, now);
    return next();
  };
}

module.exports = {
  antiSpamMiddleware,
};
