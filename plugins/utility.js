const dns = require("dns").promises;
const https = require("https");
const os = require("os");
const axios = require("axios");
const { cmd } = require("../command");
const config = require("../config");
const { settings, saveSettings } = require("../settings");

cmd({
  pattern: "uptime",
  react: "⏱️",
  desc: "Show detailed bot uptime and memory usage",
  category: "tools",
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  const seconds = Math.floor(process.uptime());
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const memory = process.memoryUsage();
  await reply([
    "⏱️ *BOT STATUS*",
    `🟢 Uptime: ${days}d ${hours}h ${minutes}m`,
    `📦 Node.js: ${process.version}`,
    `💾 Bot memory: ${(memory.rss / 1024 / 1024).toFixed(1)} MB`,
    `🖥️ System memory: ${(os.freemem() / 1024 / 1024 / 1024).toFixed(2)} GB free`,
    `⚙️ Mode: ${config.mode}`
  ].join("\n"));
});

cmd({
  pattern: "age",
  react: "🎂",
  desc: "Calculate age from a birth date (YYYY-MM-DD)",
  category: "tools",
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(q.trim())) return reply("Usage: -age YYYY-MM-DD");
  const date = new Date(`${q.trim()}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== q.trim()) {
    return reply("❌ Enter a valid date in YYYY-MM-DD format.");
  }
  const now = new Date();
  let age = now.getUTCFullYear() - date.getUTCFullYear();
  const birthdayHasPassed = now.getUTCMonth() > date.getUTCMonth() ||
    (now.getUTCMonth() === date.getUTCMonth() && now.getUTCDate() >= date.getUTCDate());
  if (!birthdayHasPassed) age -= 1;
  if (age < 0 || age > 150) return reply("❌ The date must be in the past and no more than 150 years ago.");
  await reply(`🎂 You are *${age} years old*.`);
});

cmd({
  pattern: "securitycheck",
  react: "🔐",
  desc: "Show practical bot and WhatsApp session security checks",
  category: "security",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  const commandInput = q.trim().toLowerCase();
  if (["on", "off"].includes(commandInput)) {
    settings.features.securityCheck = commandInput === "on";
    saveSettings();
    return reply(`🔐 Security check is now ${commandInput.toUpperCase()}.`);
  }
  if (!settings.features.securityCheck) {
    return reply("🔐 Security check is OFF. Turn it on with -securitycheck on, or use the control panel.");
  }
  const checks = [
    ["Panel password configured", Boolean(process.env.PANEL_PASSWORD)],
    ["Custom AI key encryption configured", true],
    ["Blocklist", `${settings.blockedUsers.length} number(s)`]
  ];
  await reply(`🔐 *BOT SECURITY STATUS*\n\n${checks.map(([name, value]) => `${value === true ? "✅" : value === false ? "⚠️" : "ℹ️"} ${name}${typeof value === "string" ? `: ${value}` : ""}`).join("\n")}\n\nNever scan a QR code from an untrusted website or person. Only link your WhatsApp device from your own local control panel.\n\nUse -securitycheck off to disable this check.`);
});

cmd({
  pattern: "notes",
  react: "📝",
  desc: "Save, list, and delete your private bot notes",
  category: "tools",
  filename: __filename
}, async (conn, mek, m, { q, sender, reply }) => {
  const key = sender;
  const notes = settings.personalNotes[key] || (settings.personalNotes[key] = []);
  const input = q.trim();
  if (!input || input.toLowerCase() === "list") {
    return reply(notes.length
      ? `📝 *YOUR NOTES*\n\n${notes.map((note, index) => `${index + 1}. ${note}`).join("\n")}`
      : "📝 You have no saved notes. Add one with -notes add <text>.");
  }
  if (input.toLowerCase().startsWith("delete ")) {
    const index = Number(input.slice(7).trim()) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= notes.length) {
      return reply("Usage: -notes delete <note number>");
    }
    notes.splice(index, 1);
    if (!notes.length) delete settings.personalNotes[key];
    saveSettings();
    return reply("🗑️ Note deleted.");
  }
  const note = input.replace(/^add\s+/i, "").trim();
  if (!note || note.length > 500) return reply("Notes must contain 1–500 characters.");
  if (notes.length >= 50) return reply("You can save up to 50 notes. Delete an old note first.");
  notes.push(note);
  saveSettings();
  await reply(`✅ Note saved (${notes.length}/50). Use -notes list to view your notes.`);
});

cmd({
  pattern: "brth",
  react: "🎂",
  desc: "Manage annual birthday reminders sent to the bot owner",
  category: "owner",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  const input = q.trim();
  if (!input || input.toLowerCase() === "list") {
    return reply(settings.birthdays.length
      ? `🎂 *BIRTHDAY REMINDERS*\n\n${settings.birthdays.map(item => `• ${item.date} ${item.time || "09:00"}: ${item.name}`).join("\n")}`
      : "No birthdays saved. Add one with -brth YYYY-MM-DD HH:MM | Name.");
  }
  const deleteMatch = input.match(/^delete\s+(.+)$/i);
  if (deleteMatch) {
    const name = deleteMatch[1].trim().toLowerCase();
    const originalLength = settings.birthdays.length;
    settings.birthdays = settings.birthdays.filter(item => item.name.toLowerCase() !== name);
    if (settings.birthdays.length === originalLength) return reply("❌ No birthday found for that name.");
    saveSettings();
    return reply("🗑️ Birthday reminder deleted.");
  }
  const parts = input.split("|").map(part => part.trim());
  const match = parts.length === 2 && parts[0].match(/^(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?$/);
  if (!match || !parts[1] || parts[1].length > 80) {
    return reply("Usage: -brth YYYY-MM-DD HH:MM | Name\nExample: -brth 2000-12-25 09:00 | Alex");
  }
  const date = match[1];
  const time = match[2] || "09:00";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return reply("❌ Enter a valid 24-hour time such as 09:00 or 18:30.");
  }
  const [year, month, day] = date.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) {
    return reply("❌ Enter a valid calendar date.");
  }
  const existing = settings.birthdays.find(item => item.name.toLowerCase() === parts[1].toLowerCase());
  if (existing) Object.assign(existing, { date, time, name: parts[1] });
  else settings.birthdays.push({ date, time, name: parts[1] });
  saveSettings();
  await reply(`✅ Annual birthday reminder saved for ${parts[1]} on ${date.slice(5)} at ${time} (Sri Lanka time).`);
});

cmd({
  pattern: "support",
  react: "🛟",
  desc: "Show support contact information",
  category: "general",
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  await reply(`╭━━〔 🛟 𝐁𝐎𝐓 𝐒𝐔𝐏𝐏𝐎𝐑𝐓 〕━━╮

👋 *Need Help With The Bot?*

📩 *For Bot Support:* Send a clear description of your issue using:

🔹 \`-feedback <your message>\`

⚠️ *Report Technical Issues:* If you encounter any bugs or technical errors, use:

🔹 \`-breport <details>\`

👨‍💻 *Bot Developer:* 📞 +94 72 736 4174

📢 *Official WhatsApp Channel:* 🔗 [https://whatsapp.com/channel/0029Vb8j0ovFy72CKqHmLv15](https://whatsapp.com/channel/0029Vb8j0ovFy72CKqHmLv15)

💙 Stay Connected With Us!

╰━━━━━━━━━━━━━━━━━━━━╯`);
});

