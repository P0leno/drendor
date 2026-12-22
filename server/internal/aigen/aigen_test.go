package aigen

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"drendor/server/internal/engine"
	"drendor/server/internal/store"
)

func TestGenerateMultiDomainFlows(t *testing.T) {
	cases := []struct {
		name     string
		prompt   string
		wantType string
	}{
		{
			name:     "vpn_autoshop_with_sub_and_stars",
			prompt:   `Бот автопродаж «CyberVPN» с проверкой подписки на @cybervpn_news, оплатой 175 ⭐, автовыдачей ключей, рефералкой и ИИ`,
			wantType: "delivery",
		},
		{
			name:     "salon_lead_booking_with_delay_webhook",
			prompt:   `Бот онлайн-записи в салон красоты «Aura»: сбор контакта клиента, пауза печатает, отправка заявки администратору и FAQ`,
			wantType: "webhook",
		},
		{
			name:     "prize_roulette_and_anon",
			prompt:   `Виральный бот с рулеткой призов 25%, анонимными вопросами и реферальной картой`,
			wantType: "random",
		},
		{
			name:     "channel_suggest_and_custom_db",
			prompt:   `Бот предложка новостей для канала @tech_daily с записью в базу данных и модерацией постов`,
			wantType: "channel_post",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			res := Generate(context.Background(), nil, tc.prompt, "https://demo.drendor.com")
			if len(res.Flow.Nodes) < 8 || len(res.Flow.Nodes) > 14 {
				t.Fatalf("expected 8..14 nodes, got %d", len(res.Flow.Nodes))
			}
			if !isValidGeneratedGraph(res.Flow) {
				t.Fatalf("generated graph failed structural validation")
			}
			foundType := false
			for _, n := range res.Flow.Nodes {
				if n.Type == tc.wantType {
					foundType = true
				}
			}
			if !foundType {
				t.Fatalf("expected generated flow to include node type %q", tc.wantType)
			}
			for _, e := range res.Flow.Edges {
				if e.PathStyle != "smoothstep" || e.Color == "" {
					t.Fatalf("expected smoothstep colored edge, got: %+v", e)
				}
			}
			if len(res.Triggers) < 2 {
				t.Fatalf("expected keyword triggers, got %d", len(res.Triggers))
			}
			if strings.TrimSpace(res.Summary) == "" || strings.TrimSpace(res.SuggestedName) == "" {
				t.Fatalf("expected summary and suggested_name")
			}
		})
	}
}

