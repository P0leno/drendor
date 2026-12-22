package aigen

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"strings"

	"drendor/server/internal/engine"
)

const (
	MiniAppAIPriceRub   = 590.0
	MiniAppAIPriceStars = 299
)

type MiniAppPlanResult struct {
	ModelUsed    string   `json:"model_used"`
	IsRealLLM    bool     `json:"is_real_llm"`
	Reply        string   `json:"reply"`
	PlanSteps    []string `json:"plan_steps"`
	QuickReplies []string `json:"quick_replies"`
	ReadyToBuild bool     `json:"ready_to_build"`
}

type MiniAppBuildResult struct {
	ModelUsed     string   `json:"model_used"`
	IsRealLLM     bool     `json:"is_real_llm"`
	SuggestedName string   `json:"suggested_name"`
	Summary       string   `json:"summary"`
	Reply         string   `json:"reply"`
	BuildLog      []string `json:"build_log"`
	HTML          string   `json:"html"`
}

type MiniAppStylePrefs struct {
	Theme  string `json:"theme,omitempty"`  // "oled" | "light"
	Accent string `json:"accent,omitempty"` // hex e.g. "#e11d48" | "#0071e3" | "#10b981"
	Dock   string `json:"dock,omitempty"`   // "3p1" | "minimal"
}

// Structured Apple / OLED TMA Specification designed by the LLM and compiled into a zero-slop standalone index.html.
type aiMiniAppSpec struct {
	SuggestedName string            `json:"suggested_name"`
	Summary       string            `json:"summary"`
	Reply         string            `json:"reply"`
	BuildLog      []string          `json:"build_log"`
	Theme         string            `json:"theme"`      // "oled" | "light"
	Accent        string            `json:"accent"`     // hex
	Dock          string            `json:"dock"`       // "3p1" | "minimal"
	Layout        string            `json:"layout"`     // "grid" | "list"
	Brand         string            `json:"brand"`
	StatusPill    string            `json:"status_pill"`
	HeroKicker    string            `json:"hero_kicker"`
	HeroTitle     string            `json:"hero_title"`
	HeroSubtitle  string            `json:"hero_subtitle"`
	HeroMetrics   []aiMetricItem    `json:"hero_metrics"` // 2-3 compact pills/stats in hero
	CurrencyLabel string            `json:"currency_label"`
	PayMethods    []string          `json:"pay_methods"` // e.g. ["CryptoBot (USDT)", "Telegram Stars", "СБП"]
	CTALabel      string            `json:"cta_label"`
	TabLabels     []string          `json:"tab_labels"` // [Main, Orders/Bookings, Info, Profile]
	Items         []aiCatalogCard   `json:"items"`
	FAQ           []aiFAQItem       `json:"faq"`
	ProfileBento  []aiMetricItem    `json:"profile_bento"` // 4 bento tiles (2x2)
}

type aiMetricItem struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

type aiCatalogCard struct {
	ID       string   `json:"id"`
	Title    string   `json:"title"`
	Tag      string   `json:"tag"`
	Icon     string   `json:"icon"` // "shield"|"bolt"|"crown"|"box"|"clock"|"coffee"|"star"|"key"|"spark"
	Price    string   `json:"price"`
	SubPrice string   `json:"sub_price"`
	Desc     string   `json:"desc"`
	Bullets  []string `json:"bullets"`
	Options  []string `json:"options"` // e.g. ["30 дней", "90 дней", "1 год"] or ["11:00", "14:00", "18:00"]
}

type aiFAQItem struct {
	Q string `json:"q"`
	A string `json:"a"`
}

// PlanMiniAppChat handles action:"plan" (ALWAYS FREE) — designs clear screens & UX before paid 590 RUB layout generation.
func PlanMiniAppChat(
	ctx context.Context,
	creds engine.AICredentials,
	messages []ChatMessage,
	prefs MiniAppStylePrefs,
) MiniAppPlanResult {
	themeLabel := "OLED тёмная (#000000 + карточки #151517)"
	if strings.EqualFold(prefs.Theme, "light") {
		themeLabel = "Apple светлая (#F5F5F7 + белые карточки)"
	}

	if creds.IsRealLLM {
		if res, err := tryRealLLMMiniAppPlan(ctx, creds, messages, themeLabel); err == nil {
			return res
		}
	}
	return buildBuiltinMiniAppPlan(messages, themeLabel)
}

