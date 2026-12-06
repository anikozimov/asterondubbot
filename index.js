const { Telegraf } = require('telegraf');
const { BOT_TOKEN, BOT_NAME } = require('./src/config');
const { connectDb } = require('./src/services/db');
const { antiSpamMiddleware } = require('./src/middlewares/throttle');
const { registerAdminHandlers, isAdminInFlow } = require('./src/handlers/admin');
const { registerUserHandlers } = require('./src/handlers/user');

const bot = new Telegraf(BOT_TOKEN);

bot.catch((err, ctx) => {
  console.error(`❌ Bot xatosi (${ctx.updateType}):`, err);
});

bot.use(antiSpamMiddleware());
registerAdminHandlers(bot);
registerUserHandlers(bot, isAdminInFlow);

async function start() {
  await connectDb();
  await bot.launch();
  console.log(`🚀 ${BOT_NAME} (MongoDB) muvaffaqiyatli ishga tushdi!`);
}

start().catch((err) => {
  console.error('❌ Ishga tushirishda xato:', err);
  process.exit(1);
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
