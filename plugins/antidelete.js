const { cmd } = require('../command');

cmd({
  pattern: 'antidelete',
  alias: ['antidel'],
  react: '🗑️',
  desc: 'Explain deleted-message recovery availability',
  category: 'privacy',
  ownerOnly: true,
  filename: __filename
}, async (conn, mek, m, { reply }) => {
  await reply('🗑️ Deleted-message recovery is unavailable because it copies content after someone removes it.');
});

module.exports = { name: 'antidelete' };
