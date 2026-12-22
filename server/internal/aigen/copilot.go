package aigen

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"math/big"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"drendor/server/internal/engine"
	"drendor/server/internal/store"
	"drendor/server/internal/tg"
)

type PlanOptions struct {
	HasPaidPlan   bool
	PremiumEmojis *bool
}

type BuildOptions struct {
	HasPaidPlan   bool
	PremiumEmojis *bool
	SavedEmojis   []store.EmojiItem
}

type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type PlanResult struct {
	ModelUsed    string   `json:"model_used"`
	IsRealLLM    bool     `json:"is_real_llm"`
	Reply        string   `json:"reply"`
	PlanSteps    []string `json:"plan_steps"`
	QuickReplies []string `json:"quick_replies"`
	ReadyToBuild bool     `json:"ready_to_build"`
}

type BuildResult struct {
	ModelUsed     string                 `json:"model_used"`
	IsRealLLM     bool                   `json:"is_real_llm"`
	SuggestedName string                 `json:"suggested_name"`
	Summary       string                 `json:"summary"`
	Reply         string                 `json:"reply"`
	BuildLog      []string               `json:"build_log"`
	Flow          store.FlowGraph        `json:"flow"`
	Triggers      []store.KeywordTrigger `json:"triggers"`
}

type CopywriteRequest struct {
	NodeType    string `json:"node_type"`
	Label       string `json:"label"`
	BotName     string `json:"bot_name,omitempty"`
	Context     string `json:"context,omitempty"`
	Tone        string `json:"tone"` // "friendly" | "sales" | "bold" | "formal"
	CurrentText string `json:"current_text,omitempty"`
}

type CopywriteResult struct {
	Text      string `json:"text"`
	ModelUsed string `json:"model_used"`
	IsRealLLM bool   `json:"is_real_llm"`
}

type conversationBrief struct {
	FullUserText      string
	LastUserText      string
	UserTurns         int
	Niche             string // "barbershop"|"beauty"|"vpn"|"shop"|"course"|"channel"|"food"|"fitness"|"realestate"|"auto"|"anon"|"service"
	NicheTitle        string
	Brand             string
	Channel           string
	HasExplicitChan   bool
	StarsPrice        int
	HasExplicitStars  bool
	RubPrice          int
	HasExplicitRub    bool
	Chance            int
	HasExplicitChance bool
	DBTable           string
	Tone              string // "friendly"|"sales"|"bold"|"formal"
	ToneFromChat      bool
	ExtractedItems    []string

	WantSubGate     bool
	WantShop        bool
	WantDelivery    bool
	WantLeadForm    bool
	WantDB          bool
	WantChannelPost bool
	WantReviews     bool
	WantRoulette    bool
	WantRef         bool
	WantAnon        bool
	WantMiniApp     bool
	WantAI          bool
	EmojiPreference string // "" | "yes" | "no"
}

var (
	reForBrand  = regexp.MustCompile(`(?i)(?:для|бот\s+для|названи[ея]|проект[а]?)\s+([А-ЯЁA-Z][а-яёА-ЯЁa-zA-Z0-9_-]{2,28})`)
	reItemPrice = regexp.MustCompile(`(?i)([а-яёa-z][а-яёa-z0-9\s-]{2,28})\s*[-—:]?\s*(\d{2,6})\s*(?:₽|руб|⭐|stars?)`)
)

func normalizeTone(tone string) string {
	switch strings.ToLower(strings.TrimSpace(tone)) {
	case "sales", "продающий":
		return "sales"
	case "bold", "дерзкий":
		return "bold"
	case "formal", "деловой", "строгий":
		return "formal"
	default:
		return "friendly"
	}
}

func toneLabelRu(tone string) string {
	switch normalizeTone(tone) {
	case "sales":
		return "продающем"
	case "bold":
		return "дерзком"
	case "formal":
		return "деловом"
	default:
		return "дружелюбном"
	}
}

func extractBriefFromMessages(messages []ChatMessage, requestedTone string) conversationBrief {
	var userParts []string
	for _, m := range messages {
		if strings.EqualFold(strings.TrimSpace(m.Role), "user") {
			txt := strings.TrimSpace(m.Content)
			if txt != "" {
				userParts = append(userParts, txt)
			}
		}
	}
	full := strings.Join(userParts, "\n")
	last := ""
	if len(userParts) > 0 {
		last = userParts[len(userParts)-1]
	}
	lower := strings.ToLower(full)

	b := conversationBrief{
		FullUserText: full,
		LastUserText: last,
		UserTurns:    len(userParts),
		Tone:         normalizeTone(requestedTone),
		Channel:      "@drendor_news",
		StarsPrice:   99,
		RubPrice:     199,
		Chance:       25,
		WantAI:       true,
	}

	// Detect explicit tone overrides mentioned in chat turns (later messages take priority)
	for _, part := range userParts {
		pl := strings.ToLower(part)
		switch {
		case containsAny(pl, "дерзк", "вызывающ", "смел", "нагловат", "bold"):
			b.Tone = "bold"
			b.ToneFromChat = true
		case containsAny(pl, "продающ", "агрессивн", "конверси", "sales", "дожим"):
			b.Tone = "sales"
			b.ToneFromChat = true
		case containsAny(pl, "делов", "официал", "строг", "формальн", "на вы", "formal"):
			b.Tone = "formal"
			b.ToneFromChat = true
		case containsAny(pl, "дружелюб", "тёпл", "тепл", "лампов", "friendly"):
			b.Tone = "friendly"
			b.ToneFromChat = true
		}
		switch {
		case containsAny(pl, "без эмодзи", "без прем", "без премиум", "не надо эмодзи", "убери эмодзи", "откажусь от эмодзи", "no emoji", "without emoji"):
			b.EmojiPreference = "no"
		case containsAny(pl, "с прем", "прем эмодзи", "прем-эмодзи", "премиум эмодзи", "премиум-эмодзи", "добавь эмодзи", "с эмодзи", "цветные кнопки"):
			b.EmojiPreference = "yes"
		}
	}

	// Extract @channel (prefer latest mentioned channel if user corrected it)
	if allCh := reChannel.FindAllStringSubmatch(full, -1); len(allCh) > 0 {
		b.Channel = "@" + allCh[len(allCh)-1][1]
		b.HasExplicitChan = true
	}

	// Extract Stars and RUB prices (prefer latest explicit mentions)
	if allStars := reStarsAmt.FindAllStringSubmatch(full, -1); len(allStars) > 0 {
		if v, err := strconv.Atoi(allStars[len(allStars)-1][1]); err == nil && v > 0 {
			b.StarsPrice = v
			b.HasExplicitStars = true
		}
	}
	if allRub := reRubAmt.FindAllStringSubmatch(full, -1); len(allRub) > 0 {
		if v, err := strconv.Atoi(allRub[len(allRub)-1][1]); err == nil && v > 0 {
			b.RubPrice = v
			b.HasExplicitRub = true
			if !b.HasExplicitStars {
				b.StarsPrice = maxInt(15, v/2)
			}
		}
	} else if b.HasExplicitStars {
		b.RubPrice = b.StarsPrice * 2
	}

	// Extract roulette percentage
	if allPct := rePercent.FindAllStringSubmatch(full, -1); len(allPct) > 0 {
		if v, err := strconv.Atoi(allPct[len(allPct)-1][1]); err == nil && v >= 1 && v <= 99 {
			b.Chance = v
			b.HasExplicitChance = true
		}
	}

	// Extract concrete product/service items with prices if mentioned (e.g. "Стрижка 1500 ₽, Борода 900 ₽")
	seenItems := map[string]bool{}
	for _, m := range reItemPrice.FindAllStringSubmatch(full, 6) {
		item := strings.TrimSpace(m[1])
		item = strings.Trim(item, ",.;:() ")
		if len([]rune(item)) >= 3 && !seenItems[strings.ToLower(item)] {
			seenItems[strings.ToLower(item)] = true
			b.ExtractedItems = append(b.ExtractedItems, strings.TrimSpace(m[0]))
		}
	}

	// Detect business niche
	switch {
	case containsAny(lower, "барбер", "стрижк", "бород"):
		b.Niche = "barbershop"
		b.NicheTitle = "барбершоп"
	case containsAny(lower, "салон", "маникюр", "бров", "ресниц", "косметолог", "массаж", "спа", "бьюти", "beauty"):
		b.Niche = "beauty"
		b.NicheTitle = "салон красоты"
	case containsAny(lower, "vpn", "vless", "outline", "прокси", "proxy", "wireguard"):
		b.Niche = "vpn"
		b.NicheTitle = "VPN-сервис"
	case containsAny(lower, "курс", "обучен", "школ", "вебинар", "наставнич", "марафон", "гайд", "инфопрод"):
		b.Niche = "course"
		b.NicheTitle = "онлайн-школа"
	case containsAny(lower, "кофейн", "кафе", "ресторан", "пицц", "суши", "доставк", "пекарн", "кондитер", "кофе"):
		b.Niche = "food"
		b.NicheTitle = "кафе и доставка"
	case containsAny(lower, "фитнес", "трениров", "тренер", "спортзал", "йог"):
		b.Niche = "fitness"
		b.NicheTitle = "фитнес-студия"
	case containsAny(lower, "недвижим", "квартир", "риелтор", "аренд", "ипотек"):
		b.Niche = "realestate"
		b.NicheTitle = "агентство недвижимости"
	case containsAny(lower, "автосервис", "детейлинг", "шиномонтаж", "мойк", "автомобил", "сто "):
		b.Niche = "auto"
		b.NicheTitle = "автосервис"
	case containsAny(lower, "аноним", "деанон", "признан", "тайн"):
		b.Niche = "anon"
		b.NicheTitle = "анонимный хаб"
	case containsAny(lower, "предложк", "новост", "паблик", "редакц", "медиа", "канал"):
		b.Niche = "channel"
		b.NicheTitle = "Telegram-канал и медиа"
	case containsAny(lower, "магазин", "автопродаж", "ключ", "steam", "аккаунт", "игр", "товар", "маркет", "shop"):
		b.Niche = "shop"
		b.NicheTitle = "цифровой магазин"
	default:
		b.Niche = "service"
		b.NicheTitle = "онлайн-сервис"
	}

	// Brand name extraction
	b.Brand = extractBrandName(full)
	if b.Brand == "" {
		if m := reForBrand.FindStringSubmatch(full); len(m) >= 2 {
			cand := strings.TrimSpace(m[1])
			stopWords := map[string]bool{
				"меня": true, "нас": true, "бота": true, "канала": true, "клиентов": true,
				"продаж": true, "записи": true, "оплаты": true, "бизнеса": true,
			}
			if !stopWords[strings.ToLower(cand)] {
				b.Brand = cand
			}
		}
	}
	if b.Brand == "" {
		b.Brand = defaultBrandForNiche(b.Niche)
	}

	// Feature detection across all turns
	b.WantReviews = containsAny(lower, "отзыв", "оценк", "рейтинг")
	b.WantChannelPost = containsAny(lower, "предложк", "пост в канал", "публикац", "модерац", "в канал", "отзывы в канал") || b.Niche == "channel"
	b.WantDB = containsAny(lower, "база данных", "базу данных", "бд", "таблиц", "реестр", "bookings", "orders", "leads") || b.WantReviews || b.WantChannelPost
	b.WantLeadForm = containsAny(lower, "запис", "брон", "заявк", "анкет", "телефон", "контакт", "консультац", "мастер", "вызов", "подбор") ||
		b.Niche == "barbershop" || b.Niche == "beauty" || b.Niche == "fitness" || b.Niche == "realestate" || b.Niche == "auto"
	b.WantShop = containsAny(lower, "автопродаж", "ключ", "товар", "магазин", "оплат", "предоплат", "stars", "купить", "тариф", "прайс", "чек", "vpn", "подписк") ||
		b.HasExplicitStars || b.Niche == "vpn" || b.Niche == "shop" || b.Niche == "course" || b.Niche == "food"
	b.WantDelivery = b.WantShop || containsAny(lower, "автовыдач", "выдач", "промокод", "доступ", "ключ", "файл", "чек-лист")
	b.WantRoulette = containsAny(lower, "рулетк", "колесо", "розыгрыш", "конкурс", "скидк", "приз", "рандом", "удач", "бонусн")
	b.WantRef = containsAny(lower, "реферал", "друз", "партнер", "партнёр", "балл", "лояльн", "приглас", "кэшбэк", "кешбэк")
	b.WantAnon = containsAny(lower, "аноним", "деанон", "признан", "тайн")
	b.WantMiniApp = containsAny(lower, "mini app", "miniapp", "мини-апп", "мини апп", "веб-апп", "витрин")
	b.WantSubGate = containsAny(lower, "проверк", "за подписку", "оп ", "лид-магнит", "подписчик") ||
		(strings.Contains(lower, "подписк") && !b.WantChannelPost && !b.WantShop)

	// Make sure DB table name is domain-specific
	switch {
	case b.Niche == "barbershop" || b.Niche == "beauty" || b.Niche == "fitness" || b.Niche == "auto" || containsAny(lower, "запис", "брон"):
		b.DBTable = "bookings"
	case b.WantChannelPost && !b.WantReviews:
		b.DBTable = "submissions"
	case b.WantReviews:
		b.DBTable = "reviews"
	case b.WantShop:
		b.DBTable = "orders"
	default:
		b.DBTable = "leads"
	}

	// Ensure at least 2 core interactive flows exist
	if !b.WantShop && !b.WantLeadForm && !b.WantChannelPost && !b.WantRoulette && !b.WantAnon {
		b.WantShop = true
		b.WantDelivery = true
		b.WantRef = true
	}

	return b
}

func defaultBrandForNiche(niche string) string {
	switch niche {
	case "barbershop":
		return "Blade Barbershop"
	case "beauty":
		return "Aura Beauty Studio"
	case "vpn":
		return "TurboVPN Access"
	case "course":
		return "Академия Профи"
	case "food":
		return "Roast & Craft"
	case "fitness":
		return "Pulse Fit Club"
	case "realestate":
		return "Prime Realty"
	case "auto":
		return "Apex Detailing"
	case "anon":
		return "Secret Hub"
	case "channel":
		return "Редакция Live"
	case "shop":
		return "Digital Market 24/7"
	default:
		return "Smart Service Bot"
	}
}

// PlanChat handles action:"chat" — ALWAYS FREE multi-turn planning & clarifying questions.
func PlanChat(
	ctx context.Context,
	creds engine.AICredentials,
	messages []ChatMessage,
	currentFlow store.FlowGraph,
	tone string,
) PlanResult {
	return PlanChatWithOptions(ctx, creds, messages, currentFlow, tone, PlanOptions{})
}

