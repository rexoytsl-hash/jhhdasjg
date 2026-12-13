const { cmd } = require("../command");
const { settings, saveSettings, isFeatureEnabled } = require("../settings");
const { downloadMediaMessage } = require("@whiskeysockets/baileys");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DEFAULT_BLOCKED_WORDS = ["fuck", "shit", "bitch", "huththi", "ponnaya", "pakaya"];
global.groupRules = settings.groupRules;
const duplicateGroupMessages = new Map();
const duplicateSpamWarnings = new Map();
const GROUP_MEDIA_DIR = path.join(
  path.resolve(process.env.BOT_DATA_DIR || path.join(__dirname, "..", "data")),
  "group-media"
);

async function saveGroupMedia(groupId, kind, buffer, mimetype) {
  const mediaType = ["image/png", "image/jpeg", "image/webp"].includes(mimetype) ? "image" :
    mimetype === "video/mp4" ? "video" : null;
  if (!["welcome", "goodbye"].includes(kind) || !mediaType || !Buffer.isBuffer(buffer) ||
      !buffer.length || buffer.length > 4 * 1024 * 1024) {
    throw new Error("Choose an image or MP4 video up to 4 MB.");
  }
  await fs.promises.mkdir(GROUP_MEDIA_DIR, { recursive: true });
  const name = `${crypto.createHash("sha256").update(groupId).digest("hex").slice(0, 24)}-${kind}.${mediaType === "image" ? "jpg" : "mp4"}`;
  await fs.promises.writeFile(path.join(GROUP_MEDIA_DIR, name), buffer);
  return { type: mediaType, fileName: name, mimetype };
}

async function removeGroupMedia(groupId, kind) {
  const groupSettings = settings.groupSettings[groupId] || {};
  const media = groupSettings[`${kind}Media`];
  if (media?.fileName) {
    await fs.promises.rm(path.join(GROUP_MEDIA_DIR, path.basename(media.fileName)), { force: true });
  }
  delete groupSettings[`${kind}Media`];
}

function parseBlockedWords(value) {
  const entries = Array.isArray(value) ? value : [value];
  const words = [];
  for (const entry of entries) {
    if (typeof entry !== "string") continue;
    const matches = entry.trim().match(/"[^"]+"|'[^']+'|[^\s,;]+/g) || [];
    for (const match of matches) {
      const word = match.replace(/^(?:"([\s\S]*)"|'([\s\S]*)')$/, "$1$2").trim();
      if (word) words.push(word);
    }
  }
  return [...new Set(words)];
}

async function requireGroupAdmin(conn, from, sender, reply) {
  if (!from.endsWith("@g.us")) {
    await reply("❌ This command can only be used in a group.");
    return false;
  }
  const metadata = await conn.groupMetadata(from);
  const senderNumber = sender.split("@")[0].split(":")[0];
  const participant = metadata.participants.find(item =>
    [item.id, item.jid, item.lid].some(jid =>
      typeof jid === "string" && jid.split("@")[0].split(":")[0] === senderNumber
    )
  );
  if (!participant?.admin) {
    await reply("❌ Only group admins can use this command.");
    return false;
  }
  return true;
}

cmd({ pattern: "rules", react: "📜", desc: "Show group rules", category: "group", filename: __filename },
async (conn, mek, m, { from, reply, isGroup }) => {
  if (!isGroup) return reply("❌ Group only!");
  const rules = global.groupRules[from] || "No rules set for this group yet. Admin can use `-addrules <text>`.";
  await reply(`📜 *GROUP RULES*\n\n${rules}\n\n👑 *Powered By*\n\`\`</dev>UNC Owner\`\``);
});

cmd({ pattern: "addrules", react: "📝", desc: "Add group rules", category: "group", filename: __filename },
async (conn, mek, m, { from, q, reply, sender, isGroup }) => {
  if (!isGroup) return reply("❌ Group only!");
  if (!await requireGroupAdmin(conn, from, sender, reply)) return;
  if (!q) return reply("📝 Usage: `-addrules Do not spam!`");
  global.groupRules[from] = q;
  saveSettings();
  await reply("✅ Group rules updated!");
});

