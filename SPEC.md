# Drendor (`drendor.com`) — Master Technical Specification

## 1. Overview & Ports
- **Brand**: `drendor` (`https://drendor.com`, wildcard Mini Apps `https://<slug>.drendor.com` and path fallback `/m/<slug>/`)
- **Local Stack Ports**:
  - Public Web + Reverse Proxy (Caddy / Go static+proxy): `http://127.0.0.1:8095`
  - Go Backend API + Multi-Bot Engine: `http://127.0.0.1:18095`
- **Pre-configured Credentials (via `.env` / environment defaults)**:
  - `ADMIN_TG_ID=6252527489`
  - `MAIN_BOT_TOKEN=<configured in .env>` (`@maintestksdcjsdbjbot`)
  - `SEED_CLIENT_BOT_TOKEN=<configured in .env>` (`@testclienthdbfvjhbdbot`)
  - `BASE_DOMAIN=drendor.com`
  - `PUBLIC_BASE_URL` (e.g. `https://drendor.com` when tunnel active, or `http://localhost:8095`)
  - `WEBHOOK_BASE_URL` (if `https://...`, bots auto-register `setWebhook`; if empty/http localhost, Go engine automatically uses lightweight goroutine Long-Polling after `deleteWebhook` so all Telegram bots work live in both local and cloud modes!)
  - `CF_API_TOKEN`, `CF_ZONE_ID`, `CF_TUNNEL_CNAME` (for automatic Cloudflare DNS CNAME creation on `<slug>.drendor.com`)

## 2. Directory Structure
```text
/Users/sn_legends/Documents/rent prj/
├── SPEC.md
├── .env
├── docker-compose.yml
├── Caddyfile
├── server/                      # Pure Go 1.23+ ultra-compact backend + bot engine
│   ├── Dockerfile
│   ├── go.mod
│   ├── cmd/drendor/main.go
│   └── internal/
│       ├── config/              # Env config
│       ├── store/               # SQLite WAL / JSON-backed relational store (pure Go, zero CGO!)
│       ├── tg/                  # Telegram Bot API client, UTF-16 custom_emoji entity builder, StickerSet parser, Stars invoices
│       ├── engine/              # Multi-bot hybrid Webhook + Goroutine Polling runner, Flow executor, AdMiddleware, Trial worker
│       ├── mainbot/             # @maintestksdcjsdbjbot logic (Web login number confirmation, Emoji extractor, Trial alerts, Admin menu)
│       ├── cloudflare/          # Cloudflare REST API client for auto-creating <slug>.drendor.com DNS records + wildcard Host router
│       ├── presets/             # Ready block-flow generators (Anon Questions w/ Reveal, Support Chat, AI Agent, Sub Funnel, Shop, Bio)
│       ├── miniapp/             # Mini App templates renderer + ZIP/HTML upload extractor + subdomain router
│       └── api/                 # HTTP REST API (/api/v1/*) + Host-based Mini App serving
└── web/                         # React 19 + TypeScript + Vite SPA (Soar Red / veemp aesthetic)
    ├── Dockerfile
    ├── package.json
    ├── public/fonts/InterVariable.woff2
    └── src/
        ├── styles/              # Soar Red CSS variables, sky-cloud crimson hero, spring motion, dark mode
        ├── api/                 # Typed REST client (/api/v1/*)
        ├── pages/
        │   ├── HomePage.tsx     # Crimson sky hero, floating 3D badges, preset showcase, interactive flow demo, pricing
        │   ├── LoginPage.tsx    # 2-col Soar Telegram Number Login (e.g. "51" + QR + Open @maintestksdcjsdbjbot + Instant Admin Login)
        │   ├── PanelPage.tsx    # User Dashboard: My Bots, Create from Preset, 7-day Trial timer, Billing/Stars, Revenue from Anon Reveals
        │   ├── StudioPage.tsx   # Scratch-like Block Flow Canvas (blocks + arrows from buttons) + Emoji Pack Picker + Live TG Chat Simulator
        │   ├── MiniAppsPage.tsx # Paid Mini App Hosting + Templates + Auto-Subdomain (*.drendor.com) & Custom Subdomain manager
        │   ├── PlansPage.tsx    # Free (7d -> Ads), Pro (299₽), MiniApp Pro (490₽), Max (790₽) with 1/3/6/12m switcher
        │   └── AdminPage.tsx    # Platform Owner Panel (for 6252527489): All bots, End-users DB, Ad Campaigns, Broadcasts, Simulate Trial End, Subdomains
        └── components/
```

