const fs = require("fs");
const path = require("path");
const { promisify } = require("util");
const { execFile } = require("child_process");
const sharp = require("sharp");
const ffmpegPath = require("ffmpeg-static");
const { downloadMediaMessage } = require("@whiskeysockets/baileys");
const { cmd } = require("../command");

const execFileAsync = promisify(execFile);
const TEMP_DIR = path.join(__dirname, "..", "temp");
const MAX_MEDIA_BYTES = 64 * 1024 * 1024;
fs.mkdirSync(TEMP_DIR, { recursive: true });

async function getQuotedMedia(m, from, type) {
  const context = m.message.extendedTextMessage?.contextInfo;
  const quoted = context?.quotedMessage;
  if (!quoted) return null;
  const content = quoted.ephemeralMessage?.message || quoted;
  if (!content[type]) return null;
  const length = Number(content[type].fileLength || 0);
  if (length > MAX_MEDIA_BYTES) throw new Error("Media must be 64 MB or smaller.");
  const buffer = await downloadMediaMessage({
    key: {
      id: context.stanzaId,
      remoteJid: context.remoteJid || from,
      participant: context.participant
    },
    message: quoted
  }, "buffer", {}, { logger: console });
  if (buffer.length > MAX_MEDIA_BYTES) throw new Error("Media must be 64 MB or smaller.");
  return buffer;
}

function registerImageCommand(pattern, description, transform) {
  cmd({
    pattern,
    react: "🖼️",
    desc: description,
    category: "media",
    filename: __filename
  }, async (conn, mek, m, { q, from, reply }) => {
    let buffer;
    try {
      buffer = await getQuotedMedia(m, from, "imageMessage");
    } catch (error) {
      return reply(`❌ ${error.message}`);
    }
    if (!buffer) return reply(`Reply to an image with -${pattern}${pattern === "brightness" || pattern === "contrast" ? " <0.1–3>" : ""}.`);
    try {
      const image = await transform(sharp(buffer), q);
      if (!image) return;
      const output = await image.jpeg({ quality: 88, mozjpeg: true }).toBuffer();
      await conn.sendMessage(from, {
        image: output,
        caption: `✅ *${pattern.charAt(0).toUpperCase()}${pattern.slice(1)} applied.*`
      }, { quoted: mek });
    } catch (error) {
      console.error(`[${pattern.toUpperCase()} ERROR]`, error.message);
      await reply(`❌ Could not process this image: ${error.message}`);
    }
  });
}

registerImageCommand("invert", "Invert image colors", image => image.negate());
registerImageCommand("grayscale", "Convert image to black and white", image => image.grayscale());
registerImageCommand("rotate", "Rotate an image 90 degrees (or use -rotate <angle>)", (image, q) => {
  const angle = q.trim() ? Number(q) : 90;
  if (!Number.isFinite(angle) || angle % 90 !== 0 || Math.abs(angle) > 360) {
    throw new Error("Rotation must be a multiple of 90 between -360 and 360.");
  }
  return image.rotate(angle);
});
registerImageCommand("flip", "Flip an image vertically", image => image.flip());
registerImageCommand("mirror", "Mirror an image horizontally", image => image.flop());
registerImageCommand("brightness", "Adjust image brightness using a factor from 0.1 to 3", (image, q) => {
  const factor = Number(q);
  if (!Number.isFinite(factor) || factor < 0.1 || factor > 3) {
    throw new Error("Use a brightness factor from 0.1 to 3 (for example, -brightness 1.2).");
  }
  return image.modulate({ brightness: factor });
});
registerImageCommand("contrast", "Adjust image contrast using a factor from 0.1 to 3", (image, q) => {
  const factor = Number(q);
  if (!Number.isFinite(factor) || factor < 0.1 || factor > 3) {
    throw new Error("Use a contrast factor from 0.1 to 3 (for example, -contrast 1.4).");
  }
  return image.linear(factor, -(128 * factor) + 128);
});

cmd({
  pattern: "resize",
  react: "📐",
  desc: "Resize a replied-to image: -resize <width>x<height>",
  category: "media",
  filename: __filename
}, async (conn, mek, m, { q, from, reply }) => {
  let buffer;
  try {
    buffer = await getQuotedMedia(m, from, "imageMessage");
  } catch (error) {
    return reply(`❌ ${error.message}`);
  }
  if (!buffer) return reply("Reply to an image with -resize <width>x<height>, for example -resize 800x600.");
  const match = q.match(/^(\d{1,4})\s*[x, ]\s*(\d{1,4})$/i);
  if (!match) return reply("Usage: -resize <width>x<height> (maximum 4096x4096).");
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!width || !height || width > 4096 || height > 4096) return reply("❌ Width and height must be between 1 and 4096.");
  try {
    const output = await sharp(buffer, { limitInputPixels: 40_000_000 })
      .resize(width, height, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 88 })
      .toBuffer();
    await conn.sendMessage(from, { image: output, caption: `📐 Resized to fit ${width}×${height}.` }, { quoted: mek });
  } catch (error) {
    console.error("[RESIZE ERROR]", error.message);
    await reply(`❌ Could not resize the image: ${error.message}`);
  }
});

