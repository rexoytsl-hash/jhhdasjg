const { cmd } = require("../command");
const axios = require("axios");

cmd(
  {
    pattern: "wall",
    alias: ["wallpaper"],
    react: "🖼️",
    desc: "Download HD Wallpapers",
    category: "download",
    filename: __filename,
  },
  async (conn, mek, m, { from, q, reply, isOwner }) => {
    try {
      if (!isOwner) return reply("❌ *This command can only be used by the owner!*");
      if (!q) return reply("*🖼️ Please enter a keyword! Usage: `-wall anime`*");

      reply("*🔍 Searching for HD wallpapers... Please wait a moment.*");

      const res = await axios.get(`https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(q)}&sorting=random&resolutions=1920x1080,2560x1440,3840x2160`);
      const wallpapers = res.data.data;

      if (!wallpapers || wallpapers.length === 0) {
        return reply("*❌ No HD wallpapers found for that keyword.*");
      }

      const selected = wallpapers.slice(0, 5);

      for (const wallpaper of selected) {
        const caption = `🖼️ *HD WALLPAPER*\n📥 *Resolution:* ${wallpaper.resolution}\n🔗 *Link:* ${wallpaper.url}`;

        await conn.sendMessage(
          from,
          {
            image: { url: wallpaper.path },
            caption,
          },
          { quoted: mek }
        );
      }

      return reply("*🌟 HD Wallpapers Downloaded Successfully!*");
    } catch (e) {
      console.error(e);
      reply(`*❌ Error:* ${e.message || e}`);
    }
  }
);