// PlanChatWithOptions handles multi-turn planning with plan-aware Premium Emoji & Colored Button offers.
func PlanChatWithOptions(
	ctx context.Context,
	creds engine.AICredentials,
	messages []ChatMessage,
	currentFlow store.FlowGraph,
	tone string,
	opts PlanOptions,
) PlanResult {
	brief := extractBriefFromMessages(messages, tone)
	if opts.PremiumEmojis != nil && brief.EmojiPreference == "" {
		if *opts.PremiumEmojis {
			brief.EmojiPreference = "yes"
		} else {
			brief.EmojiPreference = "no"
		}
	}

	if creds.IsRealLLM {
		if res, err := tryRealLLMPlan(ctx, creds, messages, currentFlow, brief, opts); err == nil {
			return res
		}
		fallback := buildBuiltinPlan(brief, currentFlow, opts)
		fallback.ModelUsed = "Drendor Architect v3 (Резервный · внешний API недоступен)"
		return fallback
	}

	return buildBuiltinPlan(brief, currentFlow, opts)
}

func tryRealLLMPlan(
	ctx context.Context,
	creds engine.AICredentials,
	messages []ChatMessage,
	currentFlow store.FlowGraph,
	brief conversationBrief,
	opts PlanOptions,
) (PlanResult, error) {
	canvasInfo := "Холст сейчас пустой."
	if len(currentFlow.Nodes) > 0 {
		var labels []string
		for i, n := range currentFlow.Nodes {
			if i >= 8 {
				break
			}
			labels = append(labels, fmt.Sprintf("%s (%s)", n.Data.Label, n.Type))
		}
		canvasInfo = fmt.Sprintf("На холсте уже %d кубиков и %d связей: %s.", len(currentFlow.Nodes), len(currentFlow.Edges), strings.Join(labels, ", "))
	}

	emojiHint := "Пользователь на бесплатном тарифе и ещё не выбрал оформление: обязательно предложи в reply добавить премиум-эмодзи в тексты и кнопки + цветные кнопки Telegram (синие/зелёные/красные), с возможностью отказаться (и добавь в quick_replies вариант «Да, с прем-эмодзи и цветными кнопками» и «Нет, без прем-эмодзи»)."
	if brief.EmojiPreference == "no" {
		emojiHint = "Пользователь отказался от премиум-эмодзи: подтверди, что соберёшь чистый сценарий без премиум-эмодзи."
	} else if opts.HasPaidPlan || brief.EmojiPreference == "yes" {
		emojiHint = "У пользователя активен Pro / премиум-оформление: сразу включи в план премиум-эмодзи в текстах и кнопках + цветные кнопки Telegram (primary/success/danger)."
	}

	sysPrompt := fmt.Sprintf(`Ты Drendor Architect — ИИ-архитектор Telegram-ботов (модули: start, message, input, condition, delay, payment [Telegram Stars, CryptoBot, xRocket, СБП], delivery, tag_crm, random, webhook, ai, anon_hub, db_action, channel_post).
Стиль текстов бота: %s.
Оформление и премиум-эмодзи: %s
Состояние холста: %s

Задача на этапе планирования:
1) reply: 1–2 коротких ясных предложения по сути задачи + максимум 2 конкретных вопроса, если не хватает важных деталей (цена, @канал, способ оплаты, нужны ли премиум-эмодзи). Без воды и восклицаний.
2) plan_steps: 4–5 понятных шагов пути пользователя в формате "Заголовок шага — что видит пользователь и что делает бот".
   ЗАПРЕЩЕНО писать канцелярит ("Создать блок...", "Внедрить модуль...", "Настроить блок...").
   ПРАВИЛЬНО:
   - "Старт (/start) — Приветствие и 3 цветные кнопки: «Тест 3 дня», «Купить доступ», «Поддержка»"
   - "Проверка подписки — Проверяет канал @my_channel: подписчикам выдаёт тест, остальным кнопку подписки"
   - "Оплата — Счёт через CryptoBot (USDT/TON) и Telegram Stars на выбранный тариф"
   - "Автовыдача — Сразу после оплаты отправляет свободный ключ из списка и сохраняет заказ"
   - "Поддержка 24/7 — ИИ-помощник отвечает на вопросы по установке"
3) quick_replies: 3 короткие конкретные кнопки-дополнения или ответы на вопросы. НЕ добавляй "Собери бота прямо сейчас!" — для сборки уже есть отдельная кнопка.

Верни СТРОГО валидный JSON без markdown-обёрток:
{
  "reply": "...",
  "plan_steps": ["Старт (/start) — ...", "..."],
  "quick_replies": ["...", "...", "..."],
  "ready_to_build": true
}`, toneLabelRu(brief.Tone), emojiHint, canvasInfo)

	llmMsgs := make([]engine.ChatMessage, 0, len(messages)+1)
	llmMsgs = append(llmMsgs, engine.ChatMessage{Role: "system", Content: sysPrompt})
	for _, m := range messages {
		r := strings.ToLower(strings.TrimSpace(m.Role))
		if r != "user" && r != "assistant" {
			r = "user"
		}
		if strings.TrimSpace(m.Content) != "" {
			llmMsgs = append(llmMsgs, engine.ChatMessage{Role: r, Content: m.Content})
		}
	}
	if len(llmMsgs) == 1 {
		llmMsgs = append(llmMsgs, engine.ChatMessage{Role: "user", Content: "Помоги спроектировать Telegram-бота"})
	}

	raw, err := engine.CallChatCompletion(ctx, creds, llmMsgs, 0.6, 850, true)
	if err != nil {
		return PlanResult{}, err
	}

	clean := extractJSONBlock(raw)
	var parsed struct {
		Reply        string   `json:"reply"`
		PlanSteps    []string `json:"plan_steps"`
		QuickReplies []string `json:"quick_replies"`
		ReadyToBuild *bool    `json:"ready_to_build"`
	}
	if jErr := json.Unmarshal([]byte(clean), &parsed); jErr == nil && strings.TrimSpace(parsed.Reply) != "" {
		base := buildBuiltinPlan(brief, currentFlow, opts)
		if len(parsed.PlanSteps) == 0 {
			parsed.PlanSteps = base.PlanSteps
		}
		if len(parsed.QuickReplies) == 0 {
			parsed.QuickReplies = base.QuickReplies
		}
		ready := true
		if parsed.ReadyToBuild != nil {
			ready = *parsed.ReadyToBuild
		}
		return PlanResult{
			ModelUsed:    creds.EngineLabel(),
			IsRealLLM:    true,
			Reply:        strings.TrimSpace(parsed.Reply),
			PlanSteps:    parsed.PlanSteps,
			QuickReplies: parsed.QuickReplies,
			ReadyToBuild: ready,
		}, nil
	}

	// Plain-text graceful wrap
	base := buildBuiltinPlan(brief, currentFlow, opts)
	base.ModelUsed = creds.EngineLabel()
	base.IsRealLLM = true
	if strings.TrimSpace(raw) != "" {
		base.Reply = strings.TrimSpace(raw)
	}
	return base, nil
}

func buildBuiltinPlan(b conversationBrief, currentFlow store.FlowGraph, opts PlanOptions) PlanResult {
	if b.UserTurns == 0 {
		return PlanResult{
			ModelUsed: engine.BuiltinEngineLabel,
			IsRealLLM: false,
			Reply:     "Привет! Я ИИ-архитектор Drendor v3. Расскажите, для какой ниши нужен бот (например: барбершоп с записью, магазин VPN/ключей в Stars, предложка канала или онлайн-школа) — я соберу пошаговый план и построю всю схему на холсте.",
			PlanSteps: []string{
				"1. Определяем нишу, главный экран и кнопки меню",
				"2. Проектируем ключевые ветки: запись, оплата Stars, БД или канал",
				"3. Подключаем ИИ-консультанта 24/7 и ключевые триггеры",
				"4. Собираем готовый граф на холсте за один клик",
			},
			QuickReplies: []string{
				"Бот для барбершопа с записью в БД и отзывами в канал",
				"Автомагазин VPN-ключей за 149 ⭐ с автовыдачей и рефералкой",
				"Предложка новостей в @my_channel с модерацией и таблицей БД",
				"Виральный бот с рулеткой скидок 25% и анонимками",
			},
			ReadyToBuild: false,
		}
	}

	// Build tailored plan_steps based on everything extracted so far
	var steps []string
	stepIdx := 1
	addStep := func(s string) {
		steps = append(steps, fmt.Sprintf("%d. %s", stepIdx, s))
		stepIdx++
	}

	if b.WantSubGate {
		addStep(fmt.Sprintf("Вход и подписка — /start проверяет подписку на %s, без неё показывает кнопку входа и «Проверить»", b.Channel))
	} else {
		extra := ""
		if len(b.ExtractedItems) > 0 {
			extra = fmt.Sprintf(" (%s)", strings.Join(b.ExtractedItems, ", "))
		}
		addStep(fmt.Sprintf("Старт и меню — Приветствие «%s» и главные кнопки%s", b.Brand, extra))
	}

	if b.WantLeadForm {
		if b.WantDB {
			addStep(fmt.Sprintf("Заявка и база — Бот запрашивает детали, сохраняет строку в таблицу «%s» и шлёт уведомление админу", b.DBTable))
		} else {
			addStep("Заявка клиента — Сбор контакта и задачи, затем мгновенное уведомление владельцу в ЛС")
		}
	}

	if b.WantShop {
		addStep(fmt.Sprintf("Оплата и выдача — Счёт (%d ⭐ / %d ₽ · Stars, CryptoBot, xRocket) и автовыдача товара со склада", b.StarsPrice, b.RubPrice))
	}

	if b.WantChannelPost {
		if b.WantReviews {
			addStep(fmt.Sprintf("Отзывы в канал — Запись отзыва в БД «%s» и публикация в %s после проверки", b.DBTable, b.Channel))
		} else {
			addStep(fmt.Sprintf("Предложка канала — Сохранение в БД «%s» и модерация (с автором / анонимно / отклонить) в %s", b.DBTable, b.Channel))
		}
	} else if b.WantDB && !b.WantLeadForm {
		addStep(fmt.Sprintf("База данных — Сохранение и просмотр записей в таблице «%s»", b.DBTable))
	}

	if b.WantRoulette {
		addStep(fmt.Sprintf("Рулетка скидок — Шанс %d%% на приз с мгновенной выдачей промокода", b.Chance))
	}

	if b.WantAnon {
		addStep("Анонимные вопросы — Ссылка для Stories и платное раскрытие автора за 49 ⭐")
	}

	if b.WantRef {
		addStep("Рефералка и CRM — Личная ссылка и +10 баллов за каждого приглашённого")
	}

	addStep(fmt.Sprintf("ИИ-поддержка — Консультант 24/7 по базе знаний «%s» и автоответы по словам", b.Brand))

	if b.EmojiPreference == "no" {
		addStep("Оформление кнопок — Цветные кнопки Telegram без премиум-эмодзи по вашему выбору")
	} else if opts.HasPaidPlan || b.EmojiPreference == "yes" {
		addStep("Премиум-оформление — Живые премиум-эмодзи в текстах и кнопках + цветные кнопки Telegram (синие, зелёные, красные)")
	}

	// Identify missing details to ask focused clarifying questions + build smart quick_replies
	var missingQuestions []string
	var quickReplies []string

	// Proactively ask Free/Trial users about Premium Emojis & Colored Buttons before building
	if !opts.HasPaidPlan && b.EmojiPreference == "" {
		missingQuestions = append(missingQuestions, "Добавить премиум-эмодзи в тексты и кнопки + цветные кнопки Telegram? Если не нужно — соберу без них.")
		quickReplies = append(quickReplies, "Да, добавь прем-эмодзи и цветные кнопки", "Нет, собери без прем-эмодзи")
	} else if (opts.HasPaidPlan || b.EmojiPreference == "yes") && b.EmojiPreference != "no" {
		quickReplies = append(quickReplies, "Собери без премиум-эмодзи")
	}

	if !b.HasExplicitChan && (b.WantChannelPost || b.WantReviews || b.WantSubGate) {
		missingQuestions = append(missingQuestions, "Какой @username канала подключить для публикаций/проверки?")
		quickReplies = append(quickReplies, fmt.Sprintf("Подключи канал @%s_live", strings.ToLower(strings.ReplaceAll(b.Niche, " ", ""))))
	}
	if !b.HasExplicitStars && !b.HasExplicitRub {
		if b.WantLeadForm && !b.WantShop {
			missingQuestions = append(missingQuestions, "Нужна ли символическая предоплата / бронь через Telegram Stars (например, 99 ⭐)?")
			quickReplies = append(quickReplies, "Добавь предоплату 99 ⭐ через Stars")
		} else {
			missingQuestions = append(missingQuestions, "Какие цены или тарифы указать в каталоге (в ⭐ или ₽)?")
			quickReplies = append(quickReplies, "Укажи цену 149 ⭐ (299 ₽) и автовыдачу")
		}
	}
	if !b.WantRoulette {
		missingQuestions = append(missingQuestions, "Хотите добавить геймификацию — рулетку скидок или призов для повышения конверсии?")
		quickReplies = append(quickReplies, "Добавь рулетку скидок 20%")
	}
	if !b.WantReviews && !b.WantChannelPost && len(quickReplies) < 4 {
		missingQuestions = append(missingQuestions, "Добавить сбор отзывов клиентов в таблицу БД с публикацией в канал?")
		quickReplies = append(quickReplies, "Добавь сбор отзывов в БД и канал @reviews_live")
	}
	if !b.ToneFromChat && len(quickReplies) < 4 {
		switch b.Tone {
		case "bold":
			quickReplies = append(quickReplies, "Сделай тексты в дружелюбном стиле")
		case "sales":
			quickReplies = append(quickReplies, "Сделай тексты в дерзком стиле")
		default:
			quickReplies = append(quickReplies, "Сделай тексты в дерзком стиле")
		}
	}
	if !b.WantRef && len(quickReplies) < 4 {
		quickReplies = append(quickReplies, "Подключи реферальную программу +10 баллов")
	}
	if len(quickReplies) > 4 {
		quickReplies = quickReplies[:4]
	}

	// Build natural multi-turn reply acknowledging what was just added or existing canvas
	var replyParts []string
	if b.UserTurns == 1 {
		replyParts = append(replyParts, fmt.Sprintf("Отличная задача! Я набросал архитектуру бота «%s» (%s) в %s стиле.", b.Brand, b.NicheTitle, toneLabelRu(b.Tone)))
	} else {
		replyParts = append(replyParts, fmt.Sprintf("Принял уточнение («%s»)! Обновил план сценария для «%s» — теперь он полностью учитывает все детали диалога.", truncateRunesSimple(b.LastUserText, 64), b.Brand))
	}

	if len(currentFlow.Nodes) > 0 {
		replyParts = append(replyParts, fmt.Sprintf("На холсте сейчас %d кубиков — при сборке аккуратно заменю схему новым сценарием с цветными связями.", len(currentFlow.Nodes)))
	}

	if len(missingQuestions) > 0 {
		maxQ := 2
		if b.UserTurns == 1 && len(missingQuestions) >= 3 {
			maxQ = 3
		}
		if len(missingQuestions) < maxQ {
			maxQ = len(missingQuestions)
		}
		replyParts = append(replyParts, "Пара уточнений перед сборкой:\n• "+strings.Join(missingQuestions[:maxQ], "\n• "))
	} else {
		replyParts = append(replyParts, "Все ключевые параметры уже на месте — можно нажимать «🚀 Собрать на холсте», и я соберу готового бота с живыми текстами!")
	}

	return PlanResult{
		ModelUsed:    engine.BuiltinEngineLabel,
		IsRealLLM:    false,
		Reply:        strings.Join(replyParts, "\n\n"),
		PlanSteps:    steps,
		QuickReplies: quickReplies,
		ReadyToBuild: true,
	}
}

