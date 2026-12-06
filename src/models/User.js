const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    firstName: { type: String, default: '' },
    username: { type: String, default: '' },
    banned: { type: Boolean, default: false },
    favorites: { type: [String], default: [] },
    history: { type: Map, of: Number, default: {} },
    joinedAt: { type: Date, default: Date.now },
    lastActiveAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

module.exports = mongoose.model('User', userSchema);