func TestCopilotMultiTurnPlanBuildAndCopywrite(t *testing.T) {
	builtinCreds := engine.AICredentials{IsRealLLM: false}

	// 1. Multi-turn planning (turn 1 -> turn 2 adds channel, price, tone)
	turn1 := []ChatMessage{
		{Role: "user", Content: "Хочу бота для барбершопа «Blade» с записью и отзывами в канал"},
	}
	plan1 := PlanChat(context.Background(), builtinCreds, turn1, store.FlowGraph{}, "friendly")
	if plan1.IsRealLLM || !plan1.ReadyToBuild || len(plan1.PlanSteps) < 3 || len(plan1.QuickReplies) < 2 {
		t.Fatalf("unexpected turn1 plan: %+v", plan1)
	}
	if !strings.Contains(plan1.Reply, "Blade") {
		t.Fatalf("expected plan reply to mention extracted brand Blade, got: %s", plan1.Reply)
	}

	turn2 := append(turn1,
		ChatMessage{Role: "assistant", Content: plan1.Reply},
		ChatMessage{Role: "user", Content: "Подключи канал @blade_club, добавь предоплату 99 ⭐ и рулетку скидок 20% в дерзком стиле"},
	)
	plan2 := PlanChat(context.Background(), builtinCreds, turn2, store.FlowGraph{}, "bold")
	joinedSteps := strings.Join(plan2.PlanSteps, "\n")
	if !strings.Contains(joinedSteps, "@blade_club") || !strings.Contains(joinedSteps, "99 ⭐") || !strings.Contains(joinedSteps, "20%") {
		t.Fatalf("expected turn2 plan_steps to include @blade_club, 99 ⭐, and 20%%, got:\n%s", joinedSteps)
	}

	// 2. Build from full multi-turn conversation + tone adaptation
	builtBold := BuildFromChat(context.Background(), builtinCreds, turn2, store.FlowGraph{}, "bold", "https://demo.drendor.com")
	if !isValidGeneratedGraph(builtBold.Flow) || len(builtBold.Flow.Nodes) < 7 {
		t.Fatalf("expected valid flow with >=7 nodes, got %d nodes", len(builtBold.Flow.Nodes))
	}
	if len(builtBold.BuildLog) < 4 {
		t.Fatalf("expected descriptive build_log entries, got: %+v", builtBold.BuildLog)
	}

	builtFormal := BuildFromChat(context.Background(), builtinCreds, turn1, store.FlowGraph{}, "formal", "https://demo.drendor.com")
	var boldMenuText, formalMenuText string
	for _, n := range builtBold.Flow.Nodes {
		if n.ID == "n_menu" {
			boldMenuText = n.Data.Text
		}
	}
	for _, n := range builtFormal.Flow.Nodes {
		if n.ID == "n_menu" {
			formalMenuText = n.Data.Text
		}
	}
	if boldMenuText == "" || formalMenuText == "" || boldMenuText == formalMenuText {
		t.Fatalf("expected distinct tone-adapted menu copy between bold and formal:\nbold=%q\nformal=%q", boldMenuText, formalMenuText)
	}

	// 3. Real LLM mock build with (0,0) coordinates -> verifies BFS auto-layout!
	mockLLM := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		payload := map[string]any{
			"suggested_name": "LLM Barber",
			"summary":        "Собран через Live API",
			"reply":          "✅ Бот собран через Live LLM!",
			"build_log":      []string{"Старт", "Меню", "Запись"},
			"flow": map[string]any{
				"nodes": []map[string]any{
					{"id": "n_start", "type": "start", "position": map[string]float64{"x": 0, "y": 0}, "data": map[string]any{"label": "Старт", "trigger": "/start"}},
					{"id": "n_menu", "type": "message", "position": map[string]float64{"x": 0, "y": 0}, "data": map[string]any{"label": "Меню", "text": "Привет!", "buttons": []map[string]any{{"id": "b1", "text": "Запись", "kind": "next"}, {"id": "b2", "text": "ИИ", "kind": "next"}}}},
					{"id": "n_in", "type": "input", "position": map[string]float64{"x": 0, "y": 0}, "data": map[string]any{"label": "Запись", "prompt_text": "Введите дату"}},
					{"id": "n_db", "type": "db_action", "position": map[string]float64{"x": 0, "y": 0}, "data": map[string]any{"label": "БД", "db_table": "bookings", "db_op": "insert"}},
					{"id": "n_wh", "type": "webhook", "position": map[string]float64{"x": 0, "y": 0}, "data": map[string]any{"label": "Алерт", "notify_owner": true}},
					{"id": "n_ai", "type": "ai", "position": map[string]float64{"x": 0, "y": 0}, "data": map[string]any{"label": "ИИ", "system_prompt": "Помогай"}},
				},
				"edges": []map[string]any{
					{"id": "e1", "source": "n_start", "sourceHandle": "out", "target": "n_menu"},
					{"id": "e2", "source": "n_menu", "sourceHandle": "btn:b1", "target": "n_in"},
					{"id": "e3", "source": "n_in", "sourceHandle": "out", "target": "n_db"},
					{"id": "e4", "source": "n_db", "sourceHandle": "out", "target": "n_wh"},
					{"id": "e5", "source": "n_menu", "sourceHandle": "btn:b2", "target": "n_ai"},
				},
			},
			"triggers": []map[string]any{
				{"id": "tr_1", "keyword": "прайс", "match_mode": "contains", "reply_text": "Стрижка 1500 ₽"},
			},
		}
		rawJSON, _ := json.Marshal(payload)
		// Wrap response in markdown ```json fences to verify clean fence stripping (e.g. OpenRouter openai/gpt-4o-mini)
		fenced := "Вот готовый граф:\n```json\n" + string(rawJSON) + "\n```\n"
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"choices": []map[string]any{
				{"message": map[string]string{"role": "assistant", "content": fenced}},
			},
		})
	}))
	defer mockLLM.Close()

	liveCreds := engine.AICredentials{
		Provider:  "custom",
		APIURL:    mockLLM.URL,
		APIKey:    "sk-live-test",
		Model:     "gpt-4o-mini",
		IsRealLLM: true,
	}
	builtLive := BuildFromChat(context.Background(), liveCreds, turn1, store.FlowGraph{}, "sales", "https://demo.drendor.com")
	if !builtLive.IsRealLLM || !strings.Contains(builtLive.ModelUsed, "Live API") {
		t.Fatalf("expected live LLM build, got: %+v", builtLive)
	}
	if needsBFSLayout(builtLive.Flow) {
		t.Fatalf("expected BFS layout to resolve all (0,0) coordinates without collisions: %+v", builtLive.Flow.Nodes)
	}

	// 4. Copywriter generates varied Telegram HTML and avoids repeating CurrentText
	cw1 := CopywriteBlock(context.Background(), builtinCreds, CopywriteRequest{
		NodeType: "message",
		Label:    "Главное меню",
		BotName:  "Blade Barbershop",
		Context:  "стрижки и запись",
		Tone:     "bold",
	})
	if cw1.Text == "" || !strings.Contains(cw1.Text, "<b>") {
		t.Fatalf("expected HTML formatted copy, got: %q", cw1.Text)
	}
	cw2 := CopywriteBlock(context.Background(), builtinCreds, CopywriteRequest{
		NodeType:    "message",
		Label:       "Главное меню",
		BotName:     "Blade Barbershop",
		Context:     "стрижки и запись",
		Tone:        "bold",
		CurrentText: cw1.Text,
	})
	if cw2.Text == "" || cw2.Text == cw1.Text {
		t.Fatalf("expected fresh non-repeating copy when CurrentText is passed, got identical: %q", cw2.Text)
	}
}

