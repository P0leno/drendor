# Техническая документация и API Drendor

Документ описывает внутреннюю архитектуру Go-бэкенда, фронтенд-конструктора, систему безопасности Mini Apps и основные REST API эндпоинты.

---

## 1. Производительность и архитектура бэкенда (`server/`)

### Хранилище (`internal/store/store.go`)
- **Debounced Async Flush (`250ms`)**: мутации состояния помечают хранилище флагом `dirty` вместо синхронной записи на диск на каждый запрос; фоновая горутина сериализует компактный JSON (`json.Marshal` вне write-lock) и атомарно переименовывает временный файл (`os.Rename`). При остановке сервера `main.go` вызывает `st.Close()` для принудительного сброса на диск.
- **Индексы O(1) / O(K)**:
  - `endUserCounts map[string]int` — мгновенный подсчёт пользователей бота без полного скана БД.
  - `endUsersByBot map[string]map[string]*BotEndUser` — выборка и удаление пользователей конкретного бота за `O(users_in_bot)`.
- **TTL-сборка мусора**: каждые 5 минут удаляются истёкшие `Sessions` и `Challenges`.

### Движок ботов (`internal/engine/engine.go`, `internal/tg/client.go`)
- **Конкурентная обработка апдейтов**: пул из `64` воркеров + per-`(botID, userID)` мьютекс гарантируют строгий порядок сообщений внутри диалога одного пользователя без блокировки остальных пользователей во время ИИ-ответов или внешних webhook-запросов.
- **Общий HTTP/2 пул**: `tg.NewClient` использует единый `http.Transport` (`MaxIdleConns: 256`, `MaxIdleConnsPerHost: 128`, `ForceAttemptHTTP2: true`).
- **Кэш клиентов**: `engine.Manager.getClient(token)` переиспользует `*tg.Client` под `sync.RWMutex`.
- **Фоновые рассылки**: рассылки свыше 50 получателей выполняются асинхронно в горутине (обходит HTTP/Cloudflare таймауты).
- **Семафор загрузки эмодзи**: `handleGetEmojiFile` ограничивает одновременные скачивания новых миниатюр из Telegram (`16` слотов) и кэширует их на диске + отдаёт с `Cache-Control: public, max-age=31536000, immutable`.

---

## 2. Безопасность Telegram Mini Apps (`internal/miniapp/`)

### Криптографическая верификация `initData` (`auth.go`)
1. Привязка Mini App к боту выполняется через `POST /api/v1/bots/{id}/bind-miniapp`.
2. При открытии привязанного Mini App сервер инжектирует SDK `telegram-web-app.js` (если отсутствует) и скрипт проверки `initData`.
3. Клиент извлекает `initData` из `Telegram.WebApp.initData`, `location.hash` (`tgWebAppData`), `location.search` или `sessionStorage.__telegram__initParams` и отправляет на `POST /api/v1/miniapps/{slug}/verify-init`.
4. Сервер проверяет:
   - Rate-limit по IP (`60 req/min`).
   - Подпись по официальному алгоритму Telegram:
     - `secret_key = HMAC_SHA256("WebAppData", bot_token)`
     - `hash = hex(HMAC_SHA256(secret_key, sorted_data_check_string))`
     - Сравнение в постоянном времени (`hmac.Equal`).
   - Защиту от replay-атак: `auth_date` не старше 24 часов.
   - Статус блокировки пользователя (`IsBanned`) в CRM привязанного бота.
5. На все ответы Mini Apps выставляются заголовки:
   - `Content-Security-Policy: frame-ancestors 'self' https://web.telegram.org https://*.telegram.org https://drendor.com https://*.drendor.com;`
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Permissions-Policy: camera=(), microphone=(), geolocation=()`

> Для получения `initData` Mini App должен открываться через кнопку типа `web_app` или ссылку `https://t.me/<bot>?startapp=<slug>`.

---

## 3. Основные REST API эндпоинты

### Системные и авторизация
| Метод | Путь | Описание |
|---|---|---|
| `GET` | `/api/v1/health` | Статус сервера, число активных ботов, режим (`polling`/`webhook`) |
| `POST` | `/api/v1/auth/challenge` | Создание сессии входа через Telegram (3-числовой выбор как у Google) |
| `GET` | `/api/v1/auth/poll/{code}` | Опрос статуса подтверждения входа |
| `GET` | `/api/v1/auth/me` | Текущий пользователь и тариф |

