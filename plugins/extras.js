const { cmd } = require("../command");
const axios = require("axios");

function calculate(expression) {
  const tokens = expression.match(/(?:\d+(?:\.\d*)?|\.\d+|[()+\-*/%])/g);
  if (!tokens || tokens.join("") !== expression.replace(/\s+/g, "")) {
    throw new Error("Use numbers and +, -, *, /, %, and parentheses only.");
  }
  let position = 0;
  const peek = () => tokens[position];
  const take = () => tokens[position++];
  function primary() {
    if (peek() === "+" || peek() === "-") {
      const sign = take() === "-" ? -1 : 1;
      return sign * primary();
    }
    if (peek() === "(") {
      take();
      const value = sum();
      if (take() !== ")") throw new Error("Missing closing parenthesis.");
      return value;
    }
    const token = take();
    if (!token || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) {
      throw new Error("Invalid mathematical expression.");
    }
    return Number(token);
  }
  function product() {
    let value = primary();
    while (["*", "/", "%"].includes(peek())) {
      const operator = take();
      const right = primary();
      if ((operator === "/" || operator === "%") && right === 0) {
        throw new Error("Cannot divide by zero.");
      }
      value = operator === "*" ? value * right :
        operator === "/" ? value / right : value % right;
    }
    return value;
  }
  function sum() {
    let value = product();
    while (peek() === "+" || peek() === "-") {
      const operator = take();
      const right = product();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  }
  const result = sum();
  if (position !== tokens.length || !Number.isFinite(result)) {
    throw new Error("Invalid mathematical expression.");
  }
  return result;
}

cmd({
  pattern: "calc",
  alias: ["calculate"],
  react: "🧮",
  desc: "Calculate a basic math expression",
  category: "tools",
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  if (!q) return reply("🧮 Usage: -calc (12 + 3) * 2");
  try {
    await reply(`🧮 *Result:* ${calculate(q)}`);
  } catch (error) {
    await reply(`❌ ${error.message}`);
  }
});

cmd({
  pattern: "time",
  react: "🕒",
  desc: "Show current time",
  category: "tools",
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  await reply(`🕒 ${new Intl.DateTimeFormat("en", {
    dateStyle: "full",
    timeStyle: "long"
  }).format(new Date())}`);
});

cmd({
  pattern: "date",
  react: "📅",
  desc: "Show current date",
  category: "tools",
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  await reply(`📅 ${new Intl.DateTimeFormat("en", { dateStyle: "full" }).format(new Date())}`);
});

cmd({
  pattern: "google",
  alias: ["search"],
  react: "🔎",
  desc: "Search the web",
  category: "search",
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  if (!q) return reply("🔎 Usage: -google <search words>");
  try {
    const { data } = await axios.get("https://api.duckduckgo.com/", {
      params: { q, format: "json", no_html: 1, skip_disambig: 1 },
      timeout: 15000
    });
    const results = [];
    if (data.AbstractText) results.push(`${data.Heading || q}\n${data.AbstractText}\n${data.AbstractURL}`);
    for (const item of data.RelatedTopics || []) {
      if (item.Text && item.FirstURL) results.push(`${item.Text}\n${item.FirstURL}`);
      if (results.length === 5) break;
    }
    await reply(results.length ? `🔎 *Search results for ${q}*\n\n${results.join("\n\n")}` :
      `🔎 No instant result found. Search in your browser: https://www.google.com/search?q=${encodeURIComponent(q)}`);
  } catch (error) {
    console.error("[SEARCH] Web search failed:", error.message);
    await reply(`❌ Search failed: ${error.message}`);
  }
});

cmd({
  pattern: "translate",
  react: "🌐",
  desc: "Translate text to a selected language",
  category: "tools",
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  const parts = q.split("|");
  if (parts.length < 2 || !parts[0].trim() || !parts[1].trim()) {
    return reply("🌐 Usage: -translate <text> | <language code>\nExample: -translate Hello | si");
  }
  try {
    const { data } = await axios.post("https://libretranslate.de/translate", {
      q: parts[0].trim(),
      source: "auto",
      target: parts[1].trim().toLowerCase(),
      format: "text"
    }, { timeout: 20000 });
    if (!data.translatedText) throw new Error("No translation was returned.");
    await reply(`🌐 *Translation:*\n${data.translatedText}`);
  } catch (error) {
    console.error("[TRANSLATE] Translation failed:", error.message);
    await reply(`❌ Translation failed: ${error.message}`);
  }
});

cmd({
  pattern: "imagine",
  react: "🎨",
  desc: "Generate an AI image from a prompt",
  category: "ai",
  filename: __filename
}, async (conn, mek, m, { q, from, reply }) => {
  if (!q) return reply("🎨 Usage: -imagine <image description>");
  try {
    const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(q)}?width=1024&height=1024&nologo=true`;
    await conn.sendMessage(from, {
      image: { url: imageUrl },
      caption: `🎨 ${q}`
    }, { quoted: mek });
  } catch (error) {
    console.error("[IMAGINE] Image generation failed:", error.message);
    await reply(`❌ Image generation failed: ${error.message}`);
  }
});

cmd({
  pattern: "tiktok",
  alias: ["tt"],
  react: "📥",
  desc: "Download a public TikTok video",
  category: "download",
  filename: __filename
}, async (conn, mek, m, { q, from, reply }) => {
  if (!q || !/^https?:\/\/\S+tiktok\.com\//i.test(q)) {
    return reply("📥 Usage: -tiktok <public TikTok video URL>");
  }
  try {
    await reply("📥 Downloading TikTok video...");
    const { data } = await axios.post("https://www.tikwm.com/api/",
      new URLSearchParams({ url: q, hd: "1" }).toString(),
      { headers: { "Content-Type": "application/x-www-form-urlencoded" }, timeout: 30000 }
    );
    const videoUrl = data?.data?.hdplay || data?.data?.play;
    if (data?.code !== 0 || !videoUrl) throw new Error(data?.msg || "No video was returned.");
    await conn.sendMessage(from, {
      video: { url: videoUrl },
      caption: data.data.title || "TikTok video"
    }, { quoted: mek });
  } catch (error) {
    console.error("[TIKTOK] Download failed:", error.message);
    await reply(`❌ TikTok download failed: ${error.message}`);
  }
});
