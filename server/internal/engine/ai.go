package engine

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode"

	"drendor/server/internal/config"
	"drendor/server/internal/store"
	"drendor/server/internal/tg"
)

const BuiltinEngineLabel = "Drendor Architect v3 (Встроенный · подключите API в ⚙)"

type AICredentials struct {
	Provider  string
	APIURL    string
	APIKey    string
	Model     string
	Source    string // "override" | "node" | "user" | "server" | "builtin"
	IsRealLLM bool
}

func (c AICredentials) EngineLabel() string {
	if c.IsRealLLM {
		m := strings.TrimSpace(c.Model)
		if m == "" {
			m = "custom-llm"
		}
		return fmt.Sprintf("%s (Live API)", m)
	}
	return BuiltinEngineLabel
}

type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type TestConnectionResult struct {
	OK        bool   `json:"ok"`
	LatencyMs int    `json:"latency_ms"`
	Model     string `json:"model"`
	Reply     string `json:"reply,omitempty"`
	Error     string `json:"error,omitempty"`
}

type AIReplyOptions struct {
	Config        *config.Config
	NodeData      *store.FlowNodeData
	OwnerAIConfig *store.AIConfig
	SystemPrompt  string
	KnowledgeBase string
	History       []store.AIChatTurn
	UserText      string
	FirstName     string
}

type openAIChatReq struct {
	Model          string            `json:"model"`
	Messages       []ChatMessage     `json:"messages"`
	Temperature    float64           `json:"temperature"`
	MaxTokens      int               `json:"max_tokens,omitempty"`
	ResponseFormat map[string]string `json:"response_format,omitempty"`
}

type openAIChatResp struct {
	Choices []struct {
		Message ChatMessage `json:"message"`
	} `json:"choices"`
	Error *struct {
		Message string `json:"message"`
		Type    string `json:"type"`
		Code    any    `json:"code"`
	} `json:"error,omitempty"`
}

// ProviderDefaults maps canonical provider IDs to their OpenAI-compatible chat/completions URL and default model.
func ProviderDefaults(provider string) (apiURL string, defaultModel string) {
	switch strings.ToLower(strings.TrimSpace(provider)) {
	case "openai":
		return "https://api.openai.com/v1/chat/completions", "gpt-4o-mini"
	case "deepseek":
		return "https://api.deepseek.com/v1/chat/completions", "deepseek-chat"
	case "openrouter":
		return "https://openrouter.ai/api/v1/chat/completions", "openai/gpt-4o-mini"
	case "gemini":
		return "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", "gemini-2.5-flash"
	case "custom":
		return "", "gpt-4o-mini"
	default:
		return "", ""
	}
}

// NormalizeChatCompletionsURL appends /chat/completions when a user enters a bare OpenAI-compatible base URL (e.g. .../v1).
func NormalizeChatCompletionsURL(rawURL string) string {
	u := strings.TrimSpace(rawURL)
	if u == "" {
		return ""
	}
	trimmed := strings.TrimRight(u, "/")
	lower := strings.ToLower(trimmed)
	if strings.HasSuffix(lower, "/v1") || strings.HasSuffix(lower, "/openai") {
		return trimmed + "/chat/completions"
	}
	return u
}

func inferProviderFromURL(rawURL string) string {
	l := strings.ToLower(strings.TrimSpace(rawURL))
	switch {
	case strings.Contains(l, "openrouter.ai"):
		return "openrouter"
	case strings.Contains(l, "deepseek.com"):
		return "deepseek"
	case strings.Contains(l, "generativelanguage.googleapis.com"):
		return "gemini"
	case strings.Contains(l, "api.openai.com"):
		return "openai"
	case l != "":
		return "custom"
	default:
		return "openai"
	}
}

func normalizeOpenRouterModel(apiURL, model string) string {
	m := strings.TrimSpace(model)
	if m == "" || !strings.Contains(strings.ToLower(apiURL), "openrouter.ai") || strings.Contains(m, "/") {
		return m
	}
	lm := strings.ToLower(m)
	switch {
	case strings.HasPrefix(lm, "gpt-"), strings.HasPrefix(lm, "o1"), strings.HasPrefix(lm, "o3"), strings.HasPrefix(lm, "o4"):
		return "openai/" + m
	case strings.HasPrefix(lm, "deepseek"):
		return "deepseek/" + m
	case strings.HasPrefix(lm, "gemini"):
		return "google/" + m
	case strings.HasPrefix(lm, "claude"):
		return "anthropic/" + m
	default:
		return m
	}
}

