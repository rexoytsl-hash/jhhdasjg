const { cmd } = require("../command");
const axios = require("axios");

const API_BASE = "https://integrate.api.nvidia.com/v1";
const MODEL_CACHE_MS = 10 * 60 * 1000;
const SESSION_TIMEOUT_MS = 20 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 90000;
const MAX_PROMPT_LENGTH = 3000;
const ALLOWED_MODELS = [
  ["nemotron-3-ultra-550b-a55b", "nemotron-3-ultra-550b-a55b"],
  ["gemma-4-31b-it", "gemma-4-31b-it"],
  ["mistral-large-4-1t-a52b", "mistralai/mistral-large-4-1t-a52b"],
  ["nemotron-3.5-bolt-e4b", "nemotron-3.5-bolt-e4b"],
  ["nemotron-3-nano-omni-30b-a3b-reasoning", "nemotron-3-nano-omni-30b-a3b-reasoning"]
];
const aiSessions = new Map();
const pendingAiSetup = new Map();
let cachedModels = [];
let modelsCachedAt = 0;

async function getModels() {
  if (cachedModels.length && Date.now() - modelsCachedAt < MODEL_CACHE_MS) {
    return cachedModels;
  }
  const { data } = await axios.get(`${API_BASE}/models`, {
    headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}` },
    timeout: 20000
  });
  if (!Array.isArray(data?.data)) {
    throw new Error("NVIDIA returned an invalid model list.");
  }
  const models = data.data
    .filter(model => typeof model?.id === "string" && model.id.trim())
    .map(model => {
      const allowed = ALLOWED_MODELS.find(([suffix]) =>
        model.id.toLowerCase().endsWith(suffix)
      );
      return allowed ? { id: model.id, name: allowed[1] } : null;
    })
    .filter(Boolean);
  if (!models.length) throw new Error("No AI models are available for this API key.");
  cachedModels = models;
  modelsCachedAt = Date.now();
  return cachedModels;
}

function getApiError(error) {
  const detail = error.response?.data?.detail || error.response?.data?.error?.message;
  if (typeof detail === "string") return detail.slice(0, 300);
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return "The AI request timed out. Please try again or select another model.";
  }
  if (error.response?.status === 429) return "The AI service is busy. Please wait a moment and retry.";
  if (error.response?.status >= 500) return "The AI service is temporarily unavailable. Please retry shortly.";
  return error.message || "Failed to generate a response.";
}

async function requestCompletion(session, userText) {
  const messages = [...session.history, { role: "user", content: userText }];
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data } = await axios.post(`${API_BASE}/chat/completions`, {
        model: session.model,
        messages,
        temperature: 0.7,
        max_tokens: 2048,
        top_p: 1
      }, {
        headers: {
          Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`,
          "Content-Type": "application/json"
        },
        timeout: REQUEST_TIMEOUT_MS
      });
      const text = data.choices?.[0]?.message?.content;
      if (typeof text !== "string" || !text.trim()) {
        throw new Error("The AI service returned an empty response.");
      }
      session.history = [...messages, { role: "assistant", content: text }];
      if (session.history.length > 21) {
        session.history.splice(1, session.history.length - 21);
      }
      return text.trim();
    } catch (error) {
      lastError = error;
      const status = error.response?.status;
      const transient = !status || status === 429 || status >= 500;
      if (attempt === 0 && transient) {
        await new Promise(resolve => setTimeout(resolve, 1200));
        continue;
      }
      break;
    }
  }
  throw new Error(getApiError(lastError));
}

cmd({
  pattern: "ai",
  alias: ["chat", "botai", "gpt"],
  react: "🤖",
  desc: "Start an interactive AI chat session",
  category: "ai",
  filename: __filename
}, async (conn, mek, m, { sender, reply }) => {
  if (!process.env.NVIDIA_API_KEY) {
    return reply("❌ AI is not configured. Set NVIDIA_API_KEY in the server environment and restart the bot.");
  }
  try {
    const models = await getModels();
    pendingAiSetup.set(sender, { models, timestamp: Date.now() });
    const menu = models.slice(0, 30)
      .map((model, index) => `*${index + 1}.* ${model.name}`)
      .join("\n");
    await reply(`🤖 *AVAILABLE AI MODELS*\n\n${menu}\n\nReply with the number of your choice.`);
  } catch (error) {
    console.error("[AI MODEL DISCOVERY ERROR]", error.message);
    await reply(`❌ Could not load AI models: ${getApiError(error)}`);
  }
});