cmd({
  pattern: "crop",
  react: "✂️",
  desc: "Center-crop a replied-to image: -crop <width>x<height>",
  category: "media",
  filename: __filename
}, async (conn, mek, m, { q, from, reply }) => {
  let buffer;
  try {
    buffer = await getQuotedMedia(m, from, "imageMessage");
  } catch (error) {
    return reply(`❌ ${error.message}`);
  }
  if (!buffer) return reply("Reply to an image with -crop <width>x<height>, for example -crop 500x500.");
  const match = q.match(/^(\d{1,4})\s*[x, ]\s*(\d{1,4})$/i);
  if (!match) return reply("Usage: -crop <width>x<height> (maximum 4096x4096).");
  try {
    const metadata = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
    const width = Number(match[1]);
    const height = Number(match[2]);
    if (!width || !height || width > metadata.width || height > metadata.height) {
      return reply(`❌ Crop dimensions must fit within the image (${metadata.width}x${metadata.height}).`);
    }
    const output = await sharp(buffer).extract({
      left: Math.floor((metadata.width - width) / 2),
      top: Math.floor((metadata.height - height) / 2),
      width,
      height
    }).jpeg({ quality: 88 }).toBuffer();
    await conn.sendMessage(from, { image: output, caption: `✂️ Center-cropped to ${width}×${height}.` }, { quoted: mek });
  } catch (error) {
    console.error("[CROP ERROR]", error.message);
    await reply(`❌ Could not crop the image: ${error.message}`);
  }
});

cmd({
  pattern: "compress",
  react: "🗜️",
  desc: "Compress a replied-to image as JPEG",
  category: "media",
  filename: __filename
}, async (conn, mek, m, { from, reply }) => {
  let buffer;
  try {
    buffer = await getQuotedMedia(m, from, "imageMessage");
  } catch (error) {
    return reply(`❌ ${error.message}`);
  }
  if (!buffer) return reply("Reply to an image with -compress.");
  try {
    const output = await sharp(buffer, { limitInputPixels: 40_000_000 })
      .rotate()
      .jpeg({ quality: 55, mozjpeg: true })
      .toBuffer();
    await conn.sendMessage(from, {
      image: output,
      caption: `🗜️ Compressed image\n📦 ${(buffer.length / 1024).toFixed(0)} KB → ${(output.length / 1024).toFixed(0)} KB`
    }, { quoted: mek });
  } catch (error) {
    console.error("[COMPRESS ERROR]", error.message);
    await reply(`❌ Could not compress the image: ${error.message}`);
  }
});

async function convertVideo(conn, mek, m, from, reply, command, format) {
  let buffer;
  try {
    buffer = await getQuotedMedia(m, from, "videoMessage");
  } catch (error) {
    return reply(`❌ ${error.message}`);
  }
  if (!buffer) return reply(`Reply to a video with -${command}.`);
  const workDir = await fs.promises.mkdtemp(path.join(TEMP_DIR, `${command}-`));
  const input = path.join(workDir, "input.mp4");
  const output = path.join(workDir, `output.${format}`);
  try {
    await fs.promises.writeFile(input, buffer);
    const args = format === "mp3"
      ? ["-y", "-i", input, "-vn", "-t", "600", "-b:a", "192k", output]
      : ["-y", "-i", input, "-t", "8", "-vf", "fps=12,scale=480:-2:flags=lanczos", "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", output];
    await execFileAsync(ffmpegPath, args, { timeout: 120000, windowsHide: true });
    const result = await fs.promises.readFile(output);
    if (result.length > 16 * 1024 * 1024) return reply("❌ Converted file is too large; use a shorter video.");
    if (format === "mp3") {
      await conn.sendMessage(from, { audio: result, mimetype: "audio/mpeg", fileName: "audio.mp3" }, { quoted: mek });
    } else {
      await conn.sendMessage(from, { video: result, mimetype: "video/mp4", gifPlayback: true, caption: "🎞️ GIF-style video (first 8 seconds)" }, { quoted: mek });
    }
  } catch (error) {
    console.error(`[${command.toUpperCase()} ERROR]`, error.message);
    await reply(`❌ Could not convert the video. Try a supported video under 64 MB.`);
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true });
  }
}

