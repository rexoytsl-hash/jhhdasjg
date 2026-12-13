require('./load-env')();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const pino = require('pino');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const sharp = require('sharp');
const crypto = require('crypto');
const net = require('net');
const dns = require('dns').promises;
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestWaWebVersion,
  makeCacheableSignalKeyStore,
  jidNormalizedUser,
  delay,
  Browsers
} = require('@whiskeysockets/baileys');

const config = require('./config');
const defaultMenuImage = config.menuImage;
const { commands } = require('./command');
const settingsStore = require('./settings');
const { settings, saveSettings, isPluginEnabled, isCommandEnabled, isFeatureEnabled } = settingsStore;

Object.assign(config, settings.config);
if (process.env.NODE_ENV === 'production' && !/^\d{7,15}$/.test(config.ownerNumber)) {
  throw new Error('Set OWNER_NUMBER to the bot owner phone number, including country code.');
}
global.chatbotEnabled = isFeatureEnabled('chatbot');

const DATA_DIR = path.resolve(process.env.BOT_DATA_DIR || path.join(__dirname, 'data'));
const AUTH_DIR = path.resolve(__dirname, config.sessionDir);
const TEMP_DIR = path.join(__dirname, config.tempDir);
const CACHE_DIR = path.join(__dirname, 'cache');
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.resolve(process.env.MENU_UPLOADS_DIR || path.join(PUBLIC_DIR, 'uploads'));

