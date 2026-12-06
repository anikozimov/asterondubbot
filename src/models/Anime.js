const mongoose = require('mongoose');

const qualitySchema = new mongoose.Schema(
  {
    quality: { type: String, required: true },
    fileId: { type: String, required: true },
  },
  { _id: false }
);

const episodeSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true },
    qualities: { type: [qualitySchema], default: [] },
  },
  { _id: false }
);

const animeSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, index: true },
    codeLower: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    genre: { type: String, default: '' },
    status: { type: String, default: 'Ongoing' },
    description: { type: String, default: '' },
    views: { type: Number, default: 0 },
    posterFileId: { type: String, default: null },
    episodes: { type: [episodeSchema], default: [] },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model('Anime', animeSchema);