for (const [pattern, format, description] of [
  ["toaudio", "mp3", "Extract audio from a replied-to video"],
  ["tomp3", "mp3", "Convert a replied-to video to MP3"],
  ["togif", "mp4", "Convert a replied-to video into a short looping GIF-style clip"]
]) {
  cmd({
    pattern,
    react: "🎞️",
    desc: description,
    category: "media",
    filename: __filename
  }, async (conn, mek, m, { from, reply }) => convertVideo(conn, mek, m, from, reply, pattern, format));
}

cmd({
  pattern: "thumbnail",
  react: "🖼️",
  desc: "Create a thumbnail from a replied-to video",
  category: "media",
  filename: __filename
}, async (conn, mek, m, { from, reply }) => {
  let buffer;
  try { buffer = await getQuotedMedia(m, from, "videoMessage"); }
  catch (error) { return reply(`❌ ${error.message}`); }
  if (!buffer) return reply("Reply to a video with -thumbnail.");
  const workDir = await fs.promises.mkdtemp(path.join(TEMP_DIR, "thumbnail-"));
  const input = path.join(workDir, "input.mp4");
  const output = path.join(workDir, "thumbnail.jpg");
  try {
    await fs.promises.writeFile(input, buffer);
    await execFileAsync(ffmpegPath, ["-y", "-i", input, "-frames:v", "1", "-vf", "scale=640:-2", output], {
      timeout: 60000,
      windowsHide: true
    });
    await conn.sendMessage(from, { image: await fs.promises.readFile(output), caption: "🖼️ Video thumbnail" }, { quoted: mek });
  } catch (error) {
    console.error("[THUMBNAIL ERROR]", error.message);
    await reply("❌ Could not create the video thumbnail.");
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true });
  }
});

cmd({
  pattern: "videoinfo",
  react: "🎞️",
  desc: "Show details for a replied-to video",
  category: "media",
  filename: __filename
}, async (conn, mek, m, { from, reply }) => {
  let buffer;
  try { buffer = await getQuotedMedia(m, from, "videoMessage"); }
  catch (error) { return reply(`❌ ${error.message}`); }
  if (!buffer) return reply("Reply to a video with -videoinfo.");
  const workDir = await fs.promises.mkdtemp(path.join(TEMP_DIR, "videoinfo-"));
  const input = path.join(workDir, "input.mp4");
  try {
    await fs.promises.writeFile(input, buffer);
    const { stderr } = await execFileAsync(ffmpegPath, ["-i", input], {
      timeout: 30000,
      windowsHide: true,
      maxBuffer: 1024 * 1024
    }).catch(error => ({ stderr: error.stderr || "" }));
    const duration = stderr.match(/Duration:\s*([0-9:.]+)/)?.[1] || "Unknown";
    const resolution = stderr.match(/,\s*(\d{2,5}x\d{2,5})[, ]/)?.[1] || "Unknown";
    const codec = stderr.match(/Video:\s*([^,]+)/)?.[1] || "Unknown";
    await reply(`🎞️ *VIDEO INFO*\n\n⏱️ Duration: ${duration}\n📐 Resolution: ${resolution}\n🎥 Video: ${codec}\n📦 File size: ${(buffer.length / 1024 / 1024).toFixed(2)} MB`);
  } catch (error) {
    console.error("[VIDEO INFO ERROR]", error.message);
    await reply("❌ Could not inspect this video.");
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true });
  }
});

cmd({
  pattern: "gifinfo",
  react: "🎞️",
  desc: "Show details for a replied-to GIF or animated image",
  category: "media",
  filename: __filename
}, async (conn, mek, m, { from, reply }) => {
  let buffer;
  try {
    buffer = await getQuotedMedia(m, from, "documentMessage");
  } catch (error) {
    return reply(`❌ ${error.message}`);
  }
  if (!buffer) return reply("Reply to a GIF sent as a document with -gifinfo.");
  try {
    const metadata = await sharp(buffer, { animated: true, limitInputPixels: 40_000_000 }).metadata();
    await reply(`🎞️ *GIF INFO*\n\n📐 Size: ${metadata.width}×${metadata.height}\n🔁 Frames: ${metadata.pages || 1}\n⏱️ Duration: ${metadata.delay?.reduce((sum, delay) => sum + delay, 0) || "Unknown"} ms\n📦 File: ${(buffer.length / 1024).toFixed(0)} KB`);
  } catch (error) {
    console.error("[GIF INFO ERROR]", error.message);
    await reply("❌ Could not read this GIF. Send it as a file/document and try again.");
  }
});