// Filter / Anti-badword (This catches bad words and sends to owner)
cmd({ pattern: "filter", react: "🛡️", desc: "Set badwords filter (ON/OFF)", category: "group", filename: __filename },
async (conn, mek, m, { from, q, reply, isGroup, sender }) => {
  if (!isGroup) return reply("❌ Group only!");
  if (!await requireGroupAdmin(conn, from, sender, reply)) return;
  const value = q.toLowerCase();
  if (!['on', 'off'].includes(value)) return reply("🛡️ Usage: `-filter on` or `-filter off`");
  settings.groupSettings[from] = {
    ...settings.groupSettings[from],
    filterEnabled: value === 'on'
  };
  settings.features.groupFilter = true;
  saveSettings();
  await reply(`🛡️ Badword filter is now *${value.toUpperCase()}* for this group.`);
});

cmd({
  pattern: "antilink",
  alias: ["blocklinks"],
  react: "🔗",
  desc: "Toggle link removal for this group",
  category: "group",
  filename: __filename
}, async (conn, mek, m, { from, q, reply, isGroup, sender }) => {
  if (!isGroup) return reply("❌ Group only!");
  if (!await requireGroupAdmin(conn, from, sender, reply)) return;
  const value = q.trim().toLowerCase();
  if (!["on", "off"].includes(value)) return reply("Usage: -antilink on/off");
  settings.groupSettings[from] = {
    ...settings.groupSettings[from],
    blockLinks: value === "on"
  };
  if (value === "on") settings.features.groupFilter = true;
  saveSettings();
  await reply(`🔗 Link filter is now ${value.toUpperCase()} for this group.`);
});

for (const [pattern, key, label] of [
  ["antispam", "antiSpam", "Anti-spam"],
  ["antitag", "antiTag", "Anti-tag"]
]) {
  cmd({
    pattern,
    react: pattern === "antispam" ? "🛡️" : "🏷️",
    desc: `Toggle ${label.toLowerCase()} protection in this group`,
    category: "group",
    filename: __filename
  }, async (conn, mek, m, { from, q, reply, isGroup, sender }) => {
    if (!isGroup) return reply("❌ Group only!");
    if (!await requireGroupAdmin(conn, from, sender, reply)) return;
    const value = q.trim().toLowerCase();
    if (!["on", "off"].includes(value)) return reply(`Usage: -${pattern} on/off`);
    settings.groupSettings[from] = {
      ...settings.groupSettings[from],
      [key]: value === "on"
    };
    if (value === "on") settings.features.groupFilter = true;
    saveSettings();
    await reply(`🛡️ ${label} is now ${value.toUpperCase()} for this group.`);
  });
}

cmd({
  pattern: "welcome",
  react: "👋",
  desc: "Configure group welcome messages",
  category: "group",
  filename: __filename
}, async (conn, mek, m, { from, q, reply, isGroup, sender }) => {
  if (!isGroup) return reply("❌ Group only!");
  if (!await requireGroupAdmin(conn, from, sender, reply)) return;
  const [action, ...text] = q.trim().split(/\s+/);
  const value = action?.toLowerCase();
  settings.groupSettings[from] = { ...settings.groupSettings[from] };
  if (["on", "off"].includes(value)) {
    settings.groupSettings[from].welcomeEnabled = value === "on";
  } else if (value === "clear-media") {
    await removeGroupMedia(from, "welcome");
  } else if (value === "set" && text.length) {
    settings.groupSettings[from].welcomeMessage = text.join(" ").slice(0, 500);
    settings.groupSettings[from].welcomeEnabled = true;
  } else {
    return reply("Usage: -welcome on/off, -welcome set <message>, or -welcome clear-media\nReply to an image/video when setting the message to include it. Use {{user}} to mention a member.");
  }
  const context = mek.message.extendedTextMessage?.contextInfo;
  const quoted = context?.quotedMessage?.ephemeralMessage?.message || context?.quotedMessage;
  const mediaType = ["imageMessage", "videoMessage"].find(type => quoted?.[type]);
  if (value === "set" && mediaType) {
    const mediaMessage = quoted[mediaType];
    const key = {
      remoteJid: context.remoteJid || from,
      id: context.stanzaId,
      participant: context.participant
    };
    const buffer = await downloadMediaMessage({ key, message: { [mediaType]: mediaMessage } }, "buffer", {}, { logger: console });
    settings.groupSettings[from].welcomeMedia = await saveGroupMedia(
      from,
      "welcome",
      buffer,
      mediaMessage.mimetype || (mediaType === "imageMessage" ? "image/jpeg" : "video/mp4")
    );
  }
  saveSettings();
  await reply(`👋 Welcome messages are ${settings.groupSettings[from].welcomeEnabled ? "ON" : "OFF"}.`);
});

