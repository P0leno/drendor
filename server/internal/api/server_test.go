package api

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"drendor/server/internal/cloudflare"
	"drendor/server/internal/config"
	"drendor/server/internal/engine"
	"drendor/server/internal/mainbot"
	"drendor/server/internal/miniapp"
	"drendor/server/internal/payments"
	"drendor/server/internal/store"
	"drendor/server/internal/tg"
)

func TestFullAPISuiteAndSubdomainRouting(t *testing.T) {
	tmpDir := t.TempDir()

	// Mock Telegram API Server (handles getMe, getStickerSet, getFile, file download, createInvoiceLink, sendMessage, editMessageText)
	mockTG := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		p := r.URL.Path
		switch {
		case strings.HasSuffix(p, "/getMe"):
			_, _ = w.Write([]byte(`{"ok":true,"result":{"id":9104442925,"is_bot":true,"first_name":"Showcase","username":"testclienthdbfvjhbdbot"}}`))
		case strings.HasSuffix(p, "/getStickerSet"):
			_, _ = w.Write([]byte(`{"ok":true,"result":{"name":"FirePack","title":"Fire Pack","sticker_type":"custom_emoji","stickers":[{"file_id":"f_123","file_unique_id":"u_123","type":"custom_emoji","width":100,"height":100,"is_animated":false,"is_video":false,"emoji":"🔥","custom_emoji_id":"5368324170671202286"}]}}`))
		case strings.HasSuffix(p, "/getFile"):
			_, _ = w.Write([]byte(`{"ok":true,"result":{"file_id":"f_123","file_path":"stickers/fire.webp"}}`))
		case strings.Contains(p, "/file/bot"):
			w.Header().Set("Content-Type", "image/webp")
			_, _ = w.Write([]byte("RIFF_FAKE_WEBP_BYTES"))
		case strings.HasSuffix(p, "/createInvoiceLink"):
			_, _ = w.Write([]byte(`{"ok":true,"result":"https://t.me/$stars_invoice_test"}`))
		case strings.HasSuffix(p, "/answerCallbackQuery"), strings.HasSuffix(p, "/answerPreCheckoutQuery"), strings.HasSuffix(p, "/deleteWebhook"):
			_, _ = w.Write([]byte(`{"ok":true,"result":true}`))
		default:
			_, _ = w.Write([]byte(`{"ok":true,"result":{"message_id":10,"chat":{"id":6252527489,"type":"private"}}}`))
		}
	}))
	defer mockTG.Close()

	// Mock Cloudflare DNS API Server
	mockCF := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method == http.MethodGet {
			_, _ = w.Write([]byte(`{"success":true,"result":[]}`))
			return
		}
		_, _ = w.Write([]byte(`{"success":true,"result":{"id":"cf_rec_999"}}`))
	}))
	defer mockCF.Close()

	cfg := &config.Config{
		Port:                  "18095",
		DataDir:               tmpDir,
		BaseDomain:            "drendor.com",
		PublicBaseURL:         "https://drendor.com",
		AdminTGID:             6252527489,
		AdminSecret:           "test-secret",
		MainBotToken:          "9248540443:AAH_MAIN",
		MainBotUsername:       "maintestksdcjsdbjbot",
		SeedClientBotToken:    "9104442925:AAH_SEED",
		SeedClientBotUsername: "testclienthdbfvjhbdbot",
		CFAPIToken:            "cf_tok",
		CFZoneID:              "zone_123",
		CFTunnelCNAME:         "tun123.cfargotunnel.com",
	}

	factory := func(token string) *tg.Client {
		c := tg.NewClient(token)
		c.BaseURL = mockTG.URL
		return c
	}

	st, err := store.Open(tmpDir)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	mappSvc := miniapp.NewService(cfg, st)
	cfProv := cloudflare.NewProvisioner(cfg)
	cfProv.BaseURL = mockCF.URL

	if err := SeedInitialData(context.Background(), cfg, st, mappSvc, factory); err != nil {
		t.Fatalf("seed initial data: %v", err)
	}

	eng := engine.NewManager(cfg, st, factory)
	mb := mainbot.New(cfg, st, eng, factory)
	srv := NewServer(cfg, st, eng, mb, mappSvc, cfProv, factory)
	ts := httptest.NewServer(srv)
	defer ts.Close()

	// 1. Health & Presets
	res, err := http.Get(ts.URL + "/api/v1/health")
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("health failed: %v", err)
	}
	res.Body.Close()

	res, err = http.Get(ts.URL + "/api/v1/presets")
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("presets failed: %v", err)
	}
	var presetsBody struct {
		Presets []store.Preset `json:"presets"`
	}
	_ = json.NewDecoder(res.Body).Decode(&presetsBody)
	res.Body.Close()
	if len(presetsBody.Presets) != 18 {
		t.Fatalf("expected 18 presets, got %d", len(presetsBody.Presets))
	}

	// 2. Web Login Challenge + Telegram MainBot Number Confirmation Flow
	res, err = http.Post(ts.URL+"/api/v1/auth/web-challenge", "application/json", strings.NewReader(`{}`))
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("create challenge failed: %v", err)
	}
	var ch store.LoginChallenge
	_ = json.NewDecoder(res.Body).Decode(&ch)
	res.Body.Close()
	if len(ch.Code) != 2 || ch.ID == "" {
		t.Fatalf("expected 2-digit code & challenge_id, got %+v", ch)
	}

	// Simulate user clicking a wrong decoy number first on a throwaway challenge -> must expire & NOT confirm
	resBad, err := http.Post(ts.URL+"/api/v1/auth/web-challenge", "application/json", strings.NewReader(`{}`))
	if err != nil || resBad.StatusCode != 200 {
		t.Fatalf("create decoy challenge failed: %v", err)
	}
	var chBad store.LoginChallenge
	_ = json.NewDecoder(resBad.Body).Decode(&chBad)
	resBad.Body.Close()
	wrongCode := "99"
	if chBad.Code == "99" {
		wrongCode = "11"
	}
	mb.ProcessUpdate(context.Background(), &tg.Update{
		UpdateID: 999,
		CallbackQuery: &tg.CallbackQuery{
			ID:   "cq_login_wrong",
			From: tg.User{ID: 6252527489, Username: "owner", FirstName: "Admin"},
			Data: "login_pick:" + chBad.ID + ":" + wrongCode,
			Message: &tg.Message{
				MessageID: 54,
				Chat:      tg.Chat{ID: 6252527489, Type: "private"},
			},
		},
	})
	resBadPoll, _ := http.Get(ts.URL + "/api/v1/auth/web-challenge/" + chBad.ID)
	var badPoll struct{ Status string `json:"status"` }
	_ = json.NewDecoder(resBadPoll.Body).Decode(&badPoll)
	resBadPoll.Body.Close()
	if badPoll.Status != "expired" {
		t.Fatalf("expected wrong number pick to expire challenge, got %q", badPoll.Status)
	}

	// Simulate user clicking the real number out of 3 colored buttons in @maintestksdcjsdbjbot
	mb.ProcessUpdate(context.Background(), &tg.Update{
		UpdateID: 1,
		CallbackQuery: &tg.CallbackQuery{
			ID:   "cq_login_1",
			From: tg.User{ID: 6252527489, Username: "owner", FirstName: "Admin"},
			Data: "login_pick:" + ch.ID + ":" + ch.Code,
			Message: &tg.Message{
				MessageID: 55,
				Chat:      tg.Chat{ID: 6252527489, Type: "private"},
			},
		},
	})

	// Poll challenge -> confirmed with access_token!
	res, err = http.Get(ts.URL + "/api/v1/auth/web-challenge/" + ch.ID)
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("poll challenge failed: %v", err)
	}
	var pollResp struct {
		Status      string      `json:"status"`
		AccessToken string      `json:"access_token"`
		User        *store.User `json:"user"`
	}
	_ = json.NewDecoder(res.Body).Decode(&pollResp)
	res.Body.Close()
	if pollResp.Status != "confirmed" || pollResp.AccessToken == "" || pollResp.User == nil || !pollResp.User.IsAdmin {
		t.Fatalf("expected confirmed admin login, got: %+v", pollResp)
	}
	token := pollResp.AccessToken

	authReq := func(method, path, body string) *http.Response {
		t.Helper()
		var rdr io.Reader
		if body != "" {
			rdr = strings.NewReader(body)
		}
		req, _ := http.NewRequest(method, ts.URL+path, rdr)
		req.Header.Set("Authorization", "Bearer "+token)
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("%s %s failed: %v", method, path, err)
		}
		return resp
	}

	// 3. Verify Seeded Bot & Settings update with string support_chat_id
	rBots := authReq(http.MethodGet, "/api/v1/bots", "")
	if rBots.StatusCode != 200 {
		t.Fatalf("list bots status %d", rBots.StatusCode)
	}
	rBots.Body.Close()

	rSet := authReq(http.MethodPost, "/api/v1/bots/bot_showcase/settings", `{"support_chat_id":"6252527489","anon_reveal_price_stars":59}`)
	if rSet.StatusCode != 200 {
		t.Fatalf("update settings status %d", rSet.StatusCode)
	}
	rSet.Body.Close()

	// 4. Emoji Pack Parser + File Proxy + Built-in SVG
	rPack := authReq(http.MethodPost, "/api/v1/emoji/pack", `{"link_or_name":"https://t.me/addemoji/FirePack"}`)
	if rPack.StatusCode != 200 {
		t.Fatalf("parse emoji pack status %d", rPack.StatusCode)
	}
	var parsedPack store.EmojiPack
	_ = json.NewDecoder(rPack.Body).Decode(&parsedPack)
	rPack.Body.Close()
	if len(parsedPack.Emojis) != 1 || parsedPack.Emojis[0].CustomEmojiID != "5368324170671202286" {
		t.Fatalf("unexpected parsed pack: %+v", parsedPack)
	}

	rFile, _ := http.Get(ts.URL + "/api/v1/emoji/file/f_123")
	fileData, _ := io.ReadAll(rFile.Body)
	rFile.Body.Close()
	if rFile.StatusCode != 200 || string(fileData) != "RIFF_FAKE_WEBP_BYTES" {
		t.Fatalf("emoji proxy failed: status=%d body=%q", rFile.StatusCode, string(fileData))
	}

	rBuiltin, _ := http.Get(ts.URL + "/api/v1/emoji/file/builtin_fire")
	rBuiltin.Body.Close()
	if rBuiltin.StatusCode != 200 {
		t.Fatalf("builtin emoji svg failed: %d", rBuiltin.StatusCode)
	}

	// 5. Create Mini App with Custom Subdomain + Cloudflare CNAME + ZIP Upload + Subdomain Host Routing
	rMapp := authReq(http.MethodPost, "/api/v1/miniapps", `{"bot_id":"bot_showcase","title":"My Custom Store","template_id":"wheel","custom_subdomain":"vipstore","config":{}}`)
	if rMapp.StatusCode != http.StatusCreated {
		rawErr, _ := io.ReadAll(rMapp.Body)
		t.Fatalf("create miniapp failed %d: %s", rMapp.StatusCode, string(rawErr))
	}
	var createdMapp struct {
		MiniApp store.MiniApp `json:"miniapp"`
	}
	_ = json.NewDecoder(rMapp.Body).Decode(&createdMapp)
	rMapp.Body.Close()
	if createdMapp.MiniApp.DNSStatus != "synced" || createdMapp.MiniApp.CFRecordID != "cf_rec_999" {
		t.Fatalf("expected Cloudflare DNS synced status, got: %+v", createdMapp.MiniApp)
	}

	// Test Host-Header Subdomain Routing (`Host: vipstore.drendor.com`)
	subReq, _ := http.NewRequest(http.MethodGet, ts.URL+"/", nil)
	subReq.Host = "vipstore.drendor.com"
	subRes, err := http.DefaultClient.Do(subReq)
	if err != nil || subRes.StatusCode != 200 {
		t.Fatalf("subdomain host routing failed: %v", err)
	}
	subHTML, _ := io.ReadAll(subRes.Body)
	subRes.Body.Close()
	if !strings.Contains(string(subHTML), "My Custom Store") {
		t.Fatalf("expected wheel template HTML on vipstore.drendor.com, got len=%d", len(subHTML))
	}

	// Test .zip bundle upload (with dist/index.html auto-unwrapping)
	var zipBuf bytes.Buffer
	zw := zip.NewWriter(&zipBuf)
	zf, _ := zw.Create("dist/index.html")
	_, _ = zf.Write([]byte("<!DOCTYPE html><html><body><h1>ZIP UPLOADED OK</h1></body></html>"))
	_ = zw.Close()

	var mpBuf bytes.Buffer
	mw := multipart.NewWriter(&mpBuf)
	fw, _ := mw.CreateFormFile("file", "bundle.zip")
	_, _ = fw.Write(zipBuf.Bytes())
	_ = mw.Close()

	upReq, _ := http.NewRequest(http.MethodPost, ts.URL+"/api/v1/miniapps/"+createdMapp.MiniApp.ID+"/upload", &mpBuf)
	upReq.Header.Set("Authorization", "Bearer "+token)
	upReq.Header.Set("Content-Type", mw.FormDataContentType())
	upRes, err := http.DefaultClient.Do(upReq)
	if err != nil || upRes.StatusCode != 200 {
		t.Fatalf("zip upload failed: %v status=%d", err, upRes.StatusCode)
	}
	upRes.Body.Close()

	// Verify /m/vipstore/ now serves the uploaded ZIP index.html!
	pathRes, _ := http.Get(ts.URL + "/m/vipstore/")
	pathHTML, _ := io.ReadAll(pathRes.Body)
	pathRes.Body.Close()
	if !strings.Contains(string(pathHTML), "ZIP UPLOADED OK") {
		t.Fatalf("expected uploaded ZIP index.html at /m/vipstore/, got: %s", string(pathHTML))
	}

	// 6. Admin Endpoints: Overview, Expire Trial, Broadcast
	rOv := authReq(http.MethodGet, "/api/v1/admin/overview", "")
	if rOv.StatusCode != 200 {
		t.Fatalf("admin overview status %d", rOv.StatusCode)
	}
	rOv.Body.Close()

	rExp := authReq(http.MethodPost, "/api/v1/admin/bots/bot_showcase/expire-trial", `{}`)
	if rExp.StatusCode != 200 {
		t.Fatalf("admin expire trial status %d", rExp.StatusCode)
	}
	rExp.Body.Close()

	rSync := authReq(http.MethodPost, "/api/v1/admin/cloudflare/sync", `{}`)
	if rSync.StatusCode != 200 {
		t.Fatalf("admin cloudflare sync status %d", rSync.StatusCode)
	}
	rSync.Body.Close()

	// 7. v2 Bot CRM, Triggers, Broadcast & Paid AI Bot Architect
	rUsers := authReq(http.MethodGet, "/api/v1/bots/bot_showcase/users", "")
	if rUsers.StatusCode != 200 {
		t.Fatalf("list bot crm users status %d", rUsers.StatusCode)
	}
	var usersPayload struct {
		Users []store.BotEndUser `json:"users"`
	}
	_ = json.NewDecoder(rUsers.Body).Decode(&usersPayload)
	rUsers.Body.Close()
	if len(usersPayload.Users) < 3 {
		t.Fatalf("expected 3 seeded CRM end users on bot_showcase, got %d", len(usersPayload.Users))
	}

	rTag := authReq(http.MethodPost, "/api/v1/bots/bot_showcase/users/501882310/tag", `{"add_tag":"founder","points_delta":25}`)
	if rTag.StatusCode != 200 {
		t.Fatalf("mutate user tag status %d", rTag.StatusCode)
	}
	rTag.Body.Close()

	rDM := authReq(http.MethodPost, "/api/v1/bots/bot_showcase/users/501882310/message", `{"text":"Привет из CRM!"}`)
	if rDM.StatusCode != 200 {
		t.Fatalf("direct message status %d", rDM.StatusCode)
	}
	rDM.Body.Close()

	rBC := authReq(http.MethodPost, "/api/v1/bots/bot_showcase/broadcast", `{"text":"Спецпредложение для VIP!","filter_tag":"vip"}`)
	if rBC.StatusCode != 200 {
		t.Fatalf("owner broadcast status %d", rBC.StatusCode)
	}
	var bcResp struct {
		Sent         int `json:"sent"`
		TotalMatched int `json:"total_matched"`
	}
	_ = json.NewDecoder(rBC.Body).Decode(&bcResp)
	rBC.Body.Close()
	if bcResp.TotalMatched < 1 {
		t.Fatalf("expected at least 1 matched vip user in broadcast, got %+v", bcResp)
	}

	rTrigs := authReq(http.MethodGet, "/api/v1/bots/bot_showcase/triggers", "")
	var trigsResp struct {
		Triggers []store.KeywordTrigger `json:"triggers"`
	}
	_ = json.NewDecoder(rTrigs.Body).Decode(&trigsResp)
	rTrigs.Body.Close()
	if len(trigsResp.Triggers) < 3 {
		t.Fatalf("expected 3 seeded keyword triggers, got %d", len(trigsResp.Triggers))
	}

	// Paid AI Architect: preview_quote -> balance_stars (99 ⭐ deducted from 500 -> 401 ⭐) -> deplete -> 402 -> demo-topup!
	rQuote := authReq(http.MethodPost, "/api/v1/ai/generate-flow", `{"payment_method":"preview_quote"}`)
	if rQuote.StatusCode != 200 {
		t.Fatalf("ai preview_quote status %d", rQuote.StatusCode)
	}
	rQuote.Body.Close()

	rGen := authReq(http.MethodPost, "/api/v1/ai/generate-flow", `{
		"prompt":"Бот автопродаж цифровых ключей и подписок с проверкой канала @drendor_news, оплатой 120 ⭐, автовыдачей товара, рефералкой и поддержкой",
		"bot_id":"bot_showcase",
		"apply_to_bot":true,
		"payment_method":"balance_stars"
	}`)
	if rGen.StatusCode != 200 {
		rawErr, _ := io.ReadAll(rGen.Body)
		t.Fatalf("ai generate-flow failed %d: %s", rGen.StatusCode, string(rawErr))
	}
	var genResp struct {
		ChargedStars int             `json:"charged_stars"`
		User         store.User      `json:"user"`
		Flow         store.FlowGraph `json:"flow"`
	}
	_ = json.NewDecoder(rGen.Body).Decode(&genResp)
	rGen.Body.Close()
	if genResp.ChargedStars != 99 || genResp.User.BalanceStars != 401 || len(genResp.Flow.Nodes) < 8 {
		t.Fatalf("unexpected paid AI architect response: charged=%d balance=%d nodes=%d", genResp.ChargedStars, genResp.User.BalanceStars, len(genResp.Flow.Nodes))
	}

	// Drain Stars and verify HTTP 402 Payment Required with invoice_url, then demo-topup
	st.DemoTopupBalance(genResp.User.ID, -400, -5000) // leave only 1 Star and 0 RUB
	r402 := authReq(http.MethodPost, "/api/v1/ai/generate-flow", `{"prompt":"Магазин ключей","payment_method":"balance_stars"}`)
	if r402.StatusCode != http.StatusPaymentRequired {
		t.Fatalf("expected HTTP 402 when Stars < 99, got %d", r402.StatusCode)
	}
	r402.Body.Close()

	rTop := authReq(http.MethodPost, "/api/v1/billing/demo-topup", `{}`)
	if rTop.StatusCode != 200 {
		t.Fatalf("demo-topup failed %d", rTop.StatusCode)
	}
	rTop.Body.Close()

	// 8. v2.1 Custom Bot Database (/db*) & Channel Posts / Moderation (/channel-posts*)
	rDB := authReq(http.MethodGet, "/api/v1/bots/bot_showcase/db", "")
	if rDB.StatusCode != 200 {
		t.Fatalf("list bot db status %d", rDB.StatusCode)
	}
	var dbPayload struct {
		Tables []store.BotDBTableView `json:"tables"`
	}
	_ = json.NewDecoder(rDB.Body).Decode(&dbPayload)
	rDB.Body.Close()
	if len(dbPayload.Tables) < 2 {
		t.Fatalf("expected at least 2 seeded DB tables (orders, submissions), got %d", len(dbPayload.Tables))
	}

	rIns := authReq(http.MethodPost, "/api/v1/bots/bot_showcase/db/reviews/rows", `{"data":{"rating":"5","comment":"Супер платформа!"}}`)
	if rIns.StatusCode != http.StatusCreated {
		t.Fatalf("insert db row status %d", rIns.StatusCode)
	}
	var insResp struct {
		Row store.BotDBRow `json:"row"`
	}
	_ = json.NewDecoder(rIns.Body).Decode(&insResp)
	rIns.Body.Close()

	rUpd := authReq(http.MethodPut, "/api/v1/bots/bot_showcase/db/reviews/rows/"+insResp.Row.ID, `{"data":{"rating":"5+","comment":"Обновлено!"}}`)
	if rUpd.StatusCode != 200 {
		t.Fatalf("update db row status %d", rUpd.StatusCode)
	}
	rUpd.Body.Close()

	rDel := authReq(http.MethodDelete, "/api/v1/bots/bot_showcase/db/reviews/rows/"+insResp.Row.ID, "")
	if rDel.StatusCode != 200 {
		t.Fatalf("delete db row status %d", rDel.StatusCode)
	}
	rDel.Body.Close()

	// Channel Posts list, direct publish, and moderation
	rCPList := authReq(http.MethodGet, "/api/v1/bots/bot_showcase/channel-posts", "")
	if rCPList.StatusCode != 200 {
		t.Fatalf("list channel posts status %d", rCPList.StatusCode)
	}
	var cpListResp struct {
		TargetChannel string              `json:"target_channel"`
		Posts         []store.ChannelPost `json:"posts"`
	}
	_ = json.NewDecoder(rCPList.Body).Decode(&cpListResp)
	rCPList.Body.Close()
	if len(cpListResp.Posts) < 2 || cpListResp.TargetChannel == "" {
		t.Fatalf("expected 2 seeded channel posts and target_channel, got: %+v", cpListResp)
	}

	rDirectPost := authReq(http.MethodPost, "/api/v1/bots/bot_showcase/channel-posts", `{"channel":"@drendor_news","text":"🔥 Прямой пост из веб-панели!","button_text":"✍️ Предложить новость"}`)
	if rDirectPost.StatusCode != 200 {
		t.Fatalf("direct channel post status %d", rDirectPost.StatusCode)
	}
	rDirectPost.Body.Close()

	rMod := authReq(http.MethodPost, "/api/v1/bots/bot_showcase/channel-posts/cp_demo_1/moderate", `{"action":"approve"}`)
	if rMod.StatusCode != 200 {
		t.Fatalf("moderate channel post status %d", rMod.StatusCode)
	}
	var modResp struct {
		Post          store.ChannelPost `json:"post"`
		PublishedLive bool              `json:"published_live"`
	}
	_ = json.NewDecoder(rMod.Body).Decode(&modResp)
	rMod.Body.Close()
	if modResp.Post.Status != "published" || !modResp.PublishedLive {
		t.Fatalf("expected approved & published post, got: %+v", modResp)
	}
}