cmd({
  pattern: "aistop",
  alias: ["stopai", "exitai"],
  react: "🛑",
  desc: "Stop your active AI session",
  category: "ai",
  filename: __filename
}, async (conn, mek, m, { sender, reply }) => {
  if (aiSessions.delete(sender)) {
    await reply("🛑 *AI chat session stopped.*");
  } else {
    await reply("⚠️ *No active AI session found.*");
  }
  pendingAiSetup.delete(sender);
});

cmd({
  filter: (text, { sender }) => {
    const isPending = pendingAiSetup.has(sender);
    const hasActiveSession = aiSessions.has(sender);
    return (isPending || hasActiveSession) && !text.startsWith("-");
  }
}, async (conn, mek, m, { body, sender, reply, from }) => {
  const text = body.trim();
  const setup = pendingAiSetup.get(sender);
  if (setup) {
    if (setup.step !== 2) {
      const choice = Number.parseInt(text, 10);
      const model = setup.models[choice - 1];
      if (!model || choice > 30) {
        return reply(`❌ Reply with a model number from 1 to ${Math.min(setup.models.length, 30)}.`);
      }
      setup.selectedModel = model;
      setup.step = 2;
      return reply(
        `✅ *Model selected:* ${model.name}\n\nSend a system prompt (up to ${MAX_PROMPT_LENGTH} characters), or type *skip* for the default.`
      );
    }

    if (text.length > MAX_PROMPT_LENGTH) {
      return reply(`❌ The system prompt must be ${MAX_PROMPT_LENGTH} characters or fewer.`);
    }
    const systemPrompt = text.toLowerCase() === "skip"
      ? "You are a helpful, intelligent WhatsApp AI Assistant."
      : text;
    aiSessions.set(sender, {
      model: setup.selectedModel.id,
      modelName: setup.selectedModel.name,
      history: [{ role: "system", content: systemPrompt }],
      lastActive: Date.now(),
      lastRequestAt: 0,
      busy: false
    });
    pendingAiSetup.delete(sender);
    return reply(
      `🚀 *Nexo AI Session Activated!*\n\n🤖 *Model:* ${setup.selectedModel.name}\n📜 *System Prompt:* "${systemPrompt}"\n\nType a message to chat. Use *-aistop* to end the session; it expires after 20 minutes of inactivity.`
    );
  }

  const session = aiSessions.get(sender);
  if (!session) return;
  if (text.length > MAX_PROMPT_LENGTH) {
    return reply(`❌ Messages must be ${MAX_PROMPT_LENGTH} characters or fewer.`);
  }
  if (session.busy) return reply("⏳ Your previous AI request is still running.");
  if (Date.now() - session.lastRequestAt < 3000) {
    return reply("⏳ Please wait a few seconds before sending another AI message.");
  }

  session.busy = true;
  session.lastRequestAt = Date.now();
  session.lastActive = Date.now();
  try {
    await conn.sendPresenceUpdate("composing", from);
    const response = await requestCompletion(session, text);
    await reply(response);
  } catch (error) {
    console.error("[NVIDIA AI API ERROR]", error.message);
    await reply(`❌ *AI Error:* ${error.message}`);
  } finally {
    session.busy = false;
    await conn.sendPresenceUpdate("paused", from).catch(error =>
      console.error("[AI PRESENCE ERROR]", error.message)
    );
  }
});

setInterval(() => {
  const now = Date.now();
  for (const [sender, session] of aiSessions) {
    if (now - session.lastActive > SESSION_TIMEOUT_MS) {
      aiSessions.delete(sender);
      console.log(`[AI SESSION] Auto-stopped an inactive session.`);
    }
  }
  for (const [sender, setup] of pendingAiSetup) {
    if (now - setup.timestamp > 5 * 60 * 1000) pendingAiSetup.delete(sender);
  }
}, 60 * 1000).unref();