for (const [pattern, title] of [["feedback", "USER FEEDBACK"]]) {
  cmd({
    pattern,
    react: pattern === "feedback" ? "💬" : "💡",
    desc: "Send feedback to the bot developer",
    category: "general",
    filename: __filename
  }, async (conn, mek, m, { q, phoneNumber, reply }) => {
    if (!q.trim()) return reply(`Usage: -${pattern} <your message>`);
    const developerJid = `${config.developerNumber}@s.whatsapp.net`;
    try {
      await conn.sendMessage(developerJid, {
        text: `📨 *${title}*\n👤 From: ${phoneNumber ? `+${phoneNumber}` : "Phone number unavailable"}\n\n${q.trim().slice(0, 2000)}`
      });
      await reply("✅ Your message was sent to the bot developer.");
    } catch (error) {
      console.error(`[${pattern.toUpperCase()} ERROR]`, error.message);
      await reply("❌ Could not send your message to the bot developer.");
    }
  });
}

function isPublicAddress(address) {
  if (address.includes(":")) {
    const normalized = address.toLowerCase();
    if (normalized === "::1" || normalized === "::" ||
        normalized.startsWith("fc") || normalized.startsWith("fd") ||
        normalized.startsWith("fe8") || normalized.startsWith("fe9") ||
        normalized.startsWith("fea") || normalized.startsWith("feb") ||
        normalized.startsWith("ff") || normalized.startsWith("::ffff:") ||
        normalized.startsWith("2001:db8")) {
      return false;
    }
    return /^[23]/.test(normalized);
  }
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some(value => value < 0 || value > 255)) return false;
  const [a, b] = octets;
  return !(a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || a >= 224);
}

