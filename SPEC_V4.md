# Drendor v4 Specification — Kubai Icon System, Right Categorized Modules Panel & CryptoBot / xRocket / Stars / SBP Payments

## 1. Unified Kubai Layered Tactile Icons (`/web/public/icons/*.svg`)
31 self-contained Kubai Layered SVGs already exported into `/Users/sn_legends/Documents/rent prj/web/public/icons/`:
- Modules (14): `mod-start.svg`, `mod-message.svg`, `mod-input.svg`, `mod-condition.svg`, `mod-delay.svg`, `mod-payment.svg`, `mod-delivery.svg`, `mod-db_action.svg`, `mod-tag_crm.svg`, `mod-random.svg`, `mod-channel_post.svg`, `mod-webhook.svg`, `mod-ai.svg`, `mod-anon_hub.svg`
- Studio & Panel UI (13): `ui-modules.svg`, `ui-copilot.svg`, `ui-inspector.svg`, `ui-test.svg`, `ui-users.svg`, `ui-emoji.svg`, `ui-triggers.svg`, `ui-broadcast.svg`, `ui-channel.svg`, `ui-database.svg`, `ui-crown.svg`, `ui-shield.svg`, `ui-miniapp.svg`
- Payment Gateways (4): `pay-stars.svg`, `pay-cryptobot.svg`, `pay-xrocket.svg`, `pay-sbp.svg`

## 2. Real Payment Gateways (`server/internal/payments/`)

### 2.1 Supported Providers
1. **CryptoBot (`@CryptoBot` / `@CryptoTestnetBot`)**:
   - Base URL: `https://pay.crypt.bot/api` (or `https://testnet-pay.crypt.bot/api` when `testnet == true`)
   - Header: `Crypto-Pay-API-Token: <token>`
   - `GetMe`: `GET /getMe`
   - `CreateInvoice`: `POST /createInvoice` (`currency_type: "crypto"`, `asset`: `"USDT"|"TON"|"BTC"|"ETH"|"TRX"|"SOL"`, `amount`: string, `description`, `payload`, `expires_in: 3600`) -> returns `{ invoice_id, pay_url (bot_invoice_url || mini_app_invoice_url || web_app_invoice_url) }`
   - `CheckInvoice`: `GET /getInvoices?invoice_ids=<id>` -> `status == "paid"`
2. **xRocket (`@xrocket`)**:
   - Base URL: `https://pay.xrocket.tg`
   - Header: `Rocket-Pay-Key: <api_key>`
   - `GetAppInfo`: `GET /app/info`
   - `CreateInvoice`: `POST /tg-invoices` (`amount`: float64, `currency`: `"USDT"|"TON"|"NOT"|"BTC"|"TRX"`, `description`, `payload`, `numPayments: 1`, `expiredIn: 3600`) -> returns `{ invoice_id, pay_url (data.link) }`
   - `CheckInvoice`: `GET /tg-invoices/<id>` -> `data.status == "paid"`
3. **Telegram Stars (`XTR`)**: native `sendInvoice` & `createInvoiceLink`.
4. **СБП / Platega / Custom Checkout URL**: redirects to configured `sbp_url` / Platega checkout link with order reference.

### 2.2 Storage & Node Schema Additions
- `BotPaymentConfig` on `store.BotSettings` (`json:"payments"`):
  ```json
  {
    "cryptobot_token": "",
    "cryptobot_testnet": false,
    "xrocket_api_key": "",
    "sbp_pay_url": "",
    "default_crypto_asset": "USDT"
  }
  ```
- Platform-level `PlatformPaymentConfig` in `store.DB` (editable by Admin `6252527489`, initialized from `.env` `CRYPTOBOT_API_TOKEN`, `XROCKET_API_KEY`, `SBP_PAY_URL`).
- `FlowNodeData` additions for `payment` block:
  - `pay_providers`: `[]string` (e.g. `["stars", "cryptobot", "xrocket", "sbp"]`, default `["stars", "cryptobot", "xrocket"]`)
  - `crypto_asset`: `"USDT"|"TON"|"BTC"|"NOT"|"TRX"` (default `"USDT"`)
  - `crypto_amount`: string (e.g. `"2.5"`)
  - `cryptobot_token`: string (optional node-level override; falls back to `bot.Settings.Payments.CryptoBotToken` -> platform config)
  - `xrocket_api_key`: string (optional node-level override; falls back to `bot.Settings.Payments.XRocketAPIKey` -> platform config)
  - `sbp_pay_url`: string (optional node-level override)

