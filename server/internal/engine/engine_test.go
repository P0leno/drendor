package engine

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"drendor/server/internal/config"
	"drendor/server/internal/payments"
	"drendor/server/internal/presets"
	"drendor/server/internal/store"
	"drendor/server/internal/tg"
)

func TestFlowSimulateAndTrialExpiration(t *testing.T) {
	tmpDir := t.TempDir()
	st, err := store.Open(tmpDir)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}

	var mu sync.Mutex
	var sentOwnerAlerts []string

	mockTG := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		if strings.HasSuffix(r.URL.Path, "/sendMessage") {
			mu.Lock()
			if txt, ok := body["text"].(string); ok {
				sentOwnerAlerts = append(sentOwnerAlerts, txt)
			}
			mu.Unlock()
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true,"result":{"message_id":1,"chat":{"id":6252527489,"type":"private"}}}`))
	}))
	defer mockTG.Close()

	cfg := &config.Config{
		Port:              "18095",
		DataDir:           tmpDir,
		BaseDomain:        "drendor.com",
		PublicBaseURL:     "https://drendor.com",
		AdminTGID:         6252527489,
		MainBotToken:      "9248540443:MAIN_TEST",
		MainBotUsername:   "maintestksdcjsdbjbot",
		SeedClientBotToken: "9104442925:CLIENT_TEST",
	}

	admin, err := st.EnsureAdminAndDefaultAd(cfg.AdminTGID)
	if err != nil {
		t.Fatalf("seed admin: %v", err)
	}

	combo := presets.SuperComboPreset("https://demo.drendor.com")
	bot, err := st.CreateOrUpdateBot(&store.Bot{
		ID:          "bot_test",
		OwnerID:     admin.ID,
		OwnerTGID:   admin.TGID,
		Token:       cfg.SeedClientBotToken,
		Username:    "testclienthdbfvjhbdbot",
		Name:        "Showcase Bot",
		PresetID:    "super_combo",
		Status:      "running",
		IsActive:    true,
		Plan:        "trial",
		TrialEndsAt: time.Now().UTC().Add(-10 * time.Second), // already past 7-day trial!
		AICredits:   50,
		MiniAppURL:  "https://demo.drendor.com",
		Flow:        combo.DefaultFlow,
	})
	if err != nil {
		t.Fatalf("create bot: %v", err)
	}

	factory := func(token string) *tg.Client {
		c := tg.NewClient(token)
		c.BaseURL = mockTG.URL
		return c
	}

	mgr := NewManager(cfg, st, factory)

	// 1. Simulate /start while still on "trial" (before worker runs) -> NO ad injected
	simStart, err := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{
		SessionID: "s1",
		Text:      "/start",
		FromName:  "Иван",
	})
	if err != nil || len(simStart.Messages) == 0 {
		t.Fatalf("simulate /start failed: %v", err)
	}
	if simStart.Messages[0].IsAdInjected {
		t.Fatalf("expected NO ads during active trial, got IsAdInjected=true")
	}
	if !strings.Contains(simStart.Messages[0].Text, "Иван") {
		t.Fatalf("expected interpolated {first_name} 'Иван', got: %s", simStart.Messages[0].Text)
	}

	// 2. Simulate clicking AI button (b3) and asking about pricing
	simAIEntry, err := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{
		SessionID:    "s1",
		CallbackData: "flow_btn:n_welcome:b3",
	})
	if err != nil || len(simAIEntry.Messages) == 0 {
		t.Fatalf("simulate AI entry failed: %v", err)
	}
	simAIReply, err := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{
		SessionID: "s1",
		Text:      "Какие у вас тарифы и цены?",
	})
	if err != nil || len(simAIReply.Messages) == 0 {
		t.Fatalf("simulate AI reply failed: %v", err)
	}
	if !strings.Contains(simAIReply.Messages[0].Text, "299") {
		t.Fatalf("expected AI FAQ matcher to cite 299 ₽ plan from knowledge base, got: %s", simAIReply.Messages[0].Text)
	}

	// 3. Run Trial Expiration Worker -> transitions bot to free_ads & notifies owner via Main Bot
	expiredCount := mgr.CheckExpiredTrials(context.Background())
	if expiredCount != 1 {
		t.Fatalf("expected 1 expired trial, got %d", expiredCount)
	}

	updatedBot, _ := st.GetBot(bot.ID)
	if updatedBot.Plan != "free_ads" || !updatedBot.ShouldShowAds() {
		t.Fatalf("expected bot plan 'free_ads' with ads enabled, got plan=%s", updatedBot.Plan)
	}

	mu.Lock()
	alertsCount := len(sentOwnerAlerts)
	mu.Unlock()
	if alertsCount == 0 {
		t.Fatalf("expected owner Telegram notification on trial expiration")
	}

	// 4. Simulate /start now on free_ads -> MUST inject Drendor Cloud ad footer!
	simAfterExpire, err := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{
		SessionID: "s2",
		Text:      "/start",
	})
	if err != nil || len(simAfterExpire.Messages) == 0 {
		t.Fatalf("simulate after expire failed: %v", err)
	}
	if !simAfterExpire.Messages[0].IsAdInjected || !strings.Contains(simAfterExpire.Messages[0].Text, "Drendor") {
		t.Fatalf("expected AdMiddleware footer injection on free_ads bot, got: %+v", simAfterExpire.Messages[0])
	}

	// 5. Upgrade bot to Pro -> ZERO ads & ZERO watermark!
	_, _, err = st.FulfillPlanUpgrade(admin.ID, bot.ID, "pro", 1, false, 299, 150, "stars")
	if err != nil {
		t.Fatalf("upgrade to pro: %v", err)
	}
	simPro, _ := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{
		SessionID: "s3",
		Text:      "/start",
	})
	if simPro.Messages[0].IsAdInjected || strings.Contains(simPro.Messages[0].Text, "Создано на") {
		t.Fatalf("expected ZERO ads on Pro bot, got: %s", simPro.Messages[0].Text)
	}
}

func TestV2BlocksPaymentDeliveryRandomReferralsAndWebhook(t *testing.T) {
	tmpDir := t.TempDir()
	st, err := store.Open(tmpDir)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}

	var webhookCalled bool
	extWebhook := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		webhookCalled = true
		w.WriteHeader(http.StatusOK)
	}))
	defer extWebhook.Close()

	mockTG := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true,"result":{"message_id":1,"chat":{"id":100,"type":"private"}}}`))
	}))
	defer mockTG.Close()

	cfg := &config.Config{
		Port:          "18095",
		DataDir:       tmpDir,
		BaseDomain:    "drendor.com",
		PublicBaseURL: "https://drendor.com",
		AdminTGID:     6252527489,
	}
	admin, _ := st.EnsureAdminAndDefaultAd(cfg.AdminTGID)

	flow := store.FlowGraph{
		Nodes: []store.FlowNode{
			{ID: "n_start", Type: "start", Data: store.FlowNodeData{Trigger: "/start"}},
			{
				ID:   "n_pay",
				Type: "payment",
				Data: store.FlowNodeData{
					Label:        "Ключ",
					ProductTitle: "Ключ Pro",
					StarsAmount:  75,
				},
			},
			{
				ID:   "n_deliv",
				Type: "delivery",
				Data: store.FlowNodeData{
					Label:        "Выдача",
					DeliveryMode: "stock_list",
					StockItems:   []string{"CODE-ONLY-ONE"},
					DeliveryText: "Ваш ключ: <code>{item}</code>",
				},
			},
			{
				ID:   "n_crm",
				Type: "tag_crm",
				Data: store.FlowNodeData{
					AddTag:           "buyer_vip",
					PointsDelta:      30,
					SendReferralCard: true,
				},
			},
			{
				ID:   "n_wh",
				Type: "webhook",
				Data: store.FlowNodeData{
					NotifyOwner:   true,
					NoteTemplate:  "Покупка от {first_name}",
					WebhookURL:    extWebhook.URL,
					WebhookMethod: "POST",
				},
			},
			{
				ID:   "n_empty_msg",
				Type: "message",
				Data: store.FlowNodeData{Text: "Раскуплено!"},
			},
			{
				ID:   "n_rand",
				Type: "random",
				Data: store.FlowNodeData{ChancePercent: 99},
			},
			{
				ID:   "n_win",
				Type: "message",
				Data: store.FlowNodeData{Text: "WIN!"},
			},
			{
				ID:   "n_lose",
				Type: "message",
				Data: store.FlowNodeData{Text: "LOSE!"},
			},
		},
		Edges: []store.FlowEdge{
			{ID: "e1", Source: "n_start", SourceHandle: "out", Target: "n_pay", Color: "#e11d48", PathStyle: "smoothstep"},
			{ID: "e2", Source: "n_pay", SourceHandle: "paid", Target: "n_deliv", Color: "#10b981", PathStyle: "smoothstep"},
			{ID: "e3", Source: "n_deliv", SourceHandle: "out", Target: "n_crm", Color: "#a855f7", PathStyle: "smoothstep"},
			{ID: "e4", Source: "n_crm", SourceHandle: "out", Target: "n_wh", Color: "#0ea5e9", PathStyle: "smoothstep"},
			{ID: "e5", Source: "n_deliv", SourceHandle: "empty", Target: "n_empty_msg", Color: "#f59e0b", PathStyle: "smoothstep"},
			{ID: "e6", Source: "n_rand", SourceHandle: "win", Target: "n_win"},
			{ID: "e7", Source: "n_rand", SourceHandle: "lose", Target: "n_lose"},
		},
	}

	bot, err := st.CreateOrUpdateBot(&store.Bot{
		ID:        "bot_v2",
		OwnerID:   admin.ID,
		OwnerTGID: admin.TGID,
		Token:     "123:V2_TOKEN",
		Username:  "v2_shop_bot",
		Name:      "V2 Shop",
		IsActive:  true,
		Status:    "running",
		Plan:      "pro",
		Flow:      flow,
		Triggers: []store.KeywordTrigger{
			{ID: "tr_spin", Keyword: "рулетка", MatchMode: "contains", TargetNodeID: "n_rand"},
		},
	})
	if err != nil {
		t.Fatalf("create bot: %v", err)
	}

	factory := func(token string) *tg.Client {
		c := tg.NewClient(token)
		c.BaseURL = mockTG.URL
		return c
	}
	mgr := NewManager(cfg, st, factory)

	// 1. Test dry-run simulator payment -> sim_paid -> delivery
	sim1, err := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "pay1", Text: "/start"})
	if err != nil || len(sim1.Messages) == 0 || len(sim1.Messages[0].Buttons) < 2 {
		t.Fatalf("expected simulator payment checkout card with 2 buttons, got: %+v", sim1)
	}
	simPaid, err := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "pay1", CallbackData: "sim_paid:n_pay"})
	if err != nil || len(simPaid.Messages) == 0 || !strings.Contains(simPaid.Messages[0].Text, "CODE-ONLY-ONE") {
		t.Fatalf("expected simulator delivery of CODE-ONLY-ONE without depleting live stock, got: %+v", simPaid)
	}

	// 2. Test live referral `/start ref_9001` attribution
	client := factory(bot.Token)
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 1,
		Message: &tg.Message{
			MessageID: 1,
			From:      &tg.User{ID: 9002, Username: "friend", FirstName: "Friend"},
			Chat:      tg.Chat{ID: 9002, Type: "private"},
			Text:      "/start ref_9001",
		},
	})
	inviter, ok := st.GetBotEndUser(bot.ID, 9001)
	if !ok || inviter.ReferralsCount != 1 || inviter.Points != 10 {
		t.Fatalf("expected inviter 9001 to have 1 referral and 10 points, got: %+v", inviter)
	}

	// 3. Test live successful_payment `flow_pay:bot_v2:n_pay` -> pops CODE-ONLY-ONE, applies tag_crm, fires external webhook!
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 2,
		Message: &tg.Message{
			MessageID: 2,
			From:      &tg.User{ID: 9002, Username: "friend", FirstName: "Friend"},
			Chat:      tg.Chat{ID: 9002, Type: "private"},
			SuccessfulPayment: &tg.SuccessfulPayment{
				Currency:       "XTR",
				TotalAmount:    75,
				InvoicePayload: "flow_pay:bot_v2:n_pay",
			},
		},
	})
	if !webhookCalled {
		t.Fatalf("expected external webhook to be called after payment + delivery + tag_crm")
	}

	// Verify stock is now 0 in store!
	reloadedBot, _ := st.GetBot(bot.ID)
	for _, n := range reloadedBot.Flow.Nodes {
		if n.ID == "n_deliv" && len(n.Data.StockItems) != 0 {
			t.Fatalf("expected stock_items popped to 0, got %v", n.Data.StockItems)
		}
	}

	// Verify second buyer hits "empty" branch!
	simEmpty, _ := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "pay2", CallbackData: "sim_paid:n_pay"})
	if len(simEmpty.Messages) == 0 || !strings.Contains(simEmpty.Messages[0].Text, "Раскуплено") {
		t.Fatalf("expected empty stock branch 'Раскуплено!', got: %+v", simEmpty)
	}

	// 4. Test KeywordTrigger ("рулетка" -> random node)
	simTrig, err := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "trig1", Text: "хочу крутить рулетка"})
	if err != nil || len(simTrig.Messages) == 0 || (simTrig.Messages[0].Text != "WIN!" && simTrig.Messages[0].Text != "LOSE!") {
		t.Fatalf("expected keyword trigger to jump to random node, got: %+v", simTrig)
	}
}

