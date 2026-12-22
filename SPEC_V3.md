# Drendor v3 Specification — Clean Tabbed IDE Studio, Multi-Turn AI Copilot, Live Build Animation & BYOK AI API

## 1. BYOK AI API Support (Per-Node + Platform Copilot)

### 1.1 `FlowNodeData` Additions for `ai` Block (`server/internal/store/models.go` & `web/src/api/types.ts`)
- `ai_provider`: `"platform" | "openai" | "openrouter" | "deepseek" | "gemini" | "custom"`
- `ai_api_url`: string (e.g. `https://api.openai.com/v1/chat/completions`, `https://api.deepseek.com/v1/chat/completions`, `https://openrouter.ai/api/v1/chat/completions`, `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`, or custom URL)
- `ai_api_key`: string (user's own API key for this AI block, or falls back to user's saved AI profile / server `.env`)
- `ai_model`: string (e.g. `gpt-4o-mini`, `deepseek-chat`, `gemini-2.5-flash`, `anthropic/claude-3.5-sonnet`, etc.)
- `ai_temperature`: float64 (`0.0 - 1.5`, default `0.7`)
- `ai_max_history`: int (`0 - 20`, default `8` turns — real multi-turn conversation memory stored in `state.AIHistory` per end-user!)

### 1.2 User-Level Saved AI Settings (`GET/PUT /api/v1/ai/config` & `POST /api/v1/ai/test-connection`)
- Stored on `User` (`AIConfig: { provider, api_url, api_key, model }`):
  - `GET /api/v1/ai/config` -> returns `{ provider, api_url, api_key_masked, has_api_key, model, active_engine_label, is_real_llm, admin_free }`
  - `PUT /api/v1/ai/config` -> saves user's own `provider`, `api_url`, `api_key`, `model` (if `api_key` is omitted on update, keeps existing stored key; if `clear_key: true`, clears it).
  - `POST /api/v1/ai/test-connection` -> `{ provider?, api_url?, api_key?, model? }` sends a real 10-token ping to the target OpenAI-compatible `/chat/completions` endpoint -> returns `{ ok: bool, latency_ms: int, model: string, reply?: string, error?: string }`.

## 2. Multi-Turn IDE Copilot Chat (`POST /api/v1/ai/chat`) & Text Copywriter (`POST /api/v1/ai/copywrite`)

### 2.1 `POST /api/v1/ai/chat`
- **Request**:
  ```json
  {
    "bot_id": "bot_showcase",
    "messages": [
      { "role": "user", "content": "Хочу бота для барбершопа с записью и отзывами в канал" }
    ],
    "current_flow": { "nodes": [], "edges": [] },
    "action": "chat" | "build",
    "tone": "friendly" | "sales" | "bold" | "formal",
    "payment_method": "admin_free" | "balance_stars" | "balance_rub" | "stars_invoice",
    "ai_override": { "api_url": "", "api_key": "", "model": "" }
  }
  ```
- **Action `"chat"` (ALWAYS FREE — Planning & Clarifying Questions!)**:
  - Uses Real LLM (from `ai_override` -> `user.AIConfig` -> `cfg.OpenAIAPIKey`) if configured; otherwise uses our smart multi-turn Russian Copilot Planner!
  - Returns:
    ```json
    {
      "ok": true,
      "model_used": "gpt-4o-mini (Live API)" | "Drendor Architect v3 (Встроенный — подключите свой API в ⚙)",
      "is_real_llm": true | false,
      "reply": "Отличная идея! Я составил план бота для барбершопа...",
      "plan_steps": [
        "1. Старт и витрина услуг с прайсом и кнопками",
        "2. Сбор записи (мастер, дата, телефон) в таблицу БД bookings",
        "3. Мгновенная заявка мастеру в ЛС",
        "4. Сбор отзывов клиентов с публикацией в @канал"
      ],
      "quick_replies": [
        "Собери бота прямо сейчас!",
        "Добавь предоплату 99 ⭐ через Stars",
        "Сделай тексты в дерзком стиле",
        "Добавь рулетку скидок 20%"
      ],
      "ready_to_build": true,
      "admin_free": true,
      "price_stars": 99,
      "price_rub": 199
    }
    ```
