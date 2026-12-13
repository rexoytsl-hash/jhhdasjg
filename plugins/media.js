const { cmd } = require("../command");
const { downloadMediaMessage } = require("@whiskeysockets/baileys");
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const { promisify } = require("util");
const { execFile } = require("child_process");
const execFileAsync = promisify(execFile);
const ffmpegPath = require("ffmpeg-static");

const TEMP = path.join(__dirname, "..", "temp");
if (!fs.existsSync(TEMP)) fs.mkdirSync(TEMP, { recursive: true });

async function getQuotedMedia(m, from, allowedTypes) {
  const ctx = m.message.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage;
  if (!quoted) return null;
  const content = quoted.ephemeralMessage?.message || quoted;
  const type = Object.keys(content).find(key => allowedTypes.includes(key));
  if (!type) return null;
  const buffer = await downloadMediaMessage({
    key: {
      id: ctx.stanzaId,
      remoteJid: ctx.remoteJid || from,
      participant: ctx.participant
    },
    message: quoted
  }, "buffer", {}, { logger: console });
  return { buffer, type };
}

cmd({ pattern: "sticker", alias: ["s"], react: "🖼️", desc: "Image to sticker", category: "media", filename: __filename },
async (conn, mek, m, { reply, from }) => {
  const media = await getQuotedMedia(m, from, ["imageMessage", "stickerMessage"]);
  if (!media) return reply("❌ Reply to an image with `-sticker`");
  try {
    const webp = await sharp(media.buffer).webp().toBuffer();
    await conn.sendMessage(from, { sticker: webp }, { quoted: mek });
  } catch (e) { await reply("❌ Error: " + e.message); }
});

cmd({ pattern: "scircle", alias: ["circle"], react: "🔵", desc: "Circle sticker", category: "media", filename: __filename },
async (conn, mek, m, { reply, from }) => {
  const media = await getQuotedMedia(m, from, ["imageMessage", "stickerMessage"]);
  if (!media) return reply("❌ Reply to an image!");
  try {
    const size = 512;
    const mask = Buffer.from(`<svg><circle cx="${size/2}" cy="${size/2}" r="${size/2}"/></svg>`);
    const webp = await sharp(media.buffer).resize(size, size).composite([{ input: mask, blend: 'dest-in' }]).webp().toBuffer();
    await conn.sendMessage(from, { sticker: webp }, { quoted: mek });
  } catch (e) { await reply("❌ Error: " + e.message); }
});

cmd({ pattern: "toimg", react: "📷", desc: "Sticker to image", category: "media", filename: __filename },
async (conn, mek, m, { reply, from }) => {
  const media = await getQuotedMedia(m, from, ["stickerMessage"]);
  if (!media) return reply("❌ Reply to a sticker!");
  try {
    const png = await sharp(media.buffer).png().toBuffer();
    await conn.sendMessage(from, { image: png, caption: "📷 Converted!" }, { quoted: mek });
  } catch (e) { await reply("❌ Error: " + e.message); }
});

cmd({ pattern: "blur", react: "🌫️", desc: "Blur image", category: "media", filename: __filename },
async (conn, mek, m, { reply, from }) => {
  const media = await getQuotedMedia(m, from, ["imageMessage"]);
  if (!media) return reply("❌ Reply to an image!");
  try {
    const blurred = await sharp(media.buffer).blur(15).toBuffer();
    await conn.sendMessage(from, { image: blurred, caption: "🌫️ Blurred" }, { quoted: mek });
  } catch (e) { await reply("❌ Error: " + e.message); }
});

cmd({ pattern: "wasted", react: "💀", desc: "Wasted effect", category: "media", filename: __filename },
async (conn, mek, m, { reply, from }) => {
  const media = await getQuotedMedia(m, from, ["imageMessage"]);
  if (!media) return reply("❌ Reply to an image!");
  try {
    const wasted = await sharp(media.buffer).grayscale().tint({ r: 255, g: 0, b: 0 }).toBuffer();
    await conn.sendMessage(from, { image: wasted, caption: "💀 Wasted" }, { quoted: mek });
  } catch (e) { await reply("❌ Error: " + e.message); }
});

cmd({
  pattern: "stvid",
  react: "🎞️",
  desc: "Convert a short video into an animated sticker",
  category: "media",
  filename: __filename
}, async (conn, mek, m, { reply, from }) => {
  let media;
  try {
    media = await getQuotedMedia(m, from, ["videoMessage"]);
  } catch (error) {
    console.error("[VIDEO DOWNLOAD ERROR]", error.message);
    return reply("❌ Could not download the quoted video. Try sending it again, then reply with `-stvid`.");
  }
  if (!media) return reply("❌ Reply to a video with `-stvid`.");
  if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
    return reply("❌ The video conversion tool is unavailable on this server.");
  }

  const workDir = await fs.promises.mkdtemp(path.join(TEMP, "stvid-"));
  const inputPath = path.join(workDir, "input.mp4");
  const outputPath = path.join(workDir, "sticker.webp");
  try {
    await fs.promises.writeFile(inputPath, media.buffer);
    await execFileAsync(ffmpegPath, [
      "-y", "-i", inputPath, "-t", "10", "-an",
      "-vf", "fps=15,scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
      "-loop", "0", "-c:v", "libwebp", "-quality", "72",
      "-compression_level", "6", "-preset", "picture", "-threads", "2",
      "-f", "webp", outputPath
    ], { timeout: 120000, windowsHide: true });
    const sticker = await fs.promises.readFile(outputPath);
    if (sticker.length > 1024 * 1024) {
      return reply("❌ The converted sticker is too large. Try a shorter or smaller video.");
    }
    await conn.sendMessage(from, { sticker }, { quoted: mek });
  } catch (error) {
    console.error("[VIDEO STICKER ERROR]", error.message);
    await reply("❌ Could not convert the video. Try a supported MP4 video under 10 seconds.");
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true });
  }
});