cmd({
  pattern: "goodbye",
  react: "👋",
  desc: "Configure group goodbye messages",
  category: "group",
  filename: __filename
}, async (conn, mek, m, { from, q, reply, isGroup, sender }) => {
  if (!isGroup) return reply("❌ Group only!");
  if (!await requireGroupAdmin(conn, from, sender, reply)) return;
  const [action, ...text] = q.trim().split(/\s+/);
  const value = action?.toLowerCase();
  settings.groupSettings[from] = { ...settings.groupSettings[from] };
  if (["on", "off"].includes(value)) {
    settings.groupSettings[from].goodbyeEnabled = value === "on";
  } else if (value === "clear-media") {
    await removeGroupMedia(from, "goodbye");
  } else if (value === "set" && text.length) {
    settings.groupSettings[from].goodbyeMessage = text.join(" ").slice(0, 500);
    settings.groupSettings[from].goodbyeEnabled = true;
  } else {
    return reply("Usage: -goodbye on/off, -goodbye set <message>, or -goodbye clear-media\nReply to an image/video when setting the message to include it. Use {{user}} to mention a member.");
  }
  const context = mek.message.extendedTextMessage?.contextInfo;
  const quoted = context?.quotedMessage?.ephemeralMessage?.message || context?.quotedMessage;
  const mediaType = ["imageMessage", "videoMessage"].find(type => quoted?.[type]);
  if (value === "set" && mediaType) {
    const mediaMessage = quoted[mediaType];
    const key = {
      remoteJid: context.remoteJid || from,
      id: context.stanzaId,
      participant: context.participant
    };
    const buffer = await downloadMediaMessage({ key, message: { [mediaType]: mediaMessage } }, "buffer", {}, { logger: console });
    settings.groupSettings[from].goodbyeMedia = await saveGroupMedia(
      from,
      "goodbye",
      buffer,
      mediaMessage.mimetype || (mediaType === "imageMessage" ? "image/jpeg" : "video/mp4")
    );
  }
  saveSettings();
  await reply(`👋 Goodbye messages are ${settings.groupSettings[from].goodbyeEnabled ? "ON" : "OFF"}.`);
});

cmd({
  pattern: "admins",
  react: "👮",
  desc: "Show group administrators",
  category: "group",
  filename: __filename
}, async (conn, mek, m, { from, reply, isGroup }) => {
  if (!isGroup) return reply("❌ Group only!");
  const metadata = await conn.groupMetadata(from);
  const admins = metadata.participants.filter(item => item.admin);
  if (!admins.length) return reply("No group admins were found.");
  await conn.sendMessage(from, {
    text: `👮 *${metadata.subject} ADMINISTRATORS*\n\n${admins.map(item => `• @${item.id.split("@")[0].split(":")[0]}`).join("\n")}`,
    mentions: admins.map(item => item.id)
  }, { quoted: mek });
});

