const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const { cmd } = require("../command");
const { settings } = require("../settings");

function encryptionKey() {
  const keyPath = path.join(__dirname, "..", "data", ".custom-ai-key");
  let secret = process.env.CUSTOM_AI_ENCRYPTION_KEY;
  if (!secret) {
    fs.mkdirSync(path.dirname(keyPath), { recursive: true });
    if (!fs.existsSync(keyPath)) {
      fs.writeFileSync(keyPath, crypto.randomBytes(32).toString("base64"), { mode: 0o600, flag: "wx" });
    }
    secret = fs.readFileSync(keyPath, "utf8").trim();
  }
  if (secret.length < 32) throw new Error("Custom AI encryption key must be at least 32 characters.");
  return crypto.createHash("sha256").update(secret).digest();
}

function encryptApiKey(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return {
    iv: iv.toString("hex"),
    tag: cipher.getAuthTag().toString("hex"),
    data: encrypted.toString("hex")
  };
}

function decryptApiKey(record) {
  if (!record?.iv || !record?.tag || !record?.data) return "";
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(record.iv, "hex")
  );
  decipher.setAuthTag(Buffer.from(record.tag, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(record.data, "hex")),
    decipher.final()
  ]).toString("utf8");
}

cmd({
  pattern: "custemai",
  alias: ["customai"],
  react: "🧠",
  desc: "Ask your configured custom AI API",
  category: "ai",
  filename: __filename
}, async (conn, mek, m, { q, reply }) => {
  const customAi = settings.customAi;
  if (!q.trim()) {
    return reply("Usage: -custemai <question>. Configure the HTTPS endpoint, model, key, and system prompt in the control panel.");
  }
  if (!customAi?.endpoint || !customAi?.model || !customAi?.key) {
    return reply("❌ Custom AI isn't configured yet. Add its endpoint, model, and API key in the control panel.");
  }
  try {
    const apiKey = decryptApiKey(customAi.key);
    const { data } = await axios.post(customAi.endpoint, {
      model: customAi.model,
      messages: [
        { role: "system", content: customAi.systemPrompt || "You are a helpful assistant." },
        { role: "user", content: q.trim().slice(0, 3000) }
      ],
      max_tokens: 1500,
      temperature: 0.7
    }, {
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      timeout: 90000,
      maxContentLength: 2 * 1024 * 1024
    });
    const answer = data.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) throw new Error("The API returned no answer.");
    await reply(`🧠 *${customAi.model}*\n\n${answer.trim()}`);
  } catch (error) {
    console.error("[CUSTOM AI ERROR]", error.message);
    await reply(`❌ Custom AI request failed: ${error.response?.status === 401 ? "The API key was rejected." : error.code === "ECONNABORTED" ? "The request timed out." : error.response?.status >= 500 ? "The provider is temporarily unavailable." : error.message}`);
  }
});

module.exports = { encryptApiKey, decryptApiKey };