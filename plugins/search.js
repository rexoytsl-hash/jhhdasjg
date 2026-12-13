const { cmd } = require("../command");
const axios = require("axios");

cmd({
  pattern: "wiki",
  react: "📖",
  desc: "Wikipedia search",
  category: "search",
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  if (!q) return reply("📖 Usage: `-wiki <topic>`");
  try {
    const res = await axios.get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q)}`);
    await reply(`📖 *${res.data.title}*\n\n${res.data.extract}`);
  } catch (e) {
    await reply("❌ No results found.");
  }
});

cmd({
  pattern: "weather",
  react: "🌤️",
  desc: "Get weather info",
  category: "search",
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  if (!q) return reply("🌤️ Usage: `-weather <city>`");
  try {
    const res = await axios.get(`https://wttr.in/${encodeURIComponent(q)}?format=j1`);
    const c = res.data.current_condition[0];
    await reply(`🌤️ *Weather: ${q}*\n\n🌡️ *Temp:* ${c.temp_C}°C\n💧 *Humidity:* ${c.humidity}%\n💨 *Wind:* ${c.windspeedKmph} km/h\n☁️ *Condition:* ${c.weatherDesc[0].value}`);
  } catch (e) {
    await reply(`❌ *Weather Error:* ${e.message}`);
  }
});