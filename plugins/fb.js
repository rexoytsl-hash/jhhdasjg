const { cmd } = require("../command");
const axios = require("axios");
const getFBInfo = require("@xaviabot/fb-downloader");

cmd({
  pattern: "fb",
  alias: ["facebook"],
  react: "📥",
  desc: "Download a public Facebook video",
  category: "download",
  filename: __filename
}, async (conn, mek, m, { q, from, reply }) => {
  if (!q || !/^https?:\/\/(www\.|m\.)?(facebook\.com|fb\.watch)\//i.test(q)) {
    return reply("📥 Send a public Facebook video URL. Usage: -fb <URL>");
  }
  try {
    await reply("📥 Getting Facebook video...");
    const info = await getFBInfo(q);
    const videoUrl = info.hd || info.sd;
    if (!videoUrl) throw new Error("No downloadable video was returned.");
    const response = await axios.get(videoUrl, {
      responseType: "arraybuffer",
      timeout: 60000,
      maxContentLength: 64 * 1024 * 1024
    });
    await conn.sendMessage(from, {
      video: Buffer.from(response.data),
      caption: info.title || "📥 Facebook video"
    }, { quoted: mek });
  } catch (error) {
    console.error("[FB] Download failed:", error.message);
    await reply(`❌ Facebook download failed: ${error.message}`);
  }
});