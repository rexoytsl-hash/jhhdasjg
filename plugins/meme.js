const { cmd } = require("../command");
const fs = require("fs");
const path = require("path");
const axios = require("axios");

// මෙතන path එක හරි කරලා තියෙනවා (root එකේ තියෙන memes.js එකට)
const memes = require("../memes");

const MEME_DIR = path.join(__dirname, "..", "cache", "memes");
if (!fs.existsSync(MEME_DIR)) fs.mkdirSync(MEME_DIR, { recursive: true });

cmd({
  pattern: "meme",
  alias: ["memes", "randommeme"],
  react: "🙄",
  desc: "Get a random meme",
  category: "fun",
  filename: __filename
}, async (conn, mek, m, { from, reply }) => {
  try {
    if (!memes || memes.length === 0) {
      return reply("❌ *No memes available yet!*");
    }

    const caption = `🎭 *RANDOM MEME*\n😎 _*Enjoy!*_ *meme by* \n\`*</dev>UNC Owner*\``;

    // 1. Try local cached files first (fast + works even if FB URLs expire)
    const cachedFiles = fs.existsSync(MEME_DIR)
      ? fs.readdirSync(MEME_DIR).filter(f => /\.(jpg|jpeg|png|webp|gif)$/i.test(f))
      : [];

    if (cachedFiles.length > 0) {
      const pick = cachedFiles[Math.floor(Math.random() * cachedFiles.length)];
      const filePath = path.join(MEME_DIR, pick);
      try {
        await conn.sendMessage(from, {
          image: fs.readFileSync(filePath),
          caption: caption
        }, { quoted: mek });
        return;
      } catch (e) {
        console.log("[MEME] Local send failed:", e.message);
      }
    }

    // 2. Fallback: try random remote URLs (skip ones that fail)
    const shuffled = [...memes].sort(() => Math.random() - 0.5);
    let sent = false;

    for (const url of shuffled.slice(0, 5)) { // try up to 5 different URLs
      try {
        // Download first to verify it's a real image (FB URLs may be expired)
        const res = await axios.get(url, {
          responseType: "arraybuffer",
          timeout: 15000,
          maxRedirects: 5,
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
          }
        });

        // Validate image content
        const contentType = (res.headers["content-type"] || "").toLowerCase();
        if (!contentType.startsWith("image/")) {
          console.log(`[MEME] Skipping (not image): ${contentType}`);
          continue;
        }

        const buffer = Buffer.from(res.data);
        if (buffer.length < 1000) {
          console.log("[MEME] Skipping (too small)");
          continue;
        }

        // Cache it locally for future use
        const cacheFile = path.join(MEME_DIR, `auto_${Date.now()}.jpg`);
        try {
          fs.writeFileSync(cacheFile, buffer);
        } catch (error) {
          console.error("[MEME] Could not cache downloaded image:", error.message);
        }

        await conn.sendMessage(from, {
          image: buffer,
          caption: caption
        }, { quoted: mek });

        sent = true;
        break;

      } catch (e) {
        console.log(`[MEME] URL failed, trying next... (${e.message})`);
        continue;
      }
    }

    if (!sent) {
      await reply("❌ *All meme URLs are expired or unavailable.*\n\n💡 Fix: Run `node meme-fetcher.js` on the server to cache memes locally, or update `memes.js` with fresh URLs.");
    }

  } catch (err) {
    console.error("[MEME ERROR]", err);
    await reply(`❌ *Meme error:* ${err.message}`);
  }
});