const { cmd } = require("../command");
const { commands } = require("../command");
const config = require("../config");
const { isPluginEnabled, isCommandEnabled } = require("../settings");

function commandCount() {
  return commands.filter(command =>
    command.pattern && isPluginEnabled(command.plugin) && isCommandEnabled(command)
  ).length;
}

function runtime(seconds) {
  const d = Math.floor(seconds / (3600 * 24));
  const h = Math.floor((seconds % (3600 * 24)) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${d}d ${h}h ${m}m ${s}s`;
}

cmd({
  pattern: "ping",
  react: "⚡",
  desc: "Check bot latency",
  category: "general",
  filename: __filename
}, async (conn, mek, m, { from, reply }) => {
  const start = Date.now();
  await reply("🏓 *Pinging...*");
  const end = Date.now();
  const latency = end - start;

  const speedEmoji = latency < 100 ? "🚀" : latency < 300 ? "⚡" : latency < 700 ? "🌐" : "🐢";
  const statusText =
    latency < 100 ? "Ultra Fast" :
    latency < 300 ? "Very Fast" :
    latency < 700 ? "Normal" :
    "Slow";

  const pingMsg = `╭━━━〔 ⚡ *PONG!* 〕━━━╮

📶 *Speed:* ${latency}ms ${speedEmoji}
🚀 *Status:* ${statusText}
🤖 *Bot:* ${config.botName} ${config.plan}
⚙️ *System:* *Running Smoothly*
⏱️ *Uptime:* ${runtime(process.uptime())}

╰━━━━━━━━━━━━━━━━━━╯

${config.footerTag}`;

  await reply(pingMsg);
});

cmd({
  pattern: "alive",
  react: "💚",
  desc: "Check if bot is alive",
  category: "general",
  filename: __filename
}, async (conn, mek, m, { from, reply }) => {
  const aliveMsg = `╭━━━〔 💚 *SYSTEM ALIVE* 〕━━━╮

🤖 *Bot:* ${config.botName} ${config.plan}
⚙️ *Mode:* ${config.mode.charAt(0).toUpperCase() + config.mode.slice(1)}
⏱️ *Uptime:* ${runtime(process.uptime())}
📦 *Version:* v${config.version}
🔑 *Prefix:* ${config.prefix}
📚 *Commands:* ${commandCount()}

╰━━━━━━━━━━━━━━━━━━╯

${config.footerTag}`;

  await reply(aliveMsg);
});

cmd({
  pattern: "owner",
  react: "👑",
  desc: "Get owner contact",
  category: "general",
  filename: __filename
}, async (conn, mek, m, { from, reply }) => {
  const vcard = `BEGIN:VCARD
VERSION:3.0
FN:UNC Owner
ORG:Nexo MD
TEL;type=CELL;type=VOICE;waid=${config.ownerNumber}:+${config.ownerNumber}
END:VCARD`;

  const ownerMsg = `╭━━━〔 👑 *OWNER INFO* 〕━━━╮

📛 *Name:* UNC Owner
📱 *Contact:* +${config.ownerNumber}
🤖 *Bot:* ${config.botName}
💎 *Plan:* ${config.plan}

╰━━━━━━━━━━━━━━━━━━╯

${config.footerTag}`;

  await conn.sendMessage(from, { text: ownerMsg, contacts: { displayName: "UNC Owner", contacts: [{ vcard }] } }, { quoted: mek });
});

cmd({
  pattern: "runtime",
  react: "⏱️",
  desc: "Bot runtime",
  category: "general",
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  const runtimeMsg = `╭━━━〔 ⏱️ *RUNTIME* 〕━━━╮

🟢 *Uptime:* ${runtime(process.uptime())}
🤖 *Bot:* ${config.botName}
⚙️ *Status:* Active

╰━━━━━━━━━━━━━━━━━━╯

${config.footerTag}`;

  await reply(runtimeMsg);
});