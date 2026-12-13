# Nexo MD WhatsApp bot

## Run locally

1. Install Node.js 20.19 or newer.
2. If `.env` does not already exist, copy `.env.example` to `.env`. Otherwise, add or update `OWNER_NUMBER`, `PANEL_USERNAME`, and `PANEL_PASSWORD` in the existing file without replacing its other settings. Use a long, unique panel password.
3. Run `npm ci`, then `npm start`.
4. Open `http://localhost:3000`, sign in, and link WhatsApp by scanning the QR code or using the pairing code.
5. Use `-menu` in WhatsApp to view enabled commands. The group `-add` command has been removed; other commands, including `-addrules` and `-blocklist add`, are separate and remain available.

## Deploy to Render

1. Push the project to a **private** GitHub repository. Do not upload `.env`, `auth_info_baileys`, `data/settings.json`, or `node_modules`; these are excluded by `.gitignore`.
2. In Render, create a Blueprint from that repository and use `render.yaml`.
3. Set the prompted `OWNER_NUMBER`, `PANEL_USERNAME`, and `PANEL_PASSWORD` values in Render. Use the phone number with country code and digits only, and use a unique, long panel password.
4. The Blueprint uses a paid Starter web service and a persistent disk at `/opt/render/project/src/data`. Keep this disk attached: it contains the linked WhatsApp session, panel settings, and group media.
5. Once deployed, open the Render service URL, sign in, and link WhatsApp. Never share the QR code, pairing code, or session files.

Render supplies `PORT`; `/health` is the service health check. `/helth` and `/healthz` are also available as aliases. An external uptime monitor can periodically request `https://<your-render-service>.onrender.com/helth`. The Blueprint uses Render's paid Starter plan, which does not spin down from inactivity. External pings may reduce idle spin-down on a free service, but cannot guarantee 24/7 availability; use a paid plan for that. The control panel requires configured credentials in production and uses the HTTPS proxy for secure session cookies.

## WhatsApp safety

This project uses Baileys, an unofficial WhatsApp Web client. WhatsApp can restrict accounts using unofficial clients, and no code can guarantee that an account will not be banned. Use a test account, follow WhatsApp's terms, send only expected and consented messages, and avoid bulk or repetitive messaging. Group moderation and mass-tag commands should only be enabled/used with the group's consent. For business-critical automation, use the official WhatsApp Business Platform.