func tryRealLLMMiniAppPlan(
	ctx context.Context,
	creds engine.AICredentials,
	messages []ChatMessage,
	themeLabel string,
) (MiniAppPlanResult, error) {
	sys := fmt.Sprintf(`Ты ведущий UI/UX-дизайнер Telegram Mini Apps в стиле Apple Minimalism и OLED Dark Commerce (без ИИ-слопа, без эмодзи, чистая типографика SF Pro, Liquid Glass шторки, стеклянный док).
Текущая тема: %s.

Задача на этапе планирования (бесплатно):
1) reply: 1–2 спокойных предложения по концепции Mini App + максимум 2 конкретных вопроса (позиции/цены, светлая или OLED тема, способы оплаты).
2) plan_steps: 4–5 понятных экранов/блоков в формате "Название экрана — что видит пользователь и что делает". Без канцелярита и эмодзи.
3) quick_replies: 3 короткие конкретные кнопки уточнения (например: "Сделать светлую тему Apple", "Оплата в USDT и Stars", "Добавить 4 тарифа с выбором срока"). НЕ добавляй кнопку "Сверстать".

Верни СТРОГО валидный JSON без markdown:
{
  "reply": "...",
  "plan_steps": ["Главный экран — ...", "..."],
  "quick_replies": ["...", "...", "..."],
  "ready_to_build": true
}`, themeLabel)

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
	if len(llmMsgs) == 1 {
		llmMsgs = append(llmMsgs, engine.ChatMessage{Role: "user", Content: "Спроектируй минималистичный Telegram Mini App"})
	}

	raw, err := engine.CallChatCompletion(ctx, creds, llmMsgs, 0.55, 850, true)
	if err != nil {
		return MiniAppPlanResult{}, err
	}
	clean := extractJSONBlock(raw)
	var parsed struct {
		Reply        string   `json:"reply"`
		PlanSteps    []string `json:"plan_steps"`
		QuickReplies []string `json:"quick_replies"`
		ReadyToBuild *bool    `json:"ready_to_build"`
	}
	if err := json.Unmarshal([]byte(clean), &parsed); err == nil && strings.TrimSpace(parsed.Reply) != "" {
		fb := buildBuiltinMiniAppPlan(messages, themeLabel)
		if len(parsed.PlanSteps) == 0 {
			parsed.PlanSteps = fb.PlanSteps
		}
		if len(parsed.QuickReplies) == 0 {
			parsed.QuickReplies = fb.QuickReplies
		}
		ready := true
		if parsed.ReadyToBuild != nil {
			ready = *parsed.ReadyToBuild
		}
		return MiniAppPlanResult{
			ModelUsed:    creds.EngineLabel(),
			IsRealLLM:    true,
			Reply:        strings.TrimSpace(parsed.Reply),
			PlanSteps:    parsed.PlanSteps,
			QuickReplies: parsed.QuickReplies,
			ReadyToBuild: ready,
		}, nil
	}
	return MiniAppPlanResult{}, fmt.Errorf("invalid plan json")
}

func buildBuiltinMiniAppPlan(messages []ChatMessage, themeLabel string) MiniAppPlanResult {
	var userText string
	for _, m := range messages {
		if strings.EqualFold(m.Role, "user") {
			userText += " " + m.Content
		}
	}
	lower := strings.ToLower(userText)

	steps := []string{
		"Главный экран — Статус-карточка бренда, поиск, фильтры и сетка 2×2 с ценами",
		"Liquid Glass шторка — Описание позиции, преимущества, выбор варианта и кнопка добавления",
		"Оформление заказа — Корзина с выбором оплаты (CryptoBot / Stars / СБП) и отправкой в бот",
		"Профиль и Bento 2×2 — Метрики клиента, активный статус и частые вопросы",
		"Стеклянный док 3+1 — Плавающая нижняя навигация в стиле iOS",
	}
	if containsAny(lower, "запис", "барбер", "салон", "мастер", "клиник") {
		steps = []string{
			"Каталог услуг — Минималистичный список процедур с длительностью и ценой",
			"Выбор времени (шторка) — Интерактивная сетка свободных слотов на сегодня",
			"Мои записи — Подтверждённые визиты и отправка брони в Telegram-бот",
			"Профиль и Bento — Статистика посещений, адрес и ответы на вопросы",
			"Стеклянный док 3+1 — Плавающая iOS-навигация снизу",
		}
	}

	return MiniAppPlanResult{
		ModelUsed: engine.BuiltinEngineLabel,
		IsRealLLM: false,
		Reply:     fmt.Sprintf("Подготовил структуру Mini App (%s). Проверьте экраны ниже — какие цены, опции или детали добавить перед вёрсткой?", themeLabel),
		PlanSteps: steps,
		QuickReplies: []string{
			"Сделать светлую тему Apple",
			"Добавить оплату CryptoBot + Stars",
			"Добавить раздел FAQ и отзывы",
		},
		ReadyToBuild: true,
	}
}

// BuildMiniAppHTML handles action:"build" (590 RUB / 299 Stars, Admin 0 RUB) — generates a bespoke, Apple-grade OLED/Light Telegram Mini App.
func BuildMiniAppHTML(
	ctx context.Context,
	creds engine.AICredentials,
	messages []ChatMessage,
	prefs MiniAppStylePrefs,
	_ string,
) MiniAppBuildResult {
	brief := extractBriefFromMessages(messages, "friendly")
	if creds.IsRealLLM {
		if spec, err := tryRealLLMMiniAppSpec(ctx, creds, messages, prefs, brief); err == nil {
			normalizeMiniAppSpec(&spec, prefs, brief)
			return MiniAppBuildResult{
				ModelUsed:     creds.EngineLabel(),
				IsRealLLM:     true,
				SuggestedName: spec.SuggestedName,
				Summary:       spec.Summary,
				Reply:         spec.Reply,
				BuildLog:      spec.BuildLog,
				HTML:          compileAppleMiniAppFromSpec(spec),
			}
		}
	}
	spec := buildDeterministicMiniAppSpec(brief, prefs)
	return MiniAppBuildResult{
		ModelUsed:     engine.BuiltinEngineLabel,
		IsRealLLM:     false,
		SuggestedName: spec.SuggestedName,
		Summary:       spec.Summary,
		Reply:         spec.Reply,
		BuildLog:      spec.BuildLog,
		HTML:          compileAppleMiniAppFromSpec(spec),
	}
}