cmd({
  pattern: "groupstats",
  react: "📊",
  desc: "Show group member and admin statistics",
  category: "group",
  filename: __filename
}, async (conn, mek, m, { from, reply, isGroup }) => {
  if (!isGroup) return reply("❌ Group only!");
  const metadata = await conn.groupMetadata(from);
  const admins = metadata.participants.filter(item => item.admin).length;
  await reply(`📊 *${metadata.subject}*\n\n👥 Members: ${metadata.participants.length}\n👮 Admins: ${admins}`);
});

for (const [pattern, action, label] of [
  ["warn", "add", "Warn"],
  ["unwarn", "remove", "Remove warning"]
]) {
  cmd({
    pattern,
    react: action === "add" ? "⚠️" : "✅",
    desc: `${label} a group member`,
    category: "group",
    filename: __filename
  }, async (conn, mek, m, { from, q, reply, isGroup, sender }) => {
    if (!isGroup) return reply("❌ Group only!");
    if (!await requireGroupAdmin(conn, from, sender, reply)) return;
    const context = mek.message.extendedTextMessage?.contextInfo;
    const target = context?.participant || context?.mentionedJid?.[0];
    if (!target) return reply(`Reply to a member or mention them, then use -${pattern} <reason>.`);
    const number = target.split("@")[0].split(":")[0];
    const groupWarnings = settings.groupWarnings[from] || (settings.groupWarnings[from] = {});
    const record = groupWarnings[number] || { count: 0, reasons: [] };
    if (action === "add") {
      record.count += 1;
      record.reasons = [...record.reasons, q.trim().slice(0, 160) || "No reason provided"].slice(-5);
    } else {
      record.count = Math.max(0, record.count - 1);
      if (!record.count) record.reasons = [];
    }
    groupWarnings[number] = record;
    saveSettings();
    await conn.sendMessage(from, {
      text: action === "add"
        ? `⚠️ @${number} has ${record.count} warning(s).\n📝 Reason: ${q.trim() || "No reason provided"}`
        : `✅ Warning removed. @${number} now has ${record.count} warning(s).`,
      mentions: [target]
    }, { quoted: mek });
  });
}

cmd({
  pattern: "warnings",
  react: "📋",
  desc: "Check warning count in this group",
  category: "group",
  filename: __filename
}, async (conn, mek, m, { from, q, reply, isGroup, sender, senderJid, phoneNumber }) => {
  if (!isGroup) return reply("❌ Group only!");
  const context = mek.message.extendedTextMessage?.contextInfo;
  const target = context?.participant || context?.mentionedJid?.[0] ||
    (phoneNumber ? `${phoneNumber}@s.whatsapp.net` : senderJid || `${sender}@s.whatsapp.net`);
  const number = target.split("@")[0].split(":")[0];
  const count = settings.groupWarnings[from]?.[number]?.count || 0;
  await reply(`📋 @${number} has ${count} warning(s) in this group.`);
});

cmd({
  pattern: "setdesc",
  react: "📝",
  desc: "Change the group description",
  category: "group",
  filename: __filename
}, async (conn, mek, m, { from, q, reply, isGroup, sender }) => {
  if (!isGroup) return reply("❌ Group only!");
  if (!await requireGroupAdmin(conn, from, sender, reply)) return;
  if (!q.trim()) return reply("Usage: -setdesc <new group description>");
  await conn.groupUpdateDescription(from, q.trim());
  await reply("✅ Group description updated.");
});