func TestDBActionAndChannelPostModerationCallbacks(t *testing.T) {
	tmpDir := t.TempDir()
	st, err := store.Open(tmpDir)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}

	var mu sync.Mutex
	var channelMessages []string

	mockTG := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload map[string]any
		_ = json.NewDecoder(r.Body).Decode(&payload)
		if strings.HasSuffix(r.URL.Path, "/sendMessage") {
			if chatStr, ok := payload["chat_id"].(string); ok && strings.HasPrefix(chatStr, "@") {
				mu.Lock()
				txt, _ := payload["text"].(string)
				channelMessages = append(channelMessages, txt)
				mu.Unlock()
			}
		}
		w.Header().Set("Content-Type", "application/json")
		if strings.HasSuffix(r.URL.Path, "/answerCallbackQuery") {
			_, _ = w.Write([]byte(`{"ok":true,"result":true}`))
			return
		}
		_, _ = w.Write([]byte(`{"ok":true,"result":{"message_id":77,"chat":{"id":6252527489,"type":"private"}}}`))
	}))
	defer mockTG.Close()

	cfg := &config.Config{
		Port:          "18095",
		DataDir:       tmpDir,
		BaseDomain:    "drendor.com",
		PublicBaseURL: "https://drendor.com",
		AdminTGID:     6252527489,
	}
	admin, _ := st.EnsureAdminAndDefaultAd(cfg.AdminTGID)

	preset := presets.ChannelSuggestPreset()
	bot, err := st.CreateOrUpdateBot(&store.Bot{
		ID:        "bot_chan_db",
		OwnerID:   admin.ID,
		OwnerTGID: admin.TGID,
		Token:     "555:CHAN_TOKEN",
		Username:  "suggest_news_bot",
		Name:      "Channel Suggest Bot",
		IsActive:  true,
		Status:    "running",
		Plan:      "pro",
		Settings: store.BotSettings{
			TargetChannel: "@drendor_news",
			SupportChatID: admin.TGID,
		},
		Flow: preset.DefaultFlow,
	})
	if err != nil {
		t.Fatalf("create bot: %v", err)
	}

	factory := func(token string) *tg.Client {
		c := tg.NewClient(token)
		c.BaseURL = mockTG.URL
		return c
	}
	mgr := NewManager(cfg, st, factory)
	client := factory(bot.Token)

	// 1. User opens `/start suggest` -> jumps directly to input node `n_ask_post`!
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 10,
		Message: &tg.Message{
			MessageID: 10,
			From:      &tg.User{ID: 8001, Username: "reporter", FirstName: "Кирилл"},
			Chat:      tg.Chat{ID: 8001, Type: "private"},
			Text:      "/start suggest",
		},
	})

	// 2. User submits post text -> inserts into `submissions` DB table AND creates pending `ChannelPost`!
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 11,
		Message: &tg.Message{
			MessageID: 11,
			From:      &tg.User{ID: 8001, Username: "reporter", FirstName: "Кирилл"},
			Chat:      tg.Chat{ID: 8001, Type: "private"},
			Text:      "Горячая новость: Drendor запустил БД и предложку каналов!",
		},
	})

	tables := st.ListBotDBTables(bot.ID)
	if len(tables) == 0 || tables[0].RowCount == 0 {
		t.Fatalf("expected submissions row in custom bot DB, got: %+v", tables)
	}

	posts := st.ListChannelPostsForBot(bot.ID)
	if len(posts) != 1 || posts[0].Status != "pending" {
		t.Fatalf("expected 1 pending channel post, got: %+v", posts)
	}

	// 3. Owner clicks [🕵️ В канал анонимно] (`chan_anon:<post.ID>`) in Telegram!
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 12,
		CallbackQuery: &tg.CallbackQuery{
			ID:   "cq_mod_1",
			From: tg.User{ID: admin.TGID, Username: "owner", FirstName: "Admin"},
			Data: "chan_anon:" + posts[0].ID,
			Message: &tg.Message{
				MessageID: 77,
				Chat:      tg.Chat{ID: admin.TGID, Type: "private"},
			},
		},
	})

	updatedPost, _ := st.GetChannelPost(posts[0].ID)
	if updatedPost.Status != "published" || !updatedPost.IsAnonymous {
		t.Fatalf("expected published anonymous post, got: %+v", updatedPost)
	}
	mu.Lock()
	chSent := len(channelMessages)
	firstChText := ""
	if chSent > 0 {
		firstChText = channelMessages[0]
	}
	mu.Unlock()
	if chSent != 1 || !strings.Contains(firstChText, "Анонимный пост") || strings.Contains(firstChText, "reporter") {
		t.Fatalf("expected anonymous channel message without author username, got (%d): %q", chSent, firstChText)
	}

	// 4. Simulate reading latest rows from DB (`b_list_db` -> `db_action: find_latest` -> `{db_result}`)
	_, _ = mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "dbsim", Text: "/start"})
	simDB, err := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "dbsim", CallbackData: "flow_btn:n_menu:b_list_db"})
	if err != nil || len(simDB.Messages) == 0 || !strings.Contains(simDB.Messages[0].Text, "Горячая новость") {
		t.Fatalf("expected find_latest to interpolate {db_result} with submitted row, got: %+v", simDB)
	}
}

