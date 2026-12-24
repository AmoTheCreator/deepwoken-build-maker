# Deepwoken Forge — AI & Custom Build Maker Monorepo

A full-stack **Deepwoken AI & Custom Build Maker** combining an authentic Deepwoken-themed Next.js (App Router) workspace, a pure deterministic **330-point Shrine of Order Math & Validation Engine**, a two-layer **Structured DB + Deepwoken Wiki RAG** knowledge system, and a ToS-safe **Discord Weekly Patch-Note & Meta-Updater Bot** (`discord.js`).

## Architecture

```text
deepwoken-build-maker/
├── packages/shared/       # Types, Zod schemas, deterministic solver, HMAC helpers, serialization, seed DB & Wiki
├── apps/web/              # Next.js 15 (App Router) + TypeScript + Tailwind CSS v4
│   ├── src/app/           # Pages: / (AI Builder), /builder (Custom Designer), /codex, /meta + API routes
│   ├── src/lib/deepwoken/ # Layer A: Structured Game DB & AI query tools
│   ├── src/lib/wiki/      # Layer B: Hybrid BM25+Vector Deepwoken Wiki RAG + MediaWiki fallback
│   └── src/lib/ai/        # Provider-agnostic AI Strategist + 5-retry auto-correction loop
├── bot/                   # Standalone discord.js v14 Patch-Note Bot + Dockerfile + systemd unit
├── scripts/               # sync-deepwoken-data.ts, index-wiki.ts, sync-wiki-patches.ts
└── tests/                 # Vitest suites: solver, AI retry loop, Discord bot buffer/parser/HMAC sync
```

## Quick Start (Zero Paid Keys Required)

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment (optional — runs in full Mock/Demo Mode out of the box):**
   ```bash
   cp .env.example .env.local
   ```
   Supported AI providers: `openai` (any OpenAI-compatible API), `gemini`, `ollama`, or `mock` (default fallback when `AI_API_KEY` is blank or `MOCK_AI=true`).
3. **Run the web app:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`:
   - `/` — **AI Build Generator** with prompt presets, collapsible **What To Do / What Not To Do** constraints, live streaming pipeline status, verified Build Sheet with clickable Wiki citations, and **Open in Custom Builder**.
   - `/builder` — **Static / Custom Build Designer** with dropdowns, interactive Pre/Post-Shrine & Shrine of Mastery stat grid, live **Simulate Shrine of Order**, Talent/Mantra browser, Validation Banner, and **Fill / Optimize Remaining with AI**.
   - `/codex` — **Wiki & Talent Codex** with searchable structured DB + live Deepwoken Wiki RAG.
   - `/meta` — **Meta & Patch Log** showing active `meta_standards` and approved weekly patch diffs.

## Testing the Weekly Discord Patch Pipeline Locally

With `npm run dev` running on port `3000`, test the full multi-message debounce buffer → emoji patch parser → HMAC-SHA256 signed `POST /api/admin/apply-patch` sync without needing a Discord bot token:

```bash
npm run bot:simulate-patch
# Or dry-run / meta-only:
npm run bot:simulate-patch -- --dry-run
npm run bot:simulate-patch -- --mode=meta_only
```

Refresh `/meta` to immediately see the newly synced Meta Version, DB stat requirement diffs, and updated Meta Standards.

## Discord Bot Setup (ToS-Safe Announcement Channel Following)

1. Create a bot in the **Discord Developer Portal** and enable the **Message Content Intent** under **Bot → Privileged Gateway Intents**.
2. Invite the bot to your **private** Discord server with Read Messages, Send Messages, and Embed Links permissions.
3. Create two channels in your private server:
   - `#patch-feed` (`PATCH_FEED_CHANNEL_ID`): Go to the official Deepwoken Discord server's `#update-log` announcement channel, click **Follow**, and route announcements into your private `#patch-feed`.
   - `#admin-review` (`ADMIN_REVIEW_CHANNEL_ID`): Private channel where admins receive approval embeds with **Approve & Sync All**, **Meta Notes Only**, and **Reject** buttons.
4. Set `DISCORD_BOT_TOKEN`, `PATCH_FEED_CHANNEL_ID`, `ADMIN_REVIEW_CHANNEL_ID`, `ADMIN_SYNC_SECRET`, and `WEB_API_URL` in `.env`, then run:
   ```bash
   npm run bot:dev
   ```

> **Important:** The bot intentionally accepts followed webhook messages (`webhookId != null`, `author.bot === true`) in `#patch-feed`, buffers consecutive split patch messages for `PATCH_DEBOUNCE_MS` (default `150000ms`), and never overwrites live stat data without human button approval.

## Data Sync, Wiki Indexing & 24/7 Bot Deployment

- **Pull fresh community game data:** `npm run sync:data`
- **Index Deepwoken Fandom Wiki pages locally:** `npm run sync:wiki`
- **Weekly Wiki Version History fallback:** `npm run sync:wiki-patches` (add `-- --apply` to sync)
- **Run all automated tests (Vitest):** `npm test`
- **Deploy `/bot` 24/7 via Docker:**
  ```bash
  docker build -f bot/Dockerfile -t deepwoken-patch-bot .
  docker run -d --env-file .env --restart unless-stopped deepwoken-patch-bot
  ```
- **Or via systemd:** Copy `bot/deepwoken-bot.service` to `/etc/systemd/system/` and run `sudo systemctl enable --now deepwoken-bot`.