[DATA_DIR, AUTH_DIR, TEMP_DIR, CACHE_DIR, UPLOADS_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Load plugins
const pluginsDir = path.join(__dirname, 'plugins');
const pluginModules = new Map();
if (fs.existsSync(pluginsDir)) {
  for (const file of fs.readdirSync(pluginsDir).filter(name => name.endsWith('.js')).sort()) {
    try {
      pluginModules.set(path.basename(file, '.js'), require(path.join(pluginsDir, file)));
      console.log(`[PLUGIN] Loaded: ${file}`);
    } catch (err) {
      console.error(`[PLUGIN ERROR] ${file}:`, err);
    }
  }
}

const app = express();
app.set('trust proxy', process.env.NODE_ENV === 'production' ? 1 : false);
const server = http.createServer(app);
const io = new Server(server);
const panelSessions = new Map();
const loginAttempts = new Map();
setInterval(() => {
  const cutoff = Date.now() - 15 * 60 * 1000;
  for (const [ip, attempts] of loginAttempts) {
    const active = attempts.filter(time => time > cutoff);
    if (active.length) loginAttempts.set(ip, active);
    else loginAttempts.delete(ip);
  }
}, 15 * 60 * 1000).unref();
const configuredPanelUsername = process.env.PANEL_USERNAME?.trim();
const configuredPanelPassword = process.env.PANEL_PASSWORD;
if (process.env.NODE_ENV === 'production' &&
    (!configuredPanelUsername || !configuredPanelPassword?.trim())) {
  throw new Error('Set PANEL_USERNAME and PANEL_PASSWORD before starting in production.');
}
const panelUsername = configuredPanelUsername || 'Vivan';
const panelPassword = configuredPanelPassword || crypto.randomBytes(18).toString('hex');
if (!configuredPanelPassword) {
  console.warn(`[SECURITY] PANEL_PASSWORD is not set. Temporary panel password: ${panelPassword}`);
}

app.use(express.json({ limit: '6mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

function getSessionToken(req) {
  const cookies = req.headers.cookie || '';
  const tokenCookie = cookies.split(';').map(value => value.trim())
    .find(value => value.startsWith('panel_session='));
  return tokenCookie ? decodeURIComponent(tokenCookie.slice('panel_session='.length)) : '';
}

function isSessionValid(token) {
  const session = panelSessions.get(token);
  if (!session) return false;
  if (session.expiresAt <= Date.now()) {
    panelSessions.delete(token);
    return false;
  }
  return true;
}

function requirePanelAuth(req, res, next) {
  if (isSessionValid(getSessionToken(req))) return next();
  return res.status(401).json({ error: 'Please log in to the control panel.' });
}

io.use((socket, next) => {
  if (isSessionValid(getSessionToken({ headers: socket.handshake.headers }))) return next();
  return next(new Error('Unauthorized'));
});

function getPublicSettings() {
  const pluginNames = [...pluginModules.keys()];
  return {
    config: {
      botName: config.botName,
      ownerNumber: config.ownerNumber,
      prefix: config.prefix,
      mode: config.mode,
      plan: config.plan,
      version: config.version,
      footer: config.footer,
      footerTag: config.footerTag,
      menuImage: config.menuImage,
      songTemplate: config.songTemplate
    },
    plugins: pluginNames.map(name => ({ name, enabled: isPluginEnabled(name) })),
    commands: commands.filter(command => command.pattern).map(command => ({
      name: command.pattern,
      aliases: command.alias || [],
      category: command.category || 'other',
      description: command.desc || '',
      plugin: command.plugin,
      ownerOnly: Boolean(command.ownerOnly),
      enabled: isCommandEnabled(command)
    })),
    features: { ...settings.features },
    chatbotReplies: { ...settings.chatbotReplies },
    connection: connectionStatus
  };
}

function validateSettingsUpdate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Settings must be sent as an object.');
  }
  if (input.config !== undefined) {
    if (!input.config || typeof input.config !== 'object' || Array.isArray(input.config)) {
      throw new Error('Bot configuration must be an object.');
    }
    const allowed = ['botName', 'ownerNumber', 'prefix', 'mode', 'plan', 'footer', 'footerTag', 'menuImage', 'songTemplate'];
    for (const [key, value] of Object.entries(input.config)) {
      if (!allowed.includes(key) || typeof value !== 'string' || value.length > 500) {
        throw new Error(`Invalid bot setting: ${key}.`);
      }
      if (key === 'botName' && !value.trim()) throw new Error('Bot name cannot be empty.');
      if (key === 'ownerNumber' && !/^\d{7,15}$/.test(value)) {
        throw new Error('Owner number must contain 7 to 15 digits, including country code.');
      }
      if (key === 'prefix' && (!value || value.length > 3 || /\s/.test(value))) {
        throw new Error('Prefix must be 1 to 3 non-space characters.');
      }
      if (key === 'mode' && !['private', 'public'].includes(value)) {
        throw new Error('Mode must be private or public.');
      }
      if (key === 'menuImage' && value &&
          !/^https?:\/\/\S+$/i.test(value) && value !== '/uploads/menu-image.jpg') {
        throw new Error('Menu image must be an HTTP or HTTPS URL.');
      }
      if (key === 'songTemplate' && !value.trim()) {
        throw new Error('Song details template cannot be empty.');
      }
    }
  }
  const plugins = new Set(getPublicSettings().plugins.map(plugin => plugin.name));
  if (input.plugins !== undefined) {
    if (!input.plugins || typeof input.plugins !== 'object' || Array.isArray(input.plugins)) {
      throw new Error('Plugin settings must be an object.');
    }
    for (const [name, enabled] of Object.entries(input.plugins)) {
      if (!plugins.has(name) || typeof enabled !== 'boolean') throw new Error(`Invalid plugin setting: ${name}.`);
    }
  }
  const patterns = new Set(commands.filter(command => command.pattern).map(command => command.pattern));
  if (input.commands !== undefined) {
    if (!input.commands || typeof input.commands !== 'object' || Array.isArray(input.commands)) {
      throw new Error('Command settings must be an object.');
    }
    for (const [name, enabled] of Object.entries(input.commands)) {
      if (!patterns.has(name) || typeof enabled !== 'boolean') throw new Error(`Invalid command setting: ${name}.`);
    }
  }
  if (input.features !== undefined) {
    if (!input.features || typeof input.features !== 'object' || Array.isArray(input.features)) {
      throw new Error('Feature settings must be an object.');
    }
    for (const [name, enabled] of Object.entries(input.features)) {
      if (!Object.hasOwn(settings.features, name) || typeof enabled !== 'boolean') {
        throw new Error(`Invalid feature setting: ${name}.`);
      }
      if (['antiDelete', 'viewOnce'].includes(name) && enabled) {
        throw new Error('Deleted-message and view-once media recovery cannot be enabled.');
      }
    }
  }
}

function validateGroupId(groupId) {
  if (typeof groupId !== 'string' || !/^[\w.-]+@g\.us$/.test(groupId)) {
    throw new Error('Invalid WhatsApp group ID.');
  }
}

app.get('/api/groups', requirePanelAuth, async (req, res) => {
  if (!sock || connectionStatus !== 'connected') {
    return res.status(503).json({ error: 'Connect WhatsApp before loading groups.' });
  }
  try {
    const groups = await sock.groupFetchAllParticipating();
    return res.json(Object.entries(groups).map(([id, group]) => {
      const groupSettings = settings.groupSettings[id] || {};
      const groupPlugin = pluginModules.get('group');
      const parseBlockedWords = groupPlugin?.parseBlockedWords;
      return {
        id,
        subject: group.subject || id,
        participants: group.participants?.length || 0,
        enabled: groupSettings.enabled !== false,
        filterEnabled: groupSettings.filterEnabled ?? groupSettings.filter ?? false,
        blockLinks: groupSettings.blockLinks === true,
        antiSpam: groupSettings.antiSpam === true,
        antiTag: groupSettings.antiTag === true,
        welcomeEnabled: groupSettings.welcomeEnabled === true,
        welcomeMessage: groupSettings.welcomeMessage || '',
        welcomeMedia: groupSettings.welcomeMedia || null,
        goodbyeEnabled: groupSettings.goodbyeEnabled === true,
        goodbyeMessage: groupSettings.goodbyeMessage || '',
        goodbyeMedia: groupSettings.goodbyeMedia || null,
        blockedWords: parseBlockedWords
          ? parseBlockedWords([
            ...(groupPlugin.defaultBlockedWords || []),
            ...(Array.isArray(groupSettings.blockedWords) ? groupSettings.blockedWords : [])
          ])
          : groupSettings.blockedWords || ['fuck', 'shit', 'bitch', 'huththi', 'ponnaya', 'pakaya'],
        wordWarning: groupSettings.wordWarning || '',
        linkWarning: groupSettings.linkWarning || ''
      };
    }).sort((left, right) => left.subject.localeCompare(right.subject)));
  } catch (error) {
    console.error('[GROUP LIST ERROR]', error.message);
    return res.status(502).json({ error: 'Could not load WhatsApp groups. Try again after reconnecting.' });
  }
});

app.put('/api/groups/:groupId', requirePanelAuth, async (req, res) => {
  const groupId = req.params.groupId;
  try {
    validateGroupId(groupId);
    if (!sock || connectionStatus !== 'connected') {
      return res.status(503).json({ error: 'Connect WhatsApp before changing group settings.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      throw new Error('Group settings must be an object.');
    }
    await sock.groupMetadata(groupId);

    const allowed = new Set([
      'enabled', 'filterEnabled', 'blockLinks', 'antiSpam', 'antiTag',
      'welcomeEnabled', 'welcomeMessage', 'goodbyeEnabled', 'goodbyeMessage',
      'blockedWords', 'wordWarning', 'linkWarning',
      'welcomeMediaData', 'goodbyeMediaData', 'removeWelcomeMedia', 'removeGoodbyeMedia'
    ]);
    const updates = {};
    for (const [key, value] of Object.entries(req.body)) {
      if (!allowed.has(key)) throw new Error(`Unknown group setting: ${key}.`);
      if (['enabled', 'filterEnabled', 'blockLinks', 'antiSpam', 'antiTag', 'welcomeEnabled', 'goodbyeEnabled'].includes(key)) {
        if (typeof value !== 'boolean') throw new Error(`${key} must be a boolean.`);
        updates[key] = value;
      } else if (key === 'blockedWords') {
        if (!Array.isArray(value) || value.length > 1000 ||
            value.some(word => typeof word !== 'string' || word.length > 80)) {
          throw new Error('Blocked words must be a list of up to 1,000 entries, each 80 characters or fewer.');
        }
        const parseBlockedWords = pluginModules.get('group')?.parseBlockedWords;
        const parsed = parseBlockedWords ? parseBlockedWords(value) : value.map(word => word.trim()).filter(Boolean);
        if (parsed.length > 1000) throw new Error('You can configure up to 1,000 blocked words.');
        updates.blockedWords = parsed;
      } else if (key === 'linkWarning' || key === 'wordWarning' ||
          key === 'welcomeMessage' || key === 'goodbyeMessage') {
        if (typeof value !== 'string' || value.length > 500) {
          throw new Error('The warning must be 500 characters or fewer.');
        }
        updates[key] = value.trim();
      } else if (key === 'welcomeMediaData' || key === 'goodbyeMediaData') {
        const match = typeof value === 'string' &&
          value.match(/^data:(image\/(?:png|jpeg|webp)|video\/mp4);base64,([A-Za-z0-9+/]+={0,2})$/);
        if (!match) throw new Error('Choose a PNG, JPEG, WebP image, or MP4 video.');
        const buffer = Buffer.from(match[2], 'base64');
        if (!buffer.length || buffer.length > 4 * 1024 * 1024) {
          throw new Error('Group welcome and goodbye media must be 4 MB or smaller.');
        }
        const groupPlugin = pluginModules.get('group');
        if (!groupPlugin?.saveGroupMedia) throw new Error('Group media support is unavailable.');
        const kind = key === 'welcomeMediaData' ? 'welcome' : 'goodbye';
        updates[`${kind}Media`] = await groupPlugin.saveGroupMedia(groupId, kind, buffer, match[1]);
      } else if (key === 'removeWelcomeMedia' || key === 'removeGoodbyeMedia') {
        if (value !== true) throw new Error(`${key} must be true.`);
        const groupPlugin = pluginModules.get('group');
        if (!groupPlugin?.removeGroupMedia) throw new Error('Group media support is unavailable.');
        const kind = key === 'removeWelcomeMedia' ? 'welcome' : 'goodbye';
        await groupPlugin.removeGroupMedia(groupId, kind);
        updates[`${kind}Media`] = null;
      }
    }
    settings.groupSettings[groupId] = { ...settings.groupSettings[groupId], ...updates };
    for (const key of ['welcomeMedia', 'goodbyeMedia']) {
      if (settings.groupSettings[groupId][key] === null) delete settings.groupSettings[groupId][key];
    }
    if (updates.filterEnabled === true || updates.blockLinks === true ||
        updates.antiSpam === true || updates.antiTag === true) {
      settings.features.groupFilter = true;
    }
    saveSettings();
    return res.json({
      id: groupId,
      ...settings.groupSettings[groupId]
    });
  } catch (error) {
    if (error.message === 'Invalid WhatsApp group ID.') {
      return res.status(400).json({ error: error.message });
    }
    if (error.message?.includes('Unknown group') || error.message?.includes('must be') ||
        error.message?.includes('Blocked words') || error.message?.includes('warning') ||
        error.message?.includes('Group settings') || error.message?.includes('configure up to') ||
        error.message?.includes('media') || error.message?.includes('Choose a')) {
      return res.status(400).json({ error: error.message });
    }
    console.error('[GROUP SETTINGS ERROR]', error.message);
    return res.status(404).json({ error: 'Group not found or not available to the linked WhatsApp account.' });
  }
});

app.put('/api/chatbot/replies', requirePanelAuth, (req, res) => {
  const trigger = typeof req.body?.trigger === 'string' ? req.body.trigger.trim().toLocaleLowerCase() : '';
  if (!trigger || trigger.length > 80) {
    return res.status(400).json({ error: 'Trigger must be between 1 and 80 characters.' });
  }
  if (req.body.remove === true) {
    if (!Object.hasOwn(settings.chatbotReplies, trigger)) {
      return res.status(404).json({ error: 'That auto-reply trigger does not exist.' });
    }
    delete settings.chatbotReplies[trigger];
  } else {
    const response = req.body.response;
    if (typeof response !== 'string' || !response.trim() || response.length > 2000) {
      return res.status(400).json({ error: 'Reply must be between 1 and 2,000 characters.' });
    }
    if (!Object.hasOwn(settings.chatbotReplies, trigger) &&
        Object.keys(settings.chatbotReplies).length >= 100) {
      return res.status(400).json({ error: 'The bot supports up to 100 auto-reply triggers.' });
    }
    settings.chatbotReplies[trigger] = response.trim();
  }
  saveSettings();
  return res.json({ replies: settings.chatbotReplies });
});

app.get('/api/blocked-users', requirePanelAuth, (req, res) => {
  return res.json({ users: [...settings.blockedUsers] });
});

app.post('/api/blocked-users', requirePanelAuth, (req, res) => {
  const number = typeof req.body?.number === 'string'
    ? req.body.number.replace(/[^\d]/g, '')
    : '';
  if (!/^\d{7,15}$/.test(number)) {
    return res.status(400).json({ error: 'Enter a phone number with country code (7–15 digits).' });
  }
  if (number === config.ownerNumber) {
    return res.status(400).json({ error: 'The bot owner cannot be blocked.' });
  }
  if (!settings.blockedUsers.includes(number)) {
    if (settings.blockedUsers.length >= 1000) {
      return res.status(400).json({ error: 'The blocklist is full (1,000 numbers).' });
    }
    settings.blockedUsers.push(number);
    saveSettings();
  }
  return res.json({ users: [...settings.blockedUsers] });
});

app.delete('/api/blocked-users/:number', requirePanelAuth, (req, res) => {
  const number = req.params.number.replace(/[^\d]/g, '');
  const originalLength = settings.blockedUsers.length;
  settings.blockedUsers = settings.blockedUsers.filter(item => item !== number);
  if (settings.blockedUsers.length === originalLength) {
    return res.status(404).json({ error: 'That phone number is not on the blocklist.' });
  }
  saveSettings();
  return res.json({ users: [...settings.blockedUsers] });
});

app.get('/api/custom-ai', requirePanelAuth, (req, res) => {
  const customAi = settings.customAi;
  return res.json({
    endpoint: customAi.endpoint,
    model: customAi.model,
    systemPrompt: customAi.systemPrompt,
    hasKey: Boolean(customAi.key)
  });
});

app.put('/api/custom-ai', requirePanelAuth, async (req, res) => {
  const { endpoint, model, systemPrompt, apiKey, clearKey } = req.body || {};
  if (typeof endpoint !== 'string' || typeof model !== 'string' ||
      typeof systemPrompt !== 'string' || endpoint.length > 500 ||
      model.length > 120 || systemPrompt.length > 3000) {
    return res.status(400).json({ error: 'Check the endpoint, model, and prompt lengths.' });
  }
  try {
    const parsedUrl = new URL(endpoint);
    const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(parsedUrl.hostname);
    const addressType = net.isIP(parsedUrl.hostname.replace(/^\[|\]$/g, ''));
    if ((!isLocalhost && parsedUrl.protocol !== 'https:') ||
        (addressType && !isLocalhost) ||
        parsedUrl.hostname.endsWith('.local') ||
        parsedUrl.username || parsedUrl.password) {
      return res.status(400).json({ error: 'Use an HTTPS API endpoint (HTTP is allowed only for localhost); do not put credentials in the URL.' });
    }
    if (!parsedUrl.pathname.toLowerCase().includes('chat/completions')) {
      return res.status(400).json({ error: 'Use an OpenAI-compatible chat-completions endpoint.' });
    }
    if (!isLocalhost) {
      if (net.isIP(parsedUrl.hostname)) {
        return res.status(400).json({ error: 'Use a public HTTPS hostname rather than an IP address.' });
      }
      const addresses = await dns.lookup(parsedUrl.hostname, { all: true, verbatim: true });
      if (!addresses.length) {
        return res.status(400).json({ error: 'The custom AI hostname could not be resolved.' });
      }
      const unsafeAddress = addresses.some(({ address }) => {
        if (net.isIPv6(address)) {
          const normalized = address.toLowerCase();
          return normalized === "::1" || normalized === "::" ||
            normalized.startsWith("fc") || normalized.startsWith("fd") ||
            normalized.startsWith("fe8") || normalized.startsWith("fe9") ||
            normalized.startsWith("fea") || normalized.startsWith("feb") ||
            normalized.startsWith("ff");
        }
        const octets = address.split('.').map(Number);
        if (octets.length !== 4) return true;
        const [a, b] = octets;
        return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
          (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
          (a === 100 && b >= 64 && b <= 127) || a >= 224;
      });
      if (unsafeAddress) {
        return res.status(400).json({ error: 'The custom AI endpoint resolves to a private or reserved network.' });
      }
    }
    const customAiPlugin = pluginModules.get('custom-ai');
    if (clearKey === true) {
      settings.customAi.key = null;
    } else if (typeof apiKey === 'string' && apiKey.trim()) {
      if (apiKey.length > 4096) return res.status(400).json({ error: 'API keys must be 4,096 characters or fewer.' });
      settings.customAi.key = customAiPlugin.encryptApiKey(apiKey.trim());
    }
    settings.customAi.endpoint = parsedUrl.toString();
    settings.customAi.model = model.trim();
    settings.customAi.systemPrompt = systemPrompt.trim();
    saveSettings();
    return res.json({
      endpoint: settings.customAi.endpoint,
      model: settings.customAi.model,
      systemPrompt: settings.customAi.systemPrompt,
      hasKey: Boolean(settings.customAi.key)
    });
  } catch (error) {
    console.error('[CUSTOM AI SETTINGS ERROR]', error.message);
    return res.status(400).json({ error: error.message || 'Could not save custom AI settings.' });
  }
});

app.post('/api/login', (req, res) => {
  const ip = req.socket.remoteAddress || 'unknown';
  const cutoff = Date.now() - 15 * 60 * 1000;
  const recentAttempts = (loginAttempts.get(ip) || []).filter(time => time > cutoff);
  if (recentAttempts.length >= 10) {
    loginAttempts.set(ip, recentAttempts);
    return res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes and try again.' });
  }
  const suppliedUsername = typeof req.body?.username === 'string' ? req.body.username : '';
  const supplied = typeof req.body?.password === 'string' ? req.body.password : '';
  const suppliedUsernameBuffer = Buffer.from(suppliedUsername);
  const expectedUsernameBuffer = Buffer.from(panelUsername);
  const suppliedBuffer = Buffer.from(supplied);
  const expectedBuffer = Buffer.from(panelPassword);
  const usernameMatches = suppliedUsernameBuffer.length === expectedUsernameBuffer.length &&
    crypto.timingSafeEqual(suppliedUsernameBuffer, expectedUsernameBuffer);
  const passwordMatches = suppliedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(suppliedBuffer, expectedBuffer);
  if (!usernameMatches || !passwordMatches) {
    recentAttempts.push(Date.now());
    loginAttempts.set(ip, recentAttempts);
    return res.status(401).json({ error: 'Invalid panel username or password.' });
  }
  loginAttempts.delete(ip);
  const token = crypto.randomBytes(32).toString('hex');
  panelSessions.set(token, { expiresAt: Date.now() + 12 * 60 * 60 * 1000 });
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `panel_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure}`);
  return res.json({ success: true, connected: connectionStatus === 'connected' });
});

app.get('/api/auth/status', (req, res) => {
  res.json({ authenticated: isSessionValid(getSessionToken(req)) });
});

app.post('/api/logout', requirePanelAuth, (req, res) => {
  panelSessions.delete(getSessionToken(req));
  res.setHeader('Set-Cookie', 'panel_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ success: true });
});

app.get('/control.php', (req, res) => {
  if (!isSessionValid(getSessionToken(req))) return res.redirect('/');
  return res.sendFile(path.join(__dirname, 'public', 'control.html'));
});
app.get('/control.html', (req, res) => {
  if (!isSessionValid(getSessionToken(req))) return res.redirect('/');
  return res.sendFile(path.join(__dirname, 'public', 'control.html'));
});
app.get('/uploads/menu-image.jpg', (req, res, next) => {
  const imagePath = path.join(UPLOADS_DIR, 'menu-image.jpg');
  if (!fs.existsSync(imagePath)) return next();
  return res.sendFile(imagePath);
});
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get(['/health', '/helth', '/healthz'], (req, res) => res.status(200).json({ status: 'ok' }));

app.get('/api/settings', requirePanelAuth, (req, res) => res.json(getPublicSettings()));

app.post('/api/menu-image', requirePanelAuth, async (req, res) => {
  const imageData = req.body?.imageData;
  if (imageData === '') {
    try {
      await Promise.all([
        fs.promises.rm(path.join(UPLOADS_DIR, 'menu-image.jpg'), { force: true }),
        fs.promises.rm(path.join(CACHE_DIR, 'menu.png'), { force: true }),
        fs.promises.rm(path.join(CACHE_DIR, 'menu-image-source.txt'), { force: true })
      ]);
      config.menuImage = defaultMenuImage;
      settings.config.menuImage = defaultMenuImage;
      menuImageBuffer = null;
      saveSettings();
      cacheMenuImage().catch(error => console.error('[CACHE] Menu image refresh failed:', error));
      return res.json(getPublicSettings());
    } catch (error) {
      console.error('[MENU IMAGE REMOVE ERROR]', error);
      return res.status(500).json({ error: 'Could not remove the menu image.' });
    }
  }

  const match = typeof imageData === 'string' &&
    imageData.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) return res.status(400).json({ error: 'Choose a PNG, JPEG, or WebP image.' });

  const imageBuffer = Buffer.from(match[2], 'base64');
  if (!imageBuffer.length || imageBuffer.length > 4 * 1024 * 1024) {
    return res.status(413).json({ error: 'Menu images must be smaller than 4 MB.' });
  }

  try {
    const metadata = await sharp(imageBuffer, { limitInputPixels: 16_000_000 }).metadata();
    if (!['png', 'jpeg', 'webp'].includes(metadata.format)) {
      return res.status(400).json({ error: 'Unsupported image format.' });
    }
    const output = await sharp(imageBuffer, { limitInputPixels: 16_000_000 })
      .rotate()
      .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer();
    await fs.promises.writeFile(path.join(UPLOADS_DIR, 'menu-image.jpg'), output);
    config.menuImage = '/uploads/menu-image.jpg';
    settings.config.menuImage = config.menuImage;
    menuImageBuffer = output;
    await fs.promises.writeFile(path.join(CACHE_DIR, 'menu.png'), output);
    await fs.promises.writeFile(path.join(CACHE_DIR, 'menu-image-source.txt'), config.menuImage);
    saveSettings();
    return res.json(getPublicSettings());
  } catch (error) {
    console.error('[MENU IMAGE UPLOAD ERROR]', error);
    return res.status(400).json({ error: 'Could not process this image. Choose a valid PNG, JPEG, or WebP file.' });
  }
});

app.put('/api/settings', requirePanelAuth, (req, res) => {
  try {
    validateSettingsUpdate(req.body);
    const menuImageChanged = req.body.config?.menuImage !== undefined &&
      req.body.config.menuImage !== config.menuImage;
    if (req.body.config) {
      Object.assign(config, req.body.config);
      Object.assign(settings.config, req.body.config);
    }
    if (req.body.plugins) Object.assign(settings.plugins, req.body.plugins);
    if (req.body.commands) Object.assign(settings.commands, req.body.commands);
    if (req.body.features) Object.assign(settings.features, req.body.features);
    global.chatbotEnabled = isFeatureEnabled('chatbot');
    saveSettings();
    if (menuImageChanged) {
      menuImageBuffer = null;
      try {
        fs.rmSync(path.join(CACHE_DIR, 'menu.png'), { force: true });
      } catch (error) {
        console.error('[CACHE] Could not clear old menu image:', error);
      }
      cacheMenuImage().catch(error => console.error('[CACHE] Menu image refresh failed:', error));
    }
    return res.json(getPublicSettings());
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

const logger = pino({ level: 'silent' });

let sock = null;
let qrCodeData = null;
let connectionStatus = 'disconnected';
let isReconnecting = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let socketGeneration = 0;
let badSessionAttempts = 0;
let pairingMode = false;
let pairingCode = null;
let chatbotHandler = null;
let groupFilterHandler = null;

chatbotHandler = pluginModules.get('chatbot')?.handleChatbot || null;
groupFilterHandler = pluginModules.get('group')?.checkBadWords || null;

// ===== MENU IMAGE CACHE =====
let menuImageBuffer = null;
async function cacheMenuImage() {
  const cachePath = path.join(CACHE_DIR, 'menu.png');
  const sourcePath = path.join(CACHE_DIR, 'menu-image-source.txt');
  try {
    const uploadedPath = path.join(UPLOADS_DIR, 'menu-image.jpg');
    if (config.menuImage === '/uploads/menu-image.jpg' && fs.existsSync(uploadedPath)) {
      menuImageBuffer = fs.readFileSync(uploadedPath);
      fs.writeFileSync(cachePath, menuImageBuffer);
      fs.writeFileSync(sourcePath, config.menuImage);
      console.log('[CACHE] Uploaded menu image loaded');
      return;
    }
    if (fs.existsSync(cachePath) && fs.existsSync(sourcePath) &&
        fs.readFileSync(sourcePath, 'utf8') === config.menuImage) {
      menuImageBuffer = fs.readFileSync(cachePath);
      console.log('[CACHE] Menu image loaded from disk');
      return;
    }
    console.log('[CACHE] Downloading menu image...');
    const res = await axios.get(config.menuImage, { responseType: 'arraybuffer', timeout: 15000 });
    menuImageBuffer = Buffer.from(res.data);
    fs.writeFileSync(cachePath, menuImageBuffer);
    fs.writeFileSync(sourcePath, config.menuImage);
    console.log('[CACHE] Menu image downloaded & cached ✅');
  } catch (e) {
    console.error('[CACHE] Failed to cache menu image:', e.message);
  }
}
cacheMenuImage();

async function safeSend(jid, content, options = {}) {
  if (!sock) throw new Error('WhatsApp is not connected.');
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await sock.sendMessage(jid, content, options);
    } catch (err) {
      lastError = err;
      console.error(`[SEND ERROR] Attempt ${attempt}/3:`, err.message || err);
      if (attempt < 3) await delay(750 * attempt);
    }
  }
  throw lastError || new Error('WhatsApp message sending failed.');
}

function extractMessageText(message) {
  if (!message || typeof message !== 'object') return '';
  const direct =
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    '';
  if (direct) return direct;
  for (const key of ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'documentWithCaptionMessage']) {
    const nested = message[key]?.message;
    if (nested) {
      const text = extractMessageText(nested);
      if (text) return text;
    }
  }
  return '';
}

function phoneNumberFromJids(...jids) {
  for (const jid of jids) {
    if (typeof jid !== 'string') continue;
    const [user, server] = jid.split('@');
    if (!['s.whatsapp.net', 'c.us'].includes(server)) continue;
    const number = user.split(':')[0].replace(/[^\d]/g, '');
    if (/^\d{7,15}$/.test(number)) return number;
  }
  return '';
}

function resetAuthState() {
  if (fs.existsSync(AUTH_DIR)) fs.rmSync(AUTH_DIR, { recursive: true, force: true });
  fs.mkdirSync(AUTH_DIR, { recursive: true });
}

function scheduleReconnect(reason) {
  if (reconnectTimer) return;
  reconnectAttempts += 1;
  const delayMs = Math.min(60_000, 3_000 * (2 ** Math.min(reconnectAttempts - 1, 5))) +
    Math.floor(Math.random() * 1500);
  console.warn(`[RECONNECT] ${reason}; retry ${reconnectAttempts} in ${delayMs}ms.`);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectToWhatsApp().catch(error => {
      isReconnecting = false;
      console.error('[RECONNECT ERROR]', error.message);
      scheduleReconnect(error.message);
    });
  }, delayMs);
}

async function connectToWhatsApp() {
  if (isReconnecting) return;
  isReconnecting = true;

  try {
    const generation = ++socketGeneration;
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    let version;
    try {
      ({ version } = await fetchLatestWaWebVersion());
    } catch (error) {
      console.error('[WARN] Could not fetch the latest WhatsApp Web version:', error.message);
    }

    sock = makeWASocket({
      version,
      logger,
      printQRInTerminal: false,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger)
      },
      browser: Browsers.ubuntu('Chrome'),
      generateHighQualityLinkPreview: false,
      syncFullHistory: false,
      markOnlineOnConnect: true,
      connectTimeoutMs: 60_000,
      defaultQueryTimeoutMs: 120_000,
      keepAliveIntervalMs: 30_000,
      retryRequestDelayMs: 2_000,
      getMessage: async () => ({ conversation: '' })
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      if (generation !== socketGeneration) return;
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        qrCodeData = qr;
        connectionStatus = 'qr';
        try {
          const qrDataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 2 });
          io.emit('qr', qrDataUrl);
          io.emit('status', { status: 'qr' });
        } catch (err) {
          console.error('[QR ERROR]', err);
        }
      }

      if (connection === 'open') {
        connectionStatus = 'connected';
        isReconnecting = false;
        reconnectAttempts = 0;
        badSessionAttempts = 0;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        qrCodeData = null;
        pairingMode = false;
        pairingCode = null;

        const botNumber = jidNormalizedUser(sock.user.id);
        console.log(`[SUCCESS] Connected: ${botNumber}`);
        io.emit('status', { status: 'connected', number: botNumber });

        if (config.ownerNumber) {
          try {
            const ownerJid = `${config.ownerNumber}@s.whatsapp.net`;
            await delay(1000);
            await safeSend(ownerJid, {
              text: `✅ *${config.botName} Connected!*\n\n👤 Owner: +${config.ownerNumber}\n⚙️ Mode: ${config.mode}\n💎 Plan: ${config.plan}\n\nType *${config.prefix}menu* to see commands.`
            });
          } catch (err) {
            console.error('[OWNER NOTIFICATION ERROR]', err.message);
          }
        }
      }

      if (connection === 'close') {
        connectionStatus = 'disconnected';
        const statusCode =
          lastDisconnect?.error?.output?.statusCode ||
          lastDisconnect?.error?.output?.payload?.statusCode;

        console.log(`[WARN] Connection closed. Code: ${statusCode}`);
        io.emit('status', { status: 'disconnected', reason: 'Connection Closed' });

        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const isBadSession = statusCode === DisconnectReason.badSession;
        let requiresRelink = isLoggedOut;
        if (isBadSession) {
          badSessionAttempts += 1;
          if (badSessionAttempts >= 3) {
            requiresRelink = true;
            badSessionAttempts = 0;
          } else {
            console.warn(`[AUTH] Temporary bad-session close (${badSessionAttempts}/3); keeping saved credentials for retry.`);
          }
        }
        if (requiresRelink) {
          try {
            resetAuthState();
            console.warn('[AUTH] WhatsApp rejected the saved session; new device linking is required.');
          } catch (error) {
            console.error('[AUTH RESET ERROR]', error);
          }
        }

        isReconnecting = false;
        pairingMode = false;
        pairingCode = null;

        scheduleReconnect(requiresRelink ? 'WhatsApp session needs relinking' : `WhatsApp disconnected (${statusCode || 'unknown code'})`);
      }
    });

    // ============ MESSAGE HANDLER ============
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (generation !== socketGeneration) return;
      if (type !== 'notify') return;

      for (const msg of messages) {
        try {
          if (!msg.message) continue;

          const from = msg.key.remoteJid;
          if (!from || from === 'status@broadcast') continue;
          if (from.endsWith('@g.us') && settings.groupSettings[from]?.enabled === false) continue;

          const sender = msg.key.participant || msg.key.remoteJid;
          const alternateSender = msg.key.participantAlt || msg.key.remoteJidAlt;
          const phoneNumber = phoneNumberFromJids(
            msg.key.participantPn,
            msg.key.senderPn,
            alternateSender,
            sender
          );
          const cleanSender = phoneNumber || (sender ? sender.split('@')[0].split(':')[0] : '');
          if (settings.blockedUsers.includes(cleanSender) && cleanSender !== config.ownerNumber) continue;
          const botNumber = sock.user ? jidNormalizedUser(sock.user.id).split('@')[0].split(':')[0] : '';
          const isOwner = cleanSender === config.ownerNumber || cleanSender === botNumber || msg.key.fromMe;

          const text = extractMessageText(msg.message);

          const body = text.trim();
          const reply = async (txt, contentOptions = {}) =>
            safeSend(from, { text: txt, ...contentOptions }, { quoted: msg });

          const context = {
            from,
            reply,
            isOwner,
            sender,
            senderNumber: cleanSender,
            senderJid: sender,
            pushname: msg.pushName || cleanSender,
            phoneNumber,
            isGroup: from.endsWith('@g.us'),
            quoted: msg.message.extendedTextMessage?.contextInfo?.quotedMessage,
            menuImageBuffer,
            CACHE_DIR
          };

          if (config.mode === 'private' && !isOwner) continue;

          if (isFeatureEnabled('autoRead')) {
            await sock.readMessages([msg.key]);
          }

          if (groupFilterHandler && isPluginEnabled('group') && isFeatureEnabled('groupFilter')) {
            const moderated = await groupFilterHandler(sock, msg, from);
            if (moderated) continue;
          }

          if (!msg.key.fromMe && isFeatureEnabled('randomReactions')) {
            const reactions = ['❤️', '😂', '🔥', '👍', '😮', '👏', '💯', '🥰'];
            const emoji = reactions[crypto.randomInt(reactions.length)];
            await sock.sendMessage(from, { react: { text: emoji, key: msg.key } })
              .catch(error => console.error('[RANDOM REACTION ERROR]', error.message));
          }

          // ===== PREFIX CHECK =====
          if (!body.startsWith(config.prefix)) {
            let filterHandled = false;
            for (const command of commands) {
              if (command.filter && typeof command.filter === 'function' &&
                  isPluginEnabled(command.plugin) && isCommandEnabled(command)) {
                try {
                  const isMatched = command.filter(body, { sender, senderNumber: cleanSender, isOwner });
                  if (isMatched) {
                    filterHandled = true;
                    await command.function(sock, msg, msg, { ...context, body });
                    break;
                  }
                } catch (error) {
                  console.error(`[FILTER ERROR] ${command.plugin || 'command'}:`, error);
                }
              }
            }
            if (!filterHandled && chatbotHandler && isPluginEnabled('chatbot') && isFeatureEnabled('chatbot')) {
              try {
                await chatbotHandler(sock, msg, from);
              } catch (error) {
                console.error('[CHATBOT ERROR]', error);
              }
            }
            continue;
          }

          // ===== COMMAND PARSING =====
          const commandLine = body.slice(config.prefix.length).trim();
          if (!commandLine) continue;
          const args = commandLine.split(/ +/);
          const cmdName = args.shift().toLowerCase();
          const q = args.join(' ');

          const command = commands.find(
            (c) => c.pattern === cmdName || (c.alias && c.alias.includes(cmdName))
          );

          if (command) {
            if (!isPluginEnabled(command.plugin) || !isCommandEnabled(command)) {
              await reply(`❌ The ${config.prefix}${cmdName} command is disabled in the control panel.`);
              continue;
            }
            if (command.ownerOnly && !isOwner) {
              await reply("❌ *This command is owner-only!*");
              continue;
            }

            if (command.react && !isFeatureEnabled('randomReactions')) {
              try {
                await sock.sendMessage(from, { react: { text: command.react, key: msg.key } });
              } catch (error) {
                console.error('[REACTION ERROR]', error.message);
              }
            }

            await command.function(sock, msg, msg, {
              ...context,
              q,
              args,
              body
            });
          } else {
            await reply(`❓ Unknown command: ${config.prefix}${cmdName}\nUse ${config.prefix}menu to see enabled commands.`);
          }

        } catch (err) {
          console.error('[MSG ERROR]', err);
          if (msg.key?.remoteJid) {
            await safeSend(msg.key.remoteJid, { text: '❌ The command could not be completed. Please check the command input or server logs.' })
              .catch(error => console.error('[MSG ERROR REPLY]', error.message));
          }
        }
      }
    });

    sock.ev.on('group-participants.update', async update => {
      if (generation !== socketGeneration) return;
      const handler = pluginModules.get('group')?.handleParticipantUpdate;
      if (!handler) return;
      try {
        await handler(sock, update);
      } catch (error) {
        console.error('[GROUP PARTICIPANT UPDATE ERROR]', error.message);
      }
    });

  } catch (err) {
    console.error('[SOCKET ERROR]', err);
    isReconnecting = false;
    scheduleReconnect(err.message);
  }
}