// BuildFromChat handles action:"build" — constructs a complete 7-11 node FlowGraph + Triggers + build_log[] using full conversation context & tone.
func BuildFromChat(
	ctx context.Context,
	creds engine.AICredentials,
	messages []ChatMessage,
	currentFlow store.FlowGraph,
	tone string,
	defaultMiniAppURL string,
) BuildResult {
	return BuildFromChatWithOptions(ctx, creds, messages, currentFlow, tone, defaultMiniAppURL, BuildOptions{HasPaidPlan: true})
}

// BuildFromChatWithOptions builds a full bot graph and automatically decorates Telegram Bot API 9.4 button colors and Premium Emojis based on user plan / consent.
func BuildFromChatWithOptions(
	ctx context.Context,
	creds engine.AICredentials,
	messages []ChatMessage,
	currentFlow store.FlowGraph,
	tone string,
	defaultMiniAppURL string,
	opts BuildOptions,
) BuildResult {
	brief := extractBriefFromMessages(messages, tone)

	// Resolve final premium emoji decision: explicit chat refusal/acceptance > explicit UI toggle > paid plan default
	usePremiumEmojis := opts.HasPaidPlan
	if opts.PremiumEmojis != nil {
		usePremiumEmojis = *opts.PremiumEmojis
	}
	if brief.EmojiPreference == "no" {
		usePremiumEmojis = false
	} else if brief.EmojiPreference == "yes" {
		usePremiumEmojis = true
	}

	var res BuildResult
	if creds.IsRealLLM {
		if llmRes, err := tryRealLLMBuild(ctx, creds, messages, currentFlow, brief, defaultMiniAppURL, usePremiumEmojis); err == nil && isValidGeneratedGraph(llmRes.Flow) {
			res = llmRes
		} else {
			res = buildDynamicVariedFlow(brief, defaultMiniAppURL)
		}
	} else {
		res = buildDynamicVariedFlow(brief, defaultMiniAppURL)
	}

	DecorateFlowButtonsAndEmojis(&res.Flow, usePremiumEmojis, opts.SavedEmojis)
	if usePremiumEmojis {
		res.BuildLog = append(res.BuildLog, "Премиум-эмодзи + цветные кнопки Telegram (Bot API 9.4)")
	} else {
		res.BuildLog = append(res.BuildLog, "Чистое оформление без премиум-эмодзи + цветные кнопки")
	}
	return res
}

func tryRealLLMBuild(
	ctx context.Context,
	creds engine.AICredentials,
	messages []ChatMessage,
	currentFlow store.FlowGraph,
	brief conversationBrief,
	miniAppURL string,
	usePremiumEmojis bool,
) (BuildResult, error) {
	emojiRule := "- БЕЗ премиум-эмодзи: НЕ используй <tg-emoji> и НЕ заполняй icon_custom_emoji_id. Тексты чистые и лаконичные."
	if usePremiumEmojis {
		emojiRule = `- С ПРЕМИУМ-ЭМОДЗИ: в заголовках сообщений используй <tg-emoji emoji-id="5368324170671202286">🔥</tg-emoji> (или 5359785904535774578 ✨, 5445284980978621387 🚀, 5206607081334906820 ✅, 5438496463044752972 ⭐, 5379748062124056162 🛡️, 5386367538735104399 🤖, 5424972470023104089 🎁), а кнопкам задавай icon_custom_emoji_id и icon_emoji.`
	}

	sys := fmt.Sprintf(`Ты главный архитектор Telegram-ботов Drendor. По переписке с пользователем спроектируй готовый к запуску Telegram-бот и верни СТРОГО валидный JSON:
{
  "suggested_name": "Название бота",
  "summary": "Краткое резюме сценария",
  "reply": "Бот собран: ...",
  "build_log": ["Старт /start", "Главное меню", ...],
  "flow": {
    "nodes": [
      { "id": "n_start", "type": "start", "position": { "x": 60, "y": 240 }, "data": { "label": "Старт", "trigger": "/start" } }
    ],
    "edges": [
      { "id": "e1", "source": "n_start", "sourceHandle": "out", "target": "n_menu", "color": "#e11d48", "pathStyle": "smoothstep", "animated": true, "label": "Запуск", "strokeWidth": 2 }
    ]
  },
  "triggers": [
    { "id": "tr_1", "keyword": "прайс", "match_mode": "contains", "reply_text": "..." }
  ]
}
Правила схемы:
- 7–10 связных блоков. Типы: "start", "message", "input", "condition", "delay", "payment", "delivery", "tag_crm", "random", "webhook", "ai", "anon_hub", "db_action", "channel_post".
- Тексты в Telegram HTML (<b>, <i>, <code>, {first_name}) в %s стиле.
%s
- Поля по типам:
  * message: { label, text, buttons: [{ id: "b_1", text: "...", kind: "next"|"url"|"webapp", url?: "...", style?: "primary"|"success"|"danger", icon_custom_emoji_id?: "...", icon_emoji?: "..." }] }
    Подбирай style по смыслу: "success" (зелёная) для оплаты/покупки/подтверждения/приза, "primary" (синяя) для Mini App/каталога/подписки/ИИ, "danger" (красная) для отмены/жалобы.
  * input: { label, prompt_text, variable: "user_answer" }
  * condition: { label, check: "sub_channel"|"has_tag"|"min_referrals", channel_username: "@channel" }
  * payment: { label, product_title, product_desc, stars_amount: 99, rub_amount: 199, pay_providers: ["stars","cryptobot","xrocket"], crypto_amount: "2.5", crypto_asset: "USDT" }
  * delivery: { label, delivery_text: "Ваш ключ: <code>{item}</code>", stock_items: ["KEY-001","KEY-002","KEY-003"], protect_content: true }
  * db_action: { label, db_table: "orders", db_op: "insert"|"find_latest"|"count", result_var: "db_result" }
  * channel_post: { label, channel_target: "@channel", post_mode: "moderation"|"direct", post_template: "{user_answer}" }
  * ai: { label, system_prompt, knowledge_base }
  * webhook: { label, notify_owner: true, note_template: "Новая заявка от {first_name}: {user_answer}" }
- Связи (sourceHandle): для кнопок kind="next" обязательно "btn:<button.id>", для condition: "yes"/"no", payment: "paid"/"cancel", delivery: "out"/"empty", random: "win"/"lose", остальные: "out".
- Все стрелки: pathStyle: "smoothstep", hex color (#e11d48, #10b981, #6366f1, #0ea5e9, #f59e0b), strokeWidth: 2, короткий label.
- MiniApp URL: %s`, toneLabelRu(brief.Tone), emojiRule, miniAppURL)

	llmMsgs := make([]engine.ChatMessage, 0, len(messages)+1)
	llmMsgs = append(llmMsgs, engine.ChatMessage{Role: "system", Content: sys})
	for _, m := range messages {
		r := strings.ToLower(strings.TrimSpace(m.Role))
		if r != "user" && r != "assistant" {
			r = "user"
		}
		if strings.TrimSpace(m.Content) != "" {
			llmMsgs = append(llmMsgs, engine.ChatMessage{Role: r, Content: m.Content})
		}
	}
	llmMsgs = append(llmMsgs, engine.ChatMessage{
		Role:    "user",
		Content: "Собери финальный JSON-граф сценария бота прямо сейчас, учитывая все наши договорённости в диалоге.",
	})

	raw, err := engine.CallChatCompletion(ctx, creds, llmMsgs, 0.65, 3200, true)
	if err != nil {
		return BuildResult{}, err
	}

	clean := extractJSONBlock(raw)
	var out BuildResult
	if err := json.Unmarshal([]byte(clean), &out); err != nil {
		return BuildResult{}, err
	}
	if !isValidGeneratedGraph(out.Flow) {
		return BuildResult{}, fmt.Errorf("invalid generated flow graph")
	}

	normalizeGeneratedFlow(&out.Flow)
	if needsBFSLayout(out.Flow) {
		layoutFlowBFS(&out.Flow)
	}
	if strings.TrimSpace(out.SuggestedName) == "" {
		out.SuggestedName = brief.Brand
	}
	if len(out.BuildLog) == 0 {
		out.BuildLog = synthesizeBuildLog(out.Flow)
	}
	if strings.TrimSpace(out.Summary) == "" {
		out.Summary = fmt.Sprintf("Собран сценарий из %d кубиков и %d связей для «%s»", len(out.Flow.Nodes), len(out.Flow.Edges), out.SuggestedName)
	}
	if strings.TrimSpace(out.Reply) == "" {
		out.Reply = fmt.Sprintf("✅ Бот «%s» собран! Добавлено %d кубиков и %d цветных связей.", out.SuggestedName, len(out.Flow.Nodes), len(out.Flow.Edges))
	}
	out.ModelUsed = creds.EngineLabel()
	out.IsRealLLM = true
	return out, nil
}

