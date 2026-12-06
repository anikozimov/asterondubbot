require('dotenv').config();

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error('❌ XATO: .env faylida BOT_TOKEN topilmadi!');
  process.exit(1);
}

const MONGODB_URI = process.env.MONGODB_URI ? process.env.MONGODB_URI.trim() : '';

const ADMIN_IDS = (process.env.ADMIN_IDS || '')
  .split(',')
  .map((id) => Number(id.trim()))
  .filter((id) => !Number.isNaN(id) && id > 0);

const ENV_CHANNELS = (process.env.REQUIRED_CHANNELS || '')
  .split(',')
  .map((ch) => ch.trim())
  .filter(Boolean);

module.exports = {
  BOT_TOKEN,
  MONGODB_URI,
  ADMIN_IDS,
  ENV_CHANNELS,
  BASE_CHANNEL_ID: process.env.BASE_CHANNEL_ID ? process.env.BASE_CHANNEL_ID.trim() : '',
  PROTECT_CONTENT: String(process.env.PROTECT_CONTENT || 'false').toLowerCase() === 'true',
  BOT_NAME: process.env.BOT_NAME || 'Asteron Dubbing',
  ABOUT_TEXT:
    process.env.ABOUT_TEXT ||
    "🎬 Asteron Dubbing — sevimli anime va seriallaringizni sifatli o'zbekcha ovozda tomosha qiling!",
};