module.exports = {
  getSock: () => sock,
  getMenuImage: () => menuImageBuffer
};

// ============ PAIRING CODE API ============
app.post('/api/request-pairing-code', requirePanelAuth, async (req, res) => {
  const { phoneNumber } = req.body;
  const cleanNumber = typeof phoneNumber === 'string' ? phoneNumber.replace(/[\s+\-()]/g, '') : '';
  if (!/^\d{7,15}$/.test(cleanNumber)) {
    return res.status(400).json({ error: 'Invalid phone number.' });
  }
  if (!sock) return res.status(503).json({ error: 'Socket not initialized.' });
  if (sock.authState?.creds?.registered) return res.status(400).json({ error: 'Device already registered.' });

  try {
    pairingMode = true;
    pairingCode = null;
    qrCodeData = null;
    io.emit('qr_clear');
    await delay(1000);

    const rawCode = await sock.requestPairingCode(cleanNumber);
    let formattedCode = rawCode;
    if (rawCode && rawCode.length === 8) {
      formattedCode = `${rawCode.substring(0, 4)}-${rawCode.substring(4)}`;
    }
    pairingCode = formattedCode;
    console.log('[PAIRING] Pairing code generated.');
    io.emit('pairing_code', { code: formattedCode, phoneNumber: cleanNumber });
    res.json({ code: formattedCode });
  } catch (err) {
    pairingMode = false;
    res.status(500).json({ error: err.message || 'Failed.' });
  }
});