- **Action `"build"` (FREE `0 ⭐` for Admin `is_admin || tg_id == 6252527489`, PAID `99 ⭐ / 199 ₽` for regular users!)**:
  - Reads the FULL conversation (`messages[]`) + `tone` + `current_flow`!
  - If Real LLM is available, instructs the LLM to output strict JSON `{ summary, build_log[], flow: FlowGraph, triggers[] }` using all 14 block types, unique rich Russian test texts (no repetitive boilerplate!), colored `smoothstep` edges, and clean layered coordinates!
  - If running without external API key, runs an upgraded **Dynamic Varied Blueprint Synthesizer** that extracts the exact business/niche/items/prices/channel/tone from the FULL chat history (combining answers to clarifying questions!) and generates varied, rich, creative test copy + 7–11 connected blocks + `build_log[]` step descriptions for the frontend's live step-by-step animation!
  - Returns:
    ```json
    {
      "ok": true,
      "model_used": "...",
      "is_real_llm": false,
      "charged_stars": 0,
      "charged_rub": 0,
      "user": { ... },
      "reply": "✅ Бот собран! Добавлено 9 кубиков и 11 цветных связей...",
      "build_log": [
        "Создаём стартовую точку /start",
        "Пишем приветствие и главное меню с кнопками",
        "Добавляем приём заявки и запись в БД",
        "Подключаем уведомление админу и отзывы в канал"
      ],
      "flow": { "nodes": [...], "edges": [...] },
      "triggers": [...]
    }
    ```

### 2.2 `POST /api/v1/ai/copywrite` (Free 1-Click Test Copy Generator for Any Block!)
- Request: `{ node_type, label, bot_name?, context?, tone: "friendly"|"sales"|"bold"|"formal", current_text? }`
- Uses Real LLM if configured, else generates rich, non-repetitive varied Russian Telegram HTML test copy (`<b>`, lists, `<tg-emoji>`, `{first_name}`) using randomized creative templates matched to `node_type`, `label`, `context`, and `tone`!
- Response: `{ ok: true, text: "...", model_used: "..." }`

## 3. Clean Tabbed IDE Studio UX (Zero Visual Overload!)
1. **Clean Slim Top Header (`54px`)**:
   - Left: `← Панель` · `@botname`
   - Center segmented pill: **`Холст`** | **`По шагам`**
   - Right: **`Заготовки (18)`** dropdown + primary crimson **`Сохранить`** button.
2. **Slim Collapsible Left Block Rail (`54px` icon rail, opens clean categorized popover on click)** — maximizes canvas area!
3. **Quiet Floating Bottom Dock on Canvas**: Undo / Redo · Авто-раскладка · Zoom · Fit View · Health dot · Theme.
4. **Spacious Right IDE Panel (`440px` wide, clean 3-tab switcher)**:
   - Tab 1: **`🤖 ИИ-Чат`** (Cursor-style IDE Copilot Chat — model pill + `⚙ API` inline panel to enter OpenAI/DeepSeek/OpenRouter/Gemini/Custom URL & Key & Model + Test Connection; chat history with Plan cards & clickable quick-reply chips; Tone switcher; **`🚀 Собрать на холсте`** button showing `Бесплатно (Admin)` or `99 ⭐`).
   - Tab 2: **`⚙️ Кубик`** — organized into **3 clean internal sub-tabs** so nothing is cramped:
     - **`Текст`** -> **LARGE text editor (`min-height: 230px`, `14.5px` font)** + formatting buttons + **`✨ Тест-текст (ИИ)`** + **`⛶ На весь экран`** modal editor!
     - **`Настройки`** -> Buttons / Media / AI API (`Провайдер`, `Base URL`, `API Key`, `Модель`, `Температура`, `Память`, `🔌 Проверить API`) / DB / Channel / Payment / Delivery!
     - **`Эмодзи`** -> Dedicated clean Premium Emoji Pack loader & clickable grid!
     *(Clicking an Arrow switches to clean **`🎨 Стрелка`** view + slim floating top color bar!)*
   - Tab 3: **`📱 Тест`** -> Clean full-height interactive Telegram preview!
5. **Animated Live Canvas Build**:
   - When Copilot returns a built `FlowGraph`, the Studio animates construction live on `@xyflow/react`:
     - Reveals nodes one by one (`250ms` interval) with a crimson glow spring pop (`ai-node-entering` CSS class) + floating progress banner (`✨ ИИ строит: 4 / 9 — Добавляем «Оплата Stars»...`)!
     - Draws each connecting arrow smoothly (`stroke-dashoffset` SVG animation) right after its source and target nodes appear, smoothly calling `fitView({ duration: 350, padding: 0.22 })`!
     - Auto-saves to backend at the end!