### Боты, сценарии, CRM и БД
| Метод | Путь | Описание |
|---|---|---|
| `GET` / `POST` | `/api/v1/bots` | Список ботов / создание нового бота по токену `@BotFather` |
| `PUT` | `/api/v1/bots/{id}/flow` | Сохранение графа сценария (горячее обновление без перезапуска) |
| `POST` | `/api/v1/bots/{id}/simulate` | Сухой прогон сценария в симуляторе |
| `POST` | `/api/v1/bots/{id}/bind-miniapp` | Привязка / отвязка Mini App к боту |
| `GET` | `/api/v1/bots/{id}/endusers` | CRM-список пользователей бота (`O(users_in_bot)`) |
| `POST` | `/api/v1/bots/{id}/broadcast` | Массовая рассылка (синхронная ≤50, фоновая >50) |
| `GET` / `POST` | `/api/v1/bots/{id}/db/{table}/rows` | Пользовательские таблицы БД бота |
| `GET` / `POST` | `/api/v1/bots/{id}/channel-posts` | Предложка и модерация постов в канал |

### ИИ-ассистент и Premium-эмодзи
| Метод | Путь | Описание |
|---|---|---|
| `POST` | `/api/v1/ai/chat` | Многошаговый IDE Copilot (план + сборка графа) |
| `POST` | `/api/v1/ai/copywrite` | Генерация и улучшение текстов блоков |
| `POST` | `/api/v1/ai/miniapp` | ИИ-генерация вёрстки Mini App |
| `GET` / `PUT` | `/api/v1/ai/config` | Настройка BYOK-провайдеров (`OpenRouter`, `OpenAI`, `Anthropic`, `Gemini`) |
| `POST` | `/api/v1/emoji/pack` | Парсинг любого Telegram Emoji Pack (все иконки без обрезки) |
| `GET` | `/api/v1/emoji/my` | Сохранённые паки и извлечённые эмодзи пользователя |
| `GET` | `/api/v1/emoji/file/{file_id}` | Кэшированный прокси миниатюр эмодзи |

### Mini Apps и биллинг
| Метод | Путь | Описание |
|---|---|---|
| `GET` / `POST` | `/api/v1/miniapps` | Список и создание Mini App (`*.drendor.com`) |
| `PUT` | `/api/v1/miniapps/{id}` | Обновление конфигурации, блоков, стилей и HTML |
| `POST` | `/api/v1/miniapps/{id}/upload` | Загрузка `.html` или `.zip` архива (до 25 МБ) |
| `POST` | `/api/v1/miniapps/{slug}/verify-init` | Криптографическая проверка `Telegram initData` |
| `GET` | `/api/v1/miniapps/check-subdomain` | Проверка доступности поддомена |
| `POST` | `/api/v1/billing/upgrade` | Оплата тарифа (`stars`, `cryptobot`, `xrocket`, `sbp`) |

---

## 4. Архитектура фронтенда (`web/src/`)

- **Code-Splitting (`App.tsx`, `vite.config.ts`)**: главная страница грузится сразу, а `StudioPage`, `PanelPage`, `MiniAppsPage`, `AdminPage`, `PlansPage`, `LoginPage` подгружаются лениво (`React.lazy`), vendor-зависимости вынесены в отдельные чанки (`react-vendor`, `xyflow`, `lucide`, `qrcode`).
- **Умный роутер стрелок (`components/studio/edgeRouter.ts`)**: ортогональный A* по сетке видимости вокруг реальных габаритов блоков (`useReactFlow().getNodes()`) с разведением параллельных веток по полосам и скруглением углов.
- **Креатор Mini Apps (`pages/MiniAppsPage.tsx`, `components/miniapp/`)**: реактивная компиляция блоков с полной поддержкой тем, пресетов, цветов, радиусов, шрифтов и пользовательского CSS; мобильный 3-экранный режим (`Редактор` / `Превью` / `Код`).

---

## 5. Тестирование

```bash
# Все Go-тесты (API, движок, ИИ-генератор, HMAC initData, платежи, store, tg)
cd server && go test -v ./...

# Проверка TypeScript и продакшн-сборка фронтенда
cd web && npm run build
```