const checkBadWords = async (conn, msg, from) => {
  if (!from.endsWith("@g.us") || !msg.message || !isFeatureEnabled("groupFilter")) return false;
  const groupSettings = settings.groupSettings[from] || {};
  const filterEnabled = groupSettings.filterEnabled ?? groupSettings.filter ?? false;
  if (!filterEnabled && !groupSettings.blockLinks && !groupSettings.antiSpam && !groupSettings.antiTag) return false;

  let message = msg.message;
  for (let depth = 0; depth < 5; depth += 1) {
    const wrapper = ["ephemeralMessage", "viewOnceMessage", "viewOnceMessageV2", "documentWithCaptionMessage"]
      .find(key => message[key]?.message);
    if (!wrapper) break;
    message = message[wrapper].message;
  }
  const text = (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    ''
  ).trim();
  if (!text) return false;

  const metadata = await conn.groupMetadata(from);
  const participantNumbers = participant => [participant?.id, participant?.jid, participant?.lid]
    .filter(Boolean)
    .map(jid => jid.split("@")[0].split(":")[0]);
  const sender = msg.key.participant || msg.key.remoteJid;
  const senderNumber = participantNumbers({ id: sender })[0] || "";
  const senderNumbers = new Set([
    ...participantNumbers({ id: sender }),
    ...participantNumbers({ id: msg.key.participantPn, jid: msg.key.senderPn })
  ]);
  const phoneNumbers = participantNumbers({ id: msg.key.participantPn, jid: msg.key.senderPn });
  const senderPhone = phoneNumbers[0] || senderNumber;
  const senderParticipant = metadata.participants.find(item =>
    participantNumbers(item).some(number => senderNumbers.has(number))
  );
  if (senderParticipant?.admin) return false;

  const botNumbers = new Set(participantNumbers({ id: conn.user?.id }));
  const botParticipant = metadata.participants.find(item =>
    participantNumbers(item).some(number => botNumbers.has(number))
  );
  if (!botParticipant?.admin) return false;

  const badWords = parseBlockedWords([
    ...DEFAULT_BLOCKED_WORDS,
    ...(Array.isArray(groupSettings.blockedWords) ? groupSettings.blockedWords : [])
  ]);
  const normalize = value => value.toLocaleLowerCase().match(/[\p{L}\p{N}_]+/gu) || [];
  const messageWords = normalize(text);
  const containsSequence = (source, sequence) =>
    source.some((_, index) =>
      sequence.every((token, offset) => source[index + offset] === token)
    );
  let matchedWord = filterEnabled && badWords.find(word => {
    if (typeof word !== 'string' || !word.trim()) return false;
    const blockedWords = normalize(word);
    if (!blockedWords.length) return false;
    return containsSequence(messageWords, blockedWords);
  });
  const hasLink = groupSettings.blockLinks &&
    /(?:https?:\/\/|www\.)[^\s]+|(?:[\w-]+\.)+[a-z]{2,}(?:\/[^\s]*)?/i.test(text);
  const mentions = message.extendedTextMessage?.contextInfo?.mentionedJid || [];
  const hasMassTag = groupSettings.antiTag &&
    (mentions.length >= 5 || /@everyone|@all/i.test(text));
  let isSpam = false;
  let removeSpammer = false;
  let spamKey = "";
  if (groupSettings.antiSpam) {
    const normalizedText = text.toLocaleLowerCase().replace(/\s+/g, " ").trim();
    spamKey = `${from}:${senderPhone}:${crypto.createHash("sha256").update(normalizedText).digest("hex")}`;
    const now = Date.now();
    const recent = (duplicateGroupMessages.get(spamKey) || []).filter(time => now - time < 20_000);
    recent.push(now);
    duplicateGroupMessages.set(spamKey, recent);
    isSpam = recent.filter(time => now - time < 10_000).length > 5;
    removeSpammer = recent.length > 20;
  }
  if (!matchedWord && !hasLink && !hasMassTag && !isSpam && !removeSpammer) return false;

  await conn.sendMessage(from, { delete: msg.key });
  if (removeSpammer) {
    await conn.sendMessage(from, {
      text: `🚫 @${senderPhone}, you repeated the same message more than 20 times in 20 seconds. Your message was deleted and you are being removed from the group.`,
      mentions: [sender]
    });
    try {
      await conn.groupParticipantsUpdate(from, [senderParticipant?.id || sender], "remove");
    } catch (error) {
      console.error(`[ANTI-SPAM REMOVE ERROR] ${from}:`, error.message);
      await conn.sendMessage(from, {
        text: `⚠️ @${senderPhone}'s repeated messages were deleted, but WhatsApp could not remove them. Check that the bot is a group admin.`,
        mentions: [sender]
      });
    }
    return true;
  }
  if (isSpam) {
    const now = Date.now();
    const lastWarning = duplicateSpamWarnings.get(spamKey) || 0;
    if (now - lastWarning >= 10_000) {
      duplicateSpamWarnings.set(spamKey, now);
      await conn.sendMessage(from, {
        text: `⚠️ @${senderPhone}, the same message was sent more than 5 times in 10 seconds. Your repeated message was deleted.`,
        mentions: [sender]
      });
    }
    return true;
  }
  const warning = (hasLink ? groupSettings.linkWarning : groupSettings.wordWarning)?.trim() ||
    (hasLink
      ? '⚠️ @{{user}}, links are not allowed in this group. Your message was removed.'
      : hasMassTag
        ? '⚠️ @{{user}}, mass tagging is not allowed in this group.'
        : `🛡️ @{{user}}, "${matchedWord}" is blocked in this group. Your message was removed.`);
  await conn.sendMessage(from, {
    text: warning.replaceAll('{{user}}', `@${senderPhone}`),
    mentions: [sender]
  });
  return true;
};

