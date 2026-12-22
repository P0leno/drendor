# ✦ drendor (`drendor.com`) — Конструктор Telegram-ботов и хостинг Mini Apps

Платформа создания и облачного хостинга Telegram-ботов из визуальных кубиков со стрелочками, готовых пресетов (включая анонимные вопросы с платным деаноном за Telegram Stars), парсером Премиум-эмодзи по ссылке и авто-созданием поддоменов `*.drendor.com` для Mini Apps через Cloudflare.

## Стек и ресурсы
- **Backend + Multi-Bot Engine (`server/`)**: чистый Go (`CGO_ENABLED=0`), статический бинарник `~7.7 МБ`, Docker-образ `~7.5 МБ` (сжатый), потребление памяти **`~7 МБ RAM`** на весь движок с активными ботами.
- **Frontend (`web/`)**: React 19 + TypeScript + Vite в визуальном стиле Soar Red (`InterVariable`, радиус `24px`, светлая/темная темы, визуальный холст кубиков со стрелочками, живой симулятор Telegram).
- **Cloudflare Edge + Tunnel (`edge/` + `drendor-tunnel`)**:
  - Основной домен: `https://drendor.com`
  - Авто-поддомены Mini Apps: `https://app-xxxx.drendor.com` и кастомные платные `https://<slug>.drendor.com` (автоматическая привязка через Cloudflare Workers Custom Domains API + кэширование в `DRENDOR_KV` + туннель Workers VPC к локальному Docker-стеку).

## Запущенные боты
- **Основной бот платформы**: `@maintestksdcjsdbjbot` (вход по числу с сайта, быстрый запуск новых ботов по токену `@BotFather`, сборка `custom_emoji_id` пересылкой сообщений, оплата тарифов Telegram Stars, уведомления об окончании 7-дневного триала, админ-меню для `6252527489`).
- **Клиентский шоукейс-бот**: `@testclienthdbfvjhbdbot` (пресет «Все-в-одном»: меню, анонимные вопросы с деаноном за `49 ⭐`, тикеты поддержки, ИИ-консультант и кнопка витрины `https://demo.drendor.com`).

## Управление Docker-стеком

```bash
# Запуск локального стека + Cloudflare Tunnel на drendor.com
docker compose --profile tunnel up -d --build

# Просмотр логов и потребления RAM
docker logs -f drendor-server
docker stats --no-stream drendor-server drendor-caddy drendor-tunnel

# Обновление статики на Cloudflare Edge (после правок в web/)
cd web && npm run build
cd ../edge && CLOUDFLARE_ACCOUNT_ID=db5aa99a1211fa52d71163cfbfdfe488 npx wrangler deploy
```

## Локальные и публичные адреса
- Публичный сайт и конструктор: `https://drendor.com`
- Локальный адрес Caddy: `http://127.0.0.1:8095`
- Локальный Go API: `http://127.0.0.1:18095/api/v1/health`
- Демо Mini App: `https://demo.drendor.com` (и `/m/demo/`)