app.get('/api/pairing-status', requirePanelAuth, (req, res) => {
  res.json({
    pairingMode,
    hasCode: !!pairingCode,
    registered: sock?.authState?.creds?.registered || false,
    connectionStatus
  });
});

process.on('uncaughtException', error => console.error('[UNCAUGHT EXCEPTION]', error));
process.on('unhandledRejection', error => console.error('[UNHANDLED REJECTION]', error));

io.on('connection', (socket) => {
  socket.emit('status', { status: connectionStatus });
  if (qrCodeData && !pairingMode) {
    QRCode.toDataURL(qrCodeData, { width: 280, margin: 2 })
      .then((url) => socket.emit('qr', url))
      .catch(error => console.error('[QR ERROR]', error));
  }
  if (pairingCode) {
    socket.emit('pairing_code', { code: pairingCode, phoneNumber: null });
  }
});

server.listen(config.port, () => {
  console.log(`\n🚀 ${config.botName} Panel: http://localhost:${config.port}`);
  if (process.env.BOT_DISABLE_WHATSAPP !== '1') {
    connectToWhatsApp().catch(error => console.error('[STARTUP CONNECTION ERROR]', error));
  } else {
    console.warn('[WHATSAPP] Connection disabled by BOT_DISABLE_WHATSAPP=1.');
  }
});