## 3. REST API Contract (`/api/v1/*`)

### Public & Auth
- `GET /api/v1/health` -> `{ ok: true, main_bot: "maintestksdcjsdbjbot", base_domain: "drendor.com", active_bots: N, mode: "polling"|"webhook" }`
- `GET /api/v1/presets` -> `{ presets: Preset[] }` (id, name, badge, description, category, monetize_hint, default_flow)
- `POST /api/v1/auth/web-challenge` -> `{ challenge_id, code: "51", bot_username: "maintestksdcjsdbjbot", deep_link: "https://t.me/maintestksdcjsdbjbot?start=login_..." }`
- `GET /api/v1/auth/web-challenge/{id}` -> `{ status: "pending"|"confirmed", access_token?, user? }`
- `POST /api/v1/auth/web-challenge/{id}/quick-admin` -> Confirms challenge as admin `6252527489` (enabled on localhost / dev or with admin secret for testing)
- `GET /api/v1/auth/me` (Bearer token) -> `{ user: { id, tg_id, username, first_name, is_admin, plan, balance_rub, balance_stars, ai_credits } }`

### Bots & Flow Studio
- `GET /api/v1/bots` -> `{ bots: BotSummary[] }`
- `POST /api/v1/bots` -> body `{ token, preset_id, name?, settings? }` -> validates token via TG `getMe`, creates bot with `trial_ends_at = now + 7d`, seeds preset flow, starts bot runner immediately!
- `GET /api/v1/bots/{id}` -> `{ bot, flow: FlowGraph, stats, anon_messages_count, end_users_count }`
- `PUT /api/v1/bots/{id}/flow` -> body `{ flow: FlowGraph }` -> saves Scratch-block graph & hot-reloads live bot in <10ms!
- `POST /api/v1/bots/{id}/settings` -> updates AI system prompt, support chat ID, mandatory channel, ad toggle (if Pro), anon reveal price Stars.
- `POST /api/v1/bots/{id}/toggle` -> start/stop bot runner.
- `DELETE /api/v1/bots/{id}` -> stops runner & deletes bot.
- `POST /api/v1/bots/{id}/simulate` -> body `{ text, callback_data?, from_name? }` -> runs the exact flow engine in dry-run mode for the Studio's Live Telegram Preview!
- `GET /api/v1/bots/{id}/anon-messages` -> returns received anon messages for bot owner (sender revealed if `is_revealed` or owner has `max` plan / admin).
- `POST /api/v1/bots/{id}/anon-messages/{msgId}/reveal` -> unlocks sender using Stars/balance or Pro privilege.

### Premium Emoji Pack Parser
- `POST /api/v1/emoji/pack` -> body `{ link_or_name: "https://t.me/addemoji/..." }` -> calls TG `getStickerSet`, caches pack & returns `{ title, name, emojis: [{ custom_emoji_id, emoji, file_id, thumb_url: "/api/v1/emoji/file/<file_id>", is_animated, is_video }] }`
- `GET /api/v1/emoji/my` -> saved packs & custom emojis forwarded to `@maintestksdcjsdbjbot`
- `GET /api/v1/emoji/file/{file_id}` -> proxies & caches sticker/custom-emoji file from Telegram (`webp`/`webm`/`tgs`) with `Cache-Control: public, max-age=86400`.

### Mini Apps & `*.drendor.com` Subdomains
- `GET /api/v1/miniapps` -> list user's Mini Apps
- `GET /api/v1/miniapps/check-subdomain?slug=myshop` -> `{ available: boolean, reason?, is_custom: boolean, full_domain: "myshop.drendor.com", local_url: "/m/myshop/" }`
- `POST /api/v1/miniapps` -> body `{ bot_id, title, template_id: "bio"|"shop"|"wheel"|"booking"|"custom_html", custom_subdomain?, config: {...}, html_content? }` -> requires paid plan (`miniapp_pro` / `max` or admin/balance unlock), auto-creates `app-<short>.drendor.com` (or `<custom>.drendor.com`), provisions Cloudflare DNS CNAME if CF credentials present, returns `{ miniapp, public_url, preview_url }`.
- `POST /api/v1/miniapps/{id}/upload` -> multipart `.zip` or `.html` upload -> extracts safely to `data/miniapps/{slug}/` and serves at `https://{slug}.drendor.com/` and `/m/{slug}/`!