func buildCredsFromConfig(provider, apiURL, apiKey, model, source string) AICredentials {
	prov := strings.ToLower(strings.TrimSpace(provider))
	if prov == "" || prov == "platform" {
		prov = inferProviderFromURL(apiURL)
	}
	defURL, defModel := ProviderDefaults(prov)
	finalURL := NormalizeChatCompletionsURL(apiURL)
	if finalURL == "" {
		finalURL = defURL
	}
	if finalURL == "" {
		finalURL = "https://api.openai.com/v1/chat/completions"
	}
	finalModel := strings.TrimSpace(model)
	if finalModel == "" {
		finalModel = defModel
	}
	if finalModel == "" {
		finalModel = "gpt-4o-mini"
	}
	finalModel = normalizeOpenRouterModel(finalURL, finalModel)
	return AICredentials{
		Provider:  prov,
		APIURL:    finalURL,
		APIKey:    strings.TrimSpace(apiKey),
		Model:     finalModel,
		Source:    source,
		IsRealLLM: true,
	}
}

// ResolveNodeAICredentials resolves API credentials in strict priority order:
// 1) Node's own BYOK settings (AIAPIKey or custom AIAPIURL)
// 2) Bot owner's saved User.AIConfig
// 3) Server .env cfg.OpenAIAPIKey
// 4) Built-in fallback
func ResolveNodeAICredentials(nodeData *store.FlowNodeData, ownerCfg *store.AIConfig, cfg *config.Config) AICredentials {
	nodeModelHint := ""
	nodeProv := ""
	if nodeData != nil {
		nodeProv = strings.ToLower(strings.TrimSpace(nodeData.AIProvider))
		nodeModelHint = strings.TrimSpace(nodeData.AIModel)
		if nodeModelHint == "" {
			nodeModelHint = strings.TrimSpace(nodeData.ModelHint)
		}

		hasNodeKey := strings.TrimSpace(nodeData.AIAPIKey) != ""
		hasNodeCustomURL := nodeProv == "custom" && strings.TrimSpace(nodeData.AIAPIURL) != ""
		if hasNodeKey || hasNodeCustomURL {
			prov := nodeProv
			if prov == "" || prov == "platform" {
				if strings.TrimSpace(nodeData.AIAPIURL) != "" {
					prov = "custom"
				} else {
					prov = "openai"
				}
			}
			return buildCredsFromConfig(prov, nodeData.AIAPIURL, nodeData.AIAPIKey, nodeModelHint, "node")
		}
	}

	// Tier 2: Bot owner's saved AIConfig
	if ownerCfg != nil {
		ownerProv := strings.ToLower(strings.TrimSpace(ownerCfg.Provider))
		hasOwnerKey := strings.TrimSpace(ownerCfg.APIKey) != ""
		hasOwnerCustomURL := ownerProv == "custom" && strings.TrimSpace(ownerCfg.APIURL) != ""
		if hasOwnerKey || hasOwnerCustomURL {
			model := strings.TrimSpace(ownerCfg.Model)
			if nodeData != nil && strings.TrimSpace(nodeData.AIModel) != "" && (nodeProv == ownerProv && ownerProv != "") {
				model = strings.TrimSpace(nodeData.AIModel)
			}
			return buildCredsFromConfig(ownerProv, ownerCfg.APIURL, ownerCfg.APIKey, model, "user")
		}
	}

	// Tier 3: Server .env config
	if cfg != nil && strings.TrimSpace(cfg.OpenAIAPIKey) != "" {
		srvProv := inferProviderFromURL(cfg.OpenAIAPIURL)
		model := strings.TrimSpace(cfg.OpenAIModel)
		if nodeData != nil && strings.TrimSpace(nodeData.AIModel) != "" && nodeProv == srvProv {
			model = strings.TrimSpace(nodeData.AIModel)
		}
		return buildCredsFromConfig(srvProv, cfg.OpenAIAPIURL, cfg.OpenAIAPIKey, model, "server")
	}

	return AICredentials{
		Provider:  "platform",
		Model:     "Drendor Architect v3",
		Source:    "builtin",
		IsRealLLM: false,
	}
}

