const { cmd, commands } = require("../command");
const config = require("../config");
const { isPluginEnabled, isCommandEnabled } = require("../settings");

const CATEGORY_ORDER = [
  "general", "download", "ai", "group", "media", "owner", "search",
  "tools", "fun", "privacy", "security", "automation", "report", "other"
];

const CATEGORY_LABELS = {
  general: "⚙️ GENERAL",
  download: "📥 DOWNLOAD",
  downloader: "📥 DOWNLOAD",
  media: "🎨 MEDIA TOOLS",
  ai: "🤖 AI TOOLS",
  group: "👥 GROUP TOOLS",
  search: "🔎 SEARCH",
  tools: "🧰 UTILITIES",
  fun: "🎮 FUN",
  privacy: "🔐 PRIVACY",
  security: "🛡️ SECURITY",
  utility: "🧰 UTILITIES",
  automation: "⚙️ AUTOMATION",
  owner: "👑 OWNER",
  report: "💬 REPORTS",
  other: "📦 OTHER"
};

function currentTime() {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Colombo",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true
  }).format(new Date());
}

function buildMenuCategories(commandList) {
  const categories = commandList
    .filter(command => command.pattern &&
      isPluginEnabled(command.plugin) && isCommandEnabled(command))
    .reduce((result, command) => {
      const rawCategory = command.category || "other";
      const category = ({ downloader: "download", utility: "tools" })[rawCategory] || rawCategory;
      (result[category] ||= []).push(...[command.pattern, ...command.alias]);
      return result;
    }, {});

  return Object.entries(categories)
    .sort(([left], [right]) => {
      const leftIndex = CATEGORY_ORDER.indexOf(left);
      const rightIndex = CATEGORY_ORDER.indexOf(right);
      const leftOrder = leftIndex === -1 ? CATEGORY_ORDER.length : leftIndex;
      const rightOrder = rightIndex === -1 ? CATEGORY_ORDER.length : rightIndex;
      return leftOrder - rightOrder || left.localeCompare(right);
    })
    .map(([category, items]) => [
      category,
      [...new Set(items)].sort((left, right) => left.localeCompare(right))
    ]);
}

function formatMenu(categories, details) {
  const menu = [
    `╭━━━〔 👑 *${config.botName}* 〕━━━╮`,
    "┃",
    `┃ 👋 Hello     : ${details.user}`,
    `┃ ⚙️ Prefix    : ${config.prefix}`,
    `┃ 💎 Plan      : ${config.plan}`,
    `┃ ⚡ Version   : ${config.version}`,
    `┃ 🤖 Mode      : ${config.mode.charAt(0).toUpperCase() + config.mode.slice(1)}`,
    `┃ ⏰ Time      : ${details.time}`,
    "┃"
  ];

  for (const [category, items] of categories) {
    const heading = CATEGORY_LABELS[category] || `📁 ${category.toUpperCase()}`;
    menu.push("┣━━━━━━━━━━━━━━━━━━━⬣", "┃", `┃ ${heading}`);
    items.forEach((command, index) => {
      const branch = index === items.length - 1 ? "└" : "├";
      menu.push(`┃ ${branch}─ ${config.prefix}${command}`);
    });
    menu.push("┃");
  }

  menu.push(
    "╰━━━━━━━━━━━━━━━━━━━━━╯",
    "",
    `© ${new Date().getFullYear()} | ${config.footer || config.footerTag || ""}`
  );

  return menu.join("\n");
}

cmd({
  pattern: "menu",
  alias: ["help", "commands", "list"],
  react: "📚",
  desc: "Show enabled bot commands",
  category: "general",
  filename: __filename
}, async (conn, mek, m, { from, pushname, sender, phoneNumber, menuImageBuffer }) => {
  const categories = buildMenuCategories(commands);
  const commandCount = categories.reduce((total, [, items]) => total + items.length, 0);
  const user = pushname || (phoneNumber ? `+${phoneNumber}` : sender.split("@")[0]);
  const menu = formatMenu(categories, {
    user,
    time: currentTime()
  });

  let menuReply = mek;
  if (Buffer.isBuffer(menuImageBuffer) && menuImageBuffer.length) {
    try {
      const imageMessage = await conn.sendMessage(from, {
        image: menuImageBuffer,
        caption: `📚 *${config.botName} MENU*\n${commandCount} available commands`
      }, { quoted: mek });
      menuReply = imageMessage || mek;
    } catch (error) {
      console.error("[MENU IMAGE ERROR]", error.message);
    }
  }

  await conn.sendMessage(from, { text: menu }, { quoted: menuReply });
});

module.exports = { buildMenuCategories, formatMenu };