// buildDynamicVariedFlow synthesizes a rich, non-repetitive, tone-adapted 7-11 node FlowGraph tailored to the full conversation brief.
func buildDynamicVariedFlow(b conversationBrief, miniAppURL string) BuildResult {
	variant := pickVariantSeed(b.FullUserText + "|" + b.Tone)

	productTitle, productDesc, stockSamples := detectNicheOffer(b, variant)
	menuCopy := composeMenuCopy(b, productTitle, variant)

	var nodes []store.FlowNode
	var edges []store.FlowEdge
	var buildLog []string
	var summaryParts []string

	// 1. Start node
	nodes = append(nodes, store.FlowNode{
		ID:       "n_start",
		Type:     "start",
		Position: store.Position{X: 60, Y: 240},
		Data: store.FlowNodeData{
			Label:   "Старт / Вход",
			Trigger: "/start",
		},
	})
	buildLog = append(buildLog, "Создаём стартовую точку «Старт / Вход» (/start)")
	summaryParts = append(summaryParts, "Старт")

	menuX := 420.0
	if b.WantSubGate {
		menuX = 800.0
		subPrompt := pickByTone(b.Tone, variant, map[string][]string{
			"friendly": {
				fmt.Sprintf("🔒 <b>Загляните в наш канал %s!</b>\n\nПодпишитесь за пару секунд — внутри свежие анонсы и бонусы, а сразу после откроется главное меню.", b.Channel),
				fmt.Sprintf("👋 <b>Почти готово, {first_name}!</b>\n\nДоступ к боту «%s» открывается подписчикам канала %s. Нажмите кнопку ниже и вернитесь сюда:", b.Brand, b.Channel),
			},
			"sales": {
				fmt.Sprintf("🎁 <b>Доступ + закрытые офферы — только для подписчиков %s!</b>\n\nПодпишитесь прямо сейчас, чтобы забрать стартовые бонусы и открыть каталог:", b.Channel),
				fmt.Sprintf("🔥 <b>Остался 1 шаг до доступа!</b>\n\nПодпишитесь на %s, нажмите «Проверить» — и мгновенно откроется витрина «%s».", b.Channel, b.Brand),
			},
			"bold": {
				fmt.Sprintf("⚡ <b>Вход для своих — подпишись на %s!</b>\n\nДва клика, ноль лишней возни. Подписался — жми проверку и погнали:", b.Channel),
				fmt.Sprintf("🚀 <b>Без подписки на %s дальше не пустим!</b>\n\nЗалетай в канал, лови инсайды и жми кнопку проверки ниже:", b.Channel),
			},
			"formal": {
				fmt.Sprintf("🔒 <b>Подтверждение подписки на %s</b>\n\nДля продолжения работы с сервисом «%s» подпишитесь на официальный канал и нажмите кнопку проверки.", b.Channel, b.Brand),
				fmt.Sprintf("ℹ️ <b>Требуется подписка на канал %s</b>\n\nПосле подписки нажмите «Проверить подписку» для перехода в главное меню.", b.Channel),
			},
		})

		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_sub_check",
				Type:     "condition",
				Position: store.Position{X: 400, Y: 220},
				Data: store.FlowNodeData{
					Label:           "Проверка подписки " + b.Channel,
					Check:           "sub_channel",
					ChannelUsername: b.Channel,
				},
			},
			store.FlowNode{
				ID:       "n_sub_ask",
				Type:     "message",
				Position: store.Position{X: 400, Y: 470},
				Data: store.FlowNodeData{
					Label: "Экран подписки " + b.Channel,
					Text:  subPrompt,
					Buttons: []store.FlowButton{
						{ID: "b_sub_url", Text: "📢 Подписаться на " + b.Channel, Kind: "url", URL: "https://t.me/" + strings.TrimPrefix(b.Channel, "@")},
						{ID: "b_sub_recheck", Text: "🔄 Проверить подписку", Kind: "next"},
					},
				},
			},
		)
		edges = append(edges,
			styledEdge("e_start_sub", "n_start", "out", "n_sub_check", "#6366f1", "Старт", true),
			styledEdge("e_sub_yes", "n_sub_check", "yes", "n_menu", "#10b981", "Подписан ✓", true),
			styledEdge("e_sub_no", "n_sub_check", "no", "n_sub_ask", "#ef4444", "Нет подписки", false),
			styledEdge("e_sub_loop", "n_sub_ask", "btn:b_sub_recheck", "n_sub_check", "#0ea5e9", "Повтор", false),
		)
		buildLog = append(buildLog, fmt.Sprintf("Добавляем проверку подписки на канал %s", b.Channel))
		summaryParts = append(summaryParts, "Подписка "+b.Channel)
	} else {
		edges = append(edges, styledEdge("e_start_menu", "n_start", "out", "n_menu", "#e11d48", "Запуск", true))
	}

	// Build menu buttons dynamically based on active branches
	var menuButtons []store.FlowButton
	branchX := menuX + 400.0
	leafX := branchX + 400.0
	curY := 20.0

	// Decide branch budget so total nodes land cleanly in 7..11 (or up to 12 for rich multi-feature specs)
	includeLead := b.WantLeadForm
	includeShop := b.WantShop
	includeChannel := b.WantChannelPost || b.WantReviews
	includeRoulette := b.WantRoulette
	includeAnon := b.WantAnon
	includeRef := b.WantRef
	includeDBRead := b.WantDB && !includeLead && !includeChannel

	if includeLead {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_lead",
			Text: leadButtonLabel(b.Niche, b.Tone),
			Kind: "next",
		})
	}
	if includeShop {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_buy",
			Text: fmt.Sprintf("⭐ %s (%d ⭐)", truncateRunesSimple(productTitle, 26), b.StarsPrice),
			Kind: "next",
		})
	}
	if includeChannel {
		btnText := "📢 Предложить пост в канал"
		if b.WantReviews {
			btnText = "⭐ Оставить отзыв в канал"
		}
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_chan",
			Text: btnText,
			Kind: "next",
		})
	}
	if includeDBRead {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_db_view",
			Text: "🗄 Записи из таблицы " + b.DBTable,
			Kind: "next",
		})
	}
	if includeRoulette {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_spin",
			Text: fmt.Sprintf("🎰 Рулетка скидок (%d%%)", b.Chance),
			Kind: "next",
		})
	}
	if includeAnon {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_anon",
			Text: "🕵️ Анонимный вопрос",
			Kind: "next",
		})
	}
	if includeRef {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_ref",
			Text: "🎁 Бонусы и рефералы",
			Kind: "next",
		})
	}
	menuButtons = append(menuButtons, store.FlowButton{
		ID:   "b_ai",
		Text: "🤖 ИИ-Консультант 24/7",
		Kind: "next",
	})
	if b.WantMiniApp && miniAppURL != "" {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_webapp",
			Text: "📱 Открыть Mini App",
			Kind: "webapp",
			URL:  miniAppURL,
		})
	}

	nodes = append(nodes, store.FlowNode{
		ID:       "n_menu",
		Type:     "message",
		Position: store.Position{X: menuX, Y: 220},
		Data: store.FlowNodeData{
			Label:    "Главное меню: " + b.Brand,
			Text:     menuCopy,
			EffectID: "5104841245755180586",
			Buttons:  menuButtons,
		},
	})
	buildLog = append(buildLog, fmt.Sprintf("Создаём кубик «Главное меню: %s» (%d кнопок)", b.Brand, len(menuButtons)))
	summaryParts = append(summaryParts, "Главное меню")

	// Branch 1: Lead / Booking Capture -> DB Insert (if bookings/DB) -> Owner Alert Webhook -> Confirmation
	if includeLead {
		leadY := curY
		curY += 220

		promptText, okText, noteTpl := composeLeadCopy(b, variant)
		leadVar := "booking_details"
		if b.Niche != "barbershop" && b.Niche != "beauty" && b.Niche != "fitness" && b.Niche != "auto" {
			leadVar = "client_request"
		}

		nodes = append(nodes, store.FlowNode{
			ID:       "n_lead_in",
			Type:     "input",
			Position: store.Position{X: branchX, Y: leadY},
			Data: store.FlowNodeData{
				Label:          leadNodeLabel(b.Niche),
				PromptText:     promptText,
				Variable:       leadVar,
				InputKind:      "text",
				ForwardToOwner: true,
				AsTicket:       true,
			},
		})
		edges = append(edges, styledEdge("e_menu_lead", "n_menu", "btn:b_lead", "n_lead_in", "#0ea5e9", "Запись", true))
		buildLog = append(buildLog, fmt.Sprintf("Добавляем кубик «%s» для сбора данных клиента", leadNodeLabel(b.Niche)))

		prevID := "n_lead_in"
		nextX := leafX
		if b.WantDB || b.DBTable == "bookings" {
			nodes = append(nodes, store.FlowNode{
				ID:       "n_lead_db",
				Type:     "db_action",
				Position: store.Position{X: nextX, Y: leadY},
				Data: store.FlowNodeData{
					Label:        "Запись в БД " + b.DBTable,
					DBTable:      b.DBTable,
					DBOp:         "insert",
					DBFieldKey:   "request",
					DBFieldValue: "{user_answer}",
				},
			})
			edges = append(edges, styledEdge("e_lead_db", prevID, "out", "n_lead_db", "#6366f1", "В БД", true))
			buildLog = append(buildLog, fmt.Sprintf("Подключаем запись заявок в таблицу БД «%s»", b.DBTable))
			prevID = "n_lead_db"
			nextX += 380
		}

		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_lead_wh",
				Type:     "webhook",
				Position: store.Position{X: nextX, Y: leadY},
				Data: store.FlowNodeData{
					Label:        "Уведомление владельцу",
					NotifyOwner:  true,
					NoteTemplate: noteTpl,
				},
			},
			store.FlowNode{
				ID:       "n_lead_ok",
				Type:     "message",
				Position: store.Position{X: nextX + 380, Y: leadY},
				Data: store.FlowNodeData{
					Label:    "Подтверждение заявки",
					Text:     okText,
					EffectID: "5046509860389126442",
					Buttons: []store.FlowButton{
						{ID: "b_lead_home", Text: "⬅️ В главное меню", Kind: "next"},
					},
				},
			},
		)
		edges = append(edges,
			styledEdge("e_lead_wh", prevID, "out", "n_lead_wh", "#10b981", "Алерт", true),
			styledEdge("e_wh_ok", "n_lead_wh", "out", "n_lead_ok", "#10b981", "Готово", false),
			styledEdge("e_lead_back", "n_lead_ok", "btn:b_lead_home", "n_menu", "#64748b", "Меню", false),
		)
		buildLog = append(buildLog, "Настраиваем мгновенное уведомление владельцу и экран подтверждения")
		summaryParts = append(summaryParts, "Запись в БД "+b.DBTable)
	}

	// Branch 2: Stars Payment + Auto-Delivery
	if includeShop && len(nodes) <= 9 {
		payY := curY
		curY += 220

		delivText := composeDeliveryCopy(b, productTitle, variant)
		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_pay",
				Type:     "payment",
				Position: store.Position{X: branchX, Y: payY},
				Data: store.FlowNodeData{
					Label:        fmt.Sprintf("Оплата (%d ⭐ / %d ₽)", b.StarsPrice, b.RubPrice),
					ProductTitle: productTitle,
					ProductDesc:  productDesc,
					StarsAmount:  b.StarsPrice,
					RubAmount:    b.RubPrice,
					PayProviders: []string{"stars", "cryptobot", "xrocket"},
					CryptoAmount: fmt.Sprintf("%.2f", float64(b.RubPrice)/92.0),
					CryptoAsset:  "USDT",
				},
			},
			store.FlowNode{
				ID:       "n_delivery",
				Type:     "delivery",
				Position: store.Position{X: leafX, Y: payY},
				Data: store.FlowNodeData{
					Label:        "Автовыдача: " + truncateRunesSimple(productTitle, 22),
					DeliveryMode: "stock_list",
					StockItems:   stockSamples,
					DeliveryText: delivText,
				},
			},
		)
		edges = append(edges,
			styledEdge("e_menu_pay", "n_menu", "btn:b_buy", "n_pay", "#e11d48", "Оплата", true),
			styledEdge("e_pay_ok", "n_pay", "paid", "n_delivery", "#10b981", "Оплачено ⭐", true),
			styledEdge("e_pay_cancel", "n_pay", "cancel", "n_menu", "#ef4444", "Отмена", false),
		)
		if len(nodes) <= 9 {
			nodes = append(nodes, store.FlowNode{
				ID:       "n_stock_alert",
				Type:     "webhook",
				Position: store.Position{X: leafX + 380, Y: payY + 90},
				Data: store.FlowNodeData{
					Label:        "Алерт владельцу (склад 0)",
					NotifyOwner:  true,
					NoteTemplate: fmt.Sprintf("⚠️ В боте «%s» (@{bot_username}) закончились позиции автовыдачи после оплаты от {first_name} (@{username})!", b.Brand),
				},
			})
			edges = append(edges, styledEdge("e_deliv_empty", "n_delivery", "empty", "n_stock_alert", "#f59e0b", "Склад 0", false))
		}
		buildLog = append(buildLog, fmt.Sprintf("Подключаем оплату Telegram Stars (%d ⭐) и автовыдачу со склада", b.StarsPrice))
		summaryParts = append(summaryParts, fmt.Sprintf("Оплата %d ⭐ + Автовыдача", b.StarsPrice))
	}

	// Branch 3: Channel Reviews / Submissions -> Moderation Channel Post
	if includeChannel && len(nodes) <= 10 {
		chY := curY
		curY += 210

		inLabel := "Ввод поста подписчика"
		inPrompt := fmt.Sprintf("✍️ <b>Пришлите новость или материал для канала %s:</b>\nМодератор проверит и опубликует в один клик.", b.Channel)
		chanLabel := "Модерация в " + b.Channel
		btnLabel := "✍️ Предложить пост"
		postTpl := "📢 <b>Новая публикация от подписчика:</b>\n\n{user_answer}\n\n👤 Автор: {first_name} (@{username})"
		if b.WantReviews {
			inLabel = "Сбор отзыва клиента"
			inPrompt = pickByTone(b.Tone, variant, map[string][]string{
				"friendly": {fmt.Sprintf("⭐ <b>Как вам визит в %s, {first_name}?</b>\n\nНапишите пару слов об опыте — мы сохраним отзыв и опубликуем его в %s!", b.Brand, b.Channel)},
				"sales":    {fmt.Sprintf("💬 <b>Оставьте честный отзыв о %s — и получите +10 бонусных баллов!</b>\n\nНапишите ваш отзыв одним сообщением:", b.Brand)},
				"bold":     {fmt.Sprintf("🔥 <b>Понравилось в %s? Расскажи всем в %s!</b>\n\nКидай отзыв прямо сюда — без лишних анкет:", b.Brand, b.Channel)},
				"formal":   {fmt.Sprintf("📝 <b>Обратная связь о качестве сервиса «%s»</b>\n\nПожалуйста, напишите ваш отзыв — после модерации он появится в канале %s.", b.Brand, b.Channel)},
			})
			chanLabel = "Отзывы в канал " + b.Channel
			btnLabel = "⭐ Оставить свой отзыв"
			postTpl = fmt.Sprintf("⭐ <b>Новый отзыв о %s</b>\n\n<blockquote>{user_answer}</blockquote>\n\n👤 Клиент: {first_name}", b.Brand)
		}

		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_chan_in",
				Type:     "input",
				Position: store.Position{X: branchX, Y: chY},
				Data: store.FlowNodeData{
					Label:      inLabel,
					PromptText: inPrompt,
					Variable:   "channel_submission",
					InputKind:  "text",
				},
			},
			store.FlowNode{
				ID:       "n_chan_post",
				Type:     "channel_post",
				Position: store.Position{X: leafX, Y: chY},
				Data: store.FlowNodeData{
					Label:             chanLabel,
					ChannelTarget:     b.Channel,
					PostMode:          "moderation",
					PostTemplate:      postTpl,
					ChannelButtonText: btnLabel,
				},
			},
		)
		edges = append(edges,
			styledEdge("e_menu_chan", "n_menu", "btn:b_chan", "n_chan_in", "#f59e0b", "В канал", true),
			styledEdge("e_chan_mod", "n_chan_in", "out", "n_chan_post", "#10b981", "Модерация", true),
		)
		buildLog = append(buildLog, fmt.Sprintf("Соединяем приём текстов с модерацией и публикацией в %s", b.Channel))
		summaryParts = append(summaryParts, "Канал "+b.Channel)
	}

	// Branch 3b: Standalone DB viewer if requested without lead/channel
	if includeDBRead && len(nodes) <= 10 {
		dbY := curY
		curY += 190
		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_db_read",
				Type:     "db_action",
				Position: store.Position{X: branchX, Y: dbY},
				Data: store.FlowNodeData{
					Label:     "Чтение БД " + b.DBTable,
					DBTable:   b.DBTable,
					DBOp:      "find_latest",
					ResultVar: "db_result",
				},
			},
			store.FlowNode{
				ID:       "n_db_out",
				Type:     "message",
				Position: store.Position{X: leafX, Y: dbY},
				Data: store.FlowNodeData{
					Label: "Вывод записей БД",
					Text:  fmt.Sprintf("🗄 <b>Свежие записи из таблицы «%s»:</b>\n\n{db_result}", b.DBTable),
					Buttons: []store.FlowButton{
						{ID: "b_db_home", Text: "⬅️ В меню", Kind: "next"},
					},
				},
			},
		)
		edges = append(edges,
			styledEdge("e_menu_db", "n_menu", "btn:b_db_view", "n_db_read", "#6366f1", "БД", false),
			styledEdge("e_db_show", "n_db_read", "out", "n_db_out", "#10b981", "Записи", false),
			styledEdge("e_db_empty", "n_db_read", "empty", "n_db_out", "#64748b", "Пусто", false),
			styledEdge("e_db_back", "n_db_out", "btn:b_db_home", "n_menu", "#64748b", "Меню", false),
		)
		buildLog = append(buildLog, fmt.Sprintf("Добавляем чтение таблицы БД «%s»", b.DBTable))
	}

	// Branch 4: Roulette / Random Promo
	if includeRoulette && len(nodes) <= 10 {
		spinY := curY
		curY += 220
		promoCode := fmt.Sprintf("BONUS-%d-%s", b.Chance, strings.ToUpper(store.RandomHex(2)))
		winCopy := pickByTone(b.Tone, variant, map[string][]string{
			"friendly": {fmt.Sprintf("🎉 <b>Ура, {first_name}! Удача на вашей стороне!</b>\n\nЛовите персональный промокод в «%s»:\n<code>{item}</code>", b.Brand)},
			"sales":    {fmt.Sprintf("🔥 <b>Вы выиграли спецскидку %d%% в «%s»!</b>\n\nАктивируйте промокод прямо сейчас, пока действует акция:\n<code>{item}</code>", b.Chance, b.Brand)},
			"bold":     {fmt.Sprintf("💥 <b>ДЖЕКПОТ, {first_name}! Ты выбил главный приз!</b>\n\nЗабирай секретный код «%s»:\n<code>{item}</code>", b.Brand)},
			"formal":   {fmt.Sprintf("🎁 <b>Поздравляем, {first_name}!</b>\n\nВаш индивидуальный промокод на привилегию в «%s»:\n<code>{item}</code>", b.Brand)},
		})
		loseCopy := pickByTone(b.Tone, variant, map[string][]string{
			"friendly": {"🎲 Сегодня фортуна прошла совсем рядом! Возвращайтесь в меню или пригласите друга — и попробуем снова."},
			"sales":    {"⚡ В этот раз до суперприза не хватило одного шага — но в главном меню уже ждёт лучшее предложение дня!"},
			"bold":     {"🎲 Мимо! Но не тормози — забирай бонусы в главном меню и залетай на второй заход."},
			"formal":   {"ℹ️ В текущем розыгрыше приз не выпал. Вы можете вернуться в главное меню и воспользоваться актуальными предложениями."},
		})

		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_random",
				Type:     "random",
				Position: store.Position{X: branchX, Y: spinY},
				Data: store.FlowNodeData{
					Label:         fmt.Sprintf("Рулетка (%d%% шанс)", b.Chance),
					ChancePercent: b.Chance,
				},
			},
			store.FlowNode{
				ID:       "n_win_promo",
				Type:     "delivery",
				Position: store.Position{X: leafX, Y: spinY - 40},
				Data: store.FlowNodeData{
					Label:        "Выдача промокода",
					DeliveryMode: "reusable",
					StockItems:   []string{promoCode},
					DeliveryText: winCopy,
				},
			},
			store.FlowNode{
				ID:       "n_lose_msg",
				Type:     "message",
				Position: store.Position{X: leafX, Y: spinY + 110},
				Data: store.FlowNodeData{
					Label: "Ответ при промахе",
					Text:  loseCopy,
					Buttons: []store.FlowButton{
						{ID: "b_lose_home", Text: "⬅️ В меню", Kind: "next"},
					},
				},
			},
		)
		edges = append(edges,
			styledEdge("e_menu_spin", "n_menu", "btn:b_spin", "n_random", "#f59e0b", "Рулетка", true),
			styledEdge("e_spin_win", "n_random", "win", "n_win_promo", "#10b981", "Приз 🎉", true),
			styledEdge("e_spin_lose", "n_random", "lose", "n_lose_msg", "#64748b", "Мимо", false),
			styledEdge("e_lose_back", "n_lose_msg", "btn:b_lose_home", "n_menu", "#64748b", "Меню", false),
		)
		buildLog = append(buildLog, fmt.Sprintf("Подключаем рулетку скидок (%d%%) и автовыдачу промокодов", b.Chance))
		summaryParts = append(summaryParts, fmt.Sprintf("Рулетка %d%%", b.Chance))
	}

	// Branch 5: Anonymous Hub
	if includeAnon && len(nodes) <= 10 {
		anonY := curY
		curY += 180
		nodes = append(nodes, store.FlowNode{
			ID:       "n_anon",
			Type:     "anon_hub",
			Position: store.Position{X: branchX, Y: anonY},
			Data: store.FlowNodeData{
				Label:            "Анонимные вопросы (49 ⭐)",
				RevealPriceStars: 49,
				IntroText:        fmt.Sprintf("🕵️ <b>Анонимные сообщения в «%s»</b>\n\nНапишите любой вопрос — автор останется в тайне.\n🔗 Ваша личная ссылка:\n<code>{anon_link}</code>", b.Brand),
			},
		})
		edges = append(edges, styledEdge("e_menu_anon", "n_menu", "btn:b_anon", "n_anon", "#ec4899", "Анонимки", false))
		buildLog = append(buildLog, "Добавляем модуль анонимных вопросов с деаноном в Stars")
		summaryParts = append(summaryParts, "Анонимки")
	}

	// Branch 6: CRM & Referrals (also auto-added if total nodes < 6 to keep graph rich)
	if (includeRef || len(nodes) < 6) && len(nodes) <= 10 {
		refY := curY
		curY += 180
		// Ensure button exists on n_menu if we auto-included ref
		if !includeRef {
			for i := range nodes {
				if nodes[i].ID == "n_menu" {
					nodes[i].Data.Buttons = append(nodes[i].Data.Buttons, store.FlowButton{
						ID:   "b_ref",
						Text: "🎁 Бонусы и рефералы",
						Kind: "next",
					})
				}
			}
		}
		nodes = append(nodes, store.FlowNode{
			ID:       "n_crm_ref",
			Type:     "tag_crm",
			Position: store.Position{X: branchX, Y: refY},
			Data: store.FlowNodeData{
				Label:            "CRM-теги и рефералы",
				AddTag:           "клиент_" + b.Niche,
				PointsDelta:      10,
				SendReferralCard: true,
			},
		})
		edges = append(edges, styledEdge("e_menu_ref", "n_menu", "btn:b_ref", "n_crm_ref", "#a855f7", "Бонусы", false))
		if includeShop {
			edges = append(edges, styledEdge("e_deliv_crm", "n_delivery", "out", "n_crm_ref", "#a855f7", "+10 баллов", false))
		}
		buildLog = append(buildLog, "Подключаем CRM-тегирование и реферальную программу (+10 баллов)")
		summaryParts = append(summaryParts, "CRM + Рефералы")
	}

	// Ensure every generated blueprint has at least 7 connected nodes for a rich, ready-to-launch experience
	if len(nodes) < 7 {
		aboutY := curY
		curY += 190
		for i := range nodes {
			if nodes[i].ID == "n_menu" {
				nodes[i].Data.Buttons = append(nodes[i].Data.Buttons, store.FlowButton{
					ID:   "b_about",
					Text: "ℹ️ О сервисе и условиях",
					Kind: "next",
				})
			}
		}
		aboutCopy := pickByTone(b.Tone, variant, map[string][]string{
			"friendly": {fmt.Sprintf("ℹ️ <b>О проекте «%s»</b>\n\n• Работаем 24/7 прямо в Telegram\n• Канал и новости: %s\n• Бонусная система: +10 баллов за друзей\n\nЕсли остались вопросы — загляните к ИИ-консультанту!", b.Brand, b.Channel)},
			"sales":    {fmt.Sprintf("💎 <b>Почему выбирают «%s»?</b>\n\n• Автоматическое оформление за 15 секунд\n• Прозрачные цены от %d ⭐ (%d ₽)\n• Поддержка и гарантия 24/7", b.Brand, b.StarsPrice, b.RubPrice)},
			"bold":     {fmt.Sprintf("⚡ <b>Коротко про «%s»</b>\n\nНикакой воды: быстро, чётко и в один клик прямо в Telegram. Все апдейты — в %s.", b.Brand, b.Channel)},
			"formal":   {fmt.Sprintf("📋 <b>Сведения о сервисе «%s»</b>\n\nРежим работы: круглосуточно (24/7).\nОфициальный информационный канал: %s.", b.Brand, b.Channel)},
		})
		nodes = append(nodes, store.FlowNode{
			ID:       "n_about",
			Type:     "message",
			Position: store.Position{X: branchX, Y: aboutY},
			Data: store.FlowNodeData{
				Label: "О сервисе: " + b.Brand,
				Text:  aboutCopy,
				Buttons: []store.FlowButton{
					{ID: "b_about_home", Text: "⬅️ В главное меню", Kind: "next"},
				},
			},
		})
		edges = append(edges,
			styledEdge("e_menu_about", "n_menu", "btn:b_about", "n_about", "#0ea5e9", "О сервисе", false),
			styledEdge("e_about_back", "n_about", "btn:b_about_home", "n_menu", "#64748b", "Назад", false),
		)
		buildLog = append(buildLog, fmt.Sprintf("Добавляем информационный экран «О сервисе: %s»", b.Brand))
	}

	if len(nodes) < 6 {
		supY := curY
		curY += 190
		for i := range nodes {
			if nodes[i].ID == "n_menu" {
				nodes[i].Data.Buttons = append(nodes[i].Data.Buttons, store.FlowButton{
					ID:   "b_support",
					Text: "💬 Связаться с оператором",
					Kind: "next",
				})
			}
		}
		nodes = append(nodes, store.FlowNode{
			ID:       "n_support_in",
			Type:     "input",
			Position: store.Position{X: branchX, Y: supY},
			Data: store.FlowNodeData{
				Label:          "Быстрый тикет оператору",
				PromptText:     fmt.Sprintf("💬 <b>Напишите ваш вопрос для команды «%s»</b> — оператор получит тикет мгновенно:", b.Brand),
				Variable:       "support_ticket",
				InputKind:      "text",
				ForwardToOwner: true,
				AsTicket:       true,
			},
		})
		edges = append(edges, styledEdge("e_menu_sup", "n_menu", "btn:b_support", "n_support_in", "#0ea5e9", "Поддержка", false))
		buildLog = append(buildLog, "Добавляем блок прямой связи с оператором (тикеты)")
	}

	// Branch 7: AI Consultant 24/7 (always included!)
	aiY := curY
	kbLines := []string{
		fmt.Sprintf("Бренд / проект: %s (%s).", b.Brand, b.NicheTitle),
		fmt.Sprintf("Главное предложение: %s — %d ⭐ (или %d ₽).", productTitle, b.StarsPrice, b.RubPrice),
		fmt.Sprintf("Официальный канал: %s.", b.Channel),
		"Поддержка и ответы: работаем 24/7 прямо в Telegram.",
	}
	if len(b.ExtractedItems) > 0 {
		kbLines = append(kbLines, "Позиции и цены: "+strings.Join(b.ExtractedItems, "; ")+".")
	}
	if b.WantRoulette {
		kbLines = append(kbLines, fmt.Sprintf("Акция: рулетка скидок с шансом выигрыша %d%%.", b.Chance))
	}

	aiIntro := pickByTone(b.Tone, variant, map[string][]string{
		"friendly": {fmt.Sprintf("🤖 <b>Привет, {first_name}! Я ИИ-помощник «%s».</b>\n\nСпрашивайте про услуги, цены, запись или бонусы — отвечу за секунду!", b.Brand)},
		"sales":    {fmt.Sprintf("🤖 <b>ИИ-эксперт «%s» на связи!</b>\n\nПодберу лучший вариант под вашу задачу, подскажу актуальную цену и помогу оформить за 30 секунд:", b.Brand)},
		"bold":     {fmt.Sprintf("⚡ <b>На связи ИИ-консультант «%s» — без скриптов и ожидания!</b>\n\nКидай любой вопрос, разберём по делу прямо сейчас:", b.Brand)},
		"formal":   {fmt.Sprintf("🤖 <b>Интеллектуальный консультант «%s»</b>\n\nЗадайте ваш вопрос в свободной форме — я предоставлю точную информацию по услугам и условиям.", b.Brand)},
	})

	nodes = append(nodes, store.FlowNode{
		ID:       "n_ai",
		Type:     "ai",
		Position: store.Position{X: branchX, Y: aiY},
		Data: store.FlowNodeData{
			Label:         "ИИ-Консультант: " + b.Brand,
			Text:          aiIntro,
			SystemPrompt:  fmt.Sprintf("Ты ИИ-консультант проекта «%s» (%s). Общайся на русском языке в %s стиле, помогай с выбором, записью и оплатой.", b.Brand, b.NicheTitle, toneLabelRu(b.Tone)),
			KnowledgeBase: strings.Join(kbLines, "\n"),
			AIProvider:    "platform",
			AIModel:       "gpt-4o-mini",
			AITemperature: 0.7,
			AIMaxHistory:  8,
		},
	})
	edges = append(edges, styledEdge("e_menu_ai", "n_menu", "btn:b_ai", "n_ai", "#6366f1", "ИИ 24/7", false))
	buildLog = append(buildLog, fmt.Sprintf("Настраиваем блок «ИИ-Консультант: %s» с памятью диалога", b.Brand))
	summaryParts = append(summaryParts, "ИИ 24/7")

	// Build tailored triggers
	triggers := []store.KeywordTrigger{
		{
			ID:        "tr_1",
			Keyword:   "прайс",
			MatchMode: "contains",
			ReplyText: fmt.Sprintf("💎 <b>%s — актуальные условия:</b>\n• %s: <b>%d ⭐</b> (%d ₽)\nНажмите /start для быстрого оформления!", b.Brand, productTitle, b.StarsPrice, b.RubPrice),
		},
		{
			ID:           "tr_2",
			Keyword:      "помощь",
			MatchMode:    "contains",
			TargetNodeID: "n_ai",
		},
	}
	if includeLead {
		triggers = append(triggers, store.KeywordTrigger{
			ID:           "tr_3",
			Keyword:      "запис",
			MatchMode:    "contains",
			TargetNodeID: "n_lead_in",
		})
	} else if includeShop {
		triggers = append(triggers, store.KeywordTrigger{
			ID:           "tr_3",
			Keyword:      "купить",
			MatchMode:    "contains",
			TargetNodeID: "n_pay",
		})
	}
	if includeChannel {
		kw := "предлож"
		if b.WantReviews {
			kw = "отзыв"
		}
		triggers = append(triggers, store.KeywordTrigger{
			ID:           "tr_4",
			Keyword:      kw,
			MatchMode:    "contains",
			TargetNodeID: "n_chan_in",
		})
	}

	// Prune any menu "next" buttons or trigger targets that were skipped due to node budget
	nodeIDs := make(map[string]bool, len(nodes))
	for _, n := range nodes {
		nodeIDs[n.ID] = true
	}
	menuHandles := make(map[string]bool)
	for _, e := range edges {
		if e.Source == "n_menu" {
			menuHandles[e.SourceHandle] = true
		}
	}
	for i := range nodes {
		if nodes[i].ID == "n_menu" {
			var validBtns []store.FlowButton
			for _, btn := range nodes[i].Data.Buttons {
				if btn.Kind == "next" || btn.Kind == "" {
					if !menuHandles["btn:"+btn.ID] {
						continue
					}
				}
				validBtns = append(validBtns, btn)
			}
			nodes[i].Data.Buttons = validBtns
			break
		}
	}
	var validTriggers []store.KeywordTrigger
	for _, tr := range triggers {
		if tr.TargetNodeID != "" && !nodeIDs[tr.TargetNodeID] {
			continue
		}
		validTriggers = append(validTriggers, tr)
	}
	triggers = validTriggers

	fg := store.FlowGraph{Nodes: nodes, Edges: edges}
	layoutFlowBFS(&fg)

	buildLog = append(buildLog, fmt.Sprintf("Соединяем %d цветных стрелок и активируем %d ключевых триггера", len(fg.Edges), len(triggers)))
	summary := fmt.Sprintf("Собран сценарий «%s» (%d кубиков, %d связей, стиль: %s): %s", b.Brand, len(fg.Nodes), len(fg.Edges), toneLabelRu(b.Tone), strings.Join(summaryParts, " → "))
	reply := fmt.Sprintf("✅ Бот «%s» собран! Добавлено %d кубиков, %d цветных связей и %d триггеров в %s стиле.", b.Brand, len(fg.Nodes), len(fg.Edges), len(triggers), toneLabelRu(b.Tone))

	return BuildResult{
		ModelUsed:     engine.BuiltinEngineLabel,
		IsRealLLM:     false,
		SuggestedName: b.Brand,
		Summary:       summary,
		Reply:         reply,
		BuildLog:      buildLog,
		Flow:          fg,
		Triggers:      triggers,
	}
}

