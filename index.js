const http = require('http');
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

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(`${BOT_NAME} ishlamoqda!`);
});

async function start() {
  server.listen(PORT, () => {
    console.log(`🌐 HTTP server ${PORT}-portda ishga tushdi`);
  });

  await connectDb();
  await bot.launch();
  console.log(`🚀 ${BOT_NAME} (MongoDB) muvaffaqiyatli ishga tushdi!`);
}

start().catch((err) => {
  console.error('❌ Ishga tushirishda xato:', err);
  process.exit(1);
});

function shutdown(signal) {
  bot.stop(signal);
  server.close(() => process.exit(0));
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