// ResolveUserAICredentials resolves Copilot/API credentials in priority order:
// 1) Explicit request override
// 2) User's saved AIConfig
// 3) Server .env cfg.OpenAIAPIKey
// 4) Built-in fallback
func ResolveUserAICredentials(override *store.AIConfig, userCfg *store.AIConfig, cfg *config.Config) AICredentials {
	if override != nil {
		ovProv := strings.ToLower(strings.TrimSpace(override.Provider))
		ovURL := strings.TrimSpace(override.APIURL)
		ovKey := strings.TrimSpace(override.APIKey)
		ovModel := strings.TrimSpace(override.Model)

		// If caller sent provider/url/model to test or override without retyping their saved masked key, inherit user's stored key when appropriate.
		if ovKey == "" && userCfg != nil && strings.TrimSpace(userCfg.APIKey) != "" {
			userProv := strings.ToLower(strings.TrimSpace(userCfg.Provider))
			if ovProv == "" || ovProv == "platform" || ovProv == userProv {
				ovKey = strings.TrimSpace(userCfg.APIKey)
				if ovProv == "" || ovProv == "platform" {
					ovProv = userProv
				}
				if ovURL == "" {
					ovURL = strings.TrimSpace(userCfg.APIURL)
				}
				if ovModel == "" {
					ovModel = strings.TrimSpace(userCfg.Model)
				}
			}
		}

		hasKey := ovKey != ""
		hasCustomURL := ovProv == "custom" && ovURL != ""
		if hasKey || hasCustomURL {
			if ovProv == "" || ovProv == "platform" {
				if ovURL != "" {
					ovProv = "custom"
				} else {
					ovProv = "openai"
				}
			}
			return buildCredsFromConfig(ovProv, ovURL, ovKey, ovModel, "override")
		}
	}

	if userCfg != nil {
		uProv := strings.ToLower(strings.TrimSpace(userCfg.Provider))
		hasKey := strings.TrimSpace(userCfg.APIKey) != ""
		hasCustomURL := uProv == "custom" && strings.TrimSpace(userCfg.APIURL) != ""
		if hasKey || hasCustomURL {
			return buildCredsFromConfig(uProv, userCfg.APIURL, userCfg.APIKey, userCfg.Model, "user")
		}
	}

	if cfg != nil && strings.TrimSpace(cfg.OpenAIAPIKey) != "" {
		srvProv := inferProviderFromURL(cfg.OpenAIAPIURL)
		return buildCredsFromConfig(srvProv, cfg.OpenAIAPIURL, cfg.OpenAIAPIKey, cfg.OpenAIModel, "server")
	}

	return AICredentials{
		Provider:  "platform",
		Model:     "Drendor Architect v3",
		Source:    "builtin",
		IsRealLLM: false,
	}
}