setInterval(() => {
  const cutoff = Date.now() - 20_000;
  for (const [key, timestamps] of duplicateGroupMessages) {
    const active = timestamps.filter(timestamp => timestamp >= cutoff);
    if (active.length) duplicateGroupMessages.set(key, active);
    else duplicateGroupMessages.delete(key);
  }
  for (const [key, timestamp] of duplicateSpamWarnings) {
    if (timestamp < cutoff) duplicateSpamWarnings.delete(key);
  }
}, 60_000).unref();

// Other Group Commands
cmd({ pattern: "tagall", react: "📢", desc: "Tag all", category: "group", filename: __filename },
async (conn, mek, m, { from, q, isGroup, sender, reply }) => {
  if (!isGroup) return;
  if (!await requireGroupAdmin(conn, from, sender, reply)) return;
  const meta = await conn.groupMetadata(from);
  const p = meta.participants.map(x => x.id);
  await conn.sendMessage(from, { text: `📢 ${q || 'Attention!'}\n\n${p.map(x => `@${x.split('@')[0]}`).join(' ')}`, mentions: p });
});

cmd({ pattern: "hidetag", react: "👻", desc: "Silent tag", category: "group", filename: __filename },
async (conn, mek, m, { from, q, isGroup, sender, reply }) => {
  if (!isGroup) return;
  if (!await requireGroupAdmin(conn, from, sender, reply)) return;
  const meta = await conn.groupMetadata(from);
  const p = meta.participants.map(x => x.id);
  await conn.sendMessage(from, { text: q || '👻', mentions: p });
});

cmd({ pattern: "kick", react: "🚪", desc: "Kick member", category: "group", filename: __filename },
async (conn, mek, m, { from, reply, isGroup, sender, q }) => {
  if (!isGroup) return reply("❌ Group only!");
  if (!await requireGroupAdmin(conn, from, sender, reply)) return;
  const target = mek.message.extendedTextMessage?.contextInfo?.participant ||
    (q.replace(/\D/g, "") ? `${q.replace(/\D/g, "")}@s.whatsapp.net` : null);
  if (!target) return reply("❌ Reply to a member!");
  await conn.groupParticipantsUpdate(from, [target], "remove");
  await reply(`🚪 Kicked @${target.split('@')[0]}`);
});

cmd({ pattern: "poll", react: "📊", desc: "Create poll", category: "group", filename: __filename },
async (conn, mek, m, { from, q, reply, isGroup }) => {
  if (!isGroup) return reply("❌ Group only!");
  const parts = q.split('|').map(part => part.trim()).filter(Boolean);
  if (parts.length < 3 || parts.length > 13) return reply("📊 Usage: `-poll Question | Option1 | Option2` (2-12 options)");
  const pollName = parts[0].trim();
  const options = parts.slice(1).map(o => o.trim());
  
  await conn.sendMessage(from, {
    poll: {
      name: pollName,
      values: options,
      selectableCount: 1
    }
  });
});