// CopywriteBlock generates fresh, rich Russian Telegram HTML test copy for any single block (FREE).
func CopywriteBlock(ctx context.Context, creds engine.AICredentials, req CopywriteRequest) CopywriteResult {
	tone := normalizeTone(req.Tone)
	nodeType := strings.ToLower(strings.TrimSpace(req.NodeType))
	if nodeType == "" {
		nodeType = "message"
	}
	label := strings.TrimSpace(req.Label)
	if label == "" {
		label = "Экран бота"
	}
	botName := strings.TrimSpace(req.BotName)
	if botName == "" {
		botName = "нашего сервиса"
	}
	ctxHint := strings.TrimSpace(req.Context)

	if creds.IsRealLLM {
		sys := fmt.Sprintf(`Ты копирайтер Telegram-ботов. Напиши ОДИН свежий, живой, готовый текст сообщения для блока типа "%s" в %s стиле.
Используй аккуратный Telegram HTML: <b>, <i>, <code>, списки (•), переменную {first_name}, можно 1 тег <tg-emoji emoji-id="5368324170671202286">🔥</tg-emoji>.
Никаких пояснений, кавычек вокруг ответа или markdown — верни только готовый текст сообщения.`, nodeType, toneLabelRu(tone))

		userMsg := fmt.Sprintf("Бот: %s\nНазвание блока: %s\nКонтекст: %s", botName, label, ctxHint)
		if strings.TrimSpace(req.CurrentText) != "" {
			userMsg += "\nТекущий текст (придумай ДРУГОЙ, более яркий вариант, не повторяй его дословно):\n" + req.CurrentText
		}
		if reply, err := engine.CallChatCompletion(ctx, creds, []engine.ChatMessage{
			{Role: "system", Content: sys},
			{Role: "user", Content: userMsg},
		}, 0.9, 420, false); err == nil && strings.TrimSpace(reply) != "" {
			return CopywriteResult{
				Text:      strings.TrimSpace(reply),
				ModelUsed: creds.EngineLabel(),
				IsRealLLM: true,
			}
		}
	}

	candidates := builtinCopyCandidates(nodeType, tone, label, botName, ctxHint)
	chosen := pickFreshCandidate(candidates, req.CurrentText)
	return CopywriteResult{
		Text:      chosen,
		ModelUsed: engine.BuiltinEngineLabel,
		IsRealLLM: false,
	}
}