func TestV3AIConfigCopilotChatAndCopywriteAPI(t *testing.T) {
	tmpDir := t.TempDir()

	mockTG := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case strings.HasSuffix(r.URL.Path, "/getMe"):
			_, _ = w.Write([]byte(`{"ok":true,"result":{"id":9104442925,"is_bot":true,"first_name":"Showcase","username":"testclienthdbfvjhbdbot"}}`))
		case strings.HasSuffix(r.URL.Path, "/createInvoiceLink"):
			_, _ = w.Write([]byte(`{"ok":true,"result":"https://t.me/$stars_invoice_v3"}`))
		default:
			_, _ = w.Write([]byte(`{"ok":true,"result":true}`))
		}
	}))
	defer mockTG.Close()

	mockLLM := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer sk-valid-v3-secret-key" {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":{"message":"Invalid API key from mock"}}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"role":"assistant","content":"OK"}}]}`))
	}))
	defer mockLLM.Close()

	cfg := &config.Config{
		Port:                   "18095",
		DataDir:                tmpDir,
		BaseDomain:             "drendor.com",
		PublicBaseURL:          "https://drendor.com",
		AdminTGID:              6252527489,
		AdminSecret:            "test-secret",
		MainBotToken:           "9248540443:AAH_MAIN",
		MainBotUsername:        "maintestksdcjsdbjbot",
		SeedClientBotToken:     "9104442925:AAH_SEED",
		SeedClientBotUsername:  "testclienthdbfvjhbdbot",
		DisableTelegramNetwork: true,
	}

	factory := func(token string) *tg.Client {
		c := tg.NewClient(token)
		c.BaseURL = mockTG.URL
		return c
	}

	st, err := store.Open(tmpDir)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	mappSvc := miniapp.NewService(cfg, st)
	cfProv := cloudflare.NewProvisioner(cfg)
	if err := SeedInitialData(context.Background(), cfg, st, mappSvc, factory); err != nil {
		t.Fatalf("seed initial data: %v", err)
	}
	eng := engine.NewManager(cfg, st, factory)
	mb := mainbot.New(cfg, st, eng, factory)
	srv := NewServer(cfg, st, eng, mb, mappSvc, cfProv, factory)
	ts := httptest.NewServer(srv)
	defer ts.Close()

	adminUser, _ := st.GetUserByTGID(cfg.AdminTGID)
	adminTok, _ := st.CreateSession(adminUser.ID)

	regUser, _ := st.UpsertTelegramUser(99887766, "regular_dev", "Дмитрий", "", cfg.AdminTGID)
	regTok, _ := st.CreateSession(regUser.ID)

	doReq := func(tok, method, path, body string) *http.Response {
		t.Helper()
		var rdr io.Reader
		if body != "" {
			rdr = strings.NewReader(body)
		}
		req, _ := http.NewRequest(method, ts.URL+path, rdr)
		req.Header.Set("Authorization", "Bearer "+tok)
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("%s %s failed: %v", method, path, err)
		}
		return resp
	}

	// 1. GET /api/v1/ai/config (initial unconfigured state)
	rCfg := doReq(adminTok, http.MethodGet, "/api/v1/ai/config", "")
	if rCfg.StatusCode != 200 {
		t.Fatalf("GET ai/config status %d", rCfg.StatusCode)
	}
	var cfgResp struct {
		OK                bool   `json:"ok"`
		Provider          string `json:"provider"`
		HasAPIKey         bool   `json:"has_api_key"`
		APIKeyMasked      string `json:"api_key_masked"`
		IsRealLLM         bool   `json:"is_real_llm"`
		AdminFree         bool   `json:"admin_free"`
		ActiveEngineLabel string `json:"active_engine_label"`
	}
	_ = json.NewDecoder(rCfg.Body).Decode(&cfgResp)
	rCfg.Body.Close()
	if !cfgResp.OK || cfgResp.HasAPIKey || cfgResp.IsRealLLM || !cfgResp.AdminFree {
		t.Fatalf("unexpected initial ai/config: %+v", cfgResp)
	}

	// 2. PUT /api/v1/ai/config (save custom LLM) + test keeping key when omitted + test-connection!
	rPut := doReq(adminTok, http.MethodPut, "/api/v1/ai/config", `{"provider":"custom","api_url":"`+mockLLM.URL+`","api_key":"sk-valid-v3-secret-key","model":"gpt-4o-mini"}`)
	if rPut.StatusCode != 200 {
		t.Fatalf("PUT ai/config status %d", rPut.StatusCode)
	}
	_ = json.NewDecoder(rPut.Body).Decode(&cfgResp)
	rPut.Body.Close()
	if !cfgResp.HasAPIKey || !cfgResp.IsRealLLM || !strings.Contains(cfgResp.APIKeyMasked, "...") || !strings.Contains(cfgResp.ActiveEngineLabel, "Live API") {
		t.Fatalf("unexpected updated ai/config: %+v", cfgResp)
	}

	// Update model while omitting api_key -> MUST keep stored key!
	rKeep := doReq(adminTok, http.MethodPut, "/api/v1/ai/config", `{"provider":"custom","api_url":"`+mockLLM.URL+`","model":"gpt-4.1-mini"}`)
	_ = json.NewDecoder(rKeep.Body).Decode(&cfgResp)
	rKeep.Body.Close()
	if !cfgResp.HasAPIKey || !cfgResp.IsRealLLM {
		t.Fatalf("expected stored key preserved when api_key omitted, got: %+v", cfgResp)
	}

	// 3. POST /api/v1/ai/test-connection (success using stored key, then exact upstream 401 error)
	rTestOK := doReq(adminTok, http.MethodPost, "/api/v1/ai/test-connection", `{}`)
	var testResp struct {
		OK        bool   `json:"ok"`
		LatencyMs int    `json:"latency_ms"`
		Model     string `json:"model"`
		Reply     string `json:"reply"`
		Error     string `json:"error"`
	}
	_ = json.NewDecoder(rTestOK.Body).Decode(&testResp)
	rTestOK.Body.Close()
	if !testResp.OK || testResp.Reply != "OK" || testResp.LatencyMs < 1 || testResp.Model != "gpt-4.1-mini" {
		t.Fatalf("expected successful test-connection, got: %+v", testResp)
	}

	rTestBad := doReq(adminTok, http.MethodPost, "/api/v1/ai/test-connection", `{"provider":"custom","api_url":"`+mockLLM.URL+`","api_key":"sk-wrong","model":"gpt-4o-mini"}`)
	_ = json.NewDecoder(rTestBad.Body).Decode(&testResp)
	rTestBad.Body.Close()
	if testResp.OK || !strings.Contains(testResp.Error, "HTTP 401") || !strings.Contains(testResp.Error, "Invalid API key") {
		t.Fatalf("expected upstream 401 error on test-connection, got: %+v", testResp)
	}

	// Clear stored key so Copilot chat tests run cleanly against built-in planner/synthesizer
	rClr := doReq(adminTok, http.MethodPut, "/api/v1/ai/config", `{"provider":"platform","clear_key":true}`)
	_ = json.NewDecoder(rClr.Body).Decode(&cfgResp)
	rClr.Body.Close()
	if cfgResp.HasAPIKey || cfgResp.IsRealLLM {
		t.Fatalf("expected cleared key, got: %+v", cfgResp)
	}

	// 4. POST /api/v1/ai/chat action="chat" (FREE planning)
	rPlan := doReq(adminTok, http.MethodPost, "/api/v1/ai/chat", `{
		"bot_id":"bot_showcase",
		"action":"chat",
		"tone":"bold",
		"messages":[{"role":"user","content":"Хочу бота для барбершопа «Blade» с записью и отзывами в @blade_club"}]
	}`)
	if rPlan.StatusCode != 200 {
		t.Fatalf("ai/chat plan status %d", rPlan.StatusCode)
	}
	var planResp struct {
		OK           bool     `json:"ok"`
		ModelUsed    string   `json:"model_used"`
		IsRealLLM    bool     `json:"is_real_llm"`
		Reply        string   `json:"reply"`
		PlanSteps    []string `json:"plan_steps"`
		QuickReplies []string `json:"quick_replies"`
		ReadyToBuild bool     `json:"ready_to_build"`
		AdminFree    bool     `json:"admin_free"`
		PriceStars   int      `json:"price_stars"`
	}
	_ = json.NewDecoder(rPlan.Body).Decode(&planResp)
	rPlan.Body.Close()
	if !planResp.OK || !planResp.ReadyToBuild || !planResp.AdminFree || planResp.PriceStars != 99 || len(planResp.PlanSteps) < 3 || len(planResp.QuickReplies) < 2 {
		t.Fatalf("unexpected ai/chat plan response: %+v", planResp)
	}

	// 5. POST /api/v1/ai/chat action="build" with admin_free -> MUST cost 0 Stars / 0 RUB and apply to bot_showcase!
	beforeAdmin, _ := st.GetUserByID(adminUser.ID)
	rBuild := doReq(adminTok, http.MethodPost, "/api/v1/ai/chat", `{
		"bot_id":"bot_showcase",
		"action":"build",
		"tone":"bold",
		"payment_method":"admin_free",
		"messages":[
			{"role":"user","content":"Хочу бота для барбершопа «Blade» с записью и отзывами в @blade_club"},
			{"role":"user","content":"Добавь предоплату 99 ⭐ через Stars и рулетку скидок 20%"}
		]
	}`)
	if rBuild.StatusCode != 200 {
		rawErr, _ := io.ReadAll(rBuild.Body)
		t.Fatalf("ai/chat build admin_free failed %d: %s", rBuild.StatusCode, string(rawErr))
	}
	var buildResp struct {
		OK           bool                   `json:"ok"`
		ChargedStars int                    `json:"charged_stars"`
		ChargedRub   float64                `json:"charged_rub"`
		User         store.User             `json:"user"`
		Reply        string                 `json:"reply"`
		BuildLog     []string               `json:"build_log"`
		Flow         store.FlowGraph        `json:"flow"`
		Triggers     []store.KeywordTrigger `json:"triggers"`
	}
	_ = json.NewDecoder(rBuild.Body).Decode(&buildResp)
	rBuild.Body.Close()
	if !buildResp.OK || buildResp.ChargedStars != 0 || buildResp.ChargedRub != 0 || buildResp.User.BalanceStars != beforeAdmin.BalanceStars {
		t.Fatalf("expected admin_free build to charge 0 Stars/RUB, got charged=%d/%v bal=%d (was %d)", buildResp.ChargedStars, buildResp.ChargedRub, buildResp.User.BalanceStars, beforeAdmin.BalanceStars)
	}
	if len(buildResp.Flow.Nodes) < 7 || len(buildResp.BuildLog) < 4 || len(buildResp.Triggers) < 2 {
		t.Fatalf("unexpected built flow payload: nodes=%d log=%d triggers=%d", len(buildResp.Flow.Nodes), len(buildResp.BuildLog), len(buildResp.Triggers))
	}
	// Verify apply_to_bot defaulted to true and persisted to bot_showcase
	updatedBot, _ := st.GetBot("bot_showcase")
	if len(updatedBot.Flow.Nodes) != len(buildResp.Flow.Nodes) {
		t.Fatalf("expected built flow applied to bot_showcase (%d nodes), got %d", len(buildResp.Flow.Nodes), len(updatedBot.Flow.Nodes))
	}

	// 6. Regular non-admin user: admin_free -> 403, balance_stars with 0 -> 402, after topup -> charges 99 ⭐!
	rRegForb := doReq(regTok, http.MethodPost, "/api/v1/ai/chat", `{"action":"build","payment_method":"admin_free","messages":[{"role":"user","content":"Магазин ключей"}]}`)
	if rRegForb.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for non-admin admin_free, got %d", rRegForb.StatusCode)
	}
	rRegForb.Body.Close()

	rReg402 := doReq(regTok, http.MethodPost, "/api/v1/ai/chat", `{"action":"build","payment_method":"balance_stars","messages":[{"role":"user","content":"Магазин ключей"}]}`)
	if rReg402.StatusCode != http.StatusPaymentRequired {
		t.Fatalf("expected 402 for regular user with 0 balance, got %d", rReg402.StatusCode)
	}
	rReg402.Body.Close()

	_, _ = st.DemoTopupBalance(regUser.ID, 200, 0)
	rRegPaid := doReq(regTok, http.MethodPost, "/api/v1/ai/chat", `{"action":"build","payment_method":"balance_stars","messages":[{"role":"user","content":"Магазин цифровых ключей за 120 ⭐"}]}`)
	if rRegPaid.StatusCode != 200 {
		t.Fatalf("expected 200 for regular paid build, got %d", rRegPaid.StatusCode)
	}
	_ = json.NewDecoder(rRegPaid.Body).Decode(&buildResp)
	rRegPaid.Body.Close()
	if buildResp.ChargedStars != 99 || buildResp.User.BalanceStars != 101 {
		t.Fatalf("expected regular user charged 99 ⭐ (200->101), got charged=%d bal=%d", buildResp.ChargedStars, buildResp.User.BalanceStars)
	}

	// 7. POST /api/v1/ai/copywrite (FREE, fresh variations)
	rCW1 := doReq(regTok, http.MethodPost, "/api/v1/ai/copywrite", `{"node_type":"message","label":"Приветствие","bot_name":"Blade","context":"барбершоп","tone":"sales"}`)
	if rCW1.StatusCode != 200 {
		t.Fatalf("ai/copywrite status %d", rCW1.StatusCode)
	}
	var cwResp struct {
		OK        bool   `json:"ok"`
		Text      string `json:"text"`
		ModelUsed string `json:"model_used"`
	}
	_ = json.NewDecoder(rCW1.Body).Decode(&cwResp)
	rCW1.Body.Close()
	if !cwResp.OK || cwResp.Text == "" || !strings.Contains(cwResp.Text, "<b>") {
		t.Fatalf("unexpected copywrite response: %+v", cwResp)
	}

	cwBody2, _ := json.Marshal(map[string]any{
		"node_type":    "message",
		"label":        "Приветствие",
		"bot_name":     "Blade",
		"context":      "барбершоп",
		"tone":         "sales",
		"current_text": cwResp.Text,
	})
	rCW2 := doReq(regTok, http.MethodPost, "/api/v1/ai/copywrite", string(cwBody2))
	var cwResp2 struct {
		OK   bool   `json:"ok"`
		Text string `json:"text"`
	}
	_ = json.NewDecoder(rCW2.Body).Decode(&cwResp2)
	rCW2.Body.Close()
	if !cwResp2.OK || cwResp2.Text == "" || cwResp2.Text == cwResp.Text {
		t.Fatalf("expected fresh copywrite variation on repeat click, got %q", cwResp2.Text)
	}
}

func TestV4PaymentGatewaysAndBillingOrderCheckAPI(t *testing.T) {
	tmpDir := t.TempDir()

	var mu sync.Mutex
	cbInvoiceStatus := "active"
	xrInvoiceStatus := "active"

	mockCB := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Header.Get("Crypto-Pay-API-Token") != "cb-live-token-999999" {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"ok":false,"error":{"code":401,"name":"UNAUTHORIZED"}}`))
			return
		}
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/getMe":
			_, _ = w.Write([]byte(`{"ok":true,"result":{"app_id":701,"name":"Drendor Crypto","payment_processing_bot_username":"CryptoBot"}}`))
		case r.Method == http.MethodPost && r.URL.Path == "/createInvoice":
			_, _ = w.Write([]byte(`{"ok":true,"result":{"invoice_id":30101,"asset":"USDT","amount":"3.25","bot_invoice_url":"https://t.me/CryptoBot?start=IV30101","status":"active"}}`))
		case r.Method == http.MethodGet && r.URL.Path == "/getInvoices":
			mu.Lock()
			s := cbInvoiceStatus
			mu.Unlock()
			_, _ = w.Write([]byte(`{"ok":true,"result":{"items":[{"invoice_id":30101,"status":"` + s + `"}]}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer mockCB.Close()

	mockXR := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Header.Get("Rocket-Pay-Key") != "xr-live-key-888888" {
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"success":false,"message":"Bad Rocket Key"}`))
			return
		}
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/app/info":
			_, _ = w.Write([]byte(`{"success":true,"data":{"name":"Drendor xRocket","balances":[{"currency":"USDT","balance":20.5}]}}`))
		case r.Method == http.MethodPost && r.URL.Path == "/tg-invoices":
			_, _ = w.Write([]byte(`{"success":true,"data":{"id":40202,"amount":5.33,"currency":"USDT","link":"https://t.me/xrocket?start=inv_40202","status":"active"}}`))
		case r.Method == http.MethodGet && r.URL.Path == "/tg-invoices/40202":
			mu.Lock()
			s := xrInvoiceStatus
			mu.Unlock()
			_, _ = w.Write([]byte(`{"success":true,"data":{"id":40202,"status":"` + s + `","link":"https://t.me/xrocket?start=inv_40202"}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer mockXR.Close()

	cfg := &config.Config{
		Port:                   "18095",
		DataDir:                tmpDir,
		BaseDomain:             "drendor.com",
		PublicBaseURL:          "https://drendor.com",
		AdminTGID:              6252527489,
		AdminSecret:            "test-secret",
		MainBotToken:           "9248540443:AAH_MAIN",
		MainBotUsername:        "maintestksdcjsdbjbot",
		SeedClientBotToken:     "9104442925:AAH_SEED",
		SeedClientBotUsername:  "testclienthdbfvjhbdbot",
		DisableTelegramNetwork: true,
	}

	st, err := store.Open(tmpDir)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	mappSvc := miniapp.NewService(cfg, st)
	cfProv := cloudflare.NewProvisioner(cfg)
	if err := SeedInitialData(context.Background(), cfg, st, mappSvc, nil); err != nil {
		t.Fatalf("seed initial data: %v", err)
	}
	eng := engine.NewManager(cfg, st, nil)
	mb := mainbot.New(cfg, st, eng, nil)
	srv := NewServer(cfg, st, eng, mb, mappSvc, cfProv, nil)
	srv.CryptoBotClientFactory = func(token string, testnet bool) *payments.CryptoBotClient {
		c := payments.NewCryptoBotClient(token, testnet)
		c.BaseURL = mockCB.URL
		return c
	}
	srv.XRocketClientFactory = func(apiKey string) *payments.XRocketClient {
		c := payments.NewXRocketClient(apiKey)
		c.BaseURL = mockXR.URL
		return c
	}

	ts := httptest.NewServer(srv)
	defer ts.Close()

	adminUser, _ := st.GetUserByTGID(cfg.AdminTGID)
	adminTok, _ := st.CreateSession(adminUser.ID)

	regUser, _ := st.UpsertTelegramUser(44556677, "client_buyer", "Олег", "", cfg.AdminTGID)
	regTok, _ := st.CreateSession(regUser.ID)

	doReq := func(tok, method, path, body string) *http.Response {
		t.Helper()
		var rdr io.Reader
		if body != "" {
			rdr = strings.NewReader(body)
		}
		req, _ := http.NewRequest(method, ts.URL+path, rdr)
		req.Header.Set("Authorization", "Bearer "+tok)
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("%s %s failed: %v", method, path, err)
		}
		return resp
	}

	// 1. POST /api/v1/payments/test-provider (CryptoBot & xRocket OK + Error)
	rCBTest := doReq(adminTok, http.MethodPost, "/api/v1/payments/test-provider", `{"provider":"cryptobot","token":"cb-live-token-999999"}`)
	var testProvResp struct {
		OK        bool   `json:"ok"`
		AppName   string `json:"app_name"`
		LatencyMs int    `json:"latency_ms"`
		Error     string `json:"error"`
	}
	_ = json.NewDecoder(rCBTest.Body).Decode(&testProvResp)
	rCBTest.Body.Close()
	if !testProvResp.OK || testProvResp.AppName != "Drendor Crypto" || testProvResp.LatencyMs < 1 {
		t.Fatalf("expected cryptobot test-provider OK, got: %+v", testProvResp)
	}

	rXRTest := doReq(adminTok, http.MethodPost, "/api/v1/payments/test-provider", `{"provider":"xrocket","token":"xr-live-key-888888"}`)
	_ = json.NewDecoder(rXRTest.Body).Decode(&testProvResp)
	rXRTest.Body.Close()
	if !testProvResp.OK || testProvResp.AppName != "Drendor xRocket" {
		t.Fatalf("expected xrocket test-provider OK, got: %+v", testProvResp)
	}

	rBadTest := doReq(adminTok, http.MethodPost, "/api/v1/payments/test-provider", `{"provider":"cryptobot","token":"wrong-token"}`)
	_ = json.NewDecoder(rBadTest.Body).Decode(&testProvResp)
	rBadTest.Body.Close()
	if testProvResp.OK || !strings.Contains(testProvResp.Error, "UNAUTHORIZED") {
		t.Fatalf("expected UNAUTHORIZED test-provider error, got: %+v", testProvResp)
	}

	// 2. Billing upgrade BEFORE platform keys configured -> clean setup_required fallback
	rUnconf := doReq(regTok, http.MethodPost, "/api/v1/billing/upgrade", `{"plan":"pro","months":1,"method":"cryptobot"}`)
	var upgResp struct {
		OK              bool   `json:"ok"`
		RequiresPayment bool   `json:"requires_payment"`
		OrderID         string `json:"order_id"`
		PaymentURL      string `json:"payment_url"`
		Provider        string `json:"provider"`
		AmountCrypto    string `json:"amount_crypto"`
		CryptoAsset     string `json:"crypto_asset"`
		Configured      bool   `json:"configured"`
		Note            string `json:"note"`
	}
	_ = json.NewDecoder(rUnconf.Body).Decode(&upgResp)
	rUnconf.Body.Close()
	if !upgResp.OK || !upgResp.RequiresPayment || upgResp.Configured || upgResp.OrderID == "" || upgResp.Note == "" || upgResp.AmountCrypto != "3.25" {
		t.Fatalf("unexpected unconfigured billing upgrade response: %+v", upgResp)
	}

	// 3. Admin payment gateways: non-admin forbidden, admin save + preserve + clear
	rForb := doReq(regTok, http.MethodGet, "/api/v1/admin/payment-gateways", "")
	if rForb.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for non-admin payment-gateways, got %d", rForb.StatusCode)
	}
	rForb.Body.Close()

	rPutGW := doReq(adminTok, http.MethodPut, "/api/v1/admin/payment-gateways", `{
		"cryptobot_token":"cb-live-token-999999",
		"cryptobot_testnet":false,
		"xrocket_api_key":"xr-live-key-888888",
		"sbp_pay_url":"https://platega.example.com/checkout"
	}`)
	if rPutGW.StatusCode != 200 {
		t.Fatalf("PUT admin/payment-gateways status %d", rPutGW.StatusCode)
	}
	var gwResp struct {
		OK                   bool   `json:"ok"`
		HasCryptoBotToken    bool   `json:"has_cryptobot_token"`
		CryptoBotTokenMasked string `json:"cryptobot_token_masked"`
		HasXRocketAPIKey     bool   `json:"has_xrocket_api_key"`
		XRocketAPIKeyMasked  string `json:"xrocket_api_key_masked"`
		HasSBPPayURL         bool   `json:"has_sbp_pay_url"`
		SBPPayURL            string `json:"sbp_pay_url"`
	}
	_ = json.NewDecoder(rPutGW.Body).Decode(&gwResp)
	rPutGW.Body.Close()
	if !gwResp.HasCryptoBotToken || !gwResp.HasXRocketAPIKey || !gwResp.HasSBPPayURL || !strings.Contains(gwResp.CryptoBotTokenMasked, "...") {
		t.Fatalf("unexpected admin/payment-gateways PUT response: %+v", gwResp)
	}

	// Omitting tokens preserves existing keys
	rPutKeep := doReq(adminTok, http.MethodPut, "/api/v1/admin/payment-gateways", `{"cryptobot_testnet":true}`)
	_ = json.NewDecoder(rPutKeep.Body).Decode(&gwResp)
	rPutKeep.Body.Close()
	if !gwResp.HasCryptoBotToken || !gwResp.HasXRocketAPIKey {
		t.Fatalf("expected omitted keys preserved on PUT, got: %+v", gwResp)
	}

	// 4. Billing upgrade with CryptoBot configured -> real invoice + /check pending -> paid auto-fulfills plan!
	rCBUp := doReq(regTok, http.MethodPost, "/api/v1/billing/upgrade", `{"plan":"pro","months":1,"method":"cryptobot"}`)
	if rCBUp.StatusCode != 200 {
		raw, _ := io.ReadAll(rCBUp.Body)
		t.Fatalf("billing upgrade cryptobot failed %d: %s", rCBUp.StatusCode, string(raw))
	}
	_ = json.NewDecoder(rCBUp.Body).Decode(&upgResp)
	rCBUp.Body.Close()
	if !upgResp.OK || !upgResp.Configured || upgResp.Provider != "cryptobot" || upgResp.PaymentURL != "https://t.me/CryptoBot?start=IV30101" {
		t.Fatalf("unexpected configured cryptobot upgrade response: %+v", upgResp)
	}

	// Check order while pending
	rChk1 := doReq(regTok, http.MethodGet, "/api/v1/billing/order/"+upgResp.OrderID+"/check", "")
	var chkResp struct {
		OK     bool                `json:"ok"`
		Status string              `json:"status"`
		Paid   bool                `json:"paid"`
		Order  *store.PaymentOrder `json:"order"`
		User   *store.User         `json:"user"`
	}
	_ = json.NewDecoder(rChk1.Body).Decode(&chkResp)
	rChk1.Body.Close()
	if !chkResp.OK || chkResp.Status != "pending" || chkResp.Paid {
		t.Fatalf("expected pending order check, got: %+v", chkResp)
	}

	// Switch CryptoBot invoice to paid -> check auto-fulfills Pro plan!
	mu.Lock()
	cbInvoiceStatus = "paid"
	mu.Unlock()
	rChk2 := doReq(regTok, http.MethodGet, "/api/v1/billing/order/"+upgResp.OrderID+"/check", "")
	_ = json.NewDecoder(rChk2.Body).Decode(&chkResp)
	rChk2.Body.Close()
	if !chkResp.OK || chkResp.Status != "paid" || !chkResp.Paid || chkResp.User == nil || chkResp.User.Plan != "pro" {
		t.Fatalf("expected paid order check to upgrade user to pro, got: %+v", chkResp)
	}
	creditsAfterFirst := chkResp.User.AICredits

	// Repeated check is idempotent (no duplicate AI credits!)
	rChk3 := doReq(regTok, http.MethodGet, "/api/v1/billing/order/"+upgResp.OrderID+"/check", "")
	_ = json.NewDecoder(rChk3.Body).Decode(&chkResp)
	rChk3.Body.Close()
	if !chkResp.Paid || chkResp.User.AICredits != creditsAfterFirst {
		t.Fatalf("expected idempotent order check with same AI credits (%d), got: %+v", creditsAfterFirst, chkResp.User)
	}

	// 5. Billing upgrade with xRocket -> real invoice + /check paid auto-fulfills miniapp_pro!
	rXRUp := doReq(regTok, http.MethodPost, "/api/v1/billing/upgrade", `{"plan":"miniapp_pro","months":1,"method":"xrocket"}`)
	_ = json.NewDecoder(rXRUp.Body).Decode(&upgResp)
	rXRUp.Body.Close()
	if !upgResp.OK || !upgResp.Configured || upgResp.Provider != "xrocket" || upgResp.PaymentURL != "https://t.me/xrocket?start=inv_40202" {
		t.Fatalf("unexpected xrocket upgrade response: %+v", upgResp)
	}
	mu.Lock()
	xrInvoiceStatus = "paid"
	mu.Unlock()
	rXRChk := doReq(regTok, http.MethodGet, "/api/v1/billing/order/"+upgResp.OrderID+"/check", "")
	_ = json.NewDecoder(rXRChk.Body).Decode(&chkResp)
	rXRChk.Body.Close()
	if !chkResp.OK || !chkResp.Paid || chkResp.User == nil || chkResp.User.Plan != "miniapp_pro" {
		t.Fatalf("expected xrocket order check to upgrade user to miniapp_pro, got: %+v", chkResp)
	}

	// 6. Billing upgrade with SBP -> returns configured checkout URL with order_id
	rSBP := doReq(regTok, http.MethodPost, "/api/v1/billing/upgrade", `{"plan":"pro","months":1,"method":"sbp"}`)
	_ = json.NewDecoder(rSBP.Body).Decode(&upgResp)
	rSBP.Body.Close()
	if !upgResp.OK || !upgResp.Configured || upgResp.Provider != "sbp" || !strings.Contains(upgResp.PaymentURL, "platega.example.com/checkout") || !strings.Contains(upgResp.PaymentURL, upgResp.OrderID) {
		t.Fatalf("unexpected sbp upgrade response: %+v", upgResp)
	}

	// 7. POST /api/v1/bots/{id}/settings supports settings.payments!
	rBotSet := doReq(adminTok, http.MethodPost, "/api/v1/bots/bot_showcase/settings", `{
		"settings":{
			"payments":{
				"cryptobot_token":"bot_cb_tok_123",
				"cryptobot_testnet":true,
				"xrocket_api_key":"bot_xr_key_456",
				"sbp_pay_url":"https://bot.sbp/pay",
				"default_crypto_asset":"TON"
			}
		}
	}`)
	if rBotSet.StatusCode != 200 {
		t.Fatalf("update bot payment settings status %d", rBotSet.StatusCode)
	}
	var botSetResp struct {
		OK  bool          `json:"ok"`
		Bot store.BotView `json:"bot"`
	}
	_ = json.NewDecoder(rBotSet.Body).Decode(&botSetResp)
	rBotSet.Body.Close()
	p := botSetResp.Bot.Settings.Payments
	if p.CryptoBotToken != "bot_cb_tok_123" || !p.CryptoBotTestnet || p.XRocketAPIKey != "bot_xr_key_456" || p.SBPPayURL != "https://bot.sbp/pay" || p.DefaultCryptoAsset != "TON" {
		t.Fatalf("expected bot settings.payments persisted, got: %+v", p)
	}

	// 8. Clear platform gateways via clear_* flags
	rClrGW := doReq(adminTok, http.MethodPut, "/api/v1/admin/payment-gateways", `{"clear_cryptobot_token":true,"clear_xrocket_api_key":true,"clear_sbp_pay_url":true}`)
	_ = json.NewDecoder(rClrGW.Body).Decode(&gwResp)
	rClrGW.Body.Close()
	if gwResp.HasCryptoBotToken || gwResp.HasXRocketAPIKey || gwResp.HasSBPPayURL {
		t.Fatalf("expected all platform gateways cleared, got: %+v", gwResp)
	}
}