for (const [pattern, action, label] of [
  ["promote", "promote", "Promoted"],
  ["demote", "demote", "Demoted"]
]) {
  cmd({ pattern, react: "👮", desc: `${label} a group member`, category: "group", filename: __filename },
  async (conn, mek, m, { from, reply, isGroup, sender }) => {
    if (!isGroup) return reply("❌ Group only!");
    if (!await requireGroupAdmin(conn, from, sender, reply)) return;
    const target = mek.message.extendedTextMessage?.contextInfo?.participant;
    if (!target) return reply(`Reply to a member's message and use -${pattern}.`);
    await conn.groupParticipantsUpdate(from, [target], action);
    await reply(`✅ ${label} @${target.split("@")[0]}.`);
  });
}

for (const [pattern, setting, label] of [
  ["mute", "announcement", "Only admins can send messages now."],
  ["unmute", "not_announcement", "All members can send messages now."]
]) {
  cmd({ pattern, react: pattern === "mute" ? "🔇" : "🔊", desc: `Set group message mode: ${pattern}`, category: "group", filename: __filename },
  async (conn, mek, m, { from, reply, isGroup, sender }) => {
    if (!isGroup) return reply("❌ Group only!");
    if (!await requireGroupAdmin(conn, from, sender, reply)) return;
    await conn.groupSettingUpdate(from, setting);
    await reply(`✅ ${label}`);
  });
}

cmd({ pattern: "groupinfo", react: "ℹ️", desc: "Show group information", category: "group", filename: __filename },
async (conn, mek, m, { from, reply, isGroup }) => {
  if (!isGroup) return reply("❌ Group only!");
  const metadata = await conn.groupMetadata(from);
  await reply(`👥 *${metadata.subject}*\n📝 ${metadata.desc || "No description"}\n👤 Members: ${metadata.participants.length}\n🆔 ${from}`);
});

module.exports = {
  checkBadWords,
  parseBlockedWords,
  defaultBlockedWords: DEFAULT_BLOCKED_WORDS,
  handleParticipantUpdate: async (conn, update) => {
    const groupSettings = settings.groupSettings[update.id] || {};
    if (groupSettings.enabled === false || !Array.isArray(update.participants)) return;
    const isJoin = update.action === "add";
    const isLeave = update.action === "remove" || update.action === "leave";
    if (!isJoin && !isLeave) return;
    const enabled = isJoin ? groupSettings.welcomeEnabled : groupSettings.goodbyeEnabled;
    if (!enabled) return;
    const kind = isJoin ? "welcome" : "goodbye";
    const template = isJoin ? groupSettings.welcomeMessage : groupSettings.goodbyeMessage;
    const media = groupSettings[`${kind}Media`];
    for (const jid of update.participants) {
      const number = jid.split("@")[0].split(":")[0];
      const text = template?.trim() ||
        (isJoin ? "👋 Welcome, @{{user}}!" : "👋 Goodbye, @{{user}}!");
      const caption = text.replaceAll("{{user}}", `@${number}`);
      let payload = { text: caption, mentions: [jid] };
      if (media?.fileName && ["image", "video"].includes(media.type)) {
        const mediaPath = path.join(GROUP_MEDIA_DIR, path.basename(media.fileName));
        if (fs.existsSync(mediaPath)) {
          const bytes = await fs.promises.readFile(mediaPath);
          payload = media.type === "image"
            ? { image: bytes, caption, mimetype: media.mimetype || "image/jpeg", mentions: [jid] }
            : { video: bytes, caption, mimetype: media.mimetype || "video/mp4", mentions: [jid] };
        } else {
          console.error(`[GROUP ${kind.toUpperCase()} ERROR] Saved media file is missing: ${media.fileName}`);
        }
      }
      await conn.sendMessage(update.id, payload);
    }
  }
};

module.exports.saveGroupMedia = saveGroupMedia;
module.exports.removeGroupMedia = removeGroupMedia;