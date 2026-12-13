const { cmd } = require("../command");
const config = require("../config");
const { downloadMediaMessage } = require("@whiskeysockets/baileys");

const MAX_REPORT_MEDIA_BYTES = 10 * 1024 * 1024;
const MEDIA_TYPES = ["imageMessage", "videoMessage", "audioMessage", "documentMessage"];

function mediaLength(message, type) {
  const length = message?.[type]?.fileLength;
  if (length === undefined || length === null) return 0;
  const parsed = Number(length.toString());
  return Number.isFinite(parsed) ? parsed : 0;
}

function reportMedia(message, key) {
  const type = Object.keys(message || {}).find(name => MEDIA_TYPES.includes(name));
  if (!type) return null;
  if (mediaLength(message, type) > MAX_REPORT_MEDIA_BYTES) {
    throw new Error("Report attachments must be 10 MB or smaller.");
  }
  return { type, message: message[type], key };
}

function buildReportText({ title, phoneNumber, isGroup, reason, mediaType }) {
  return [
    `🐞 *${title}*`,
    `👤 *Reported by:* ${phoneNumber ? `+${phoneNumber}` : "Phone number unavailable"}`,
    `${isGroup ? "👥 *Context:* Group message" : "💬 *Context:* Private message"}`,
    reason ? `📝 *Details:* ${reason}` : "📝 *Details:* See attached message.",
    mediaType ? `📎 *Attachment:* ${mediaType.replace("Message", "")}` : "📎 *Attachment:* None"
  ].join("\n");
}

cmd({
  pattern: "breport",
  alias: ["reportbug"],
  react: "🐞",
  desc: "Send a bot bug report to the developer, with optional screenshot/media",
  category: "report",
  filename: __filename
}, async (conn, mek, m, { from, phoneNumber, q, reply, isGroup }) => {
  const context = mek.message.extendedTextMessage?.contextInfo;
  const currentMessage = mek.message.ephemeralMessage?.message || mek.message;
  const quotedMessage = context?.quotedMessage?.ephemeralMessage?.message || context?.quotedMessage;
  let attachment;
  try {
    attachment = reportMedia(currentMessage, mek.key) ||
      (quotedMessage
        ? reportMedia(quotedMessage, {
          id: context.stanzaId,
          remoteJid: context.remoteJid || from,
          participant: context.participant
        })
        : null);
  } catch (error) {
    return reply(`❌ ${error.message}`);
  }
  if (!q.trim() && !attachment) {
    return reply("🐞 Describe the bug with `-breport <details>` or attach/reply to a screenshot or media file.");
  }

  try {
    let mediaBuffer;
    if (attachment) {
      mediaBuffer = await downloadMediaMessage({
        key: attachment.key,
        message: { [attachment.type]: attachment.message }
      }, "buffer", {}, { logger: console });
      if (mediaBuffer.length > MAX_REPORT_MEDIA_BYTES) {
        return reply("❌ Report attachments must be 10 MB or smaller.");
      }
    }

    const report = buildReportText({
      title: "BOT BUG REPORT",
      phoneNumber,
      isGroup,
      reason: q.trim(),
      mediaType: attachment?.type
    });
    const developerJid = `${config.developerNumber}@s.whatsapp.net`;
    if (!attachment) {
      await conn.sendMessage(developerJid, { text: report });
    } else if (attachment.type === "imageMessage") {
      await conn.sendMessage(developerJid, {
        image: mediaBuffer,
        caption: report,
        mimetype: attachment.message.mimetype || "image/jpeg"
      });
    } else if (attachment.type === "videoMessage") {
      await conn.sendMessage(developerJid, {
        video: mediaBuffer,
        caption: report,
        mimetype: attachment.message.mimetype || "video/mp4"
      });
    } else if (attachment.type === "audioMessage") {
      await conn.sendMessage(developerJid, {
        audio: mediaBuffer,
        caption: report,
        mimetype: attachment.message.mimetype || "application/octet-stream",
        ptt: attachment.message.ptt === true
      });
      await conn.sendMessage(developerJid, { text: report });
    } else {
      await conn.sendMessage(developerJid, {
        document: mediaBuffer,
        fileName: attachment.message.fileName || "bug-report-attachment",
        mimetype: attachment.message.mimetype || "application/octet-stream",
        caption: report
      });
    }
    await reply("✅ Your bug report was sent to the bot developer.");
  } catch (error) {
    console.error("[BUG REPORT ERROR]", error.message);
    await reply(`❌ Could not send the report: ${error.message}`);
  }
});

cmd({
  pattern: "gf",
  react: "🚩",
  desc: "Report a replied-to group message to all group admins",
  category: "group",
  filename: __filename
}, async (conn, mek, m, { from, sender, q, reply, isGroup }) => {
  if (!isGroup) return reply("❌ Use `-gf` in a group.");
  const context = mek.message.extendedTextMessage?.contextInfo;
  const reportedMessage = context?.quotedMessage;
  if (!reportedMessage || !context.stanzaId) {
    return reply("🚩 Reply to the message you want to report, then use `-gf <reason>`.");
  }
  if (!q.trim()) return reply("📝 Include a short reason: reply to a message with `-gf <reason>`.");

  try {
    const metadata = await conn.groupMetadata(from);
    const reportedJid = context.participant || context.remoteJid || from;
    const reporterJid = mek.key.participant || mek.key.remoteJid;
    const botNumber = conn.user?.id?.split("@")[0].split(":")[0];
    const adminIds = [...new Set(metadata.participants
      .filter(participant => participant.admin)
      .map(participant => participant.id)
      .filter(id => id.split("@")[0].split(":")[0] !== botNumber))];
    if (!adminIds.length) return reply("❌ This group has no available admins to notify.");

    const messageType = Object.keys(reportedMessage)[0] || "unknown message";
    const notice = [
      "🚩 *GROUP MESSAGE REPORT*",
      `👥 *Group:* ${metadata.subject || from}`,
      `🙋 *Reported by:* @${reporterJid.split("@")[0].split(":")[0]}`,
      `👤 *Reported member:* @${reportedJid.split("@")[0].split(":")[0]}`,
      `📝 *Reason:* ${q.trim()}`,
      `📎 *Reported content:* ${messageType.replace("Message", "")}`
    ].join("\n");
    const failures = [];
    for (const adminJid of adminIds) {
      try {
        await conn.sendMessage(adminJid, {
          text: notice,
          mentions: [reporterJid, reportedJid]
        });
        await conn.sendMessage(adminJid, {
          forward: {
            key: {
              remoteJid: context.remoteJid || from,
              participant: context.participant,
              id: context.stanzaId,
              fromMe: false
            },
            message: reportedMessage
          }
        });
      } catch (error) {
        failures.push(adminJid);
        console.error(`[GROUP REPORT ERROR] Could not notify ${adminJid}:`, error.message);
      }
    }
    const delivered = adminIds.length - failures.length;
    if (!delivered) {
      return reply("❌ WhatsApp could not deliver the report to any group admins. Their privacy settings may prevent direct messages.");
    }
    await reply(`✅ Report and replied-to message sent privately to ${delivered}/${adminIds.length} group admins.${failures.length ? `\n⚠️ ${failures.length} admin(s) could not be reached.` : ""}`);
  } catch (error) {
    console.error("[GROUP REPORT ERROR]", error.message);
    await reply("❌ Could not submit the group report. Please try again.");
  }
});