func builtinCopyCandidates(nodeType, tone, label, botName, ctxHint string) []string {
	topicLine := ""
	if ctxHint != "" {
		topicLine = fmt.Sprintf("\n<i>Фокус: %s</i>", ctxHint)
	}

	switch nodeType {
	case "input":
		switch tone {
		case "sales":
			return []string{
				fmt.Sprintf("⚡ <b>%s — за 15 секунд!</b>\n\nНапишите ваш контакт или запрос одним сообщением, и мы сразу подготовим персональный расчёт от <b>%s</b>.%s", label, botName, topicLine),
				fmt.Sprintf("🎯 <b>{first_name}, зафиксируем ваш запрос!</b>\n\nОтправьте детали прямо в чат — менеджер <b>%s</b> ответит быстрее, чем остынет кофе.%s", botName, topicLine),
				fmt.Sprintf("🚀 <b>Последний шаг к результату</b>\n\nУкажите телефон, удобное время или задачу в следующем сообщении — приоритетная обработка включена!%s", topicLine),
			}
		case "bold":
			return []string{
				fmt.Sprintf("🔥 <b>{first_name}, кидай детали прямо сюда!</b>\n\nНикаких длинных форм на 10 страниц — напиши одним сообщением, что нужно, а команда <b>%s</b> уже в деле.%s", botName, topicLine),
				fmt.Sprintf("⚡ <b>Блок «%s» — погнали без лишних слов</b>\n\nСкинь контакт или задачу ответным сообщением — разберёмся быстро и чётко!%s", label, topicLine),
				fmt.Sprintf("💥 <b>Твой ход, {first_name}!</b>\n\nНапиши всё, что важно учесть для <b>%s</b> — примем в работу моментально.%s", botName, topicLine),
			}
		case "formal":
			return []string{
				fmt.Sprintf("📝 <b>%s</b>\n\nУважаемый(ая) {first_name}, пожалуйста, укажите ваши данные или суть обращения одним сообщением. Специалист <b>%s</b> свяжется с вами в ближайшее время.%s", label, botName, topicLine),
				fmt.Sprintf("📋 <b>Регистрация обращения — %s</b>\n\nОтправьте необходимую информацию в ответном сообщении. Все данные передаются по защищённому каналу.%s", botName, topicLine),
				fmt.Sprintf("ℹ️ <b>Запрос данных ({first_name})</b>\n\nВведите контактный номер или комментарий для обработки вашей заявки в системе <b>%s</b>.%s", botName, topicLine),
			}
		default: // friendly
			return []string{
				fmt.Sprintf("✍️ <b>{first_name}, расскажите пару слов!</b>\n\nНапишите в чат ваш запрос или контакт — команда <b>%s</b> бережно всё зафиксирует и скоро ответит 😊%s", botName, topicLine),
				fmt.Sprintf("💬 <b>%s</b>\n\nПросто отправьте сообщение прямо сюда — удобно, быстро и без лишних анкет. Мы всегда на связи!%s", label, topicLine),
				fmt.Sprintf("✨ <b>Почти готово, {first_name}!</b>\n\nНапишите удобное время, пожелания или номер телефона для <b>%s</b>, и мы сразу всё оформим.%s", botName, topicLine),
			}
		}

	case "delivery":
		switch tone {
		case "sales":
			return []string{
				fmt.Sprintf("<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Оплата прошла мгновенно, {first_name}!</b>\n\nВаш персональный доступ от <b>%s</b>:\n<code>{item}</code>\n\n• Активация за 1 клик\n• Сообщение защищено от пересылки%s", botName, topicLine),
				fmt.Sprintf("💎 <b>Отличный выбор! Заказ «%s» уже у вас</b>\n\nЛовите уникальный ключ:\n<code>{item}</code>\n\nСохраните его — и возвращайтесь за новыми бонусами!%s", label, topicLine),
				fmt.Sprintf("🎁 <b>Доступ открыт на 100%%!</b>\n\nВаш код активации в <b>%s</b>:\n<code>{item}</code>\n\nЕсли понадобится помощь с запуском — ИИ-поддержка всегда под рукой.%s", botName, topicLine),
			}
		case "bold":
			return []string{
				fmt.Sprintf("💥 <b>Готово, {first_name}! Забирай свой доступ!</b>\n\nТвой личный ключ от <b>%s</b>:\n<code>{item}</code>\n\nАктивируй прямо сейчас — всё летает 🚀%s", botName, topicLine),
				fmt.Sprintf("⚡ <b>Чётко и без задержек!</b>\n\nВот выдача по блоку «%s»:\n<code>{item}</code>\n\nСохраняй в избранное — второй раз этот код никому не уйдёт.%s", label, topicLine),
				fmt.Sprintf("🔥 <b>Посылка доставлена за секунду!</b>\n\n<code>{item}</code>\n\nПользуйся на полную вместе с <b>%s</b>!%s", botName, topicLine),
			}
		case "formal":
			return []string{
				fmt.Sprintf("✅ <b>Заказ успешно выполнен ({first_name})</b>\n\nВаш уникальный лицензионный ключ / доступ от <b>%s</b>:\n<code>{item}</code>\n\nБлагодарим за обращение.%s", botName, topicLine),
				fmt.Sprintf("📦 <b>Автоматическая выдача — %s</b>\n\nДанные доступа:\n<code>{item}</code>\n\nРекомендуем сохранить сообщение в надёжном месте.%s", label, topicLine),
				fmt.Sprintf("🔐 <b>Подтверждение выдачи</b>\n\nПерсональный идентификатор доступа <b>%s</b>:\n<code>{item}</code>%s", botName, topicLine),
			}
		default:
			return []string{
				fmt.Sprintf("🎉 <b>Ура, {first_name}! Всё готово!</b>\n\nВот ваш персональный ключ / доступ от <b>%s</b>:\n<code>{item}</code>\n\nЕсли появятся вопросы — просто напишите нам в чат 😊%s", botName, topicLine),
				fmt.Sprintf("🎁 <b>Подарок / заказ «%s» уже у вас в руках!</b>\n\nЗабирайте:\n<code>{item}</code>\n\nСпасибо, что выбираете <b>%s</b>!%s", label, botName, topicLine),
				fmt.Sprintf("✨ <b>Мгновенная доставка для {first_name}</b>\n\nВаш код:\n<code>{item}</code>\n\nСохраните его — сообщение защищено от копирования третьими лицами.%s", topicLine),
			}
		}

	case "ai":
		switch tone {
		case "bold":
			return []string{
				fmt.Sprintf("⚡ <b>ИИ-мозг «%s» на связи!</b>\n\nЗадавай любой вопрос — отвечаю по делу за секунду, без воды и «ожидайте на линии».%s", botName, topicLine),
				fmt.Sprintf("🤖 <b>Привет, {first_name}! Давай разберём твою задачу.</b>\n\nПиши прямо сюда — знаю всё про <b>%s</b>, цены и лайфхаки.%s", botName, topicLine),
				fmt.Sprintf("🔥 <b>Круглосуточный ИИ-эксперт «%s»</b>\n\nКидай вопрос в чат — подберу лучший вариант прямо сейчас!%s", botName, topicLine),
			}
		case "sales":
			return []string{
				fmt.Sprintf("🤖 <b>Подберу идеальное решение за 10 секунд, {first_name}!</b>\n\nНапишите ваш запрос — ИИ-консультант <b>%s</b> сравнит варианты, подскажет выгоду и поможет оформить.%s", botName, topicLine),
				fmt.Sprintf("💎 <b>Умный помощник «%s» 24/7</b>\n\nСпросите про тарифы, скидки или быстрый старт — отвечаю мгновенно!%s", botName, topicLine),
				fmt.Sprintf("✨ <b>Нужна подсказка перед заказом?</b>\n\nНапишите, что вы ищете — помогу выбрать оптимальный пакет в <b>%s</b>.%s", botName, topicLine),
			}
		case "formal":
			return []string{
				fmt.Sprintf("🤖 <b>Интеллектуальный ассистент «%s»</b>\n\nУважаемый(ая) {first_name}, задайте интересующий вас вопрос — система сформирует точный ответ на основе базы знаний.%s", botName, topicLine),
				fmt.Sprintf("ℹ️ <b>Консультационный центр %s (24/7)</b>\n\nПожалуйста, опишите ваш вопрос в одном сообщении.%s", botName, topicLine),
				fmt.Sprintf("📋 <b>Онлайн-консультант «%s»</b>\n\nГотов ответить на вопросы по услугам, стоимости и регламенту обслуживания.%s", botName, topicLine),
			}
		default:
			return []string{
				fmt.Sprintf("🤖 <b>Привет, {first_name}! Я ваш ИИ-помощник в «%s».</b>\n\nСпрашивайте о чём угодно — подскажу цены, условия и помогу сориентироваться!%s", botName, topicLine),
				fmt.Sprintf("✨ <b>%s на связи 24/7</b>\n\nНапишите ваш вопрос простыми словами — отвечу за пару секунд 😊%s", label, topicLine),
				fmt.Sprintf("💬 <b>Есть вопрос по «%s»?</b>\n\nПросто напишите его прямо сюда — я помню контекст диалога и помогу разобраться.%s", botName, topicLine),
			}
		}

	case "webhook":
		return []string{
			fmt.Sprintf("🔔 <b>Новая заявка в %s!</b>\n\n👤 Клиент: <b>{first_name}</b> (@{username})\n🆔 ID: <code>{tg_id}</code>\n💬 Детали: <code>{user_answer}</code>%s", botName, topicLine),
			fmt.Sprintf("🔥 <b>Горячий лид из блока «%s»!</b>\n\nИмя: <b>{first_name}</b> (@{username})\nСообщение: <blockquote>{user_answer}</blockquote>%s", label, topicLine),
			fmt.Sprintf("⚡ <b>Событие CRM (%s)</b>\n• Пользователь: {first_name} (@{username})\n• Данные: <code>{user_answer}</code>\n• Баллы: {points}%s", botName, topicLine),
		}

	case "channel_post":
		return []string{
			fmt.Sprintf("<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Новое сообщение в канале «%s»</b>\n\n<blockquote>{user_answer}</blockquote>\n\n👤 Автор: {first_name} (@{username})%s", botName, topicLine),
			fmt.Sprintf("📢 <b>%s — свежее от подписчика!</b>\n\n{user_answer}\n\n<i>Прислано через бота @{bot_username}</i>%s", label, topicLine),
			fmt.Sprintf("⭐ <b>Живой отклик от {first_name}</b>\n\n«{user_answer}»\n\nХотите поделиться своим? Жмите кнопку под постом!%s", topicLine),
		}

	case "anon_hub":
		return []string{
			fmt.Sprintf("🕵️ <b>Анонимные вопросы в «%s»</b>\n\nНапишите всё, что давно хотели спросить — имя отправителя скрыто!\n\n🔗 Ваша личная ссылка для Stories:\n<code>{anon_link}</code>%s", botName, topicLine),
			fmt.Sprintf("💌 <b>Тайное послание для {first_name}</b>\n\nОтправьте анонимное сообщение прямо сейчас — получатель увидит только текст.\nВаша ссылка: <code>{anon_link}</code>%s", topicLine),
			fmt.Sprintf("🎭 <b>Инкогнито-режим включён!</b>\n\nНапишите анонимный вопрос или признание в чат — и поделитесь своей ссылкой <code>{anon_link}</code> с друзьями.%s", topicLine),
		}

	default: // message and other display blocks
		switch tone {
		case "sales":
			return []string{
				fmt.Sprintf("<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>{first_name}, добро пожаловать в %s!</b>\n\n• Мгновенное оформление без звонков\n• Автоматическая выдача и прозрачные цены\n• Персональные бонусы: <b>{points} ⭐</b>\n\nВыберите раздел ниже и забирайте лучший вариант:%s", botName, topicLine),
				fmt.Sprintf("💎 <b>%s — всё, что нужно, в одном клике!</b>\n\nЭкономьте время с <b>%s</b>: актуальный каталог, быстрая оплата Stars и моментальная поддержка 24/7.\n\nНажмите на нужную кнопку ниже 👇%s", label, botName, topicLine),
				fmt.Sprintf("🚀 <b>Спецпредложение для {first_name} в «%s»!</b>\n\nВсё работает автоматически: выбрали → оплатили → получили результат за секунды.\n\nС чего начнём?%s", botName, topicLine),
			}
		case "bold":
			return []string{
				fmt.Sprintf("<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Привет, {first_name}! Ты в «%s» — погнали!</b>\n\nБез скучных меню и долгого ожидания:\n• Жми нужную кнопку\n• Забирай результат за пару кликов\n• Копи баллы (у тебя уже <b>{points}</b>) ⚡%s", botName, topicLine),
				fmt.Sprintf("💥 <b>%s — коротко и по делу</b>\n\nВсё самое сочное от <b>%s</b> собрано прямо здесь. Выбирай, что нужно, и действуй:%s", label, botName, topicLine),
				fmt.Sprintf("⚡ <b>{first_name}, добро пожаловать на борт «%s»!</b>\n\nМеньше слов — больше скорости. Тыкай в нужный раздел ниже 👇%s", botName, topicLine),
			}
		case "formal":
			return []string{
				fmt.Sprintf("🏛 <b>Добро пожаловать в официальный бот «%s», {first_name}.</b>\n\nДоступные разделы:\n• Актуальные услуги и тарифы\n• Онлайн-запись и оформление заказов\n• Круглосуточная консультация\n\nВыберите интересующий пункт меню ниже.%s", botName, topicLine),
				fmt.Sprintf("📋 <b>%s — информационная панель %s</b>\n\nВаш текущий бонусный баланс: <b>{points}</b>.\nПожалуйста, выберите действие с помощью кнопок ниже.%s", label, botName, topicLine),
				fmt.Sprintf("ℹ️ <b>Сервис «%s» приветствует вас, {first_name}.</b>\n\nВсе заявки и обращения обрабатываются автоматически в режиме 24/7. Выберите нужный раздел:%s", botName, topicLine),
			}
		default: // friendly
			return []string{
				fmt.Sprintf("<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Привет, {first_name}! Рады видеть в «%s» 😊</b>\n\nЗдесь всё устроено просто и уютно:\n• Выбирайте нужный раздел в меню\n• Задавайте вопросы ИИ-помощнику в любой момент\n• Копите бонусы (сейчас у вас <b>{points}</b>) ✨%s", botName, topicLine),
				fmt.Sprintf("✨ <b>%s — ваш удобный помощник в %s</b>\n\n{first_name}, мы собрали всё самое важное в пару кликов. Подскажите, чем помочь сегодня? 👇%s", label, botName, topicLine),
				fmt.Sprintf("👋 <b>Добро пожаловать в «%s», {first_name}!</b>\n\nБыстрая запись, понятные условия и заботливая поддержка 24/7. Выбирайте, с чего начнём:%s", botName, topicLine),
			}
		}
	}
}