func TestMiniAppAIPlanAndBuild(t *testing.T) {
	builtin := engine.AICredentials{IsRealLLM: false}
	msgs := []ChatMessage{{Role: "user", Content: "Сделай минималистичный VPN-магазин в OLED стиле"}}
	plan := PlanMiniAppChat(context.Background(), builtin, msgs, MiniAppStylePrefs{Theme: "oled", Accent: "#e11d48"})
	if !plan.ReadyToBuild || len(plan.PlanSteps) < 4 {
		t.Fatalf("expected structured miniapp plan, got: %+v", plan)
	}
	built := BuildMiniAppHTML(context.Background(), builtin, msgs, MiniAppStylePrefs{Theme: "oled", Accent: "#e11d48"}, "")
	if !isValidMiniAppHTML(built.HTML) || !strings.Contains(built.HTML, "telegram-web-app.js") {
		t.Fatalf("expected valid standalone telegram miniapp html, got len=%d", len(built.HTML))
	}
}

func TestPremiumEmojiConsentAndColoredButtons(t *testing.T) {
	builtin := engine.AICredentials{IsRealLLM: false}
	msgs := []ChatMessage{{Role: "user", Content: "Сделай VPN-магазин за 149 ⭐ с автовыдачей"}}

	// 1. Free user should be offered Premium Emojis + Colored Buttons with opt-in & decline quick replies
	freePlan := PlanChatWithOptions(context.Background(), builtin, msgs, store.FlowGraph{}, "friendly", PlanOptions{HasPaidPlan: false})
	joinedQR := strings.Join(freePlan.QuickReplies, " | ")
	if !strings.Contains(joinedQR, "прем-эмодзи") || !strings.Contains(joinedQR, "без прем-эмодзи") {
		t.Fatalf("expected free user plan to offer premium emojis with decline option, got quick_replies: %v", freePlan.QuickReplies)
	}

	// 2. Paid user gets Premium Emojis in texts & buttons + Bot API 9.4 button colors automatically
	paidBuild := BuildFromChatWithOptions(context.Background(), builtin, msgs, store.FlowGraph{}, "sales", "https://demo.drendor.com", BuildOptions{HasPaidPlan: true})
	foundStyled := false
	foundBtnEmoji := false
	for _, n := range paidBuild.Flow.Nodes {
		for _, b := range n.Data.Buttons {
			if b.Style == "success" || b.Style == "primary" || b.Style == "danger" {
				foundStyled = true
			}
			if b.IconCustomEmojiID != "" {
				foundBtnEmoji = true
			}
		}
	}
	if !foundStyled || !foundBtnEmoji {
		t.Fatalf("expected paid build to populate button Style and IconCustomEmojiID, got styled=%v emoji=%v", foundStyled, foundBtnEmoji)
	}

	// 3. Explicit refusal ("Нет, собери без прем-эмодзи") cleanly strips <tg-emoji> & icon_custom_emoji_id while preserving button colors
	declinedMsgs := append(msgs, ChatMessage{Role: "user", Content: "Нет, собери без прем-эмодзи"})
	declinedBuild := BuildFromChatWithOptions(context.Background(), builtin, declinedMsgs, store.FlowGraph{}, "friendly", "https://demo.drendor.com", BuildOptions{HasPaidPlan: false})
	for _, n := range declinedBuild.Flow.Nodes {
		if strings.Contains(n.Data.Text, "<tg-emoji") {
			t.Fatalf("expected declined build to strip <tg-emoji>, found in node %s: %q", n.ID, n.Data.Text)
		}
		for _, b := range n.Data.Buttons {
			if b.IconCustomEmojiID != "" {
				t.Fatalf("expected declined build to strip button IconCustomEmojiID, found %q on %s", b.IconCustomEmojiID, b.ID)
			}
		}
	}
}
