const fs = require('fs');
const path = require('path');

const dataDir = path.resolve(process.env.BOT_DATA_DIR || path.join(__dirname, 'data'));
const settingsPath = path.join(dataDir, 'settings.json');
const defaults = {
  config: {},
  plugins: {},
  commands: {},
  groupSettings: {},
  groupRules: {},
  groupWarnings: {},
  chatbotReplies: {},
  blockedUsers: [],
  personalNotes: {},
  birthdays: [],
  birthdayRemindersSent: [],
  customAi: { endpoint: '', model: '', systemPrompt: '', key: null },
  features: {
    antiDelete: false,
    viewOnce: false,
    autoRead: false,
    chatbot: false,
    groupFilter: false,
    securityCheck: false,
    randomReactions: false,
    stealthPresence: false // <-- new: keep bot offline until a command arrives
  }
};

function readSettings() {
  try {
    if (!fs.existsSync(settingsPath)) return structuredClone(defaults);
    const saved = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    return {
      ...structuredClone(defaults),
      ...saved,
      config: { ...defaults.config, ...saved.config },
      plugins: { ...defaults.plugins, ...saved.plugins },
      commands: { ...defaults.commands, ...saved.commands },
      groupSettings: { ...defaults.groupSettings, ...saved.groupSettings },
      groupRules: { ...defaults.groupRules, ...saved.groupRules },
      groupWarnings: { ...defaults.groupWarnings, ...saved.groupWarnings },
      chatbotReplies: { ...defaults.chatbotReplies, ...saved.chatbotReplies },
      blockedUsers: Array.isArray(saved.blockedUsers) ? saved.blockedUsers : [],
      personalNotes: { ...defaults.personalNotes, ...saved.personalNotes },
      birthdays: Array.isArray(saved.birthdays) ? saved.birthdays : [],
      birthdayRemindersSent: Array.isArray(saved.birthdayRemindersSent) ? saved.birthdayRemindersSent : [],
      customAi: { ...defaults.customAi, ...saved.customAi },
      features: {
        ...defaults.features,
        ...saved.features
      }
    };
  } catch (error) {
    console.error('[SETTINGS] Could not load settings:', error.message);
    throw error;
  }
}

const settings = readSettings();

function saveSettings() {
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
}

function isPluginEnabled(plugin) {
  return !plugin || settings.plugins[plugin] !== false;
}

function isCommandEnabled(command) {
  return settings.commands[command.pattern] !== false;
}

function isFeatureEnabled(feature) {
  return settings.features[feature] === true;
}

module.exports = {
  settings,
  saveSettings,
  isPluginEnabled,
  isCommandEnabled,
  isFeatureEnabled
};