### 2.3 New Payment REST Endpoints (`/api/v1/*`)
- `POST /api/v1/payments/test-provider` -> `{ provider: "cryptobot"|"xrocket", token: string, testnet?: bool }` -> live ping to CryptoBot `getMe` or xRocket `app/info` -> `{ ok, app_name, latency_ms, error? }`.
- `GET /api/v1/billing/order/{orderId}/check` -> checks live CryptoBot / xRocket invoice status for `orderId` and auto-fulfills plan upgrade if `"paid"` -> `{ ok, status: "pending"|"paid"|"expired", order, user? }`.
- `GET /api/v1/admin/payment-gateways` & `PUT /api/v1/admin/payment-gateways` -> Admin (`6252527489`) views masked status & saves platform-level `cryptobot_token`, `cryptobot_testnet`, `xrocket_api_key`, `sbp_pay_url`.
- `POST /api/v1/billing/upgrade` -> accepts `method: "stars" | "cryptobot" | "xrocket" | "sbp" | "balance"`:
  - `"cryptobot"` -> calls CryptoBot `CreateInvoice` if platform token set (returns real `payment_url`, `order_id`, `provider: "cryptobot"`, `amount_usdt`), or returns clean `setup_required` fallback link with helpful Russian hint!
  - `"xrocket"` -> calls xRocket `CreateInvoice` if platform key set (returns real `payment_url`, `order_id`, `provider: "xrocket"`, `amount_usdt`), or returns clean hint!
  - `"sbp"` -> creates SBP order with `payment_url` & `order_id`.

### 2.4 Live Telegram Bot Execution for `payment` Block (`flow.go` + `engine.go`)
- When a user reaches a `payment` node, sends a payment card with buttons for every provider in `pay_providers`:
  - `stars` -> callback `pay_node_stars:<node_id>` (sends native `XTR` Telegram Stars invoice)
  - `cryptobot` -> callback `pay_node_cb:<node_id>` (calls real CryptoBot `CreateInvoice` -> sends URL button `[💎 Оплатить в CryptoBot]` + `[🔄 Проверить оплату]` `chk_pay_cb:<node_id>:<invoice_id>` -> checks `GetInvoices` -> on `"paid"` traverses `"paid"` edge!)
  - `xrocket` -> callback `pay_node_xr:<node_id>` (calls real xRocket `CreateInvoice` -> sends URL button `[🚀 Оплатить в xRocket]` + `[🔄 Проверить оплату]` `chk_pay_xr:<node_id>:<invoice_id>` -> checks `/tg-invoices/{id}` -> on `"paid"` traverses `"paid"` edge!)
  - `sbp` -> URL button (`sbp_pay_url`) or callback notice
  - Plus `[❌ Отмена]` (`flow_pay_cancel:<node_id>`) -> traverses `"cancel"` edge!
- In `IsDryRun` Simulator: shows all configured gateway buttons (`Telegram Stars`, `CryptoBot`, `xRocket`, `СБП`) + `[✅ Симулировать успешную оплату]` -> traverses `"paid"`.

## 3. Studio UX Layout v4 (Right Categorized Modules Panel + Zero Left Clutter)
- **Remove the left sidebar/rail completely** so the flow canvas spans cleanly from the left edge!
- **Right IDE Panel (`440px` wide) has 4 clean tabs with Kubai SVG icons**:
  1. **`Модули`** (`ui-modules.svg`) — Searchable, ordered module library with 5 clean groups:
     - `Команды и Логика`: `start`, `condition`, `delay`, `random`
     - `Сообщения и Диалог`: `message`, `input`, `anon_hub`
     - `Оплата и Автошоп`: `payment`, `delivery`
     - `База данных и CRM`: `db_action`, `tag_crm`
     - `Каналы, Вебхуки и ИИ`: `channel_post`, `webhook`, `ai`
     - Supports BOTH **1-click add** AND **HTML5 drag-and-drop directly onto ReactFlow canvas**!
  2. **`ИИ-Чат`** (`ui-copilot.svg`)
  3. **`Кубик`** (`ui-inspector.svg` — auto-switches to `Стрелка` when an edge is selected)
  4. **`Тест`** (`ui-test.svg`)