// CallChatCompletion calls any OpenAI-compatible /chat/completions endpoint and returns the assistant text or exact upstream error.
func CallChatCompletion(
	ctx context.Context,
	creds AICredentials,
	messages []ChatMessage,
	temperature float64,
	maxTokens int,
	jsonMode bool,
) (string, error) {
	if !creds.IsRealLLM || strings.TrimSpace(creds.APIURL) == "" {
		return "", fmt.Errorf("внешний LLM API не настроен")
	}

	if temperature < 0 {
		temperature = 0
	}
	if temperature > 1.5 {
		temperature = 1.5
	}

	doRequest := func(useJSONMode bool) (string, int, error) {
		reqBody := openAIChatReq{
			Model:       creds.Model,
			Messages:    messages,
			Temperature: temperature,
			MaxTokens:   maxTokens,
		}
		if useJSONMode {
			reqBody.ResponseFormat = map[string]string{"type": "json_object"}
		}

		raw, err := json.Marshal(reqBody)
		if err != nil {
			return "", 0, err
		}

		timeout := 24 * time.Second
		if maxTokens >= 3000 {
			timeout = 45 * time.Second
		} else if maxTokens >= 1500 {
			timeout = 35 * time.Second
		} else if maxTokens > 0 && maxTokens <= 32 {
			timeout = 12 * time.Second
		}
		cctx, cancel := context.WithTimeout(ctx, timeout)
		defer cancel()

		req, err := http.NewRequestWithContext(cctx, http.MethodPost, creds.APIURL, bytes.NewReader(raw))
		if err != nil {
			return "", 0, err
		}
		req.Header.Set("Content-Type", "application/json")
		if creds.APIKey != "" {
			req.Header.Set("Authorization", "Bearer "+creds.APIKey)
		}
		if strings.Contains(strings.ToLower(creds.APIURL), "openrouter.ai") {
			req.Header.Set("HTTP-Referer", "https://drendor.com")
			req.Header.Set("X-Title", "Drendor Studio")
		}

		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return "", 0, err
		}
		defer resp.Body.Close()

		body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
		if err != nil {
			return "", resp.StatusCode, err
		}

		var parsed openAIChatResp
		_ = json.Unmarshal(body, &parsed)

		if resp.StatusCode != http.StatusOK {
			detail := ""
			if parsed.Error != nil && strings.TrimSpace(parsed.Error.Message) != "" {
				detail = strings.TrimSpace(parsed.Error.Message)
			} else {
				detail = strings.TrimSpace(truncateRunes(string(body), 280))
			}
			if detail == "" {
				detail = http.StatusText(resp.StatusCode)
			}
			return "", resp.StatusCode, fmt.Errorf("HTTP %d: %s", resp.StatusCode, detail)
		}

		if len(parsed.Choices) == 0 {
			return "", resp.StatusCode, fmt.Errorf("пустой ответ от модели (0 choices)")
		}
		return parsed.Choices[0].Message.Content, resp.StatusCode, nil
	}

	reply, status, err := doRequest(jsonMode)
	if err != nil && jsonMode && status == http.StatusBadRequest && strings.Contains(strings.ToLower(err.Error()), "response_format") {
		reply, _, err = doRequest(false)
	}
	return reply, err
}

// TestAIConnection sends a real minimal 10-token ping to verify an OpenAI-compatible API endpoint.
func TestAIConnection(ctx context.Context, creds AICredentials) TestConnectionResult {
	if !creds.IsRealLLM {
		return TestConnectionResult{
			OK:        false,
			LatencyMs: 0,
			Model:     BuiltinEngineLabel,
			Error:     "API-ключ не задан — сейчас активен встроенный режим без внешнего LLM. Укажите API Key (OpenAI, DeepSeek, OpenRouter, Gemini или Custom URL) и повторите проверку.",
		}
	}

	start := time.Now()
	reply, err := CallChatCompletion(ctx, creds, []ChatMessage{
		{Role: "system", Content: "Reply concisely."},
		{Role: "user", Content: "Ответь одним словом: OK"},
	}, 0.2, 16, false)
	latency := int(time.Since(start).Milliseconds())
	if latency < 1 {
		latency = 1
	}

	if err != nil {
		return TestConnectionResult{
			OK:        false,
			LatencyMs: latency,
			Model:     creds.Model,
			Error:     err.Error(),
		}
	}

	return TestConnectionResult{
		OK:        true,
		LatencyMs: latency,
		Model:     creds.Model,
		Reply:     strings.TrimSpace(reply),
	}
}

// GenerateAIReply queries OpenAI-compatible endpoint if configured, with a smart Russian knowledge-base FAQ fallback so AI nodes NEVER fail.
func GenerateAIReply(ctx context.Context, cfg *config.Config, systemPrompt, knowledgeBase, userText, firstName string) string {
	replyHTML, _, _ := GenerateAIReplyWithOptions(ctx, AIReplyOptions{
		Config:        cfg,
		SystemPrompt:  systemPrompt,
		KnowledgeBase: knowledgeBase,
		UserText:      userText,
		FirstName:     firstName,
	})
	return replyHTML
}

