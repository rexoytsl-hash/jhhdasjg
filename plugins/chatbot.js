const { cmd } = require("../command");
const config = require("../config");
const { settings, saveSettings } = require("../settings");

// Memory to store replies (Reset when bot restarts)
global.chatbotReplies = settings.chatbotReplies;
global.chatbotEnabled = settings.features.chatbot;

// 1. Enable/Disable Chatbot
cmd({ pattern: "chatbot", react: "🤖", desc: "Toggle Chatbot", category: "owner", ownerOnly: true, filename: __filename },
async (conn, mek, m, { q, reply }) => {
  if (q === 'on') {
    global.chatbotEnabled = true;
    settings.features.chatbot = true;
    saveSettings();
    return reply("🤖 Chatbot is now *ON*.");
  } else if (q === 'off') {
    global.chatbotEnabled = false;
    settings.features.chatbot = false;
    saveSettings();
    return reply("🤖 Chatbot is now *OFF*.");
  }
  reply(`🤖 Chatbot is currently *${global.chatbotEnabled ? 'ON' : 'OFF'}*.\nUse \`-chatbot on\` or \`-chatbot off\`.`);
});

// 2. Set Auto Reply (-r command)
cmd({ pattern: "r", react: "💬", desc: "Set auto reply", category: "owner", ownerOnly: true, filename: __filename },
async (conn, mek, m, { q, reply }) => {
  const input = q.trim();
  const removeMatch = input.match(/^delete\s+(.+)$/i);
  if (removeMatch) {
    const trigger = removeMatch[1].trim().toLocaleLowerCase();
    if (!Object.hasOwn(global.chatbotReplies, trigger)) {
      return reply(`❌ No auto-reply exists for "${trigger}".`);
    }
    delete global.chatbotReplies[trigger];
    delete settings.chatbotReplies[trigger];
    saveSettings();
    return reply(`🗑️ Auto-reply for "${trigger}" deleted.`);
  }

  const separator = input.indexOf('|');
  const args = separator >= 0
    ? [input.slice(0, separator).trim(), input.slice(separator + 1).trim()]
    : input.split(/\s+/);
  if (args.length < 2 || !args[0] || !args.slice(1).join(' ').trim()) {
    return reply("💬 Add: `-r <trigger> | <reply>`\nDelete: `-r delete <trigger>`");
  }

  const trigger = args[0].toLocaleLowerCase();
  if (trigger.length > 80 || args.slice(1).join(' ').length > 2000) {
    return reply("❌ Triggers are limited to 80 characters and replies to 2,000 characters.");
  }
  const response = args.slice(1).join(' ').trim();
  if (!Object.hasOwn(global.chatbotReplies, trigger) &&
      Object.keys(global.chatbotReplies).length >= 100) {
    return reply("❌ The bot supports up to 100 auto-reply triggers.");
  }
  global.chatbotReplies[trigger] = response;
  settings.chatbotReplies[trigger] = response;
  saveSettings();
  await reply(`✅ Auto-reply set!\n\nIf someone says: *${trigger}*\nBot will reply: *${response}*`);
});

// 3. The Listener (This is called by server.js)
const handleChatbot = async (conn, msg, from) => {
  if (!global.chatbotEnabled) return false;
  
  const text = (msg.message?.conversation || msg.message?.extendedTextMessage?.text || '').toLowerCase().trim();
  if (!text) return false;

  // Check if the whole message matches a trigger
  if (global.chatbotReplies[text]) {
    await conn.sendMessage(from, { text: global.chatbotReplies[text] }, { quoted: msg });
    return true; // Message was handled
  }
  
  return false;
};

module.exports = { handleChatbot };