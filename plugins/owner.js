const { cmd } = require("../command");
const config = require("../config");
const { downloadMediaMessage } = require("@whiskeysockets/baileys");
const axios = require("axios");
const profileRequests = new Map();

cmd({
  pattern: "broadcast",
  react: "📡",
  desc: "Broadcast message",
  category: "owner",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  if (!q) return reply("❌ Provide message to broadcast.");
  const chats = Object.keys(await conn.groupFetchAllParticipating());
  let sent = 0;
  let failed = 0;
  for (const jid of chats) {
    try {
      await conn.sendMessage(jid, { text: `📡 *Broadcast*\n\n${q}` });
      sent++;
      await new Promise(r => setTimeout(r, 1500));
    } catch (error) {
      failed++;
      console.error(`[BROADCAST ERROR] ${jid}:`, error.message);
    }
  }
  await reply(`📡 Broadcast finished.\n✅ Sent: ${sent}\n❌ Failed: ${failed}\n👥 Groups: ${chats.length}`);
});

cmd({
  pattern: "restart",
  react: "🔄",
  desc: "Restart bot",
  category: "owner",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  await reply("🔄 *Restarting bot...*");
  process.exit(0);
});

cmd({
  pattern: "block",
  react: "🚫",
  desc: "Block a contact",
  category: "owner",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  const context = mek.message.extendedTextMessage?.contextInfo;
  const target = context?.participant || context?.remoteJid;
  if (!target) return reply("❌ Reply to someone!");
  await conn.updateBlockStatus(target, "block");
  await reply(`🚫 Blocked @${target.split("@")[0]}`);
});

cmd({
  pattern: "unblock",
  react: "✅",
  desc: "Unblock a contact",
  category: "owner",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  const context = mek.message.extendedTextMessage?.contextInfo;
  const target = context?.participant || context?.remoteJid;
  if (!target) return reply("❌ Reply to someone!");
  await conn.updateBlockStatus(target, "unblock");
  await reply(`✅ Unblocked @${target.split("@")[0]}`);
});

cmd({
  pattern: "blocklist",
  alias: ["botblocklist"],
  react: "🚫",
  desc: "List, block, or unblock numbers from using the bot",
  category: "owner",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  const { settings, saveSettings } = require("../settings");
  const [action, ...parts] = q.trim().split(/\s+/);
  const value = parts.join("").replace(/[^\d]/g, "");
  if (action?.toLowerCase() === "add" || action?.toLowerCase() === "remove") {
    if (!/^\d{7,15}$/.test(value)) {
      return reply("Usage: -blocklist add <phone number> or -blocklist remove <phone number>");
    }
    if (value === config.ownerNumber) return reply("❌ The owner cannot be blocked.");
    if (action.toLowerCase() === "add") {
      if (!settings.blockedUsers.includes(value)) {
        if (settings.blockedUsers.length >= 1000) {
          return reply("❌ The bot blocklist is full (1,000 numbers).");
        }
        settings.blockedUsers.push(value);
      }
      saveSettings();
      return reply(`🚫 +${value} can no longer use the bot.`);
    }
    const previousLength = settings.blockedUsers.length;
    settings.blockedUsers = settings.blockedUsers.filter(number => number !== value);
    if (settings.blockedUsers.length === previousLength) {
      return reply("❌ That number is not on the bot blocklist.");
    }
    saveSettings();
    return reply(`✅ +${value} can use the bot again.`);
  }
  const list = settings.blockedUsers.length
    ? settings.blockedUsers.map(number => `• +${number}`).join("\n")
    : "No blocked numbers.";
  await reply(`🚫 *BOT USER BLOCKLIST*\n\n${list}\n\nAdd: -blocklist add <number>\nRemove: -blocklist remove <number>`);
});