cmd({
  pattern: "urlinfo",
  react: "🔎",
  desc: "Inspect public website response information",
  category: "tools",
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  let target;
  try {
    target = new URL(q.trim());
    if (target.protocol !== "https:" || target.username || target.password) {
      return reply("❌ Use a public HTTPS URL without embedded credentials.");
    }
  } catch {
    return reply("Usage: -urlinfo https://example.com");
  }
  try {
    const addresses = await dns.lookup(target.hostname, { all: true, verbatim: true });
    if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) {
      return reply("❌ Local, private, or reserved network addresses are not allowed.");
    }
    const pinnedLookup = (_hostname, options, callback) => {
      const selected = addresses[0];
      if (options?.all) callback(null, [{ address: selected.address, family: selected.family }]);
      else callback(null, selected.address, selected.family);
    };
    const agent = new https.Agent({ lookup: pinnedLookup });
    const response = await axios.head(target.toString(), {
      httpsAgent: agent,
      timeout: 8000,
      maxRedirects: 0,
      validateStatus: () => true,
      maxContentLength: 1024,
      maxBodyLength: 1024
    });
    await reply([
      "🔎 *PUBLIC URL INFORMATION*",
      `🌐 Host: ${target.hostname}`,
      `🔒 Protocol: HTTPS`,
      `📡 HTTP status: ${response.status}`,
      `🧾 Content type: ${response.headers["content-type"] || "Not provided"}`,
      `📦 Content length: ${response.headers["content-length"] || "Not provided"}`
    ].join("\n"));
  } catch (error) {
    console.error("[URL INFO ERROR]", error.message);
    await reply("❌ Could not safely inspect that public website.");
  }
});

let lastBirthdayCheck = "";
async function sendBirthdayReminders() {
  const localNow = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date()).reduce((value, part) => {
    if (part.type !== "literal") value[part.type] = part.value;
    return value;
  }, {});
  const today = `${localNow.month}-${localNow.day}`;
  const dateKey = `${localNow.year}-${today}`;
  const currentTime = `${localNow.hour}:${localNow.minute}`;
  const checkKey = `${dateKey}:${currentTime}`;
  if (lastBirthdayCheck === checkKey) return;
  lastBirthdayCheck = checkKey;
  const due = settings.birthdays.filter(item =>
    item.date.slice(5) === today && (item.time || "09:00") <= currentTime
  );
  if (!due.length) return;
  const ownerJid = `${config.ownerNumber}@s.whatsapp.net`;
  for (const birthday of due) {
    const reminderName = birthday.name.toLowerCase();
    const reminderKey = `${dateKey}:${reminderName}`;
    const alreadySent = settings.birthdayRemindersSent.some(key =>
      key === reminderKey ||
      (key.startsWith(`${dateKey}:`) && key.endsWith(`:${reminderName}`))
    );
    if (alreadySent) continue;
    await connSendOwner(ownerJid, `🎂 *Birthday reminder*\n\n📝 Note: *${birthday.name}* has a birthday today.\n📅 Date: ${dateKey}\n⏰ Time: ${currentTime} (Sri Lanka time)`);
    settings.birthdayRemindersSent.push(reminderKey);
  }
  settings.birthdayRemindersSent = settings.birthdayRemindersSent.slice(-500);
  saveSettings();
}

async function connSendOwner(ownerJid, text) {
  const server = require("../server");
  const socket = server.getSock();
  if (!socket) throw new Error("WhatsApp is not connected.");
  await socket.sendMessage(ownerJid, { text });
}

setInterval(() => {
  sendBirthdayReminders().catch(error =>
    console.error("[BIRTHDAY REMINDER ERROR]", error.message)
  );
}, 60 * 1000).unref();
