const mongoose = require('mongoose');

const channelSchema = new mongoose.Schema(
  {
    chatId: { type: String, required: true, unique: true },
    title: { type: String, default: '' },
    inviteLink: { type: String, default: '' },
  },
  { versionKey: false }
);

module.exports = mongoose.model('Channel', channelSchema);