func TestBYOKAINodeResolutionAndMultiTurnHistory(t *testing.T) {
	tmpDir := t.TempDir()
	st, err := store.Open(tmpDir)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}

	var mu sync.Mutex
	var nodeAuthHeaders []string
	var nodeMessageCounts []int
	var nodeTemps []float64
	var ownerCalls int

	mockNodeLLM := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Model       string        `json:"model"`
			Messages    []ChatMessage `json:"messages"`
			Temperature float64       `json:"temperature"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		mu.Lock()
		nodeAuthHeaders = append(nodeAuthHeaders, r.Header.Get("Authorization"))
		nodeMessageCounts = append(nodeMessageCounts, len(body.Messages))
		nodeTemps = append(nodeTemps, body.Temperature)
		turnNum := len(nodeMessageCounts)
		mu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"choices": []map[string]any{
				{"message": map[string]string{"role": "assistant", "content": "NodeLLM reply #" + string(rune('0'+turnNum))}},
			},
		})
	}))
	defer mockNodeLLM.Close()

	mockOwnerLLM := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer owner-secret-key" {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":{"message":"Invalid owner key"}}`))
			return
		}
		mu.Lock()
		ownerCalls++
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"role":"assistant","content":"OwnerLLM OK"}}]}`))
	}))
	defer mockOwnerLLM.Close()

	mockErrLLM := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":{"message":"Incorrect API key provided"}}`))
	}))
	defer mockErrLLM.Close()

	// 1. Verify provider preset mapping and URL normalization
	if u, m := ProviderDefaults("deepseek"); u != "https://api.deepseek.com/v1/chat/completions" || m != "deepseek-chat" {
		t.Fatalf("unexpected deepseek defaults: url=%q model=%q", u, m)
	}
	if u, m := ProviderDefaults("gemini"); !strings.Contains(u, "generativelanguage.googleapis.com") || m != "gemini-2.5-flash" {
		t.Fatalf("unexpected gemini defaults: url=%q model=%q", u, m)
	}
	if norm := NormalizeChatCompletionsURL("https://example.com/v1"); norm != "https://example.com/v1/chat/completions" {
		t.Fatalf("expected normalized /chat/completions suffix, got %q", norm)
	}
	orCreds := ResolveUserAICredentials(&store.AIConfig{Provider: "openrouter", APIKey: "sk-or-test", Model: "gpt-4o-mini"}, nil, nil)
	if orCreds.APIURL != "https://openrouter.ai/api/v1/chat/completions" || orCreds.Model != "openai/gpt-4o-mini" {
		t.Fatalf("expected OpenRouter URL & openai/gpt-4o-mini normalization, got: %+v", orCreds)
	}

	// 2. Verify TestAIConnection (success, upstream 401 error, and unconfigured fallback note)
	okRes := TestAIConnection(context.Background(), AICredentials{
		Provider: "custom", APIURL: mockOwnerLLM.URL, APIKey: "owner-secret-key", Model: "test-model", IsRealLLM: true,
	})
	if !okRes.OK || okRes.Reply != "OwnerLLM OK" || okRes.LatencyMs < 1 {
		t.Fatalf("expected successful TestAIConnection, got: %+v", okRes)
	}
	errRes := TestAIConnection(context.Background(), AICredentials{
		Provider: "custom", APIURL: mockErrLLM.URL, APIKey: "bad-key", Model: "test-model", IsRealLLM: true,
	})
	if errRes.OK || !strings.Contains(errRes.Error, "HTTP 401") || !strings.Contains(errRes.Error, "Incorrect API key") {
		t.Fatalf("expected exact upstream 401 error, got: %+v", errRes)
	}
	noKeyRes := TestAIConnection(context.Background(), AICredentials{IsRealLLM: false})
	if noKeyRes.OK || noKeyRes.Error == "" {
		t.Fatalf("expected clear error message when no API key is configured, got: %+v", noKeyRes)
	}

	// 3. Setup bot with 2 AI nodes: node_byok (custom node key + AIMaxHistory=4) & node_owner (platform -> falls back to owner AIConfig)
	cfg := &config.Config{
		Port:          "18095",
		DataDir:       tmpDir,
		BaseDomain:    "drendor.com",
		PublicBaseURL: "https://drendor.com",
		AdminTGID:     6252527489,
	}
	admin, _ := st.EnsureAdminAndDefaultAd(cfg.AdminTGID)
	_, err = st.UpdateUserAIConfig(admin.ID, "custom", mockOwnerLLM.URL, "owner-secret-key", "owner-model", true, false)
	if err != nil {
		t.Fatalf("save user ai config: %v", err)
	}

	bot, err := st.CreateOrUpdateBot(&store.Bot{
		ID:        "bot_ai_v3",
		OwnerID:   admin.ID,
		OwnerTGID: admin.TGID,
		Token:     "777:AI_TOKEN",
		Username:  "ai_v3_bot",
		Name:      "AI v3 Bot",
		IsActive:  true,
		Status:    "running",
		Plan:      "pro",
		Flow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Data: store.FlowNodeData{Trigger: "/start"}},
				{
					ID:   "n_menu",
					Type: "message",
					Data: store.FlowNodeData{
						Text: "Выберите ИИ:",
						Buttons: []store.FlowButton{
							{ID: "b_node", Text: "Node BYOK", Kind: "next"},
							{ID: "b_owner", Text: "Owner BYOK", Kind: "next"},
						},
					},
				},
				{
					ID:   "n_ai_node",
					Type: "ai",
					Data: store.FlowNodeData{
						Label:         "Node BYOK AI",
						SystemPrompt:  "Ты эксперт.",
						KnowledgeBase: "Тариф: 99 Stars.",
						AIProvider:    "custom",
						AIAPIURL:      mockNodeLLM.URL,
						AIAPIKey:      "node-secret-key",
						AIModel:       "node-custom-model",
						AITemperature: 0.9,
						AIMaxHistory:  4,
					},
				},
				{
					ID:   "n_ai_owner",
					Type: "ai",
					Data: store.FlowNodeData{
						Label:      "Owner BYOK AI",
						AIProvider: "platform",
					},
				},
			},
			Edges: []store.FlowEdge{
				{ID: "e1", Source: "n_start", SourceHandle: "out", Target: "n_menu"},
				{ID: "e2", Source: "n_menu", SourceHandle: "btn:b_node", Target: "n_ai_node"},
				{ID: "e3", Source: "n_menu", SourceHandle: "btn:b_owner", Target: "n_ai_owner"},
			},
		},
	})
	if err != nil {
		t.Fatalf("create ai bot: %v", err)
	}

	mgr := NewManager(cfg, st, nil)

	// Enter node_byok and send 3 turns -> check priority (node key wins), temperature, history growth, and AIMaxHistory=4 trimming!
	_, _ = mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "mem1", Text: "/start"})
	_, _ = mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "mem1", CallbackData: "flow_btn:n_menu:b_node"})

	r1, _ := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "mem1", Text: "Привет, первый вопрос"})
	r2, _ := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "mem1", Text: "Второй вопрос с контекстом"})
	r3, _ := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "mem1", Text: "Третий вопрос для проверки тримминга"})

	if len(r1.Messages) == 0 || !strings.Contains(r1.Messages[0].Text, "NodeLLM reply #1") {
		t.Fatalf("expected reply from node BYOK LLM, got: %+v", r1)
	}
	if len(r3.NextState.AIHistory) != 4 {
		t.Fatalf("expected AIHistory trimmed strictly to AIMaxHistory=4, got len=%d (%+v)", len(r3.NextState.AIHistory), r3.NextState.AIHistory)
	}
	if r3.NextState.AIHistory[0].Content != "Второй вопрос с контекстом" {
		t.Fatalf("expected oldest turn dropped after trim, got first turn: %+v", r3.NextState.AIHistory[0])
	}
	_ = r2

	mu.Lock()
	if len(nodeAuthHeaders) != 3 || nodeAuthHeaders[0] != "Bearer node-secret-key" {
		mu.Unlock()
		t.Fatalf("expected 3 calls with node BYOK bearer key, got: %v", nodeAuthHeaders)
	}
	// Turn 1: system+user=2; Turn 2: system+2hist+user=4; Turn 3: system+4hist+user=6
	if nodeMessageCounts[0] != 2 || nodeMessageCounts[1] != 4 || nodeMessageCounts[2] != 6 {
		mu.Unlock()
		t.Fatalf("expected multi-turn message counts [2 4 6], got %v", nodeMessageCounts)
	}
	if nodeTemps[0] != 0.9 {
		mu.Unlock()
		t.Fatalf("expected temperature 0.9, got %v", nodeTemps[0])
	}
	mu.Unlock()

	// Switch to n_ai_owner (AIProvider=platform) -> should inherit owner's User.AIConfig!
	_, _ = mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "mem2", Text: "/start"})
	_, _ = mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "mem2", CallbackData: "flow_btn:n_menu:b_owner"})
	rOwner, _ := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "mem2", Text: "Проверка ключа владельца"})
	if len(rOwner.Messages) == 0 || !strings.Contains(rOwner.Messages[0].Text, "OwnerLLM OK") {
		t.Fatalf("expected fallback to owner AIConfig LLM, got: %+v", rOwner)
	}
	mu.Lock()
	// 1 call from TestAIConnection + 1 call from n_ai_owner fallback
	if ownerCalls != 2 {
		mu.Unlock()
		t.Fatalf("expected 2 total calls to owner LLM (1 ping + 1 node fallback), got %d", ownerCalls)
	}
	mu.Unlock()
}