func pickFreshCandidate(candidates []string, currentText string) string {
	if len(candidates) == 0 {
		return "✨ Привет, {first_name}! Выберите нужный раздел ниже:"
	}
	cur := strings.TrimSpace(currentText)
	var fresh []string
	for _, c := range candidates {
		if strings.TrimSpace(c) != cur {
			fresh = append(fresh, c)
		}
	}
	pool := fresh
	if len(pool) == 0 {
		pool = candidates
	}
	idx := secureRandInt(len(pool))
	return pool[idx]
}

// --- Helpers for Varied Dynamic Synthesis ---

func detectNicheOffer(b conversationBrief, variant int) (title, desc string, stock []string) {
	if len(b.ExtractedItems) > 0 {
		first := b.ExtractedItems[0]
		return first,
			fmt.Sprintf("Оформление позиции «%s» в %s с мгновенным подтверждением", first, b.Brand),
			[]string{
				fmt.Sprintf("PASS-%s-01", strings.ToUpper(store.RandomHex(2))),
				fmt.Sprintf("PASS-%s-02", strings.ToUpper(store.RandomHex(2))),
				fmt.Sprintf("PASS-%s-03", strings.ToUpper(store.RandomHex(2))),
			}
	}

	switch b.Niche {
	case "barbershop":
		titles := []string{"Предоплата стрижки / Борода", "Сертификат VIP-стрижка", "Комбо Стрижка + Борода"}
		return titles[variant%len(titles)],
			"Гарантированная бронь слота у топ-барбера и комплимент в зале",
			[]string{"BARBER-VIP-104", "BARBER-VIP-209", "BARBER-VIP-318", "BARBER-VIP-425"}
	case "beauty":
		titles := []string{"Сертификат Beauty VIP", "Бронь визита к топ-мастеру", "Пакет Уход + Маникюр"}
		return titles[variant%len(titles)],
			"Закрепление удобного времени у мастера и подарочный бонус",
			[]string{"BEAUTY-PASS-11", "BEAUTY-PASS-22", "BEAUTY-PASS-33", "BEAUTY-PASS-44"}
	case "vpn":
		titles := []string{"VPN VLESS (30 дней · 1 Гбит/с)", "Турбо VPN Премиум (NL/DE/FI)", "Личный ключ Outline / VLESS"}
		return titles[variant%len(titles)],
			"Безлимитный быстрый доступ без падения скорости с выдачей за 1 секунду",
			[]string{
				"vless://f1a2b3c4-nl-turbo@nl.edge.example:443#PRO-1",
				"vless://d5e6f7a8-de-turbo@de.edge.example:443#PRO-2",
				"vless://b9c0d1e2-fi-turbo@fi.edge.example:443#PRO-3",
				"vless://a3b4c5d6-se-turbo@se.edge.example:443#PRO-4",
			}
	case "course":
		titles := []string{"Полный доступ к курсу + Чат", "Интенсив PRO + Шаблоны", "Закрытый клуб учеников"}
		return titles[variant%len(titles)],
			"Видеоуроки, практические шаблоны и приглашение в закрытое комьюнити",
			[]string{"ACADEMY-INVITE-801", "ACADEMY-INVITE-802", "ACADEMY-INVITE-803", "ACADEMY-INVITE-804"}
	case "food":
		titles := []string{"Комбо-сет дня + Напиток", "Депозит на доставку", "Сертификат на ужин"}
		return titles[variant%len(titles)],
			"Быстрая готовка, свежие ингредиенты и приоритетная доставка",
			[]string{"ORDER-COUPON-71", "ORDER-COUPON-72", "ORDER-COUPON-73"}
	case "fitness":
		titles := []string{"Пробная персоналка + План", "Абонемент Старт 30 дней", "Разбор тренировок с тренером"}
		return titles[variant%len(titles)],
			"Индивидуальная программа тренировок и персональный контроль прогресса",
			[]string{"FIT-PASS-501", "FIT-PASS-502", "FIT-PASS-503"}
	default:
		titles := []string{"Премиум-доступ / Цифровой ключ", "PRO-подписка на 30 дней", "Пакет VIP-услуг"}
		return titles[variant%len(titles)],
			"Мгновенная автоматическая активация сразу после оплаты в Telegram Stars",
			[]string{"VIP-2026-K9M2", "VIP-2026-P4R7", "VIP-2026-T8W1", "VIP-2026-X3N6"}
	}
}

func composeMenuCopy(b conversationBrief, offerTitle string, variant int) string {
	itemsNote := ""
	if len(b.ExtractedItems) > 0 {
		itemsNote = "\n\n📋 <b>Популярное:</b>\n• " + strings.Join(b.ExtractedItems, "\n• ")
	}
	return pickByTone(b.Tone, variant, map[string][]string{
		"friendly": {
			fmt.Sprintf("<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Привет, {first_name}! Добро пожаловать в «%s» 😊</b>\n\nЗдесь можно быстро оформить <b>%s</b>, получить бонусы (у вас <b>{points} ⭐</b>) или спросить ИИ-помощника.%s\n\nВыберите нужный раздел ниже:", b.Brand, offerTitle, itemsNote),
			fmt.Sprintf("✨ <b>Рады видеть вас в «%s», {first_name}!</b>\n\nВсё самое нужное — в пару нажатий, без ожиданий и звонков.\n⭐ Ваши баллы: <b>{points}</b>%s\n\nКуда заглянем?", b.Brand, itemsNote),
		},
		"sales": {
			fmt.Sprintf("<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>{first_name}, добро пожаловать в «%s»!</b>\n\n• Топ-позиция: <b>%s</b> — <b>%d ⭐</b>\n• Мгновенное оформление 24/7 без менеджеров\n• Начисление бонусов (баланс: <b>{points}</b>)%s\n\nНажимайте кнопку ниже и забирайте лучший вариант 👇", b.Brand, offerTitle, b.StarsPrice, itemsNote),
			fmt.Sprintf("💎 <b>«%s» — результат за 60 секунд!</b>\n\nОформляйте <b>%s</b> напрямую в Telegram: прозрачные цены, моментальное подтверждение и бонусы для постоянных клиентов.%s\n\nВыберите действие ниже:", b.Brand, offerTitle, itemsNote),
		},
		"bold": {
			fmt.Sprintf("<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Здарова, {first_name}! Ты в «%s» ⚡</b>\n\nНикакой воды и созвонов — только скорость и чёткий сервис.\n• Хит: <b>%s</b>\n• Твои баллы: <b>{points}</b>%s\n\nЖми нужную кнопку и погнали 👇", b.Brand, offerTitle, itemsNote),
			fmt.Sprintf("🚀 <b>«%s» на связи!</b>\n\nДелаем красиво и без лишней суеты. Выбирай, зачем пришёл, {first_name}:%s", b.Brand, itemsNote),
		},
		"formal": {
			fmt.Sprintf("🏛 <b>Добро пожаловать в официальный сервис «%s», {first_name}.</b>\n\nКлючевое предложение: <b>%s</b> (%d ⭐ / %d ₽).\nБонусный счёт: <b>{points}</b>.%s\n\nПожалуйста, выберите интересующий раздел в меню ниже.", b.Brand, offerTitle, b.StarsPrice, b.RubPrice, itemsNote),
			fmt.Sprintf("📋 <b>Информационное меню «%s»</b>\n\nВсе заявки, оплаты и консультации обрабатываются автоматически в круглосуточном режиме.%s\n\nВыберите необходимое действие:", b.Brand, itemsNote),
		},
	})
}

func leadButtonLabel(niche, tone string) string {
	switch niche {
	case "barbershop":
		if tone == "bold" {
			return "💈 Залететь на стрижку"
		}
		return "💈 Записаться к барберу"
	case "beauty":
		return "💅 Записаться на процедуру"
	case "fitness":
		return "🏋️ Записаться на тренировку"
	case "auto":
		return "🚗 Записать авто в сервис"
	case "realestate":
		return "🏢 Подобрать объект"
	default:
		return "📝 Оставить заявку"
	}
}

func leadNodeLabel(niche string) string {
	switch niche {
	case "barbershop":
		return "Запись к барберу (дата, мастер, тел.)"
	case "beauty":
		return "Запись в салон (услуга, дата, тел.)"
	case "fitness":
		return "Запись на тренировку"
	case "auto":
		return "Запись авто (марка, услуга, тел.)"
	default:
		return "Сбор заявки и контакта"
	}
}

func composeLeadCopy(b conversationBrief, variant int) (prompt, okText, noteTpl string) {
	switch b.Niche {
	case "barbershop":
		prompt = pickByTone(b.Tone, variant, map[string][]string{
			"friendly": {"💈 <b>Отлично, {first_name}! Давайте подберём удобное окошко.</b>\n\nНапишите одним сообщением: услугу (стрижка / борода), желаемый день и время, и ваш номер телефона:"},
			"sales":    {"💈 <b>Закрепим слот у топ-барбера за 30 секунд!</b>\n\nНапишите услугу, удобное время и телефон — и получите приоритетное подтверждение:"},
			"bold":     {"💈 <b>Готов освежить стиль, {first_name}?</b>\n\nКидай одним сообщением: что делаем (стрижка/борода), когда удобно и номер телефона — барбер уже точит машинку!"},
			"formal":   {"💈 <b>Оформление записи в «" + b.Brand + "»</b>\n\nПожалуйста, укажите желаемую услугу, дату, время и контактный телефон одним сообщением."},
		})
	case "beauty":
		prompt = pickByTone(b.Tone, variant, map[string][]string{
			"friendly": {"💅 <b>Запишем вас на идеальное время, {first_name}!</b>\n\nНапишите процедуру, удобный день и контактный номер:"},
			"sales":    {"✨ <b>Бронь визита со скидкой первого посещения!</b>\n\nНапишите нужную процедуру, дату и номер телефона:"},
			"bold":     {"💅 <b>Лови лучшее окошко в «" + b.Brand + "»!</b>\n\nНапиши процедуру, день и телефон одним сообщением:"},
			"formal":   {"📋 <b>Онлайн-запись в студию «" + b.Brand + "»</b>\n\nУкажите желаемую процедуру, дату, время и ваш номер телефона."},
		})
	default:
		prompt = pickByTone(b.Tone, variant, map[string][]string{
			"friendly": {fmt.Sprintf("✍️ <b>{first_name}, напишите пару слов о вашей задаче для «%s»</b> и оставьте телефон — мы свяжемся за 5 минут:", b.Brand)},
			"sales":    {fmt.Sprintf("⚡ <b>Зафиксируйте заявку в «%s»!</b>\n\nНапишите задачу и телефон одним сообщением — подготовим точный расчёт и лучшее предложение:", b.Brand)},
			"bold":     {fmt.Sprintf("🔥 <b>{first_name}, кидай задачу и контакт сюда!</b>\n\nКоманда «%s» подхватит мгновенно — без колл-центров и ожидания:", b.Brand)},
			"formal":   {fmt.Sprintf("📝 <b>Регистрация заявки — «%s»</b>\n\nПожалуйста, укажите суть обращения и контактный телефон одним сообщением.", b.Brand)},
		})
	}

	okText = pickByTone(b.Tone, variant, map[string][]string{
		"friendly": {fmt.Sprintf("✅ <b>Запись принята, {first_name}!</b>\n\nМы сохранили ваши данные (<code>{user_answer}</code>) и уже передали администратору «%s». До скорой встречи!", b.Brand)},
		"sales":    {fmt.Sprintf("🎉 <b>Отлично, {first_name}! Ваша заявка в приоритете!</b>\n\nДанные: <code>{user_answer}</code>\nСпециалист «%s» свяжется с вами в ближайшие минуты.", b.Brand)},
		"bold":     {fmt.Sprintf("💥 <b>Готово, {first_name}! Всё записано и улетело в «%s»!</b>\n\nЗафиксировали: <code>{user_answer}</code>\nСкоро выйдем на связь ⚡", b.Brand)},
		"formal":   {fmt.Sprintf("✅ <b>Ваша заявка зарегистрирована в системе «%s».</b>\n\nПереданные данные: <code>{user_answer}</code>.\nС вами свяжется ответственный специалист.", b.Brand)},
	})

	noteTpl = fmt.Sprintf("🔔 <b>Новая запись / заявка в «%s»!</b>\n👤 Клиент: <b>{first_name}</b> (@{username})\n📝 Детали: <code>{user_answer}</code>", b.Brand)
	return prompt, okText, noteTpl
}

