# Drendor (`drendor.com`)

No-code конструктор Telegram-ботов, облачный Go-хостинг и студия Telegram Mini Apps (`*.drendor.com`) с ИИ-архитектором, поддержкой Premium-эмодзи (Telegram Bot API 9.4) и прямым приёмом платежей с 0% комиссии.

- **Продакшн**: [https://drendor.com](https://drendor.com)
- **Демо Mini App**: [https://demo.drendor.com](https://demo.drendor.com)
- **Техническая документация и API**: [docs/ARCHITECTURE_AND_API.md](docs/ARCHITECTURE_AND_API.md)

---

## Возможности платформы

### 1. Визуальный конструктор ботов (`/studio/:botId`)
- **14 типов модулей**: `Старт`, `Сообщение`, `Кнопки`, `Ожидание ввода`, `Условие`, `Проверка подписки`, `Оплата`, `Автовыдача`, `ИИ-агент`, `Анонимные вопросы + деанон`, `БД бота`, `Предложка в канал`, `Webhook / заявка`, `Случайный выбор / рулетка`.
- **Умная маршрутизация стрелок**: ортогональный A*-роутер с обходом препятствий (`edgeRouter.ts`) — стрелки не пересекают карточки, раскладываются по полосам и поддерживают горизонтальную и вертикальную (мобильную) авто-раскладку.
- **Premium-эмодзи и цветные кнопки (Bot API 9.4)**: загрузка полных паков (`t.me/addemoji/...`, без лимита на количество иконок), вкладки паков + стандартные эмодзи в пикере кнопок, стили кнопок (`primary`, `success`, `danger`), эффекты сообщений и живой симулятор Telegram.
- **ИИ-архитектор (IDE Copilot)**: многошаговый чат с планом сборки, уточняющими вопросами, анимированным построением графа и BYOK-поддержкой (`OpenRouter`, `OpenAI`, `Anthropic`, `Gemini`).

### 2. Конструктор и хостинг Telegram Mini Apps (`/miniapps`)
- **Блочный конструктор + 10 готовых форматов** (`shop`, `vpn`, `food`, `booking`, `course` и др.) + **ИИ-вёрстка** и загрузка собственного `.html`/`.zip`.
- **Система стилей**: 6 пресетов в 1 клик (`OLED Crimson`, `Apple Light`, `Paper`, `Cyber Violet`, `Emerald`, `Gold Luxe`), выбор цвета, скругления (`sharp`/`soft`/`pill`), шрифта (`Sans`/`Display`/`Mono`), материала карточек (`glass`/`bento`/`paper`), фоновых эффектов (`aurora`/`snow`/`grain`/`clean`) и собственный CSS.
- **Мобильная эргономика**: на экранах `< 960px` полноэкранное переключение `Редактор` | `Превью` | `Код`.
- **Авто-поддомены и привязка к боту**: автоматические `app-xxxx.drendor.com` и кастомные `<slug>.drendor.com`, привязка в 1 клик внутри панели бота (`/panel`).
- **Защита доступа (`Telegram initData`)**: криптографическая проверка подписи HMAC-SHA256 на `POST /api/v1/miniapps/{slug}/verify-init` с защитой от replay-атак (`24h`), rate-limit (`60 req/min`), проверкой бана в CRM и строгими security-заголовками (`CSP frame-ancestors`, `nosniff`, `Permissions-Policy`).

### 3. Монетизация, хостинг и CRM (`/panel`, `/admin`)
- **Платежи с 0% комиссии**: Telegram Stars, CryptoBot, xRocket и СБП/карты РФ.
- **Механика тарифов**: 7 дней Pro бесплатно → автоматический переход в `free_ads` с уведомлением владельцу; тарифы `Pro`, `MiniApp Pro`, `Max`.
- **CRM и рассылки**: база пользователей по каждому боту, баны, личные сообщения, фоновые рассылки, таблицы БД бота и модерация предложки в канал.

---

## Архитектура

```mermaid
flowchart LR
  User["Telegram / Browser"] --> CF["Cloudflare Edge Worker (drendor-edge)"]
  CF -->|Static SPA| Assets["Vite Assets (React 19)"]
  CF -->|API & *.drendor.com| Tunnel["cloudflared (HTTP/2)"]
  Tunnel --> Caddy["Caddy 2 (immutable static cache)"]
  Caddy --> Go["Go Server + Multi-Bot Engine (:18095)"]
  Go --> TG["Telegram Bot API (HTTP/2 pool)"]
  Go --> DB["JSON Store (250ms async flush + O(1) indexes)"]
```

### Стек технологий
| Слой | Технологии |
|---|---|
| **Backend** (`server/`) | Go 1.24 (`CGO_ENABLED=0`), `net/http`, 64-воркерный пул апдейтов, общий HTTP/2 транспорт (`MaxIdleConnsPerHost: 128`), кэш клиентов, debounced async flush БД (`250ms`), индекс пользователей по ботам |
| **Frontend** (`web/`) | React 19, TypeScript, Vite 6 (`React.lazy` code-splitting + vendor chunking), `@xyflow/react`, `lucide-react` |
| **Edge & Proxy** (`edge/`, `Caddyfile`) | Cloudflare Workers + KV + Workers VPC Tunnel (`cloudflared --protocol http2`), Caddy 2 |

---

## Быстрый старт

### 1. Настройка переменных окружения
Скопируйте `.env.example` в `.env` и заполните ключи:

```bash
cp .env.example .env
```

Основные переменные `.env`:

| Переменная | Назначение |
|---|---|
| `PORT` | Порт Go-сервера (по умолчанию `18095`) |
| `DATA_DIR` | Директория хранения `drendor_db.json`, Mini Apps и кэша эмодзи |
| `BASE_DOMAIN` | Базовый домен платформы (например `drendor.com`) |
| `ADMIN_TG_ID` | Telegram ID главного администратора |
| `MAIN_BOT_TOKEN` | Токен основного бота платформы от `@BotFather` |
| `SEED_CLIENT_BOT_TOKEN` | (Опционально) токен демо-бота |
| `OPENROUTER_API_KEY` | (Опционально) ключ OpenRouter для платформенного ИИ |
| `CF_API_TOKEN`, `CF_ZONE_ID`, `CF_TUNNEL_TOKEN` | (Опционально) ключи Cloudflare для поддоменов и туннеля |

### 2. Запуск в Docker (рекомендуется)

```bash
# Сборка и запуск backend + Caddy + Cloudflare Tunnel
DOCKER_BUILDKIT=0 docker compose build drendor-server drendor-caddy
docker compose --profile tunnel up -d drendor-server drendor-caddy drendor-tunnel

# Проверка состояния
curl -i http://127.0.0.1:18095/api/v1/health
```

### 3. Локальная разработка (без Docker)

```bash
# 1. Go backend
cd server
go test ./...
go run ./cmd/drendor

# 2. React frontend (в отдельном терминале)
cd web
npm install
npm run dev
```

### 4. Деплой на Cloudflare Edge

```bash
cd web && npm run build
cd ../edge && npx -y wrangler deploy
```

> **Безопасность**: перед публикацией собственного форка задайте `EDGE_SECRET` через `npx wrangler secret put EDGE_SECRET` и никогда не коммитьте `.env` или `drendor_db.json`.

---

## Структура репозитория

```text
.
├── server/                 # Go API, Multi-Bot Engine, AI Copilot, MiniApp hosting & auth
│   ├── cmd/drendor/        # Точка входа (graceful shutdown + flush store)
│   └── internal/
│       ├── api/            # HTTP-роуты, rate-limit, verify-init, emoji file proxy
│       ├── engine/         # 64-воркерный движок сценариев, рассылки, BYOK ИИ
│       ├── miniapp/        # Рендер Mini Apps, security headers, HMAC-SHA256 initData
│       ├── store/          # In-memory store, debounced flush, индексы, TTL GC
│       ├── tg/             # Telegram Bot API клиент (HTTP/2 pool), парсер эмодзи-паков
│       ├── aigen/          # ИИ-генератор графов ботов и Mini Apps
│       ├── payments/       # CryptoBot, xRocket, Stars
│       ├── mainbot/        # Основной бот платформы (авторизация, биллинг, экстрактор эмодзи)
│       └── cloudflare/     # Авто-провижининг поддоменов
├── web/                    # React 19 + Vite SPA (Home, Panel, Studio, MiniApps, Plans, Admin)
├── edge/                   # Cloudflare Worker (drendor-edge)
├── docs/                   # Техническая документация и справочник API
├── Caddyfile               # Reverse proxy + immutable кэш статики
└── docker-compose.yml      # Контейнеры drendor-server, drendor-caddy, drendor-tunnel
```