func TestV4PaymentBlockRealGatewaysAndDoubleFulfillGuard(t *testing.T) {
	tmpDir := t.TempDir()
	st, err := store.Open(tmpDir)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}

	// 1. Test credential resolution priority: node -> bot.Settings.Payments -> platform -> cfg
	cfgCred := &config.Config{CryptoBotAPIToken: "env_cb", XRocketAPIKey: "env_xr", SBPPayURL: "https://env.sbp/pay"}
	platCred := store.PlatformPaymentConfig{CryptoBotToken: "plat_cb", XRocketAPIKey: "plat_xr", SBPPayURL: "https://plat.sbp/pay"}
	botCred := &store.Bot{Settings: store.BotSettings{Payments: store.BotPaymentConfig{CryptoBotToken: "bot_cb", XRocketAPIKey: "bot_xr", SBPPayURL: "https://bot.sbp/pay"}}}
	nodeCred := &store.FlowNodeData{CryptoBotToken: "node_cb", XRocketAPIKey: "node_xr", SBPPayURL: "https://node.sbp/pay"}

	c1 := ResolvePaymentCredentials(nodeCred, botCred, platCred, cfgCred)
	if c1.CryptoBotToken != "node_cb" || c1.XRocketAPIKey != "node_xr" || c1.SBPPayURL != "https://node.sbp/pay" {
		t.Fatalf("expected node credentials highest priority, got: %+v", c1)
	}
	c2 := ResolvePaymentCredentials(&store.FlowNodeData{}, botCred, platCred, cfgCred)
	if c2.CryptoBotToken != "bot_cb" || c2.XRocketAPIKey != "bot_xr" || c2.SBPPayURL != "https://bot.sbp/pay" {
		t.Fatalf("expected bot.Settings.Payments second priority, got: %+v", c2)
	}
	c3 := ResolvePaymentCredentials(&store.FlowNodeData{}, &store.Bot{}, platCred, cfgCred)
	if c3.CryptoBotToken != "plat_cb" || c3.XRocketAPIKey != "plat_xr" || c3.SBPPayURL != "https://plat.sbp/pay" {
		t.Fatalf("expected platform config third priority, got: %+v", c3)
	}
	c4 := ResolvePaymentCredentials(&store.FlowNodeData{}, &store.Bot{}, store.PlatformPaymentConfig{}, cfgCred)
	if c4.CryptoBotToken != "env_cb" || c4.XRocketAPIKey != "env_xr" || c4.SBPPayURL != "https://env.sbp/pay" {
		t.Fatalf("expected .env cfg fourth priority, got: %+v", c4)
	}

	// 2. Setup mock Telegram, CryptoBot, and xRocket httptest servers
	var mu sync.Mutex
	var tgSentTexts []string
	var tgCallbackAlerts []string
	var tgInvoicesSent int
	cbStatus := "active"
	xrStatus := "active"

	mockTG := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		mu.Lock()
		switch {
		case strings.HasSuffix(r.URL.Path, "/sendMessage"):
			if txt, ok := body["text"].(string); ok {
				tgSentTexts = append(tgSentTexts, txt)
			}
		case strings.HasSuffix(r.URL.Path, "/sendInvoice"):
			tgInvoicesSent++
		case strings.HasSuffix(r.URL.Path, "/answerCallbackQuery"):
			if txt, ok := body["text"].(string); ok && txt != "" {
				tgCallbackAlerts = append(tgCallbackAlerts, txt)
			}
		}
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		if strings.HasSuffix(r.URL.Path, "/answerCallbackQuery") {
			_, _ = w.Write([]byte(`{"ok":true,"result":true}`))
			return
		}
		_, _ = w.Write([]byte(`{"ok":true,"result":{"message_id":42,"chat":{"id":7001,"type":"private"}}}`))
	}))
	defer mockTG.Close()

	mockCB := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Header.Get("Crypto-Pay-API-Token") != "node-cb-secret" {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"ok":false,"error":{"code":401,"name":"UNAUTHORIZED"}}`))
			return
		}
		if r.Method == http.MethodPost && r.URL.Path == "/createInvoice" {
			_, _ = w.Write([]byte(`{"ok":true,"result":{"invoice_id":55101,"asset":"USDT","amount":"3.25","bot_invoice_url":"https://t.me/CryptoBot?start=IV55101","status":"active"}}`))
			return
		}
		if r.Method == http.MethodGet && r.URL.Path == "/getInvoices" {
			mu.Lock()
			s := cbStatus
			mu.Unlock()
			_, _ = w.Write([]byte(`{"ok":true,"result":{"items":[{"invoice_id":55101,"status":"` + s + `"}]}}`))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer mockCB.Close()

	mockXR := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Header.Get("Rocket-Pay-Key") != "bot-xr-secret" {
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"success":false,"message":"Unauthorized"}`))
			return
		}
		if r.Method == http.MethodPost && r.URL.Path == "/tg-invoices" {
			_, _ = w.Write([]byte(`{"success":true,"data":{"id":88202,"amount":3.25,"currency":"USDT","link":"https://t.me/xrocket?start=inv_88202","status":"active"}}`))
			return
		}
		if r.Method == http.MethodGet && r.URL.Path == "/tg-invoices/88202" {
			mu.Lock()
			s := xrStatus
			mu.Unlock()
			_, _ = w.Write([]byte(`{"success":true,"data":{"id":88202,"status":"` + s + `","link":"https://t.me/xrocket?start=inv_88202"}}`))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer mockXR.Close()

	cfg := &config.Config{
		Port:          "18095",
		DataDir:       tmpDir,
		BaseDomain:    "drendor.com",
		PublicBaseURL: "https://drendor.com",
		AdminTGID:     6252527489,
	}
	admin, _ := st.EnsureAdminAndDefaultAd(cfg.AdminTGID)

	bot, err := st.CreateOrUpdateBot(&store.Bot{
		ID:        "bot_pay_v4",
		OwnerID:   admin.ID,
		OwnerTGID: admin.TGID,
		Token:     "888:PAY_V4_TOKEN",
		Username:  "pay_v4_bot",
		Name:      "Pay V4 Bot",
		IsActive:  true,
		Status:    "running",
		Plan:      "pro",
		Settings: store.BotSettings{
			Payments: store.BotPaymentConfig{
				XRocketAPIKey:      "bot-xr-secret",
				SBPPayURL:          "https://pay.example.com/sbp",
				DefaultCryptoAsset: "USDT",
			},
		},
		Flow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Data: store.FlowNodeData{Trigger: "/start"}},
				{
					ID:   "n_pay",
					Type: "payment",
					Data: store.FlowNodeData{
						Label:          "Оплата VIP",
						ProductTitle:   "VIP Клуб",
						ProductDesc:    "Доступ на 30 дней",
						StarsAmount:    150,
						RubAmount:      299,
						PayProviders:   []string{"stars", "cryptobot", "xrocket", "sbp"},
						CryptoAsset:    "USDT",
						CryptoAmount:   "3.25",
						CryptoBotToken: "node-cb-secret",
					},
				},
				{
					ID:   "n_pay_unconf",
					Type: "payment",
					Data: store.FlowNodeData{
						ProductTitle: "Без токена",
						PayProviders: []string{"cryptobot"},
					},
				},
				{
					ID:   "n_deliv",
					Type: "delivery",
					Data: store.FlowNodeData{
						DeliveryMode: "stock_list",
						StockItems:   []string{"VIP-KEY-1", "VIP-KEY-2"},
						DeliveryText: "Ключ выдан: <code>{item}</code>",
					},
				},
				{
					ID:   "n_cancelled",
					Type: "message",
					Data: store.FlowNodeData{Text: "Заказ отменён пользователем."},
				},
			},
			Edges: []store.FlowEdge{
				{ID: "e1", Source: "n_start", SourceHandle: "out", Target: "n_pay"},
				{ID: "e2", Source: "n_pay", SourceHandle: "paid", Target: "n_deliv"},
				{ID: "e3", Source: "n_pay", SourceHandle: "cancel", Target: "n_cancelled"},
			},
		},
	})
	if err != nil {
		t.Fatalf("create pay v4 bot: %v", err)
	}

	// Second bot with ZERO tokens anywhere to verify missing-token Russian reply
	unconfBot, err := st.CreateOrUpdateBot(&store.Bot{
		ID:        "bot_pay_unconf",
		OwnerID:   admin.ID,
		OwnerTGID: admin.TGID,
		Token:     "889:PAY_UNCONF",
		Username:  "pay_unconf_bot",
		Name:      "Unconf Bot",
		IsActive:  true,
		Status:    "running",
		Plan:      "pro",
		Flow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start"},
				{ID: "n_pay_empty", Type: "payment", Data: store.FlowNodeData{ProductTitle: "Товар", PayProviders: []string{"cryptobot", "xrocket"}}},
			},
			Edges: []store.FlowEdge{{ID: "e1", Source: "n_start", SourceHandle: "out", Target: "n_pay_empty"}},
		},
	})
	if err != nil {
		t.Fatalf("create unconf bot: %v", err)
	}

	tgFactory := func(token string) *tg.Client {
		c := tg.NewClient(token)
		c.BaseURL = mockTG.URL
		return c
	}
	mgr := NewManager(cfg, st, tgFactory)
	mgr.CryptoBotClientFactory = func(token string, testnet bool) *payments.CryptoBotClient {
		c := payments.NewCryptoBotClient(token, testnet)
		c.BaseURL = mockCB.URL
		return c
	}
	mgr.XRocketClientFactory = func(apiKey string) *payments.XRocketClient {
		c := payments.NewXRocketClient(apiKey)
		c.BaseURL = mockXR.URL
		return c
	}

	// 3. Verify DryRun Simulator renders all 4 enabled providers + sim_paid + sim_cancel (6 buttons)
	simRes, err := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "v4sim", Text: "/start"})
	if err != nil || len(simRes.Messages) == 0 {
		t.Fatalf("simulate v4 payment failed: %v", err)
	}
	if len(simRes.Messages[0].Buttons) != 6 {
		t.Fatalf("expected 6 buttons in simulator (4 gateways + sim_paid + sim_cancel), got %d: %+v", len(simRes.Messages[0].Buttons), simRes.Messages[0].Buttons)
	}
	// Clicking pay_node_cb in simulator returns a preview with sim_paid
	simCBPrev, err := mgr.Simulate(context.Background(), bot.ID, SimulateRequest{SessionID: "v4sim", CallbackData: "pay_node_cb:n_pay"})
	if err != nil || len(simCBPrev.Messages) == 0 || !strings.Contains(simCBPrev.Messages[0].Text, "CryptoBot") {
		t.Fatalf("expected CryptoBot simulator preview, got: %+v", simCBPrev)
	}

	client := tgFactory(bot.Token)

	// 4. Live Telegram: user taps Stars -> sends native XTR invoice
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 100,
		CallbackQuery: &tg.CallbackQuery{
			ID:      "cq_stars",
			From:    tg.User{ID: 7001, Username: "buyer1", FirstName: "Иван"},
			Data:    "pay_node_stars:n_pay",
			Message: &tg.Message{MessageID: 1, Chat: tg.Chat{ID: 7001, Type: "private"}},
		},
	})
	mu.Lock()
	if tgInvoicesSent != 1 {
		mu.Unlock()
		t.Fatalf("expected 1 native Stars sendInvoice call, got %d", tgInvoicesSent)
	}
	mu.Unlock()

	// 5. Live Telegram: missing token -> clear Russian reply
	mgr.processTelegramUpdate(context.Background(), unconfBot.ID, client, &tg.Update{
		UpdateID: 101,
		CallbackQuery: &tg.CallbackQuery{
			ID:      "cq_unconf",
			From:    tg.User{ID: 7001, Username: "buyer1", FirstName: "Иван"},
			Data:    "pay_node_cb:n_pay_empty",
			Message: &tg.Message{MessageID: 2, Chat: tg.Chat{ID: 7001, Type: "private"}},
		},
	})
	mu.Lock()
	lastMsg := tgSentTexts[len(tgSentTexts)-1]
	mu.Unlock()
	if !strings.Contains(lastMsg, "Владелец бота ещё не указал токен CryptoBot/xRocket в настройках кубика «Оплата»") {
		t.Fatalf("expected clear Russian missing-token warning, got: %q", lastMsg)
	}

	// 6. Live CryptoBot flow: create invoice -> check pending -> mark paid -> check paid -> double-click guard!
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 102,
		CallbackQuery: &tg.CallbackQuery{
			ID:      "cq_cb_create",
			From:    tg.User{ID: 7001, Username: "buyer1", FirstName: "Иван"},
			Data:    "pay_node_cb:n_pay",
			Message: &tg.Message{MessageID: 3, Chat: tg.Chat{ID: 7001, Type: "private"}},
		},
	})
	mu.Lock()
	lastMsg = tgSentTexts[len(tgSentTexts)-1]
	mu.Unlock()
	if !strings.Contains(lastMsg, "55101") || !strings.Contains(lastMsg, "CryptoBot") {
		t.Fatalf("expected CryptoBot invoice card with id 55101, got: %q", lastMsg)
	}

	// Check while still active -> pending callback alert
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 103,
		CallbackQuery: &tg.CallbackQuery{
			ID:      "cq_cb_chk_pending",
			From:    tg.User{ID: 7001, Username: "buyer1", FirstName: "Иван"},
			Data:    "chk_pay_cb:n_pay:55101",
			Message: &tg.Message{MessageID: 4, Chat: tg.Chat{ID: 7001, Type: "private"}},
		},
	})
	mu.Lock()
	lastAlert := tgCallbackAlerts[len(tgCallbackAlerts)-1]
	mu.Unlock()
	if !strings.Contains(lastAlert, "Оплата ещё не поступила") {
		t.Fatalf("expected pending alert, got: %q", lastAlert)
	}

	// Switch CryptoBot mock to "paid" -> check -> MUST deliver VIP-KEY-1!
	mu.Lock()
	cbStatus = "paid"
	mu.Unlock()
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 104,
		CallbackQuery: &tg.CallbackQuery{
			ID:      "cq_cb_chk_paid",
			From:    tg.User{ID: 7001, Username: "buyer1", FirstName: "Иван"},
			Data:    "chk_pay_cb:n_pay:55101",
			Message: &tg.Message{MessageID: 4, Chat: tg.Chat{ID: 7001, Type: "private"}},
		},
	})
	mu.Lock()
	lastMsg = tgSentTexts[len(tgSentTexts)-1]
	mu.Unlock()
	if !strings.Contains(lastMsg, "VIP-KEY-1") {
		t.Fatalf("expected paid edge traversal to deliver VIP-KEY-1, got: %q", lastMsg)
	}

	// Click chk_pay_cb a SECOND time -> MUST NOT pop VIP-KEY-2!
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 105,
		CallbackQuery: &tg.CallbackQuery{
			ID:      "cq_cb_chk_dup",
			From:    tg.User{ID: 7001, Username: "buyer1", FirstName: "Иван"},
			Data:    "chk_pay_cb:n_pay:55101",
			Message: &tg.Message{MessageID: 4, Chat: tg.Chat{ID: 7001, Type: "private"}},
		},
	})
	reloaded, _ := st.GetBot(bot.ID)
	for _, n := range reloaded.Flow.Nodes {
		if n.ID == "n_deliv" && len(n.Data.StockItems) != 1 {
			t.Fatalf("expected double-fulfillment guard to keep 1 stock item (VIP-KEY-2), got %v", n.Data.StockItems)
		}
	}

	// 7. Live xRocket flow: create invoice -> mark paid -> check paid -> delivers VIP-KEY-2!
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 106,
		CallbackQuery: &tg.CallbackQuery{
			ID:      "cq_xr_create",
			From:    tg.User{ID: 7002, Username: "buyer2", FirstName: "Мария"},
			Data:    "pay_node_xr:n_pay",
			Message: &tg.Message{MessageID: 5, Chat: tg.Chat{ID: 7002, Type: "private"}},
		},
	})
	mu.Lock()
	xrStatus = "paid"
	mu.Unlock()
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 107,
		CallbackQuery: &tg.CallbackQuery{
			ID:      "cq_xr_chk_paid",
			From:    tg.User{ID: 7002, Username: "buyer2", FirstName: "Мария"},
			Data:    "chk_pay_xr:n_pay:88202",
			Message: &tg.Message{MessageID: 6, Chat: tg.Chat{ID: 7002, Type: "private"}},
		},
	})
	mu.Lock()
	lastMsg = tgSentTexts[len(tgSentTexts)-1]
	mu.Unlock()
	if !strings.Contains(lastMsg, "VIP-KEY-2") {
		t.Fatalf("expected xRocket paid edge traversal to deliver VIP-KEY-2, got: %q", lastMsg)
	}

	// 8. Cancel button traverses "cancel" edge
	mgr.processTelegramUpdate(context.Background(), bot.ID, client, &tg.Update{
		UpdateID: 108,
		CallbackQuery: &tg.CallbackQuery{
			ID:      "cq_cancel",
			From:    tg.User{ID: 7002, Username: "buyer2", FirstName: "Мария"},
			Data:    "flow_pay_cancel:n_pay",
			Message: &tg.Message{MessageID: 7, Chat: tg.Chat{ID: 7002, Type: "private"}},
		},
	})
	mu.Lock()
	lastMsg = tgSentTexts[len(tgSentTexts)-1]
	mu.Unlock()
	if !strings.Contains(lastMsg, "Заказ отменён пользователем") {
		t.Fatalf("expected cancel edge traversal, got: %q", lastMsg)
	}
}
