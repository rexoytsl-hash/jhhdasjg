const { cmd } = require("../command");
const { settings, saveSettings } = require("../settings");

cmd({
  pattern: "autoread",
  react: "👀",
  desc: "Toggle automatic message read receipts",
  category: "privacy",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  if (!["on", "off"].includes(q.toLowerCase())) {
    return reply(`👀 Auto-read is ${settings.features.autoRead ? "ON" : "OFF"}.\nUse -autoread on/off.`);
  }
  settings.features.autoRead = q.toLowerCase() === "on";
  saveSettings();
  await reply(`👀 Auto-read is now ${settings.features.autoRead ? "ON" : "OFF"}.`);
});

cmd({
  pattern: "react",
  react: "✨",
  desc: "Toggle automatic random reactions to incoming messages",
  category: "automation",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  const value = q.trim().toLowerCase();
  if (!["on", "off"].includes(value)) {
    return reply(`✨ Random reactions are ${settings.features.randomReactions ? "ON" : "OFF"}.\nUse -react on/off.`);
  }
  settings.features.randomReactions = value === "on";
  saveSettings();
  await reply(`✨ Random reactions are now ${settings.features.randomReactions ? "ON" : "OFF"}.`);
});
