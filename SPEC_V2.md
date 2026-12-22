# Drendor v2 Specification — Studio Overhaul, 12 Blocks, Paid AI Bot Generator & Bot CRM

## 1. Updated Flow Schema (`FlowNode`, `FlowEdge`, `KeywordTrigger`)

### 1.1 `FlowEdge` (Customizable Arrow Colors, Styles & Labels)
```json
{
  "id": "e_1",
  "source": "n_welcome",
  "sourceHandle": "btn:b1",
  "target": "n_shop",
  "color": "#e11d48",
  "pathStyle": "smoothstep",
  "animated": false,
  "label": "Каталог",
  "strokeWidth": 2
}
```
- `color`: hex color string (e.g. `#e11d48`, `#10b981`, `#6366f1`, `#f59e0b`, `#0ea5e9`, `#a855f7`, `#ec4899`, `#64748b`, or custom hex).
- `pathStyle`: `"smoothstep"` (default — clean rounded 90° orthogonal routing that never loops awkwardly) | `"bezier"` | `"straight"`.
- `animated`: boolean (flowing dashed animation).
- `label`: optional text badge on arrow.

### 1.2 All 12 `FlowNodeType` Values & Output Handles
1. `start` — Start / Command (`trigger`: `"/start"`, handles: `"out"`)
2. `message` — Message + Media + Buttons (`text`, `photo_url`, `media_url`, `media_kind`: `"photo"|"video"|"document"`, `protect_content`: bool, `request_contact`: bool, `effect_id`, `buttons[]`; handles: `"btn:<id>"` for each `"next"` button + `"out"`)
3. `input` — Wait User Input / Form (`prompt_text`, `variable`, `input_kind`: `"text"|"contact"|"photo"`, `forward_to_owner`: bool, `as_ticket`: bool; handles: `"out"`)
4. `condition` — Smart Condition (`check`: `"sub_channel"|"has_tag"|"min_referrals"|"is_pro"|"text_contains"|"var_equals"`, `channel_username`, `tag_name`, `min_referrals`: int, `variable`, `value`; handles: `"yes"` [green `#10b981`], `"no"` [red `#ef4444`])
5. `delay` — Timer / Pause + Typing (`delay_seconds`: int [1..86400], `show_typing`: bool; handles: `"out"`)
6. `payment` — Native Payment / Checkout (`product_title`, `product_desc`, `stars_amount`: int, `rub_amount`: int; handles: `"paid"` [green `#10b981`], `"cancel"` [red `#ef4444`])
7. `delivery` — Auto-Delivery of Keys / Promocodes / Files (`delivery_mode`: `"stock_list"|"reusable"`, `stock_items`: string[] [1 unique code/account per buyer, popped on delivery!], `delivery_text`: string [template with `{item}`]; handles: `"out"` [green `#10b981`], `"empty"` [amber `#f59e0b` when stock == 0])
8. `tag_crm` — CRM Tag / Points / Referral (`add_tag`: string, `remove_tag`: string, `points_delta`: int, `send_referral_card`: bool; handles: `"out"`)
9. `random` — Randomizer / Prize Roulette / A-B Split (`chance_percent`: int [1..99]; handles: `"win"` [green `#10b981`], `"lose"` [slate `#64748b`])
10. `webhook` — Admin Lead Alert & External HTTP Webhook (`notify_owner`: bool, `note_template`: string, `webhook_url`: string, `webhook_method`: `"POST"|"GET"`; handles: `"out"`, `"err"`)
11. `ai` — AI Consultant (`system_prompt`, `knowledge_base`, `model_hint`; handles: `"out"`)
12. `anon_hub` — Anonymous Questions + 49 ⭐ Reveal (`intro_text`, `reveal_price_stars`; handles: `"out"`)

### 1.3 `KeywordTrigger` (stored on `Bot.Triggers`)
```json
{
  "id": "tr_1",
  "keyword": "прайс",
  "match_mode": "contains",
  "target_node_id": "n_shop",
  "reply_text": ""
}
```
Checked in `flow.go` before fallback when user sends normal text (if not waiting on an `input` node): jumps directly to `target_node_id` (or sends `reply_text`).

## 2. New v2 REST Endpoints (`/api/v1/*`)

