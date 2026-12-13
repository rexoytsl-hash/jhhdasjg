const { cmd } = require("../command");
const config = require("../config");
const axios = require("axios");
const os = require("os");
const { exec } = require("child_process");

// System Tools
cmd({ pattern: "ram", react: "💻", desc: "RAM usage", category: "tools", filename: __filename },
async (conn, mek, m, { reply }) => {
  const total = (os.totalmem() / 1024 / 1024 / 1024).toFixed(2);
  const free = (os.freemem() / 1024 / 1024 / 1024).toFixed(2);
  const used = (total - free).toFixed(2);
  await reply(`💻 *RAM USAGE*\n\n📊 Total: ${total} GB\n✅ Free: ${free} GB\n⚠️ Used: ${used} GB`);
});

cmd({ pattern: "cpu", react: "⚙️", desc: "CPU usage", category: "tools", filename: __filename },
async (conn, mek, m, { reply }) => {
  const cpus = os.cpus();
  await reply(`⚙️ *CPU INFO*\n\n🔹 Model: ${cpus[0].model}\n🔹 Cores: ${cpus.length}\n🔹 Speed: ${cpus[0].speed} MHz`);
});

cmd({ pattern: "speedtest", react: "🚀", desc: "Internet speed", category: "tools", filename: __filename },
async (conn, mek, m, { reply }) => {
  await reply("🚀 Testing speed...");
  try {
    const start = Date.now();
    await axios.get("https://www.google.com", { timeout: 8000 });
    const ping = Date.now() - start;
    await reply(`🚀 *SPEED TEST*\n\n📶 Ping: ${ping}ms\n✅ Network is stable.`);
  } catch (error) {
    console.error("[SPEED TEST] Request failed:", error.message);
    await reply("❌ Speed test failed. The network check timed out or could not connect.");
  }
});

// Search & Utilities
cmd({ pattern: "lyrics", react: "🎵", desc: "Find lyrics", category: "search", filename: __filename },
async (conn, mek, m, { q, reply }) => {
  const query = q.trim();
  if (!query) return reply("🎵 Usage: `-lyrics shape of you` or `-lyrics Ed Sheeran - Shape of You`");
  try {
    const explicitMatch = query.match(/^(.+?)\s+-\s+(.+)$/);
    let artist;
    let title;
    if (explicitMatch) {
      [, artist, title] = explicitMatch;
    } else {
      const suggestion = await axios.get(`https://api.lyrics.ovh/suggest/${encodeURIComponent(query)}`, { timeout: 10000 });
      const match = suggestion.data?.data?.[0];
      if (!match?.artist?.name || !match.title) throw new Error("No matching song was found.");
      artist = match.artist.name;
      title = match.title;
    }
    const res = await axios.get(`https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`, { timeout: 10000 });
    const lyrics = res.data?.lyrics;
    if (!lyrics) throw new Error("Lyrics were not available for that song.");
    await reply(`🎵 *${artist} - ${title}*\n\n${lyrics.substring(0, 1000)}...`);
  } catch (e) {
    console.error("[LYRICS] Lookup failed:", e.message);
    await reply(`❌ Lyrics lookup failed: ${e.message}`);
  }
});

cmd({ pattern: "qrcode", alias: ["qr"], react: "🔳", desc: "Generate QR", category: "tools", filename: __filename },
async (conn, mek, m, { q, reply, from }) => {
  if (!q) return reply("🔳 Usage: `-qr hello world`");
  try {
    const url = `https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=${encodeURIComponent(q)}`;
    await conn.sendMessage(from, { image: { url }, caption: `🔳 *QR Code for:* ${q}` }, { quoted: mek });
  } catch (e) {
    console.error("[QR] Generation failed:", e.message);
    await reply(`❌ QR generation failed: ${e.message}`);
  }
});

cmd({ pattern: "shorturl", alias: ["short"], react: "🔗", desc: "Shorten URL", category: "tools", filename: __filename },
async (conn, mek, m, { q, reply }) => {
  if (!q) return reply("🔗 Usage: `-shorturl https://google.com`");
  try {
    const res = await axios.get(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(q)}`);
    await reply(`🔗 *Shortened URL:*\n${res.data}`);
  } catch (e) {
    console.error("[SHORT URL] Request failed:", e.message);
    await reply(`❌ URL shortening failed: ${e.message}`);
  }
});