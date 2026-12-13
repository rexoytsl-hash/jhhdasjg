// plugins/stealth.js
//
// Stealth presence: bot stays "unavailable" (offline) by default.
// When a command arrives -> appears online + typing -> sends reply -> goes offline again.
//
// This reduces the risk of WhatsApp flagging the account for being
// continuously active 24/7 (a common cause of bans for MD bots).

const settings = require('../settings');

const DEFAULT_IDLE_MS = 2500;      // after reply, wait before going offline
const DEFAULT_TYPING_MS = 1200;    // how long to show "typing..." before reply

// in-memory state — per bot process
let idleTimer = null;
let lastActivity = 0;

/**
 * Put the socket into "offline" / unavailable presence.
 * Baileys: presence 'unavailable' = appear offline.
 */
async function goOffline(sock) {
  if (!sock) return;
  try {
    await sock.sendPresenceUpdate('unavailable');
  } catch (e) {
    // ignore — presence updates are best-effort
  }
}

/**
 * Mark the bot as "active": online + typing.
 */
async function goActive(sock, jid) {
  if (!sock) return;
  try {
    await sock.sendPresenceUpdate('available', jid);
    await sock.sendPresenceUpdate('composing', jid); // typing...
  } catch (e) {
    // ignore
  }
}

/**
 * Schedule the bot to go offline after a short idle period.
 * Every new activity resets the timer, so rapid commands keep it online
 * until quiet.
 */
function scheduleIdle(sock, ms = DEFAULT_IDLE_MS) {
  lastActivity = Date.now();
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = null;
    // only go offline if nothing happened since
    if (Date.now() - lastActivity >= ms - 50) {
      goOffline(sock);
    }
  }, ms);
  if (typeof idleTimer.unref === 'function') idleTimer.unref();
}

/**
 * Called by server.js BEFORE the command handler runs.
 * Shows online + typing for a short time.
 */
async function beforeCommand(sock, jid) {
  const enabled = settings.settings.features.stealthPresence === true;
  if (!enabled) return;
  await goActive(sock, jid);
  // small delay so "typing..." is visible before the reply lands
  await new Promise(r => setTimeout(r, DEFAULT_TYPING_MS));
}

/**
 * Called by server.js AFTER the command handler finishes.
 * Returns to standby (offline) after a short delay.
 */
function afterCommand(sock) {
  const enabled = settings.settings.features.stealthPresence === true;
  if (!enabled) return;
  scheduleIdle(sock, DEFAULT_IDLE_MS);
}

/**
 * Called once when the socket connects — start in offline mode.
 */
async function onConnected(sock) {
  const enabled = settings.settings.features.stealthPresence === true;
  if (!enabled) return;
  // wait a moment for the connection to settle, then go offline
  setTimeout(() => goOffline(sock), 1500).unref?.();
}

module.exports = {
  beforeCommand,
  afterCommand,
  onConnected,
  goOffline,
  scheduleIdle
};