### Billing, Subscriptions & Monetization
- `POST /api/v1/billing/upgrade` -> body `{ plan: "pro"|"miniapp_pro"|"max", months: 1|3|6|12, bot_id?, method: "stars"|"cryptobot"|"sbp"|"balance" }` -> creates real Telegram Stars invoice link via Main Bot (`createInvoiceLink` XTR) OR upgrades from balance/test mode.
- `POST /api/v1/billing/topup-ai` -> buys AI reply credits (+1000 replies).

### Admin Center (Owner `6252527489`)
- `GET /api/v1/admin/overview` -> `{ total_users, total_bots, total_end_users, active_ads, revenue_rub, revenue_stars, bots: [...], campaigns: [...], subdomains: [...] }`
- `POST /api/v1/admin/ads` -> body `{ title, text_html, button_text, button_url, sponsor_channel?, placement: "footer"|"op"|"both", is_active: true }`
- `DELETE /api/v1/admin/ads/{id}`
- `POST /api/v1/admin/ads/{id}/broadcast` -> sends real Telegram broadcast to all `bot_end_users` across `free_ads` bots with rate-limiting and returns `{ sent, failed }`.
- `POST /api/v1/admin/bots/{id}/expire-trial` -> immediately expires the 7-day trial on `bot_id`, flips it to `free_ads`, and triggers the real Telegram notification from `@maintestksdcjsdbjbot` to the bot owner!
- `POST /api/v1/admin/cloudflare/sync` -> tests/syncs Cloudflare `drendor.com` DNS records (`@`, `*`, Mini App subdomains).

## 4. FlowGraph Schema (Shared between Go Engine & React Studio)
```json
{
  "nodes": [
    {
      "id": "n_start",
      "type": "start",
      "position": { "x": 80, "y": 140 },
      "data": {
        "label": "Старт бота",
        "trigger": "/start"
      }
    },
    {
      "id": "n_welcome",
      "type": "message",
      "position": { "x": 380, "y": 120 },
      "data": {
        "label": "Главное меню",
        "text": "<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Привет, {first_name}!</b>\nВыбери нужный раздел:",
        "photo_url": "",
        "effect_id": "",
        "buttons": [
          { "id": "b1", "text": "🕵️ Анонимный вопрос", "kind": "next" },
          { "id": "b2", "text": "💬 Поддержка", "kind": "next" },
          { "id": "b3", "text": "🤖 Спросить ИИ", "kind": "next" },
          { "id": "b4", "text": "📱 Открыть Mini App", "kind": "webapp", "url": "" }
        ]
      }
    }
  ],
  "edges": [
    { "id": "e1", "source": "n_start", "sourceHandle": "out", "target": "n_welcome" },
    { "id": "e2", "source": "n_welcome", "sourceHandle": "btn:b1", "target": "n_anon" }
  ]
}
```
Supported `node.type`:
- `start`: `sourceHandle: "out"`
- `message`: `text` (supports `<tg-emoji emoji-id="...">fallback</tg-emoji>` and `{{emoji:ID:fallback}}` and HTML), `photo_url`, `effect_id`, `buttons[]` (`kind`: `"next"` | `"url"` | `"webapp"` | `"pay_stars"`). Each `"next"` button exposes `sourceHandle: "btn:<btn.id>"`; also has `"out"` fallback handle.
- `input`: `prompt_text`, `variable` (e.g. `"support_msg"`), `forward_to_owner: boolean`, `as_ticket: boolean`, `sourceHandle: "out"` (fires once user sends a message!).
- `anon_hub`: full built-in Anonymous Questions module! Handles personal link `?start=u_<id>` or direct anon ask to owner, saves sender metadata (`tg_id`, `username`, `first_name`), sends card to recipient with `[↩️ Ответить]` and `[🕵️ Кто отправил? (49 ⭐)]`.
- `condition`: `check`: `"sub_channel"` (`channel_username: "@..."`) | `"is_pro"` | `"text_contains"` (`value`), exposes TWO handles: `sourceHandle: "yes"` and `sourceHandle: "no"`.
- `ai`: `system_prompt`, `knowledge_base`, `model_hint`, replies using built-in smart assistant / OpenAI-compatible endpoint + exposes `sourceHandle: "out"`.