// GenerateAIReplyWithOptions resolves per-node / owner / server AI credentials, passes multi-turn history & temperature, and gracefully falls back if unavailable.
func GenerateAIReplyWithOptions(ctx context.Context, opts AIReplyOptions) (replyHTML string, replyPlain string, usedRealLLM bool) {
	sys := strings.TrimSpace(opts.SystemPrompt)
	if sys == "" {
		sys = "Ты вежливый ИИ-консультант в Telegram. Отвечай кратко, дружелюбно и по делу на русском языке."
	}
	kb := strings.TrimSpace(opts.KnowledgeBase)

	creds := ResolveNodeAICredentials(opts.NodeData, opts.OwnerAIConfig, opts.Config)
	if creds.IsRealLLM {
		fullSys := sys
		if kb != "" {
			fullSys += "\n\nБаза знаний:\n" + kb
		}
		msgs := make([]ChatMessage, 0, len(opts.History)+2)
		msgs = append(msgs, ChatMessage{Role: "system", Content: fullSys})
		for _, turn := range opts.History {
			role := strings.ToLower(strings.TrimSpace(turn.Role))
			if role != "user" && role != "assistant" {
				continue
			}
			content := strings.TrimSpace(turn.Content)
			if content == "" {
				continue
			}
			msgs = append(msgs, ChatMessage{Role: role, Content: content})
		}
		msgs = append(msgs, ChatMessage{Role: "user", Content: opts.UserText})

		temp := 0.7
		if opts.NodeData != nil && opts.NodeData.AITemperature > 0 {
			temp = opts.NodeData.AITemperature
		}
		if reply, err := CallChatCompletion(ctx, creds, msgs, temp, 550, false); err == nil && strings.TrimSpace(reply) != "" {
			clean := strings.TrimSpace(reply)
			return tg.EscapeHTML(clean), clean, true
		}
	}

	fallbackHTML := builtinSmartAssistant(sys, kb, opts.UserText, opts.FirstName, opts.History)
	return fallbackHTML, tg.StripAllHTML(fallbackHTML), false
}

var synonymGroups = [][]string{
	{"цена", "цены", "стоимость", "сколько", "стоит", "прайс", "тариф", "тарифы", "оплата", "купить", "руб", "stars"},
	{"доставка", "доставить", "срок", "сроки", "быстро", "когда", "получить", "выдача"},
	{"поддержка", "оператор", "менеджер", "связь", "контакт", "контакты", "помощь"},
	{"возврат", "гарантия", "отмена", "вернуть"},
	{"миниапп", "miniapp", "mini", "поддомен", "домен", "магазин", "витрина"},
	{"аноним", "деанон", "вопрос", "раскрыть"},
}

func builtinSmartAssistant(sys, kb, userText, firstName string, history []store.AIChatTurn) string {
	q := strings.ToLower(strings.TrimSpace(userText))
	name := tg.EscapeHTML(firstName)
	if name == "" {
		name = "друг"
	}

	if q == "" {
		return fmt.Sprintf("🤖 <b>Здравствуйте, %s!</b> Напишите ваш вопрос, и я сразу подскажу ответ.", name)
	}

	// Check greetings
	if isGreetingOnly(q) {
		if kb != "" {
			lines := splitKnowledgeLines(kb)
			preview := lines[0]
			if len(preview) > 160 {
				preview = preview[:160] + "…"
			}
			return fmt.Sprintf("🤖 <b>Привет, %s!</b> Я ИИ-консультант.\n\nМогу подсказать по услугам, тарифам и условиям:\n<i>%s</i>\n\nЗадайте любой конкретный вопрос!", name, tg.EscapeHTML(preview))
		}
		return fmt.Sprintf("🤖 <b>Привет, %s!</b> Чем могу помочь сегодня? Спрашивайте о тарифах, функциях или заказах.", name)
	}

	if strings.Contains(q, "спасибо") || strings.Contains(q, "благодар") {
		return "🤖 Рад помочь! Если появятся ещё вопросы — просто напишите их в чат."
	}

	// Enrich short follow-up questions with recent user history context for better FAQ matching.
	effectiveQuery := q
	if len([]rune(q)) < 28 && len(history) > 0 {
		for i := len(history) - 1; i >= 0; i-- {
			if history[i].Role == "user" && strings.TrimSpace(history[i].Content) != "" {
				effectiveQuery = strings.ToLower(history[i].Content) + " " + q
				break
			}
		}
	}

	lines := splitKnowledgeLines(kb)
	if len(lines) > 0 {
		qTokens := expandQueryTokens(tokenizeWords(effectiveQuery))
		type scoredLine struct {
			text  string
			score int
		}
		var matches []scoredLine
		for _, line := range lines {
			lTokens := tokenizeWords(strings.ToLower(line))
			score := scoreOverlap(qTokens, lTokens)
			if score > 0 {
				matches = append(matches, scoredLine{text: line, score: score})
			}
		}

		if len(matches) > 0 {
			for i := 0; i < len(matches); i++ {
				for j := i + 1; j < len(matches); j++ {
					if matches[j].score > matches[i].score {
						matches[i], matches[j] = matches[j], matches[i]
					}
				}
			}
			var sb strings.Builder
			sb.WriteString("🤖 <b>Вот что я нашёл по вашему вопросу:</b>\n\n")
			limit := len(matches)
			if limit > 2 {
				limit = 2
			}
			for i := 0; i < limit; i++ {
				sb.WriteString("• ")
				sb.WriteString(tg.EscapeHTML(matches[i].text))
				sb.WriteString("\n")
			}
			sb.WriteString("\nЕсли нужно уточнить детали — напишите или нажмите кнопку связи с поддержкой!")
			return sb.String()
		}

		// No direct keyword match: summarize knowledge base concisely
		var sb strings.Builder
		sb.WriteString(fmt.Sprintf("🤖 <b>%s</b>, уточню основную информацию по нашему сервису:\n\n", name))
		limit := len(lines)
		if limit > 3 {
			limit = 3
		}
		for i := 0; i < limit; i++ {
			sb.WriteString("• ")
			sb.WriteString(tg.EscapeHTML(lines[i]))
			sb.WriteString("\n")
		}
		sb.WriteString("\nУточните, какой именно пункт вас интересует?")
		return sb.String()
	}

	return fmt.Sprintf("🤖 Спасибо за вопрос, <b>%s</b>!\n\nПо теме «<i>%s</i>»: мы работаем 24/7 и готовы помочь с подбором оптимального варианта. Напишите детали задачи или откройте раздел поддержки в меню бота.", name, tg.EscapeHTML(truncateRunes(userText, 80)))
}