cmd({
  pattern: "setname",
  react: "✏️",
  desc: "Change the group name (in groups) or bot profile name (owner only)",
  category: "group",
  filename: __filename
}, async (conn, mek, m, { q, reply, isGroup, sender, isOwner, from }) => {
  if (!q.trim()) return reply("Usage: -setname <new bot name>");
  if (isGroup) {
    const metadata = await conn.groupMetadata(from);
    const senderNumber = sender.split("@")[0].split(":")[0];
    const participant = metadata.participants.find(item =>
      item.id.split("@")[0].split(":")[0] === senderNumber
    );
    if (!participant?.admin) return reply("❌ Only group admins can change the group name.");
    await conn.groupUpdateSubject(from, q.trim().slice(0, 100));
    return reply("✅ Group name updated.");
  }
  if (!isOwner) return reply("❌ Only the bot owner can change the bot profile name.");
  await conn.updateProfileName(q.trim());
  await reply("✅ Bot profile name updated.");
});

cmd({
  pattern: "setstatus",
  react: "📝",
  desc: "Change the bot profile status",
  category: "owner",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  if (!q.trim()) return reply("Usage: -setstatus <new status>");
  await conn.updateProfileStatus(q.trim());
  await reply("✅ Bot profile status updated.");
});

cmd({
  pattern: "setpp",
  react: "🖼️",
  desc: "Change the bot profile picture (reply to an image)",
  category: "owner",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { from, reply }) => {
  const context = mek.message.extendedTextMessage?.contextInfo;
  if (!context?.quotedMessage?.imageMessage) {
    return reply("Reply to an image with -setpp.");
  }
  const image = await downloadMediaMessage({
    key: { remoteJid: from, id: context.stanzaId, participant: context.participant },
    message: context.quotedMessage
  }, "buffer", {}, { logger: console });
  await conn.updateProfilePicture(conn.user.id, image);
  await reply("✅ Bot profile picture updated.");
});

cmd({
  pattern: "dp",
  alias: ["getpp"],
  react: "🖼️",
  desc: "Get a contact's public profile picture and send it to the owner",
  category: "tools",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { q, reply, sender, senderNumber }) => {
  const context = mek.message.extendedTextMessage?.contextInfo;
  const mentioned = context?.mentionedJid?.[0];
  const repliedJid = context?.participant || (context?.remoteJid?.endsWith("@s.whatsapp.net") ? context.remoteJid : null);
  const number = mentioned
    ? mentioned.split("@")[0].split(":")[0]
    : repliedJid && !q.trim()
      ? repliedJid.split("@")[0].split(":")[0]
      : q.replace(/@/g, "").replace(/[^\d]/g, "");
  if (!/^\d{7,15}$/.test(number)) {
    return reply("Usage: -dp <phone number>, mention a contact, or reply to one of their messages.");
  }

  const now = Date.now();
  const lastRequest = profileRequests.get(sender) || 0;
  if (now - lastRequest < 30000) return reply("⏳ Please wait 30 seconds before another profile-picture lookup.");
  profileRequests.set(sender, now);

  const targetJid = `${number}@s.whatsapp.net`;
  const ownerJid = `${config.ownerNumber}@s.whatsapp.net`;
  try {
    const pictureUrl = await conn.profilePictureUrl(targetJid, "image");
    if (!pictureUrl) throw new Error("Profile picture is unavailable.");
    const { data, headers } = await axios.get(pictureUrl, {
      responseType: "arraybuffer",
      timeout: 15000,
      maxContentLength: 5 * 1024 * 1024,
      maxBodyLength: 5 * 1024 * 1024
    });
    const mimeType = headers["content-type"]?.split(";")[0] || "image/jpeg";
    await conn.sendMessage(ownerJid, {
      image: Buffer.from(data),
      mimetype: mimeType,
      caption: `🖼️ *WhatsApp profile picture*\n📞 Contact: +${number}\n👤 Requested by: +${senderNumber || sender.split("@")[0].split(":")[0]}`
    });
    await reply("✅ Profile picture sent to the configured owner.");
  } catch (error) {
    console.error("[PROFILE PICTURE ERROR]", error.message);
    await reply("❌ Could not retrieve that profile picture. It may be unavailable or private.");
  } finally {
    setTimeout(() => {
      if (profileRequests.get(sender) === now) profileRequests.delete(sender);
    }, 30000).unref();
  }
});