func tryRealLLMMiniAppSpec(
	ctx context.Context,
	creds engine.AICredentials,
	messages []ChatMessage,
	prefs MiniAppStylePrefs,
	brief conversationBrief,
) (aiMiniAppSpec, error) {
	defaultTheme := "oled"
	if strings.EqualFold(prefs.Theme, "light") {
		defaultTheme = "light"
	}
	defaultAccent := strings.TrimSpace(prefs.Accent)
	if defaultAccent == "" {
		defaultAccent = "#e11d48"
	}
	defaultDock := "3p1"
	if strings.EqualFold(prefs.Dock, "minimal") {
		defaultDock = "minimal"
	}

	sys := fmt.Sprintf(`Ты арт-директор Apple / Telegram Mini Apps. Спроектируй богатый, конкретный, живой контент и архитектуру Telegram Mini App по переписке с пользователем.
СТРОГИЕ ПРАВИЛА:
- НИКАКИХ эмодзи вообще! Только чистый русский текст, короткие точные заголовки и цифры.
- Тема по умолчанию: %q (поменяй на "light", если пользователь попросил светлую тему, или "oled" для тёмной).
- Акцент: %q, Док: %q.
- layout: "grid" (2×2 карточки для витрин, VPN, клубов, кофеен) или "list" (строки с длительностью/слотами для записи, барбершопов, клиник, визиток).
- items: 4–6 реальных продуманных позиций с коротким названием (1–3 слова!), лаконичной меткой tag (1 слово), иконкой из ["shield","bolt","crown","box","clock","coffee","star","key","spark"], ценой (например "290 ₽" или "3 USDT"), подценой (например "149 Stars" или "60 мин"), живым описанием, 2–3 преимуществами bullets и 3 интерактивными опциями выбора options (например сроки ["30 дней","90 дней","1 год"] или слоты ["11:00","15:00","19:00"] или объёмы ["250 мл","350 мл","450 мл"]).
- hero_metrics: 3 короткие сильные метрики (например [{"value":"10 Гбит/с","label":"Скорость"},{"value":"12 стран","label":"Локации"},{"value":"0 логов","label":"Приватность"}]).
- profile_bento: ровно 4 карточки для 2×2 Bento-профиля.
- faq: 3 реальных коротких вопроса и ответа по нише.
- pay_methods: 2–3 актуальных метода оплаты из запроса (например ["CryptoBot (USDT)", "Telegram Stars", "СБП"]).

Верни СТРОГО валидный JSON без markdown:
{
  "suggested_name": "Короткое название",
  "summary": "1 предложение о проекте",
  "reply": "1–2 спокойных предложения что собрано",
  "build_log": ["Собрали Apple OLED дизайн-систему", "Сверстали каталог и Liquid Glass шторку", "Подключили оплату и Bento-профиль", "Активировали стеклянный док и Telegram SDK"],
  "theme": "oled",
  "accent": "%s",
  "dock": "%s",
  "layout": "grid",
  "brand": "Название бренда",
  "status_pill": "Активен",
  "hero_kicker": "КАТЕГОРИЯ",
  "hero_title": "Короткий сильный заголовок",
  "hero_subtitle": "1–2 лаконичных предложения",
  "hero_metrics": [{"value":"...","label":"..."}],
  "currency_label": "₽",
  "pay_methods": ["CryptoBot (USDT)", "Telegram Stars", "СБП"],
  "cta_label": "Оформить",
  "tab_labels": ["Витрина", "Заказ", "Инфо", "Профиль"],
  "items": [
    {
      "id": "it1",
      "title": "Старт · 30д",
      "tag": "Хит",
      "icon": "shield",
      "price": "290 ₽",
      "sub_price": "149 Stars",
      "desc": "Конкретное описание позиции.",
      "bullets": ["Преимущество 1", "Преимущество 2"],
      "options": ["30 дней", "90 дней", "1 год"]
    }
  ],
  "faq": [{"q":"...","a":"..."}],
  "profile_bento": [{"value":"...","label":"..."}]
}`, defaultTheme, defaultAccent, defaultDock, defaultAccent, defaultDock)

	llmMsgs := make([]engine.ChatMessage, 0, len(messages)+2)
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
		Content: fmt.Sprintf("Сформируй финальную JSON-спецификацию Apple-минималистичного Mini App для ниши «%s» без эмодзи.", brief.NicheTitle),
	})

	raw, err := engine.CallChatCompletion(ctx, creds, llmMsgs, 0.55, 2200, true)
	if err != nil {
		return aiMiniAppSpec{}, err
	}
	clean := extractJSONBlock(raw)
	var spec aiMiniAppSpec
	if err := json.Unmarshal([]byte(clean), &spec); err != nil {
		return aiMiniAppSpec{}, err
	}
	if len(spec.Items) < 2 {
		return aiMiniAppSpec{}, fmt.Errorf("too few items in miniapp spec")
	}
	return spec, nil
}

