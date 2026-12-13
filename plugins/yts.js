const { cmd } = require("../command");
const yt = require("@vreden/youtube_scraper");
const search = require("yt-search");

async function findVideo(query) {
  const result = await search(query);
  const video = result.videos?.[0];
  if (!video) throw new Error("No matching YouTube video was found.");
  return video;
}

async function sendVideo(conn, from, mek, url) {
  const video = await yt.metadata(url);
  const result = await yt.ytmp4(url, 360);
  if (!result?.status || !result.download?.url) {
    throw new Error("The download provider did not return a file.");
  }
  const title = result.metadata?.title || video.title || "YouTube media";
  await conn.sendMessage(from, {
    video: { url: result.download.url },
    caption: `🎬 *${title}*\n📺 ${result.metadata?.author?.name || video.channel_title || ""}`
  }, { quoted: mek });
}

cmd({
  pattern: "yts",
  alias: ["ytsearch"],
  react: "🔎",
  desc: "Search YouTube",
  category: "search",
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  if (!q) return reply("🔎 Usage: -yts <search words>");
  try {
    const result = await search(q);
    const videos = result.videos?.slice(0, 5) || [];
    if (!videos.length) return reply("❌ No YouTube videos found.");
    await reply(videos.map((video, index) =>
      `${index + 1}. *${video.title}*\n${video.url}\n⏱ ${video.timestamp} · ${video.author?.name || "YouTube"}`
    ).join("\n\n"));
  } catch (error) {
    console.error("[YTS] Search failed:", error.message);
    await reply(`❌ YouTube search failed: ${error.message}`);
  }
});

cmd({
  pattern: "video",
  alias: ["ytvideo"],
  react: "🎬",
  desc: "Search and download YouTube video",
  category: "download",
  filename: __filename
}, async (conn, mek, m, { q, from, reply }) => {
  if (!q) return reply("🎬 Usage: -video <song/video name or YouTube URL>");
  try {
    const video = /^https?:\/\//i.test(q) ? { url: q } : await findVideo(q);
    await reply("🎬 Preparing video, please wait...");
    await sendVideo(conn, from, mek, video.url);
  } catch (error) {
    console.error("[VIDEO] Download failed:", error.message);
    await reply(`❌ Could not download this video: ${error.message}`);
  }
});