const mongoose = require('mongoose');

const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    protectContent: { type: Boolean, default: false },
    maintenanceMode: { type: Boolean, default: false },
    baseChannelId: { type: String, default: '' },
    extraAdmins: { type: [Number], default: [] },
  },
  { versionKey: false }
);

module.exports = mongoose.model('Setting', settingSchema);
