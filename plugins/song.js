const { cmd } = require("../command");
const config = require("../config");
const yt = require("@vreden/youtube_scraper");
const search = require("yt-search");

cmd({
  pattern: "song",
  alias: ["play", "mp3"],
  react: "🎵",
  desc: "Find a song, show its details, and download the audio",
  category: "download",
  filename: __filename
}, async (conn, mek, m, { q, from, reply }) => {
  if (!q) return reply("🎵 *Song search*\n\nUsage: -song <song name or YouTube URL>\nExample: -song YOHANI Manike Mage Hithe");
  try {
    let url = q;
    let video;
    if (!/^https?:\/\//i.test(q)) {
      const result = await search(q);
      video = result.videos?.[0];
      url = video?.url;
      if (!video || !url) throw new Error("No matching YouTube video was found.");
    } else {
      const parsed = new URL(q);
      if (!["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtube-nocookie.com"].includes(parsed.hostname.toLowerCase())) {
        return reply("❌ Please provide a YouTube video URL or a song title.");
      }
      const result = await search(q);
      video = result.videos?.find(item => item.url === q) || result.videos?.[0];
    }
    await reply("🎵 *Preparing your song...*\n\nSearching for the best match and audio download.");
    const audio = await yt.ytmp3(url, 128);
    if (!audio?.status || !audio.download?.url) {
      throw new Error("The audio provider did not return a file.");
    }
    const title = video?.title || audio.download.title || q;
    const channel = video?.author?.name || video?.author?.user || "Unknown";
    const duration = video?.timestamp || video?.duration?.timestamp || "Unknown";
    const views = Number.isFinite(video?.views) ? video.views.toLocaleString("en-US") : "Unknown";
    const template = config.songTemplate || "🎵 *{title}*\n🎤 {artist}\n⏱️ {duration}\n👁️ {views}\n🔗 {url}";
    const details = template.replace(/\{(title|artist|duration|views|url)\}/g, (match, key) => ({
      title, artist: channel, duration, views, url
    }[key]));
    await reply(details);
    await conn.sendMessage(from, {
      audio: { url: audio.download.url },
      mimetype: "audio/mpeg",
      fileName: audio.download.filename || `${title.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").slice(0, 100)}.mp3`
    }, { quoted: mek });
  } catch (error) {
    console.error("[SONG] Download failed:", error.message);
    await reply(`❌ Could not download this song: ${error.message}`);
  }
});