const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { MONGODB_URI, ADMIN_IDS, BASE_CHANNEL_ID, PROTECT_CONTENT } = require('../config');
const User = require('../models/User');
const Anime = require('../models/Anime');
const Channel = require('../models/Channel');
const Setting = require('../models/Setting');

const SETTINGS_KEY = 'global';

async function ensureSettings() {
  let doc = await Setting.findOne({ key: SETTINGS_KEY });
  if (!doc) {
    doc = await Setting.create({
      key: SETTINGS_KEY,
      protectContent: PROTECT_CONTENT,
      maintenanceMode: false,
      baseChannelId: BASE_CHANNEL_ID || '',
      extraAdmins: [],
    });
  }
  return doc;
}

async function migrateFromJsonIfNeeded() {
  const jsonPath = path.join(__dirname, '..', '..', 'data', 'db.json');
  if (!fs.existsSync(jsonPath)) return;

  const [userCount, animeCount] = await Promise.all([
    User.countDocuments(),
    Anime.countDocuments(),
  ]);
  if (userCount > 0 || animeCount > 0) return;

  try {
    const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

    if (Array.isArray(raw.users) && raw.users.length > 0) {
      const userOps = raw.users.map((u) => ({
        updateOne: {
          filter: { id: u.id },
          update: {
            $setOnInsert: {
              id: u.id,
              firstName: u.firstName || '',
              username: u.username || '',
              banned: Boolean(u.banned),
              favorites: Array.isArray(u.favorites) ? u.favorites : [],
              history: u.history && typeof u.history === 'object' ? u.history : {},
              joinedAt: u.joinedAt ? new Date(u.joinedAt) : new Date(),
              lastActiveAt: u.lastActiveAt ? new Date(u.lastActiveAt) : new Date(),
            },
          },
          upsert: true,
        },
      }));
      await User.bulkWrite(userOps);
    }

    if (Array.isArray(raw.animes) && raw.animes.length > 0) {
      const animeOps = raw.animes.map((a) => ({
        updateOne: {
          filter: { codeLower: String(a.code).trim().toLowerCase() },
          update: {
            $setOnInsert: {
              code: String(a.code).trim(),
              codeLower: String(a.code).trim().toLowerCase(),
              title: a.title,
              genre: a.genre || '',
              status: a.status || 'Ongoing',
              description: a.description || '',
              views: typeof a.views === 'number' ? a.views : 0,
              posterFileId: a.posterFileId || null,
              episodes: Array.isArray(a.episodes) ? a.episodes : [],
            },
          },
          upsert: true,
        },
      }));
      await Anime.bulkWrite(animeOps);
    }

    if (Array.isArray(raw.channels) && raw.channels.length > 0) {
      for (const ch of raw.channels) {
        await Channel.updateOne(
          { chatId: String(ch.chatId) },
          {
            $setOnInsert: {
              chatId: String(ch.chatId),
              title: ch.title || String(ch.chatId),
              inviteLink: ch.inviteLink || '',
            },
          },
          { upsert: true }
        );
      }
    }

    if (raw.settings) {
      await Setting.updateOne(
        { key: SETTINGS_KEY },
        {
          $set: {
            protectContent: Boolean(raw.settings.protectContent),
            maintenanceMode: Boolean(raw.settings.maintenanceMode),
            baseChannelId: raw.settings.baseChannelId || '',
            extraAdmins: Array.isArray(raw.settings.extraAdmins) ? raw.settings.extraAdmins : [],
          },
        },
        { upsert: true }
      );
    }

    console.log('✅ Eski data/db.json ma’lumotlari MongoDB ga muvaffaqiyatli ko‘chirildi!');
  } catch (err) {
    console.warn('⚠️ data/db.json dan migratsiya qilishda xato:', err.message);
  }
}

async function connectDb() {
  if (!MONGODB_URI || MONGODB_URI.includes('USERNAME:PASSWORD')) {
    console.error('❌ XATO: .env faylida haqiqiy MONGODB_URI ni kiriting!');
    process.exit(1);
  }
  await mongoose.connect(MONGODB_URI);
  await ensureSettings();
  await migrateFromJsonIfNeeded();
  console.log('🍃 MongoDB ga muvaffaqiyatli ulandi!');
}

