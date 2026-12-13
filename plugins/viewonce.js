const { cmd } = require("../command");

cmd({
  pattern: "viewonce",
  alias: ["vo", "vv", "antiviewonce"],
  react: "👁️",
  desc: "Explain view-once media privacy behavior",
  category: "privacy",
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  await reply("👁️ View-once media won't be copied or forwarded. Ask the sender to share it normally if you need a copy.");
});

module.exports = { name: "viewonce" };
