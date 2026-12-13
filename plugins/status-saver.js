const { cmd } = require("../command");
const config = require("../config");
const { downloadMediaMessage } = require("@whiskeysockets/baileys");

cmd({
  pattern: "save",
  alias: ["status", "savestatus"],
  react: "📥",
  desc: "Save WhatsApp status (reply to a status with -save)",
  category: "utility",
  filename: __filename
}, async (conn, mek, m, { from, reply, quoted }) => {
  try {
    const context = mek.message.extendedTextMessage?.contextInfo;
    const isStatusReply = context?.remoteJid === "status@broadcast" ||
      from === "status@broadcast" || Boolean(context?.quotedMessage?.statusJid);
    if (!quoted || !context?.stanzaId || !isStatusReply) {
      return reply("❌ *Reply to a WhatsApp status with `-save` to save it!*");
    }

    const ownerJid = `${config.ownerNumber}@s.whatsapp.net`;
    const message = quoted.ephemeralMessage?.message || quoted;
    const type = ["imageMessage", "videoMessage", "audioMessage", "documentMessage"]
      .find(name => message[name]);
    const statusKey = {
      remoteJid: context.remoteJid || "status@broadcast",
      fromMe: false,
      id: context.stanzaId,
      participant: context.participant
    };
    const caption = message[type]?.caption || "";
    if (!type) {
      const text = message.conversation || message.extendedTextMessage?.text || "";
      if (!text) return reply("❌ This status type cannot be saved.");
      await conn.sendMessage(ownerJid, {
        text: `📥 *Saved WhatsApp status*\n\n${text}`
      });
    } else {
      const media = await downloadMediaMessage({
        key: statusKey,
        message: { [type]: message[type] }
      }, "buffer", {}, { logger: console });
      const note = `📥 *Saved WhatsApp status*${caption ? `\n\n${caption}` : ""}`;
      if (type === "imageMessage") {
        await conn.sendMessage(ownerJid, {
          image: media,
          caption: note,
          mimetype: message[type].mimetype || "image/jpeg"
        });
      } else if (type === "videoMessage") {
        await conn.sendMessage(ownerJid, {
          video: media,
          caption: note,
          mimetype: message[type].mimetype || "video/mp4"
        });
      } else if (type === "audioMessage") {
        await conn.sendMessage(ownerJid, {
          audio: media,
          mimetype: message[type].mimetype || "audio/ogg; codecs=opus",
          ptt: message[type].ptt === true
        });
        await conn.sendMessage(ownerJid, { text: note });
      } else {
        await conn.sendMessage(ownerJid, {
          document: media,
          fileName: message[type].fileName || "whatsapp-status",
          mimetype: message[type].mimetype || "application/octet-stream",
          caption: note
        });
      }
    }

    await conn.sendMessage(from, { react: { text: "✅", key: mek.key } });
  } catch (e) {
    console.error("Status Saver Error:", e);
    reply(`*❌ Error saving status:* ${e.message || e}`);
  }
});