func normalizeMiniAppSpec(spec *aiMiniAppSpec, prefs MiniAppStylePrefs, brief conversationBrief) {
	if strings.ToLower(strings.TrimSpace(spec.Theme)) != "light" {
		spec.Theme = "oled"
	}
	if strings.TrimSpace(spec.Accent) == "" {
		if strings.TrimSpace(prefs.Accent) != "" {
			spec.Accent = prefs.Accent
		} else {
			spec.Accent = "#e11d48"
		}
	}
	if strings.ToLower(strings.TrimSpace(spec.Dock)) != "minimal" {
		spec.Dock = "3p1"
	}
	if strings.ToLower(strings.TrimSpace(spec.Layout)) != "list" {
		spec.Layout = "grid"
	}
	if strings.TrimSpace(spec.Brand) == "" {
		spec.Brand = brief.Brand
	}
	if strings.TrimSpace(spec.SuggestedName) == "" {
		spec.SuggestedName = spec.Brand
	}
	if strings.TrimSpace(spec.StatusPill) == "" {
		spec.StatusPill = "Онлайн"
	}
	if strings.TrimSpace(spec.HeroKicker) == "" {
		spec.HeroKicker = "Telegram Mini App"
	}
	if strings.TrimSpace(spec.HeroTitle) == "" {
		spec.HeroTitle = spec.Brand
	}
	if strings.TrimSpace(spec.CTALabel) == "" {
		spec.CTALabel = "Оформить"
	}
	if len(spec.TabLabels) < 4 {
		spec.TabLabels = []string{"Витрина", "Заказ", "Инфо", "Профиль"}
	}
	if len(spec.PayMethods) == 0 {
		spec.PayMethods = []string{"CryptoBot (USDT)", "Telegram Stars", "СБП"}
	}
	if len(spec.HeroMetrics) == 0 {
		spec.HeroMetrics = []aiMetricItem{
			{Value: "24/7", Label: "Авторабота"},
			{Value: "<5 сек", Label: "Выдача"},
			{Value: "SSL", Label: "Защита"},
		}
	}
	if len(spec.ProfileBento) < 4 {
		spec.ProfileBento = []aiMetricItem{
			{Value: "Активен", Label: "Статус"},
			{Value: "0 ₽", Label: "Баланс"},
			{Value: "PRO", Label: "Уровень"},
			{Value: "24/7", Label: "Поддержка"},
		}
	}
	if len(spec.FAQ) == 0 {
		spec.FAQ = []aiFAQItem{
			{Q: "Как быстро приходит заказ?", A: "Активация и выдача выполняются автоматически сразу после подтверждения оплаты."},
			{Q: "Какие способы оплаты доступны?", A: strings.Join(spec.PayMethods, ", ") + "."},
		}
	}
	for i := range spec.Items {
		if strings.TrimSpace(spec.Items[i].ID) == "" {
			spec.Items[i].ID = fmt.Sprintf("it_%d", i+1)
		}
		if len(spec.Items[i].Options) == 0 {
			spec.Items[i].Options = []string{"Стандарт", "Расширенный"}
		}
	}
	if len(spec.BuildLog) == 0 {
		spec.BuildLog = []string{
			"Настроили Apple Minimalism дизайн-систему и типографику SF Pro",
			fmt.Sprintf("Сверстали каталог (%d позиций) и выезжающую Liquid Glass шторку", len(spec.Items)),
			"Подключили выбор оплаты, Bento-профиль и стеклянный док",
		}
	}
	if strings.TrimSpace(spec.Summary) == "" {
		spec.Summary = fmt.Sprintf("Сверстан Apple-минималистичный Mini App «%s»", spec.Brand)
	}
	if strings.TrimSpace(spec.Reply) == "" {
		spec.Reply = fmt.Sprintf("Mini App «%s» готов и загружен в предпросмотр iPhone. Нажмите на любую карточку, чтобы проверить шторку и оформление.", spec.Brand)
	}
}

func buildDeterministicMiniAppSpec(b conversationBrief, prefs MiniAppStylePrefs) aiMiniAppSpec {
	layout := "grid"
	if b.Niche == "barbershop" || b.Niche == "beauty" || b.Niche == "fitness" || b.Niche == "auto" {
		layout = "list"
	}
	spec := aiMiniAppSpec{
		SuggestedName: b.Brand,
		Theme:         prefs.Theme,
		Accent:        prefs.Accent,
		Dock:          prefs.Dock,
		Layout:        layout,
		Brand:         b.Brand,
		StatusPill:    "Онлайн",
		HeroKicker:    strings.ToUpper(b.NicheTitle),
		HeroTitle:     b.Brand,
		HeroSubtitle:  "Чистый мобильный интерфейс в Telegram. Выбор позиции, шторка детализации и мгновенная передача заказа в бот.",
		HeroMetrics: []aiMetricItem{
			{Value: "24/7", Label: "Онлайн"},
			{Value: "1 клик", Label: "Оформление"},
			{Value: "0%", Label: "Скрытых комиссий"},
		},
		PayMethods: []string{"CryptoBot (USDT)", "Telegram Stars", "СБП"},
		CTALabel:   "Подтвердить заказ",
		TabLabels:  []string{"Витрина", "Заказ", "Инфо", "Профиль"},
		Items: []aiCatalogCard{
			{
				ID: "i1", Title: "Старт · 30 дней", Tag: "Базовый", Icon: "shield",
				Price: fmt.Sprintf("%d ₽", b.RubPrice), SubPrice: fmt.Sprintf("%d Stars", b.StarsPrice),
				Desc: "Оптимальный стартовый доступ с мгновенной активацией сразу после оплаты.",
				Bullets: []string{"Автоматическая выдача за 5 секунд", "Поддержка всех устройств"},
				Options: []string{"30 дней", "90 дней", "1 год"},
			},
			{
				ID: "i2", Title: "Pro · 90 дней", Tag: "Выбор", Icon: "bolt",
				Price: fmt.Sprintf("%d ₽", b.RubPrice*2), SubPrice: fmt.Sprintf("%d Stars", b.StarsPrice*2),
				Desc: "Расширенные лимиты, приоритетная скорость и экономия 20%.",
				Bullets: []string{"Приоритетный канал", "Поддержка 24/7 в Telegram"},
				Options: []string{"90 дней", "180 дней", "1 год"},
			},
			{
				ID: "i3", Title: "VIP Пакет", Tag: "Выгодно", Icon: "crown",
				Price: fmt.Sprintf("%d ₽", b.RubPrice*4), SubPrice: fmt.Sprintf("%d Stars", b.StarsPrice*4),
				Desc: "Максимальный комплект с закрытыми бонусами и личной поддержкой.",
				Bullets: []string{"Все возможности без ограничений", "Персональный менеджер"},
				Options: []string{"Личный", "Командный"},
			},
			{
				ID: "i4", Title: "Консультация", Tag: "Сервис", Icon: "spark",
				Price: fmt.Sprintf("%d ₽", b.RubPrice*3), SubPrice: fmt.Sprintf("%d Stars", b.StarsPrice*3),
				Desc: "Индивидуальная настройка и разбор вашей задачи под ключ.",
				Bullets: []string{"Созвон или чат 45 минут", "Готовый план действий"},
				Options: []string{"Сегодня 18:00", "Завтра 12:00", "Завтра 19:00"},
			},
		},
	}
	normalizeMiniAppSpec(&spec, prefs, b)
	return spec
}