### 2.1 Paid AI Bot Generator (`POST /api/v1/ai/generate-flow`)
- **Price**: `99 ⭐` (`price_stars = 99`) OR `199 ₽` (`price_rub = 199`) per AI bot generation!
- **Request**:
  ```json
  {
    "prompt": "Бот автопродаж цифровых ключей и подписок с проверкой канала, оплатой Stars, автовыдачей товара, рефералкой и поддержкой",
    "bot_id": "bot_showcase",
    "apply_to_bot": false,
    "payment_method": "balance_stars"
  }
  ```
  (`payment_method`: `"preview_quote"` | `"balance_stars"` | `"balance_rub"` | `"stars_invoice"`)
- **Behavior**:
  - If `payment_method == "preview_quote"`: returns `{ ok: true, price_stars: 99, price_rub: 199, user_balance_stars, user_balance_rub }`.
  - If `payment_method == "stars_invoice"`: creates a real 99 XTR invoice link via `MAIN_BOT_TOKEN` (`createInvoiceLink`) and returns `{ ok: true, requires_payment: true, invoice_url, price_stars: 99, price_rub: 199 }`.
  - If `payment_method == "balance_stars"` or `"balance_rub"`: deducts `99 ⭐` or `199 ₽` from the authenticated user's balance (even for admin, deducts from their 500 ⭐ / 5000 ₽ seeded wallet so the paid deduction & transaction history work visibly; if balance is 0, returns HTTP `402` with `invoice_url`!). Records revenue in platform stats!
  - Generates a complete, cleanly laid-out **7–11 block `FlowGraph`** tailored to `prompt` (using OpenAI API if `OPENAI_API_KEY` is set, plus a rich multi-domain Russian AI Architect engine that parses intent, products, channels, prices, FAQ, timers, conditions, delivery, roulette, tickets, and builds customized nodes + colored `smoothstep` edges + `triggers` + `summary`).
  - If `apply_to_bot == true` and `bot_id != ""`, updates the bot's `Flow` and `Triggers` and hot-reloads the live Telegram bot immediately!
  - Response:
    ```json
    {
      "ok": true,
      "charged_stars": 99,
      "charged_rub": 0,
      "user": { ...updatedUserProfile },
      "summary": "Собран сценарий из 9 блоков: Приветствие -> Проверка подписки -> Витрина -> Оплата Stars -> Автовыдача ключей + Рефералка + ИИ-поддержка",
      "suggested_name": "...",
      "flow": { "nodes": [...], "edges": [...] },
      "triggers": [...]
    }
    ```

### 2.2 Bot CRM (End-Users, Tags, Referrals, Direct Messaging)
- Referral tracking in `flow.go`: `/start ref_<inviter_tg_id>` sets `ReferredBy = inviter_tg_id` on new `BotEndUser`, increments inviter's `ReferralsCount` (+1) & `Points` (+10), and sends inviter a Telegram notification `"🎉 По вашей ссылке пришёл новый друг!"`!
- `GET /api/v1/bots/{id}/users` -> `{ users: BotEndUser[] }` (`tg_id`, `username`, `first_name`, `tags: string[]`, `points: int`, `referrals_count: int`, `variables: map[string]string`, `is_banned: bool`, `messages_count: int`, `last_seen_at`) — also seed 3 realistic demo end-users on `bot_showcase` so CRM table looks rich immediately!
- `POST /api/v1/bots/{id}/users/{tgId}/tag` -> `{ add_tag?: string, remove_tag?: string, is_banned?: bool, points_delta?: int }` -> returns `{ ok: true, user }`.
- `POST /api/v1/bots/{id}/users/{tgId}/message` -> `{ text: string }` -> sends real message via the bot's token to `tgId` (or records in dry-run if demo user) and returns `{ ok: true, delivered: bool }`.

### 2.3 Owner Broadcasts & Keyword Triggers
- `POST /api/v1/bots/{id}/broadcast` -> `{ text: string, photo_url?: string, button_text?: string, button_url?: string, filter_tag?: string }` -> sends message from that bot to matching non-banned `BotEndUser`s -> returns `{ ok: true, sent: N, total_matched: M }`.
- `GET /api/v1/bots/{id}/triggers` -> `{ triggers: KeywordTrigger[] }`
- `PUT /api/v1/bots/{id}/triggers` -> `{ triggers: KeywordTrigger[] }` -> saves & hot-reloads bot.


---

## 3. Bot Custom Database (`db_action`) & Channel Posting / Moderation (`channel_post`)