async function exportBackup() {
  const [users, animes, channels, settings] = await Promise.all([
    User.find().lean(),
    Anime.find().lean(),
    Channel.find().lean(),
    ensureSettings(),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    users,
    animes,
    channels,
    settings: {
      protectContent: settings.protectContent,
      maintenanceMode: settings.maintenanceMode,
      baseChannelId: settings.baseChannelId,
      extraAdmins: settings.extraAdmins,
    },
  };
}

// --- Settings & Admins ---
async function getSettings() {
  const s = await ensureSettings();
  return s.toObject();
}

async function setProtectContent(enabled) {
  const s = await Setting.findOneAndUpdate(
    { key: SETTINGS_KEY },
    { $set: { protectContent: Boolean(enabled) } },
    { new: true, upsert: true }
  );
  return s.toObject();
}

async function setMaintenanceMode(enabled) {
  const s = await Setting.findOneAndUpdate(
    { key: SETTINGS_KEY },
    { $set: { maintenanceMode: Boolean(enabled) } },
    { new: true, upsert: true }
  );
  return s.toObject();
}

async function setBaseChannelId(chatId) {
  const s = await Setting.findOneAndUpdate(
    { key: SETTINGS_KEY },
    { $set: { baseChannelId: chatId ? String(chatId).trim() : '' } },
    { new: true, upsert: true }
  );
  return s.toObject();
}

async function getAdminIds() {
  const s = await ensureSettings();
  const extra = s.extraAdmins || [];
  return Array.from(new Set([...ADMIN_IDS, ...extra.map(Number)])).filter(
    (id) => !Number.isNaN(id) && id > 0
  );
}

async function addExtraAdmin(userId) {
  const id = Number(userId);
  if (Number.isNaN(id) || id <= 0) return { ok: false, error: 'Noto‘g‘ri ID.' };
  const admins = await getAdminIds();
  if (admins.includes(id)) return { ok: false, error: 'Bu foydalanuvchi allaqachon admin.' };
  await Setting.updateOne({ key: SETTINGS_KEY }, { $addToSet: { extraAdmins: id } });
  return { ok: true };
}

async function removeExtraAdmin(userId) {
  const id = Number(userId);
  if (ADMIN_IDS.includes(id)) {
    return { ok: false, error: '.env dagi asosiy adminni o‘chirib bo‘lmaydi.' };
  }
  const s = await ensureSettings();
  if (!s.extraAdmins.includes(id)) {
    return { ok: false, error: 'Bunday qo‘shimcha admin topilmadi.' };
  }
  await Setting.updateOne({ key: SETTINGS_KEY }, { $pull: { extraAdmins: id } });
  return { ok: true };
}

// --- Users ---
async function upsertUser(tgUser) {
  await User.updateOne(
    { id: tgUser.id },
    {
      $set: {
        firstName: tgUser.first_name || '',
        username: tgUser.username || '',
        lastActiveAt: new Date(),
      },
      $setOnInsert: {
        id: tgUser.id,
        banned: false,
        favorites: [],
        history: {},
        joinedAt: new Date(),
      },
    },
    { upsert: true }
  );
}

async function getUser(userId) {
  return User.findOne({ id: Number(userId) }).lean();
}

async function getAllUsers() {
  return User.find().lean();
}

async function isUserBanned(userId) {
  const u = await User.findOne({ id: Number(userId) }, { banned: 1 }).lean();
  return Boolean(u?.banned);
}

async function setUserBanned(userId, banned) {
  await User.updateOne(
    { id: Number(userId) },
    {
      $set: { banned: Boolean(banned) },
      $setOnInsert: { id: Number(userId), joinedAt: new Date(), lastActiveAt: new Date() },
    },
    { upsert: true }
  );
  return true;
}

// --- Favorites & Watch History ---
async function isFavorite(userId, animeCode) {
  const user = await User.findOne({ id: Number(userId) }, { favorites: 1 }).lean();
  if (!user || !user.favorites) return false;
  const target = String(animeCode).trim().toLowerCase();
  return user.favorites.some((c) => String(c).toLowerCase() === target);
}

async function toggleFavorite(userId, animeCode) {
  const user = await User.findOne({ id: Number(userId) });
  if (!user) return false;

  const cleanCode = String(animeCode).trim();
  const idx = user.favorites.findIndex((c) => c.toLowerCase() === cleanCode.toLowerCase());
  let added;
  if (idx === -1) {
    user.favorites.push(cleanCode);
    added = true;
  } else {
    user.favorites.splice(idx, 1);
    added = false;
  }
  await user.save();
  return added;
}

async function getUserFavorites(userId) {
  const user = await User.findOne({ id: Number(userId) }, { favorites: 1 }).lean();
  if (!user || !user.favorites?.length) return [];
  const codesLower = user.favorites.map((c) => String(c).toLowerCase());
  return Anime.find({ codeLower: { $in: codesLower } }).lean();
}

async function getUsersWhoFavorited(animeCode) {
  const target = String(animeCode).trim();
  return User.find({
    banned: false,
    favorites: { $regex: new RegExp(`^${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
  }).lean();
}

async function setWatchHistory(userId, animeCode, epNumber) {
  await User.updateOne(
    { id: Number(userId) },
    { $set: { [`history.${String(animeCode)}`]: Number(epNumber) } }
  );
}

async function getLastWatchedEpisode(userId, animeCode) {
  const user = await User.findOne({ id: Number(userId) }, { history: 1 }).lean();
  if (!user || !user.history) return null;
  const val = user.history[String(animeCode)];
  return typeof val === 'number' ? val : null;
}

// --- Animes ---
async function getAllAnimes() {
  return Anime.find().sort({ createdAt: 1 }).lean();
}

async function getAnimeByCode(code) {
  const normalized = String(code).trim().toLowerCase();
  return Anime.findOne({ codeLower: normalized }).lean();
}

async function searchAnimes(query) {
  const q = String(query).trim();
  if (!q) return [];
  const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(safe, 'i');
  return Anime.find({
    $or: [{ title: regex }, { genre: regex }, { codeLower: q.toLowerCase() }],
  }).lean();
}

async function getRecentAnimes(limit = 10) {
  return Anime.find().sort({ updatedAt: -1 }).limit(limit).lean();
}

async function getTopAnimes(limit = 10) {
  return Anime.find().sort({ views: -1 }).limit(limit).lean();
}

async function incrementAnimeViews(code) {
  await Anime.updateOne(
    { codeLower: String(code).trim().toLowerCase() },
    { $inc: { views: 1 } }
  );
}

async function getAllGenres() {
  const animes = await Anime.find({}, { genre: 1 }).lean();
  const genreSet = new Set();
  for (const a of animes) {
    if (!a.genre) continue;
    a.genre
      .split(/[,/|]+/)
      .map((g) => g.trim())
      .filter(Boolean)
      .forEach((g) => genreSet.add(g));
  }
  return Array.from(genreSet).sort((a, b) => a.localeCompare(b));
}

async function getAnimesByGenre(genre) {
  const target = String(genre).trim().toLowerCase();
  const all = await Anime.find().lean();
  return all.filter(
    (a) =>
      a.genre &&
      a.genre
        .split(/[,/|]+/)
        .map((g) => g.trim().toLowerCase())
        .includes(target)
  );
}

async function getAnimesByStatus(status) {
  const target = String(status).trim();
  return Anime.find({ status: new RegExp(`^${target}$`, 'i') }).lean();
}

async function addAnime({ code, title, genre, status = 'Ongoing', description = '', posterFileId }) {
  const cleanCode = String(code).trim();
  const codeLower = cleanCode.toLowerCase();
  const exists = await Anime.exists({ codeLower });
  if (exists) {
    return { ok: false, error: 'Bu kodli anime allaqachon mavjud.' };
  }

  const anime = await Anime.create({
    code: cleanCode,
    codeLower,
    title: title.trim(),
    genre: genre.trim(),
    status: status || 'Ongoing',
    description: description ? description.trim() : '',
    views: 0,
    posterFileId: posterFileId || null,
    episodes: [],
  });
  return { ok: true, anime: anime.toObject() };
}

async function updateAnimeField(code, field, value) {
  const anime = await Anime.findOneAndUpdate(
    { codeLower: String(code).trim().toLowerCase() },
    { $set: { [field]: value } },
    { new: true }
  ).lean();
  if (!anime) return { ok: false, error: 'Anime topilmadi.' };
  return { ok: true, anime };
}

async function addEpisode(code, { number, quality, fileId }) {
  const anime = await Anime.findOne({ codeLower: String(code).trim().toLowerCase() });
  if (!anime) {
    return { ok: false, error: 'Anime topilmadi.' };
  }

  const epNum = Number(number);
  const cleanQuality = String(quality).trim();
  let ep = anime.episodes.find((e) => e.number === epNum);

  if (!ep) {
    anime.episodes.push({
      number: epNum,
      qualities: [{ quality: cleanQuality, fileId }],
    });
  } else {
    const qIdx = ep.qualities.findIndex(
      (q) => q.quality.toLowerCase() === cleanQuality.toLowerCase()
    );
    if (qIdx === -1) {
      ep.qualities.push({ quality: cleanQuality, fileId });
    } else {
      ep.qualities[qIdx].fileId = fileId;
    }
  }

  anime.episodes.sort((a, b) => a.number - b.number);
  await anime.save();
  return { ok: true, anime: anime.toObject() };
}

async function deleteAnime(code) {
  const res = await Anime.deleteOne({ codeLower: String(code).trim().toLowerCase() });
  return res.deletedCount > 0;
}

async function deleteEpisode(code, epNumber) {
  const anime = await Anime.findOne({ codeLower: String(code).trim().toLowerCase() });
  if (!anime) return false;
  const before = anime.episodes.length;
  anime.episodes = anime.episodes.filter((e) => e.number !== Number(epNumber));
  if (anime.episodes.length === before) return false;
  await anime.save();
  return true;
}

// --- Channels ---
async function getChannels() {
  return Channel.find().lean();
}

async function addChannel({ chatId, title, inviteLink }) {
  const cleanId = String(chatId).trim();
  const exists = await Channel.exists({ chatId: cleanId });
  if (exists) {
    return { ok: false, error: 'Bu kanal allaqachon qo‘shilgan.' };
  }
  await Channel.create({
    chatId: cleanId,
    title: title || cleanId,
    inviteLink: inviteLink || (cleanId.startsWith('@') ? `https://t.me/${cleanId.slice(1)}` : ''),
  });
  return { ok: true };
}

async function removeChannel(chatId) {
  const res = await Channel.deleteOne({ chatId: String(chatId).trim() });
  return res.deletedCount > 0;
}

// --- Stats ---
async function getStats() {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [totalUsers, activeToday, bannedUsers, animes, totalChannels] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ lastActiveAt: { $gte: startOfToday } }),
    User.countDocuments({ banned: true }),
    Anime.find({}, { episodes: 1, views: 1 }).lean(),
    Channel.countDocuments(),
  ]);

  const totalEpisodes = animes.reduce((sum, a) => sum + (a.episodes?.length || 0), 0);
  const totalViews = animes.reduce((sum, a) => sum + (a.views || 0), 0);

  return {
    totalUsers,
    activeToday,
    bannedUsers,
    totalAnimes: animes.length,
    totalEpisodes,
    totalViews,
    totalChannels,
  };
}

module.exports = {
  connectDb,
  exportBackup,
  getSettings,
  setProtectContent,
  setMaintenanceMode,
  setBaseChannelId,
  getAdminIds,
  addExtraAdmin,
  removeExtraAdmin,
  upsertUser,
  getUser,
  getAllUsers,
  isUserBanned,
  setUserBanned,
  isFavorite,
  toggleFavorite,
  getUserFavorites,
  getUsersWhoFavorited,
  setWatchHistory,
  getLastWatchedEpisode,
  getAllAnimes,
  getAnimeByCode,
  searchAnimes,
  getRecentAnimes,
  getTopAnimes,
  incrementAnimeViews,
  getAllGenres,
  getAnimesByGenre,
  getAnimesByStatus,
  addAnime,
  updateAnimeField,
  addEpisode,
  deleteAnime,
  deleteEpisode,
  getChannels,
  addChannel,
  removeChannel,
  getStats,
};