func composeDeliveryCopy(b conversationBrief, productTitle string, variant int) string {
	return pickByTone(b.Tone, variant, map[string][]string{
		"friendly": {fmt.Sprintf("🎉 <b>Спасибо за заказ, {first_name}!</b>\n\nВаш персональный доступ по «<b>%s</b>»:\n<code>{item}</code>\n\nСохраните код — сообщение защищено от пересылки 😊", productTitle)},
		"sales":    {fmt.Sprintf("💎 <b>Оплата прошла мгновенно, {first_name}!</b>\n\nВаш уникальный ключ для <b>%s</b>:\n<code>{item}</code>\n\nАктивируйте прямо сейчас — и заберите бонусы в реферальном разделе!", productTitle)},
		"bold":     {fmt.Sprintf("💥 <b>Чётко! Оплата залетела — лови доступ!</b>\n\nПозиция: <b>%s</b>\nТвой код:\n<code>{item}</code>\n\nПользуйся на полную 🚀", productTitle)},
		"formal":   {fmt.Sprintf("✅ <b>Оплата подтверждена.</b>\n\nПредоставлен уникальный код доступа по позиции «<b>%s</b>»:\n<code>{item}</code>\n\nБлагодарим за сотрудничество с «%s».", productTitle, b.Brand)},
	})
}

func pickByTone(tone string, variant int, table map[string][]string) string {
	list := table[normalizeTone(tone)]
	if len(list) == 0 {
		list = table["friendly"]
	}
	if len(list) == 0 {
		return ""
	}
	return list[variant%len(list)]
}

func pickVariantSeed(seedText string) int {
	h := fnv.New32a()
	_, _ = h.Write([]byte(seedText))
	rnd := secureRandInt(97)
	return int((h.Sum32() + uint32(rnd)) % 1000)
}

func secureRandInt(max int) int {
	if max <= 1 {
		return 0
	}
	n, err := rand.Int(rand.Reader, big.NewInt(int64(max)))
	if err != nil {
		return 0
	}
	return int(n.Int64())
}

func extractJSONBlock(raw string) string {
	s := strings.TrimSpace(raw)
	// Strip markdown code fence anywhere (e.g. ```json\n{...}\n```)
	if fenceStart := strings.Index(s, "```"); fenceStart != -1 {
		inner := s[fenceStart+3:]
		if nl := strings.IndexByte(inner, '\n'); nl != -1 {
			inner = inner[nl+1:]
		}
		if fenceEnd := strings.Index(inner, "```"); fenceEnd != -1 {
			inner = inner[:fenceEnd]
		}
		s = strings.TrimSpace(inner)
	}
	first := strings.IndexByte(s, '{')
	last := strings.LastIndexByte(s, '}')
	if first >= 0 && last > first {
		return strings.TrimSpace(s[first : last+1])
	}
	return s
}

func normalizeGeneratedFlow(fg *store.FlowGraph) {
	palette := []string{"#e11d48", "#10b981", "#6366f1", "#0ea5e9", "#f59e0b", "#a855f7"}
	nodeByID := make(map[string]int, len(fg.Nodes))
	for i := range fg.Nodes {
		nodeByID[fg.Nodes[i].ID] = i
		d := &fg.Nodes[i].Data
		switch fg.Nodes[i].Type {
		case "start":
			if strings.TrimSpace(d.Trigger) == "" {
				d.Trigger = "/start"
			}
		case "payment":
			if len(d.PayProviders) == 0 {
				d.PayProviders = []string{"stars", "cryptobot", "xrocket"}
			}
			if d.StarsAmount <= 0 {
				d.StarsAmount = 99
			}
			if d.RubAmount <= 0 {
				d.RubAmount = d.StarsAmount * 2
			}
			if strings.TrimSpace(d.CryptoAmount) == "" {
				d.CryptoAmount = fmt.Sprintf("%.2f", float64(d.RubAmount)/92.0)
			}
			if strings.TrimSpace(d.CryptoAsset) == "" {
				d.CryptoAsset = "USDT"
			}
		case "delivery":
			if len(d.StockItems) == 0 {
				d.StockItems = []string{"ACCESS-KEY-001", "ACCESS-KEY-002", "ACCESS-KEY-003"}
			}
			if strings.TrimSpace(d.DeliveryText) == "" {
				d.DeliveryText = "<b>Ваш заказ готов:</b>\n<code>{item}</code>"
			}
		}
	}
	for i := range fg.Edges {
		if fg.Edges[i].ID == "" {
			fg.Edges[i].ID = fmt.Sprintf("e_%d", i+1)
		}
		if fg.Edges[i].PathStyle == "" {
			fg.Edges[i].PathStyle = "smoothstep"
		}
		if fg.Edges[i].Color == "" {
			fg.Edges[i].Color = palette[i%len(palette)]
		}
		if fg.Edges[i].StrokeWidth <= 0 {
			fg.Edges[i].StrokeWidth = 2
		}
		if fg.Edges[i].SourceHandle == "" {
			fg.Edges[i].SourceHandle = "out"
		}
		// Ensure message btn:<id> handle matches an actual button on source node
		if strings.HasPrefix(fg.Edges[i].SourceHandle, "btn:") {
			btnID := strings.TrimPrefix(fg.Edges[i].SourceHandle, "btn:")
			if idx, ok := nodeByID[fg.Edges[i].Source]; ok && fg.Nodes[idx].Type == "message" {
				hasBtn := false
				for _, b := range fg.Nodes[idx].Data.Buttons {
					if b.ID == btnID {
						hasBtn = true
						break
					}
				}
				if !hasBtn {
					lbl := strings.TrimSpace(fg.Edges[i].Label)
					if lbl == "" {
						lbl = "Перейти"
					}
					fg.Nodes[idx].Data.Buttons = append(fg.Nodes[idx].Data.Buttons, store.FlowButton{
						ID:   btnID,
						Text: lbl,
						Kind: "next",
					})
				}
			}
		}
	}
}

// DecorateFlowButtonsAndEmojis applies semantic Telegram Bot API 9.4 button colors ("primary"|"success"|"danger")
// and either injects verified Premium Custom Emojis into texts + buttons or strips them cleanly when declined.
func DecorateFlowButtonsAndEmojis(fg *store.FlowGraph, usePremiumEmojis bool, savedEmojis []store.EmojiItem) {
	if fg == nil {
		return
	}
	starter := tg.StarterEmojiPack().Emojis
	byGlyph := make(map[string]store.EmojiItem, len(starter)+len(savedEmojis))
	for _, em := range starter {
		byGlyph[em.Emoji] = em
	}
	// User's own saved custom emojis take priority
	for _, em := range savedEmojis {
		if em.CustomEmojiID != "" && em.Emoji != "" {
			byGlyph[em.Emoji] = em
		}
	}
	pickEmoji := func(text string, kind string) (string, string) {
		low := strings.ToLower(text)
		glyph := "✨"
		switch {
		case kind == "webapp" || containsAny(low, "mini app", "мини", "витрин", "приложен"):
			glyph = "📱"
		case kind == "pay_stars" || containsAny(low, "купить", "оплат", "тариф", "прайс", "заказ", "stars", "продл"):
			glyph = "💰"
		case containsAny(low, "vpn", "ключ", "доступ", "защит", "подпис", "провер"):
			glyph = "🛡️"
		case containsAny(low, "ии", "ai", "консультант", "поддерж", "оператор", "бот"):
			glyph = "🤖"
		case containsAny(low, "подар", "бонус", "реферал", "друг", "приз", "скидк", "рулетк", "удач"):
			glyph = "🎁"
		case containsAny(low, "vip", "клуб", "премиум", "pro"):
			glyph = "👑"
		case containsAny(low, "аноним", "деанон", "секрет"):
			glyph = "🕵️"
		case containsAny(low, "канал", "пост", "предлож", "новост", "отзыв"):
			glyph = "🚀"
		case containsAny(low, "запис", "заявк", "анкет", "брон", "ок", "подтверд"):
			glyph = "✅"
		case containsAny(low, "хит", "топ", "акц", "старт"):
			glyph = "🔥"
		}
		if item, ok := byGlyph[glyph]; ok {
			return item.CustomEmojiID, item.Emoji
		}
		if len(starter) > 0 {
			return starter[0].CustomEmojiID, starter[0].Emoji
		}
		return "", ""
	}

	pickStyle := func(text string, kind string) string {
		low := strings.ToLower(text)
		switch {
		case containsAny(low, "отмен", "отклон", "удал", "бан", "жалоб", "закрыт", "нет "):
			return "danger"
		case kind == "pay_stars" || containsAny(low, "купить", "оплат", "подтверд", "одобр", "забрат", "крутит", "приз", "записат", "оставит", "проверил", "я подписался", "поддержат"):
			return "success"
		case kind == "webapp" || kind == "url" || containsAny(low, "mini app", "канал", "каталог", "ии", "консультант", "поддерж", "реферал", "профил", "записи", "бд"):
			return "primary"
		default:
			return ""
		}
	}

	stripLeadingEmoji := func(s string) string {
		s = strings.TrimSpace(s)
		for _, pfx := range []string{"🛍️", "🛍", "📢", "🗄️", "🗄", "📝", "🎰", "🕵️", "🕵", "🎁", "🤖", "📱", "🔄", "🔒", "🔥", "✨", "🚀", "👑", "✅", "💎", "⭐", "⚡", "❤️", "🎉", "💰", "🛡️", "🛡"} {
			if strings.HasPrefix(s, pfx) {
				s = strings.TrimSpace(strings.TrimPrefix(s, pfx))
				break
			}
		}
		return s
	}

	for i := range fg.Nodes {
		d := &fg.Nodes[i].Data
		if usePremiumEmojis {
			if fg.Nodes[i].Type == "message" && strings.TrimSpace(d.Text) != "" && !strings.Contains(d.Text, "<tg-emoji") {
				ceID, glyph := pickEmoji(d.Label+" "+d.Text, "")
				if ceID != "" {
					d.Text = fmt.Sprintf(`<tg-emoji emoji-id="%s">%s</tg-emoji> %s`, ceID, glyph, strings.TrimSpace(d.Text))
				}
			}
		} else {
			d.Text = tg.StripCustomEmojis(d.Text)
			d.PromptText = tg.StripCustomEmojis(d.PromptText)
			d.DeliveryText = tg.StripCustomEmojis(d.DeliveryText)
			d.IntroText = tg.StripCustomEmojis(d.IntroText)
			d.PostTemplate = tg.StripCustomEmojis(d.PostTemplate)
			d.EffectID = ""
		}

		for j := range d.Buttons {
			btn := &d.Buttons[j]
			if btn.Style == "" {
				btn.Style = pickStyle(btn.Text, btn.Kind)
			}
			if usePremiumEmojis {
				if strings.TrimSpace(btn.IconCustomEmojiID) == "" {
					ceID, glyph := pickEmoji(btn.Text, btn.Kind)
					if ceID != "" {
						btn.IconCustomEmojiID = ceID
						btn.IconEmoji = glyph
						cleanText := stripLeadingEmoji(btn.Text)
						if cleanText != "" {
							btn.Text = cleanText
						}
					}
				}
			} else {
				btn.IconCustomEmojiID = ""
				btn.IconEmoji = ""
				cleanText := stripLeadingEmoji(btn.Text)
				if cleanText != "" {
					btn.Text = cleanText
				}
			}
		}
	}
}

func needsBFSLayout(fg store.FlowGraph) bool {
	if len(fg.Nodes) == 0 {
		return false
	}
	allZero := true
	for _, n := range fg.Nodes {
		if n.Position.X != 0 || n.Position.Y != 0 {
			allZero = false
			break
		}
	}
	if allZero {
		return true
	}
	for i := 0; i < len(fg.Nodes); i++ {
		for j := i + 1; j < len(fg.Nodes); j++ {
			dx := fg.Nodes[i].Position.X - fg.Nodes[j].Position.X
			if dx < 0 {
				dx = -dx
			}
			dy := fg.Nodes[i].Position.Y - fg.Nodes[j].Position.Y
			if dy < 0 {
				dy = -dy
			}
			if dx < 140 && dy < 90 {
				return true
			}
		}
	}
	return false
}

// layoutFlowBFS assigns clean, collision-free left-to-right column coordinates using BFS layers from the start node.
func layoutFlowBFS(fg *store.FlowGraph) {
	if len(fg.Nodes) == 0 {
		return
	}
	adj := make(map[string][]string, len(fg.Nodes))
	for _, e := range fg.Edges {
		adj[e.Source] = append(adj[e.Source], e.Target)
	}

	startID := fg.Nodes[0].ID
	for _, n := range fg.Nodes {
		if n.Type == "start" {
			startID = n.ID
			break
		}
	}

	layer := make(map[string]int, len(fg.Nodes))
	queue := []string{startID}
	layer[startID] = 0
	maxLayer := 0

	for len(queue) > 0 {
		cur := queue[0]
		queue = queue[1:]
		curL := layer[cur]
		for _, nxt := range adj[cur] {
			if _, seen := layer[nxt]; !seen {
				layer[nxt] = curL + 1
				if curL+1 > maxLayer {
					maxLayer = curL + 1
				}
				queue = append(queue, nxt)
			}
		}
	}

	// Place any disconnected nodes in maxLayer + 1
	for _, n := range fg.Nodes {
		if _, seen := layer[n.ID]; !seen {
			layer[n.ID] = maxLayer + 1
		}
	}

	byLayer := make(map[int][]int)
	for idx, n := range fg.Nodes {
		l := layer[n.ID]
		byLayer[l] = append(byLayer[l], idx)
	}

	var layerKeys []int
	for k := range byLayer {
		layerKeys = append(layerKeys, k)
	}
	sort.Ints(layerKeys)

	const (
		startX = 60.0
		colGap = 390.0
		rowGap = 215.0
		midY   = 320.0
	)
	for _, l := range layerKeys {
		idxs := byLayer[l]
		count := len(idxs)
		totalH := float64(count-1) * rowGap
		topY := midY - totalH/2.0
		if topY < 40 {
			topY = 40
		}
		for r, nodeIdx := range idxs {
			fg.Nodes[nodeIdx].Position = store.Position{
				X: startX + float64(l)*colGap,
				Y: topY + float64(r)*rowGap,
			}
		}
	}
}

func synthesizeBuildLog(fg store.FlowGraph) []string {
	var logLines []string
	for _, n := range fg.Nodes {
		lbl := strings.TrimSpace(n.Data.Label)
		if lbl == "" {
			lbl = n.Type
		}
		logLines = append(logLines, fmt.Sprintf("Создаём кубик «%s» (%s)", lbl, n.Type))
	}
	if len(fg.Edges) > 0 {
		logLines = append(logLines, fmt.Sprintf("Соединяем %d цветных связей между блоками", len(fg.Edges)))
	}
	return logLines
}

func truncateRunesSimple(s string, max int) string {
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return string(r[:max]) + "…"
}