### 3.1 Two Additional `FlowNodeType` Blocks (Total: 14 Blocks!)
13. `db_action` — **🗄 База данных бота (Запись / Чтение таблиц)**
    - `FlowNodeData` fields:
      - `db_table`: string (e.g. `"orders"`, `"reviews"`, `"submissions"`, `"leads"`)
      - `db_op`: `"insert"` | `"find_latest"` | `"count"`
      - `db_field_key`: string (e.g. `"text"` or `"status"`)
      - `db_field_value`: string (supports `{user_answer}`, `{first_name}`, `{username}`, `{phone}`, etc.)
      - `only_my_rows`: bool (when reading, show only current user's records or all records)
      - `result_var`: string (default `"db_result"`, interpolated in subsequent `message` nodes as `{db_result}`!)
    - Output handles: `"out"` (green `#10b981`), `"empty"` (slate `#64748b`).

14. `channel_post` — **📢 Пост в канал / Предложка от юзера**
    - `FlowNodeData` fields:
      - `channel_target`: string (e.g. `"@mychannel"` or `"-100..."`, falls back to `bot.Settings.TargetChannel` or `bot.Settings.MandatoryChannel`)
      - `post_mode`: `"moderation"` (Предложка через «Одобрить / Анонимно / Отклонить») | `"direct"` (Сразу постить в канал)
      - `post_template`: string (default `"📢 <b>Новое сообщение от подписчика:</b>\n\n{user_answer}\n\n👤 Автор: {first_name} (@{username})"`)
      - `anon_template`: string (default `"📢 <b>Анонимный пост от подписчика:</b>\n\n{user_answer}"`)
      - `channel_button_text`: string (e.g. `"✍️ Предложить новость"`)
    - Output handles: `"out"` (green `#10b981`), `"err"` (red `#ef4444`).

### 3.2 Bot Custom Database REST API (`/api/v1/bots/{id}/db*`)
- `GET /api/v1/bots/{id}/db` ->
  ```json
  {
    "tables": [
      {
        "name": "submissions",
        "row_count": 2,
        "columns": ["author", "text", "status", "channel"],
        "rows": [
          {
            "id": "row_1",
            "table": "submissions",
            "user_tg_id": 7710021,
            "user_name": "Максим (@max_tg)",
            "data": { "author": "@max_tg", "text": "Нашёл крутой лайфхак по ботам!", "status": "pending", "channel": "@drendor_news" },
            "created_at": "..."
          }
        ]
      }
    ]
  }
  ```
- `POST /api/v1/bots/{id}/db/{table}/rows` -> `{ data: { ... } }` -> creates table if needed & inserts row -> `{ ok: true, row }`.
- `PUT /api/v1/bots/{id}/db/{table}/rows/{rowId}` -> `{ data: { ... } }` -> updates row -> `{ ok: true, row }`.
- `DELETE /api/v1/bots/{id}/db/{table}/rows/{rowId}` -> deletes row -> `{ ok: true }`.

### 3.3 Channel Posting & Moderation Queue REST API (`/api/v1/bots/{id}/channel-posts*`)
- `GET /api/v1/bots/{id}/channel-posts` ->
  ```json
  {
    "target_channel": "@drendor_news",
    "posts": [
      {
        "id": "cp_1",
        "bot_id": "bot_showcase",
        "channel": "@drendor_news",
        "author_tg_id": 7710021,
        "author_name": "Максим",
        "author_username": "max_tg",
        "text": "Привет канал! Оцените мой сетап 🔥",
        "photo_url": "",
        "status": "pending",
        "is_anonymous": false,
        "button_text": "✍️ Предложить пост",
        "created_at": "..."
      }
    ]
  }
  ```
- `POST /api/v1/bots/{id}/channel-posts` -> `{ channel: "@...", text: "...", photo_url?: "...", button_text?: "...", button_url?: "..." }` -> immediately publishes post via the bot to `channel` (using `sendMessage`/`sendPhoto` with `<tg-emoji>` support; if Telegram returns chat/admin error, saves in history with clear Russian message explaining to add `@<bot_username>` as channel administrator!) -> `{ ok: true, post, published_live: bool, telegram_note?: string }`.
- `POST /api/v1/bots/{id}/channel-posts/{postId}/moderate` -> `{ action: "approve" | "approve_anon" | "reject", channel?: "@..." }` -> approves (publishes to channel with or without author signature + notifies `author_tg_id`!) or rejects (`status: "rejected"` + notifies author) -> `{ ok: true, post, published_live: bool, telegram_note?: string }`.
- Also support inline moderation callbacks right inside Telegram for the bot owner: `chan_pub:<postId>`, `chan_anon:<postId>`, `chan_rej:<postId>`!
- Add **Preset #7 (`channel_suggest` — «📢 Предложка канала + БД»)** in `GET /api/v1/presets` and support channel/DB prompts in `aigen`!