func isValidMiniAppHTML(doc string) bool {
	l := strings.ToLower(strings.TrimSpace(doc))
	if len(l) < 400 {
		return false
	}
	return (strings.Contains(l, "<html") || strings.Contains(l, "<!doctype")) && strings.Contains(l, "<body")
}

// compileAppleMiniAppFromSpec compiles the AI-authored specification into a crisp, zero-slop, self-contained OLED/Light Telegram Mini App HTML document.
func compileAppleMiniAppFromSpec(spec aiMiniAppSpec) string {
	specJSON, _ := json.Marshal(spec)
	safeJSON := strings.ReplaceAll(string(specJSON), "</script", "<\\/script")
	safeTitle := html.EscapeString(spec.Brand)
	themeAttr := ""
	if spec.Theme == "light" {
		themeAttr = ` data-tma-theme="light"`
	}

	return fmt.Sprintf(`<!DOCTYPE html>
<html lang="ru"%s>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"/>
<title>%s</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
:root{
  --bg:#000000;--tile:#151517;--raised:#1d1d21;--surface:#28282e;
  --ink:#f5f5f7;--muted:#8e8e93;--faint:#5c5c62;
  --border:rgba(255,255,255,0.08);--border-strong:rgba(255,255,255,0.14);
  --dock:rgba(24,24,27,0.84);--dock-pill:rgba(255,255,255,0.11);
  --cta:#f5f5f7;--cta-ink:#111111;--accent:%s;
  --tg-theme-bg-color:var(--bg) !important;
  --tg-theme-secondary-bg-color:var(--bg) !important;
  --tg-theme-text-color:var(--ink) !important;
}
[data-tma-theme="light"]{
  --bg:#f5f5f7;--tile:#ffffff;--raised:#ececf0;--surface:#e0e0e5;
  --ink:#111111;--muted:#6e6e73;--faint:#9a9aa0;
  --border:rgba(0,0,0,0.07);--border-strong:rgba(0,0,0,0.13);
  --dock:rgba(255,255,255,0.86);--dock-pill:rgba(0,0,0,0.07);
  --cta:#111111;--cta-ink:#ffffff;
}
*,*::before,*::after{box-sizing:border-box;min-width:0;-webkit-tap-highlight-color:transparent;}
html,body{margin:0;padding:0;max-width:100%%;min-height:100dvh;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","SF Pro Display",system-ui,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden;}
body{padding:14px 16px calc(104px + env(safe-area-inset-bottom,0px));}
button,input{font-family:inherit;}

.head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;}
.brand{font-size:20px;font-weight:700;letter-spacing:-0.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.status-pill{height:28px;padding:0 11px;border-radius:999px;background:var(--tile);border:1px solid var(--border);color:var(--ink);font-size:12px;font-weight:600;display:inline-flex;align-items:center;gap:6px;flex-shrink:0;cursor:pointer;}
.status-dot{width:6px;height:6px;border-radius:50%%;background:#34c759;}

.hero{position:relative;overflow:hidden;border-radius:26px;background:var(--tile);border:1px solid var(--border);padding:18px;margin-bottom:12px;}
.hero::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(115%% 95%% at 100%% 0%%,rgba(255,255,255,0.075),transparent 58%%);}
[data-tma-theme="light"] .hero::after{background:radial-gradient(115%% 95%% at 100%% 0%%,rgba(0,0,0,0.03),transparent 58%%);}
.kicker{font-size:10.5px;font-weight:650;letter-spacing:0.05em;text-transform:uppercase;color:var(--muted);margin-bottom:5px;}
.hero h1{margin:0 0 6px;font-size:22px;font-weight:700;letter-spacing:-0.03em;line-height:1.15;}
.hero p{margin:0;font-size:13px;color:var(--muted);line-height:1.45;}
.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:14px;}
.m-cell{padding:9px 10px;border-radius:14px;background:var(--raised);border:1px solid var(--border);}
.m-val{font-size:13.5px;font-weight:700;letter-spacing:-0.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.m-lbl{font-size:10.5px;color:var(--muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}

.chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:11px;scrollbar-width:none;}
.chips::-webkit-scrollbar{display:none;}
.chip{height:28px;padding:0 12px;border-radius:999px;border:1px solid var(--border);background:var(--tile);color:var(--muted);font-size:12px;font-weight:600;white-space:nowrap;cursor:pointer;transition:all .15s ease;}
.chip.active{background:var(--cta);color:var(--cta-ink);border-color:transparent;}

.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}
.tile{border:1px solid var(--border);border-radius:22px;background:var(--tile);padding:14px;color:var(--ink);text-align:left;cursor:pointer;display:flex;flex-direction:column;justify-content:space-between;min-height:148px;transition:transform .16s cubic-bezier(.22,1,.36,1);}
.tile:active{transform:scale(0.97);}
.tile-top{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:14px;}
.ic-box{width:34px;height:34px;border-radius:11px;background:var(--raised);display:grid;place-items:center;color:var(--ink);flex-shrink:0;}
.tag{font-size:10.5px;font-weight:650;padding:3px 8px;border-radius:999px;background:var(--raised);color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:86px;}
.t-title{font-size:14px;font-weight:650;letter-spacing:-0.015em;line-height:1.25;margin-bottom:4px;overflow-wrap:break-word;}
.t-price{font-size:15.5px;font-weight:700;letter-spacing:-0.02em;font-variant-numeric:tabular-nums;}
.t-sub{font-size:11.5px;font-weight:500;color:var(--muted);margin-top:2px;}

.list{display:flex;flex-direction:column;gap:8px;}
.row-card{border:1px solid var(--border);border-radius:20px;background:var(--tile);padding:14px;display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--ink);text-align:left;cursor:pointer;transition:transform .15s ease;}
.row-card:active{transform:scale(0.985);}

.bento{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}
.btile{background:var(--tile);border:1px solid var(--border);border-radius:20px;padding:15px;}
.bval{font-size:19px;font-weight:700;letter-spacing:-0.025em;font-variant-numeric:tabular-nums;}
.blbl{font-size:11.5px;color:var(--muted);margin-top:3px;}

.faq-card{background:var(--tile);border:1px solid var(--border);border-radius:18px;padding:14px 16px;}
.faq-q{font-size:13.5px;font-weight:650;margin-bottom:4px;}
.faq-a{font-size:12.5px;color:var(--muted);line-height:1.45;}

.view{display:none;}
.view.active{display:block;}

.dock-wrap{position:fixed;inset-inline:0;bottom:0;z-index:40;display:flex;justify-content:center;padding:8px 14px calc(env(safe-area-inset-bottom,0px) + 12px);pointer-events:none;}
.dock-row{pointer-events:auto;display:flex;align-items:center;gap:8px;width:100%%;max-width:348px;}
.dock-pill{flex:1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:4px;border-radius:999px;background:var(--dock);border:1px solid var(--border);-webkit-backdrop-filter:blur(24px);backdrop-filter:blur(24px);box-shadow:0 12px 32px rgba(0,0,0,0.34);}
.dbtn{height:44px;border:0;border-radius:999px;background:transparent;color:var(--muted);font-size:11px;font-weight:600;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:pointer;transition:transform .14s,background .2s,color .2s;}
.dbtn:active{transform:scale(0.92);}
.dbtn.active{background:var(--dock-pill);color:var(--ink);}
.dock-profile{width:52px;height:52px;flex-shrink:0;border-radius:50%%;border:1px solid var(--border);background:var(--dock);color:var(--muted);-webkit-backdrop-filter:blur(24px);backdrop-filter:blur(24px);box-shadow:0 12px 32px rgba(0,0,0,0.34);display:grid;place-items:center;cursor:pointer;transition:transform .14s,color .2s;}
.dock-profile:active{transform:scale(0.92);}
.dock-profile.active{color:var(--ink);border-color:var(--border-strong);}

.sheet-bg{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,0.56);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);opacity:0;pointer-events:none;transition:opacity .22s ease;display:flex;align-items:flex-end;justify-content:center;}
.sheet-bg.open{opacity:1;pointer-events:auto;}
.sheet{width:100%%;max-width:440px;background:var(--tile);border-top:1px solid var(--border-strong);border-radius:28px 28px 0 0;padding:10px 18px calc(24px + env(safe-area-inset-bottom,0px));transform:translateY(100%%);transition:transform .36s cubic-bezier(.32,.72,0,1);max-height:86dvh;overflow-y:auto;}
.sheet-bg.open .sheet{transform:translateY(0);}
.handle{width:38px;height:4px;border-radius:99px;background:var(--border-strong);margin:0 auto 14px;}
.quote{position:relative;overflow:hidden;border-radius:12px;background:var(--raised);padding:10px 13px 10px 15px;font-size:12.5px;color:var(--muted);line-height:1.45;margin-bottom:12px;}
.quote::before{content:"";position:absolute;inset-block:0;left:0;width:3px;background:var(--accent);}
.opt-row{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 14px;}
.opt-btn{height:34px;padding:0 12px;border-radius:11px;border:1px solid var(--border);background:var(--raised);color:var(--ink);font-size:12.5px;font-weight:600;cursor:pointer;}
.opt-btn.active{background:var(--cta);color:var(--cta-ink);border-color:transparent;}
.bullets{display:flex;flex-direction:column;gap:5px;margin:0 0 14px;font-size:12.5px;color:var(--ink);}
.b-row{display:flex;align-items:center;gap:7px;}
.b-dot{width:5px;height:5px;border-radius:50%%;background:var(--accent);flex-shrink:0;}
.cta{width:100%%;height:48px;border:0;border-radius:15px;background:var(--accent);color:#ffffff;font-size:14.5px;font-weight:650;letter-spacing:-0.015em;cursor:pointer;transition:transform .14s ease;}
.cta:active{transform:scale(0.98);}
.pay-row{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;}
.pay-chip{height:32px;padding:0 11px;border-radius:999px;border:1px solid var(--border);background:var(--tile);color:var(--muted);font-size:12px;font-weight:600;cursor:pointer;}
.pay-chip.active{border-color:var(--accent);color:var(--ink);background:var(--raised);}

.toast{position:fixed;top:12px;left:16px;right:16px;z-index:100;padding:11px 14px;border-radius:15px;background:var(--raised);border:1px solid var(--border-strong);color:var(--ink);font-size:13px;font-weight:600;text-align:center;opacity:0;transform:translateY(-8px);pointer-events:none;transition:all .22s ease;}
.toast.show{opacity:1;transform:translateY(0);}
</style>
</head>
<body>
<div id="toast" class="toast"></div>
<header class="head">
  <div class="brand" id="hdrBrand"></div>
  <button class="status-pill" onclick="setTab('orders')"><span class="status-dot"></span><span id="hdrStatus"></span></button>
</header>
<main>
  <section id="v-main" class="view active"></section>
  <section id="v-orders" class="view"></section>
  <section id="v-info" class="view"></section>
  <section id="v-profile" class="view"></section>
</main>
<div class="dock-wrap"><div class="dock-row" id="dockRow"></div></div>
<div class="sheet-bg" id="sheetBg" onclick="if(event.target===this)closeSheet()"><div class="sheet" id="sheetBody"></div></div>

<script>
const tg = (window.Telegram && window.Telegram.WebApp) || { ready:function(){}, expand:function(){}, sendData:function(){}, HapticFeedback:{ impactOccurred:function(){} }, initDataUnsafe:{} };
try { tg.ready(); tg.expand(); } catch {}
const SPEC = %s;
let activeTab = 'main', activeTag = 'Все', cart = [], selectedPay = (SPEC.pay_methods && SPEC.pay_methods[0]) || 'Telegram Stars', selectedOpt = '';
const SVG = {
  shield:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z"/></svg>',
  bolt:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></svg>',
  crown:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 18h18l-2-10-4.5 4L12 6l-2.5 6L5 8l-2 10Z"/></svg>',
  box:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3Z"/></svg>',
  clock:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  coffee:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 8h11v7a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V8Z"/><path d="M16 10h2a2.5 2.5 0 0 1 0 5h-2"/></svg>',
  star:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>',
  key:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/></svg>',
  spark:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8L12 3Z"/></svg>',
  grid:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>',
  bag:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 8h12l-1 12H7L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  info:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></svg>',
  user:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>'
};
function esc(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function haptic(){ try { tg.HapticFeedback && tg.HapticFeedback.impactOccurred('light'); } catch {} }
function showToast(m){ const t=document.getElementById('toast'); t.textContent=m; t.classList.add('show'); clearTimeout(window.__tt); window.__tt=setTimeout(()=>t.classList.remove('show'),2100); }

function renderHeader(){
  document.getElementById('hdrBrand').textContent = SPEC.brand || 'Mini App';
  document.getElementById('hdrStatus').textContent = cart.length ? ('Заказ: ' + cart.length) : (SPEC.status_pill || 'Онлайн');
}

function renderDock(){
  const L = SPEC.tab_labels || ['Витрина','Заказ','Инфо','Профиль'];
  const row = document.getElementById('dockRow');
  if (SPEC.dock === 'minimal') {
    row.innerHTML = '<nav class="dock-pill">'
      + '<button class="dbtn '+(activeTab==='main'?'active':'')+'" onclick="setTab(\'main\')">'+SVG.grid+'<span>'+esc(L[0])+'</span></button>'
      + '<button class="dbtn '+(activeTab==='orders'?'active':'')+'" onclick="setTab(\'orders\')">'+SVG.bag+'<span>'+esc(L[1])+'</span></button>'
      + '<button class="dbtn '+(activeTab==='profile'?'active':'')+'" onclick="setTab(\'profile\')">'+SVG.user+'<span>'+esc(L[3])+'</span></button>'
      + '</nav>';
  } else {
    row.innerHTML = '<nav class="dock-pill">'
      + '<button class="dbtn '+(activeTab==='main'?'active':'')+'" onclick="setTab(\'main\')">'+SVG.grid+'<span>'+esc(L[0])+'</span></button>'
      + '<button class="dbtn '+(activeTab==='orders'?'active':'')+'" onclick="setTab(\'orders\')">'+SVG.bag+'<span>'+esc(L[1])+'</span></button>'
      + '<button class="dbtn '+(activeTab==='info'?'active':'')+'" onclick="setTab(\'info\')">'+SVG.info+'<span>'+esc(L[2])+'</span></button>'
      + '</nav>'
      + '<button class="dock-profile '+(activeTab==='profile'?'active':'')+'" onclick="setTab(\'profile\')" aria-label="Профиль">'+SVG.user+'</button>';
  }
}

function renderMain(){
  const tags = ['Все', ...Array.from(new Set((SPEC.items||[]).map(x=>x.tag).filter(Boolean)))];
  const filtered = (SPEC.items||[]).filter(it => activeTag === 'Все' || it.tag === activeTag);
  const metricsHtml = (SPEC.hero_metrics||[]).slice(0,3).map(m =>
    '<div class="m-cell"><div class="m-val">'+esc(m.value)+'</div><div class="m-lbl">'+esc(m.label)+'</div></div>'
  ).join('');

  const itemsHtml = SPEC.layout === 'list'
    ? '<div class="list">' + filtered.map(it =>
        '<button class="row-card" onclick="openSheet(\''+esc(it.id)+'\')">'
        + '<div style="display:flex;align-items:center;gap:11px;min-width:0;"><span class="ic-box">'+(SVG[it.icon]||SVG.box)+'</span><div style="min-width:0;"><div class="t-title" style="margin:0;">'+esc(it.title)+'</div><div class="t-sub">'+esc(it.tag || it.sub_price)+'</div></div></div>'
        + '<div style="text-align:right;flex-shrink:0;"><div class="t-price">'+esc(it.price)+'</div>'+(it.sub_price?'<div class="t-sub">'+esc(it.sub_price)+'</div>':'')+'</div>'
        + '</button>'
      ).join('') + '</div>'
    : '<div class="grid">' + filtered.map(it =>
        '<button class="tile" onclick="openSheet(\''+esc(it.id)+'\')">'
        + '<div class="tile-top"><span class="ic-box">'+(SVG[it.icon]||SVG.box)+'</span>'+(it.tag?'<span class="tag">'+esc(it.tag)+'</span>':'')+'</div>'
        + '<div><div class="t-title">'+esc(it.title)+'</div><div class="t-price">'+esc(it.price)+'</div>'+(it.sub_price?'<div class="t-sub">'+esc(it.sub_price)+'</div>':'')+'</div>'
        + '</button>'
      ).join('') + '</div>';

  document.getElementById('v-main').innerHTML =
    '<div class="hero"><div class="kicker">'+esc(SPEC.hero_kicker)+'</div><h1>'+esc(SPEC.hero_title)+'</h1><p>'+esc(SPEC.hero_subtitle)+'</p>'
    + (metricsHtml ? '<div class="metrics">'+metricsHtml+'</div>' : '') + '</div>'
    + (tags.length > 2 ? '<div class="chips">'+tags.map(t => '<button class="chip '+(activeTag===t?'active':'')+'" onclick="activeTag=\''+esc(t)+'\';renderMain()">'+esc(t)+'</button>').join('')+'</div>' : '')
    + itemsHtml;
}

function renderOrders(){
  renderHeader();
  const el = document.getElementById('v-orders');
  if (!cart.length) {
    el.innerHTML = '<div class="hero"><div class="kicker">Оформление</div><h1>Пока пусто</h1><p>Выберите позицию на главном экране — она сразу появится здесь.</p></div>';
    return;
  }
  el.innerHTML = '<div class="hero"><div class="kicker">Ваш заказ</div><h1>Выбрано: '+cart.length+'</h1><p>Выберите способ оплаты и подтвердите передачу заказа в бот.</p></div>'
    + '<div class="list" style="margin-bottom:14px;">'
    + cart.map((c,i) => '<div class="row-card" style="cursor:default;"><div><div class="t-title" style="margin:0;">'+esc(c.title)+'</div><div class="t-sub">'+esc(c.option)+' · '+esc(c.price)+'</div></div><button onclick="cart.splice('+i+',1);renderOrders()" style="border:0;background:var(--raised);color:var(--ink);border-radius:99px;width:28px;height:28px;cursor:pointer;">×</button></div>').join('')
    + '</div>'
    + '<div class="pay-row">' + (SPEC.pay_methods||[]).map(pm => '<button class="pay-chip '+(selectedPay===pm?'active':'')+'" onclick="selectedPay=\''+esc(pm)+'\';renderOrders()">'+esc(pm)+'</button>').join('') + '</div>'
    + '<button class="cta" onclick="submitOrder()">'+esc(SPEC.cta_label || 'Оформить')+' · '+esc(selectedPay)+'</button>';
}

function renderInfoAndProfile(){
  const faqHtml = (SPEC.faq||[]).map(f => '<div class="faq-card"><div class="faq-q">'+esc(f.q)+'</div><div class="faq-a">'+esc(f.a)+'</div></div>').join('');
  document.getElementById('v-info').innerHTML =
    '<div class="hero"><div class="kicker">О сервисе</div><h1>'+esc(SPEC.brand)+'</h1><p>'+esc(SPEC.hero_subtitle)+'</p></div>'
    + '<div class="list">'+faqHtml+'</div>';

  const uName = (tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.first_name) || 'Клиент';
  const bentoHtml = (SPEC.profile_bento||[]).slice(0,4).map(b => '<div class="btile"><div class="bval">'+esc(b.value)+'</div><div class="blbl">'+esc(b.label)+'</div></div>').join('');
  document.getElementById('v-profile').innerHTML =
    '<div class="hero"><div class="kicker">Профиль Telegram</div><h1>'+esc(uName)+'</h1><p>Все покупки и статусы синхронизированы с вашим ботом.</p></div>'
    + '<div class="bento">'+bentoHtml+'</div>';
}

function openSheet(id){
  haptic();
  const it = (SPEC.items||[]).find(x => String(x.id) === String(id));
  if (!it) return;
  selectedOpt = (it.options && it.options[0]) || '';
  renderSheetContent(it);
  document.getElementById('sheetBg').classList.add('open');
}

function renderSheetContent(it){
  const opts = (it.options||[]).map(o => '<button class="opt-btn '+(selectedOpt===o?'active':'')+'" onclick="pickOpt(\''+esc(it.id)+'\',\''+esc(o)+'\')">'+esc(o)+'</button>').join('');
  const blts = (it.bullets||[]).map(b => '<div class="b-row"><span class="b-dot"></span><span>'+esc(b)+'</span></div>').join('');
  document.getElementById('sheetBody').innerHTML =
    '<div class="handle"></div>'
    + '<div class="kicker">'+esc(it.tag || 'Подробности')+'</div>'
    + '<div style="font-size:20px;font-weight:700;letter-spacing:-0.025em;margin-bottom:8px;">'+esc(it.title)+'</div>'
    + '<div class="quote">'+esc(it.desc)+'</div>'
    + (blts ? '<div class="bullets">'+blts+'</div>' : '')
    + (opts ? '<div style="font-size:11.5px;color:var(--muted);font-weight:600;">Вариант</div><div class="opt-row">'+opts+'</div>' : '')
    + '<button class="cta" onclick="addToCart(\''+esc(it.id)+'\')">Выбрать · '+esc(it.price)+'</button>';
}

function pickOpt(id, opt){
  selectedOpt = opt;
  const it = (SPEC.items||[]).find(x => String(x.id) === String(id));
  if (it) renderSheetContent(it);
}

function closeSheet(){ document.getElementById('sheetBg').classList.remove('open'); }
function addToCart(id){
  haptic();
  const it = (SPEC.items||[]).find(x => String(x.id) === String(id));
  if (!it) return;
  cart.push({ id: it.id, title: it.title, price: it.price, option: selectedOpt || it.tag || '' });
  closeSheet();
  renderOrders();
  showToast('Добавлено: ' + it.title);
}
function submitOrder(){
  haptic();
  try { tg.sendData(JSON.stringify({ type: 'miniapp_order', pay_method: selectedPay, items: cart })); } catch {}
  cart = [];
  renderOrders();
  showToast('Заказ передан в Telegram-бот (' + selectedPay + ')');
}
function setTab(t){
  haptic();
  activeTab = t;
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const el = document.getElementById('v-' + t);
  if (el) el.classList.add('active');
  renderDock();
}
renderHeader(); renderMain(); renderOrders(); renderInfoAndProfile(); renderDock();
</script>
</body>
</html>`, themeAttr, safeTitle, spec.Accent, safeJSON)
}