func splitKnowledgeLines(kb string) []string {
	rawLines := strings.Split(kb, "\n")
	var out []string
	for _, l := range rawLines {
		trimmed := strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(l), "•-*"))
		if trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func tokenizeWords(s string) []string {
	var words []string
	var cur []rune
	for _, r := range s {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			cur = append(cur, unicode.ToLower(r))
		} else if len(cur) > 0 {
			if len([]rune(string(cur))) >= 2 {
				words = append(words, string(cur))
			}
			cur = cur[:0]
		}
	}
	if len(cur) >= 2 {
		words = append(words, string(cur))
	}
	return words
}

func expandQueryTokens(tokens []string) []string {
	set := make(map[string]bool, len(tokens)*2)
	for _, t := range tokens {
		set[t] = true
		stem := stemWord(t)
		for _, grp := range synonymGroups {
			matched := false
			for _, syn := range grp {
				if strings.HasPrefix(syn, stem) || strings.HasPrefix(t, stemWord(syn)) {
					matched = true
					break
				}
			}
			if matched {
				for _, syn := range grp {
					set[syn] = true
				}
			}
		}
	}
	out := make([]string, 0, len(set))
	for k := range set {
		out = append(out, k)
	}
	return out
}

func stemWord(w string) string {
	r := []rune(w)
	if len(r) > 5 {
		return string(r[:5])
	}
	if len(r) > 4 {
		return string(r[:4])
	}
	return w
}

func scoreOverlap(qTokens, docTokens []string) int {
	score := 0
	for _, qt := range qTokens {
		qStem := stemWord(qt)
		for _, dt := range docTokens {
			if qt == dt {
				score += 3
			} else if len([]rune(qStem)) >= 4 && strings.HasPrefix(dt, qStem) {
				score += 2
			}
		}
	}
	return score
}

func isGreetingOnly(q string) bool {
	words := tokenizeWords(q)
	if len(words) == 0 || len(words) > 3 {
		return false
	}
	for _, w := range words {
		if strings.HasPrefix(w, "привет") || strings.HasPrefix(w, "здравств") || w == "хай" || w == "hello" || w == "hi" || w == "добрый" || w == "день" || w == "вечер" {
			return true
		}
	}
	return false
}

func truncateRunes(s string, max int) string {
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return string(r[:max]) + "…"
}
