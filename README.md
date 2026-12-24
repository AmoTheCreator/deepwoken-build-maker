# Deepwoken Builder — Manual Sheet, 30-Day Meta-AI & Patch Bot Monorepo

A **builder-first** full-stack Deepwoken build maker designed to match the compact, authentic **`deepwoken.co/builder`** workspace, powered by a pure deterministic **330-point Shrine of Order solver**, a **30-Day YouTube + Discord + Reddit Meta-Build Pipeline** (Talent Pick-Rate Mining, Few-Shot Meta-RAG, and Unsloth 4-bit QLoRA fine-tuning), and a ToS-safe **Discord Bot** (`/bot`) for weekly patch notes and community build ingestion.

## Architecture

```text
deepwoken-build-maker/
├── config/meta-sources.json      # Editable 30-day YouTube priority creators, search queries & anti-clickbait rules
├── data/meta/                    # seed_verified_builds.json, verified_builds.json, meta_intelligence.json
├── data/training/                # Exported solver-verified deepwoken_meta_train.jsonl & val.jsonl
├── packages/shared/              # Types, Zod schemas, solver.ts, deepwoken.co normalizer, link extractors, HMAC
├── apps/web/                     # Next.js 15 (App Router) + TypeScript + Tailwind CSS v4
│   ├── /                         # Home: Authentic deepwoken.co/builder-style manual build maker
│   ├── /ai                       # Secondary: AI Build Generator (30-Day Meta-RAG + Do/Don't filters + Open in Builder)
│   └── /meta                     # Meta Library, 30d YouTube Scraper, Bulk Discord Dump Importer, Miner & QLoRA Console
├── bot/                          # discord.js v14 bot: #patch-feed approval + #community-builds-feed + #build-inbox + /ingest
├── scripts/                      # scrape-youtube-builds.ts, scrape-reddit-builds.ts, export-training-data.ts, train-lora.py
└── tests/                        # Vitest suites: solver, AI retry loop, Discord patch bot, 30-day meta pipeline
```

## Quick Start

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`:
- **`/` (Builder):** Immediate manual build creation—2-column Character selectors (Race, Origin, Oath, Murmur, Bell, Outfit, Weapon, Enchant), Boons/Flaws (max 2/2), Traits (max 12), grouped Base/Weapon/Attunement attributes with inline `- [num] +` controls, Pre/Post-Shrine toggles, Shrine of Order & Shrine of Mastery (`-3`), tabbed `Talents | Mantras | Weapons & Stats | Summary` workspace, and **Import `deepwoken.co` Link** modal in the `48px` top bar.
- **`/ai` (AI Generator):** Natural-language build generation backed by top-4 30-day verified reference blueprints (**Learned From Recent Meta Builds**), mined S-tier talent pick-rates, Do/Don't filters, deterministic 5-retry Shrine solver, and **Open in Builder**.
- **`/meta` (Meta & Training Console):** Browse active 30-day verified builds, trigger a fresh 30-day YouTube scrape, bulk-paste Discord dumps / DiscordChatExporter JSON, inspect auto-mined PvP/PvE talent pick-rates & Pre-Shrine stat cores, export QLoRA JSONL, and review weekly Discord patch history.

## 30-Day Meta-Build Pipeline & QLoRA Fine-Tuning

```bash
# Harvest recent 30-day YouTube builds (uses YOUTUBE_API_KEY or zero-key InnerTube fallback)
npm run scrape:youtube

# Optional: harvest past-month r/deepwoken build posts
npm run scrape:reddit

# Export solver-verified QLoRA chat-completion JSONL dataset
npm run export:training

# Train 4-bit QLoRA adapter (8–12 GB VRAM) & export GGUF + Ollama Modelfile
python3 scripts/train-lora.py --model unsloth/Qwen2.5-7B-Instruct-bnb-4bit --epochs 3
ollama create deepwoken-meta-builder -f data/training/output/Modelfile
```

Then set in `.env.local`:
```env
AI_PROVIDER=ollama
AI_BASE_URL=http://localhost:11434/v1
AI_MODEL=deepwoken-meta-builder
MOCK_AI=false
```

## ToS-Safe Discord Bot (`/bot`)

The bot runs in your private server (never self-botting) with three ToS-safe workflows:
1. **Weekly Patch-Note Updater (`PATCH_FEED_CHANNEL_ID` → `ADMIN_REVIEW_CHANNEL_ID`):** Follows official Deepwoken `#update-log` announcements, debounces split webhook messages, parses emoji-coded diffs, and posts interactive **Approve & Sync All / Meta Notes Only / Reject** embeds syncing via HMAC-SHA256 `POST /api/admin/apply-patch`. Test locally with `npm run bot:simulate-patch`.
2. **Community Build Feed (`BUILD_FEED_CHANNEL_IDS`):** Follows public Deepwoken build server Announcement channels, extracts `deepwoken.co/builder?id=...` links, validates Power 20 builds via `solver.ts`, and syncs via HMAC-SHA256 `POST /api/meta/ingest-builds`.
3. **Private `#build-inbox` & `/ingest` Slash Command (`BUILD_INBOX_CHANNEL_ID`):** Paste raw chat dumps or upload `.txt`/DiscordChatExporter `.json` files to bulk-extract, deduplicate, validate, and ingest builds with a live embed summary.

## Automated Tests

```bash
npm test
```
