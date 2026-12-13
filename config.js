module.exports = {
  botName: "NEXO MD",
  ownerNumber: process.env.OWNER_NUMBER || "",
  developerNumber: process.env.DEVELOPER_NUMBER || process.env.OWNER_NUMBER || "",
  prefix: "-",
  mode: "public",
  plan: "PREMIUM",
  version: "2.0.0",
  footer: "</Dev> UNC Owner",
  footerTag: "👑 *Powered By*\n```</dev>UNC Owner```",
  sessionDir: process.env.WHATSAPP_SESSION_DIR || "./auth_info_baileys",
  tempDir: "./temp",
  port: Number(process.env.PORT) || 3000,
  menuImage: "https://watchnest.page.gd/upload/nexomd_ab86048c5057.png",
  songTemplate: "╭━━━〔 🎵 *SONG DOWNLOAD* 〕━━━⬣\n┃ 🎶 *Title:* {title}\n┃ 🎤 *Artist / Channel:* {artist}\n┃ ⏱️ *Duration:* {duration}\n┃ 👁️ *Views:* {views}\n┃ 🔗 *YouTube:* {url}\n╰━━━━━━━━━━━━━━━━━━⬣",
  menu: {
    "⚙️ 01. General": ["menu", "ping", "alive", "help", "owner", "runtime"],
    "📥 02. Downloader": ["song", "video", "yts", "fb", "apk", "movie", "wall", "tiktok"],
    "🤖 03. AI Tools": ["ai", "gpt", "imagine", "translate"],
    "👥 04. Group Tools": ["rules", "addrules", "filter", "tagall", "hidetag", "kick", "promote", "demote", "mute", "unmute", "groupinfo", "poll"],
    "👑 05. Owner Tools": ["save", "restart", "broadcast", "block", "unblock", "setpp", "setname", "setstatus"],
    "🎮 06. Fun & Games": ["truth", "dare", "joke", "quote", "ship", "rate", "8ball", "meme"],
    "🎨 07. Media Tools": ["sticker", "scircle", "toimg", "blur", "wasted"],
    "🔐 08. Privacy Tools": ["antidelete", "viewonce", "autoread", "chatbot"],
    "🔎 09. Search Tools": ["yts", "google", "wiki", "weather", "lyrics"],
    "🧰 10. Extra Tools": ["shorturl", "qrcode", "calc", "time", "date", "ram", "cpu", "speedtest", "apk"]
  }
};