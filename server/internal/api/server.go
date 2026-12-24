package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"drendor/server/internal/aigen"
	"drendor/server/internal/cloudflare"
	"drendor/server/internal/config"
	"drendor/server/internal/engine"
	"drendor/server/internal/mainbot"
	"drendor/server/internal/miniapp"
	"drendor/server/internal/payments"
	"drendor/server/internal/presets"
	"drendor/server/internal/store"
	"drendor/server/internal/tg"
)

var reSafeFileID = regexp.MustCompile(`^[A-Za-z0-9_-]{3,200}$`)

type Server struct {
	cfg           *config.Config
	store         *store.Store
	engine        *engine.Manager
	mainBot       *mainbot.Runner
	miniappSvc    *miniapp.Service
	cfProv                 *cloudflare.Provisioner
	clientFactory          func(token string) *tg.Client
	CryptoBotClientFactory func(token string, testnet bool) *payments.CryptoBotClient
	XRocketClientFactory   func(apiKey string) *payments.XRocketClient
	mux                    *http.ServeMux
	rlMu                   sync.Mutex
	rlHits                 map[string][]time.Time
	emojiSem               chan struct{}
}

func NewServer(
	cfg *config.Config,
	st *store.Store,
	eng *engine.Manager,
	mb *mainbot.Runner,
	mapp *miniapp.Service,
	cf *cloudflare.Provisioner,
	factory func(token string) *tg.Client,
) *Server {
	if factory == nil {
		factory = tg.NewClient
	}
	s := &Server{
		cfg:           cfg,
		store:         st,
		engine:        eng,
		mainBot:       mb,
		miniappSvc:    mapp,
		cfProv:        cf,
		clientFactory: factory,
		mux:           http.NewServeMux(),
		rlHits:        make(map[string][]time.Time),
		emojiSem:      make(chan struct{}, 16),
	}
	s.registerRoutes()
	return s
}

// SeedInitialData ensures Admin user, Default Ad Campaign, Seeded Showcase Client Bot, and Seeded Demo Mini App exist on first boot.
func SeedInitialData(
	ctx context.Context,
	cfg *config.Config,
	st *store.Store,
	mappSvc *miniapp.Service,
	factory func(token string) *tg.Client,
) error {
	if factory == nil {
		factory = tg.NewClient
	}

	admin, err := st.EnsureAdminAndDefaultAd(cfg.AdminTGID)
	if err != nil {
		return fmt.Errorf("seed admin & ad: %w", err)
	}
	_ = st.InitPlatformPaymentConfigFromEnv(cfg.CryptoBotAPIToken, cfg.CryptoBotTestnet, cfg.XRocketAPIKey, cfg.SBPPayURL)

	demoPublicURL := cfg.MiniAppPublicURL("demo")

	var seededBotID string
	if cfg.SeedClientBotToken != "" {
		existing, found := st.FindBotByToken(cfg.SeedClientBotToken)
		if found {
			seededBotID = existing.ID
		} else {
			botUsername := cfg.SeedClientBotUsername
			botName := "Drendor Showcase Bot"
			var botTGID int64

			if !cfg.DisableTelegramNetwork {
				cctx, cancel := context.WithTimeout(ctx, 8*time.Second)
				if me, meErr := factory(cfg.SeedClientBotToken).GetMe(cctx); meErr == nil {
					if me.Username != "" {
						botUsername = me.Username
					}
					if me.FirstName != "" {
						botName = me.FirstName
					}
					botTGID = me.ID
				} else {
					log.Printf("[seed] client bot getMe warn (using fallback @%s): %v", botUsername, meErr)
				}
				cancel()
			}

			combo := presets.SuperComboPreset(demoPublicURL)
			now := time.Now().UTC()
			createdBot, bErr := st.CreateOrUpdateBot(&store.Bot{
				ID:          "bot_showcase",
				OwnerID:     admin.ID,
				OwnerTGID:   admin.TGID,
				Token:       cfg.SeedClientBotToken,
				TGBotID:     botTGID,
				Username:    botUsername,
				Name:        botName,
				PresetID:    "super_combo",
				Status:      "running",
				IsActive:    true,
				Mode:        cfg.ModeName(),
				Plan:        "trial",
				TrialEndsAt: now.Add(7 * 24 * time.Hour),
				AICredits:   500,
				MiniAppURL:  demoPublicURL,
				Flow:        combo.DefaultFlow,
				Settings: store.BotSettings{
					AISystemPrompt:       "Ты умный ИИ-консультант платформы Drendor. Помогай пользователям создавать ботов и Mini Apps.",
					AIKnowledgeBase:      "Тарифы Drendor: 7 дней бесплатно без рекламы, Pro — 299 ₽/мес (150 Stars), MiniApp Pro — 490 ₽/мес (250 Stars), Max — 790 ₽/мес (390 Stars). Деанон анонимных вопросов: 49 Stars.",
					SupportChatID:        admin.TGID,
					AnonRevealStars:      49,
					AnonRevealPriceStars: 49,
					MiniAppSlug:          "demo",
				},
			})
			if bErr != nil {
				return fmt.Errorf("seed client bot: %w", bErr)
			}
			seededBotID = createdBot.ID
			log.Printf("[seed] seeded showcase bot @%s (id=%s)", createdBot.Username, createdBot.ID)
		}
	}

	if seededBotID != "" {
		_ = st.SeedShowcaseCRMAndTriggers(seededBotID)
	}
	_ = st.SeedShowcaseCRMAndTriggers("bot_showcase")

	// Ensure default "demo" Mini App exists and is rendered to disk
	demoApp, exists := st.GetMiniAppBySlug("demo")
	if !exists {
		savedApp, mErr := st.SaveMiniApp(&store.MiniApp{
			ID:                "mapp_demo",
			OwnerID:           admin.ID,
			OwnerTGID:         admin.TGID,
			BotID:             seededBotID,
			Slug:              "demo",
			IsCustomSubdomain: false,
			Title:             "Drendor Demo Store",
			TemplateID:        "shop",
			Config: map[string]any{
				"subtitle":     "Официальная демо-витрина цифровых товаров и подписок Drendor",
				"accent_color": "#ff3b4e",
			},
			FullDomain: "demo." + cfg.BaseDomain,
			PublicURL:  demoPublicURL,
			PreviewURL: "/m/demo/",
			DNSStatus:  "local_ready",
		})
		if mErr != nil {
			return fmt.Errorf("seed demo miniapp: %w", mErr)
		}
		demoApp = savedApp
	}
	if err := mappSvc.RenderToDisk(demoApp); err != nil {
		return fmt.Errorf("render demo miniapp: %w", err)
	}
	return nil
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.applyCORS(w, r)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	// Host-Header Subdomain Router (<slug>.drendor.com or <slug>.localhost)
	if slug := s.extractMiniAppSubdomain(r.Host); slug != "" {
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			s.miniappSvc.ServeStatic(w, r, slug, r.URL.Path)
			return
		}
	}

	s.mux.ServeHTTP(w, r)
}

func (s *Server) extractMiniAppSubdomain(hostHeader string) string {
	host := strings.ToLower(strings.TrimSpace(hostHeader))
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	if host == "" || host == "localhost" || net.ParseIP(host) != nil {
		return ""
	}

	base := strings.ToLower(s.cfg.BaseDomain)
	var sub string
	switch {
	case base != "" && strings.HasSuffix(host, "."+base):
		sub = strings.TrimSuffix(host, "."+base)
	case strings.HasSuffix(host, ".localhost"):
		sub = strings.TrimSuffix(host, ".localhost")
	case strings.HasSuffix(host, ".lvh.me"):
		sub = strings.TrimSuffix(host, ".lvh.me")
	}

	if sub == "" || strings.Contains(sub, ".") {
		return ""
	}
	switch sub {
	case "www", "api", "admin", "panel", "studio":
		return ""
	}
	return sub
}

func (s *Server) applyCORS(w http.ResponseWriter, r *http.Request) {
	origin := r.Header.Get("Origin")
	if origin != "" {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Vary", "Origin")
	} else {
		w.Header().Set("Access-Control-Allow-Origin", "*")
	}
	w.Header().Set("Access-Control-Allow-Credentials", "true")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Admin-Secret, X-Requested-With")
}

func (s *Server) registerRoutes() {
	// Path-based Mini App serving (/m/{slug} and /m/{slug}/{rest...})
	s.mux.HandleFunc("GET /m/{slug}", func(w http.ResponseWriter, r *http.Request) {
		slug := r.PathValue("slug")
		http.Redirect(w, r, "/m/"+slug+"/", http.StatusFound)
	})
	s.mux.HandleFunc("GET /m/{slug}/{rest...}", func(w http.ResponseWriter, r *http.Request) {
		slug := r.PathValue("slug")
		rest := r.PathValue("rest")
		s.miniappSvc.ServeStatic(w, r, slug, rest)
	})

	// Public & Auth
	s.mux.HandleFunc("GET /api/v1/health", s.handleHealth)
	s.mux.HandleFunc("GET /api/v1/presets", s.handlePresets)
	s.mux.HandleFunc("POST /api/v1/auth/web-challenge", s.handleCreateChallenge)
	s.mux.HandleFunc("GET /api/v1/auth/web-challenge/{id}", s.handleGetChallenge)
	s.mux.HandleFunc("POST /api/v1/auth/web-challenge/{id}/quick-admin", s.handleQuickAdminChallenge)
	s.mux.HandleFunc("POST /api/v1/auth/logout", s.handleLogout)
	s.mux.HandleFunc("GET /api/v1/auth/me", s.handleAuthMe)

	// Bots & Flow Studio
	s.mux.HandleFunc("GET /api/v1/bots", s.handleListBots)
	s.mux.HandleFunc("POST /api/v1/bots", s.handleCreateBot)
	s.mux.HandleFunc("GET /api/v1/bots/{id}", s.handleGetBot)
	s.mux.HandleFunc("PUT /api/v1/bots/{id}/flow", s.handleSaveBotFlow)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/settings", s.handleUpdateBotSettings)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/toggle", s.handleToggleBot)
	s.mux.HandleFunc("DELETE /api/v1/bots/{id}", s.handleDeleteBot)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/commands/sync", s.handleSyncBotCommands)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/simulate", s.handleSimulateBot)
	s.mux.HandleFunc("GET /api/v1/bots/{id}/anon-messages", s.handleListAnonMessages)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/anon-messages/{msgId}/reveal", s.handleRevealAnonMessage)

	// v2 Bot CRM, Owner Broadcasts & Keyword Triggers
	s.mux.HandleFunc("GET /api/v1/bots/{id}/users", s.handleListBotUsers)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/users/{tgId}/tag", s.handleMutateBotUserCRM)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/users/{tgId}/message", s.handleSendDirectBotUserMessage)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/broadcast", s.handleOwnerBotBroadcast)
	s.mux.HandleFunc("GET /api/v1/bots/{id}/triggers", s.handleGetBotTriggers)
	s.mux.HandleFunc("PUT /api/v1/bots/{id}/triggers", s.handleSaveBotTriggers)

	// v2.1 Bot Custom Database & Channel Posting / Moderation Queue
	s.mux.HandleFunc("GET /api/v1/bots/{id}/db", s.handleListBotDB)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/db/{table}/rows", s.handleInsertBotDBRow)
	s.mux.HandleFunc("PUT /api/v1/bots/{id}/db/{table}/rows/{rowId}", s.handleUpdateBotDBRow)
	s.mux.HandleFunc("DELETE /api/v1/bots/{id}/db/{table}/rows/{rowId}", s.handleDeleteBotDBRow)
	s.mux.HandleFunc("GET /api/v1/bots/{id}/channel-posts", s.handleListChannelPosts)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/channel-posts", s.handleCreateChannelPost)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/channel-posts/{postId}/moderate", s.handleModerateChannelPost)

	// v2 Paid AI Bot Architect & v3 BYOK AI Config, IDE Copilot Chat & Copywriter
	s.mux.HandleFunc("POST /api/v1/ai/generate-flow", s.handleAIGenerateFlow)
	s.mux.HandleFunc("GET /api/v1/ai/config", s.handleGetAIConfig)
	s.mux.HandleFunc("PUT /api/v1/ai/config", s.handlePutAIConfig)
	s.mux.HandleFunc("POST /api/v1/ai/test-connection", s.handleTestAIConnection)
	s.mux.HandleFunc("POST /api/v1/ai/chat", s.handleAIChat)
	s.mux.HandleFunc("POST /api/v1/ai/copywrite", s.handleAICopywrite)
	s.mux.HandleFunc("POST /api/v1/ai/miniapp", s.handleAIMiniApp)

	// Premium Emoji Pack Parser & File Proxy
	s.mux.HandleFunc("POST /api/v1/emoji/pack", s.handleParseEmojiPack)
	s.mux.HandleFunc("GET /api/v1/emoji/my", s.handleGetMyEmojis)
	s.mux.HandleFunc("GET /api/v1/emoji/file/{file_id}", s.handleGetEmojiFile)

	// Mini Apps & Subdomains
	s.mux.HandleFunc("GET /api/v1/miniapps", s.handleListMiniApps)
	s.mux.HandleFunc("GET /api/v1/miniapps/check-subdomain", s.handleCheckSubdomain)
	s.mux.HandleFunc("POST /api/v1/miniapps", s.handleCreateMiniApp)
	s.mux.HandleFunc("PUT /api/v1/miniapps/{id}", s.handleUpdateMiniApp)
	s.mux.HandleFunc("POST /api/v1/miniapps/{id}/upload", s.handleUploadMiniApp)
	s.mux.HandleFunc("POST /api/v1/miniapps/{slug}/verify-init", s.handleVerifyMiniAppInitData)
	s.mux.HandleFunc("POST /api/v1/bots/{id}/bind-miniapp", s.handleBindMiniAppToBot)

	// Billing & Real Payment Gateways (v4)
	s.mux.HandleFunc("POST /api/v1/payments/test-provider", s.handleTestPaymentProvider)
	s.mux.HandleFunc("POST /api/v1/billing/upgrade", s.handleBillingUpgrade)
	s.mux.HandleFunc("GET /api/v1/billing/order/{orderId}/check", s.handleBillingOrderCheck)
	s.mux.HandleFunc("POST /api/v1/billing/topup-ai", s.handleBillingTopupAI)
	s.mux.HandleFunc("POST /api/v1/billing/demo-topup", s.handleBillingDemoTopup)

	// Admin Center
	s.mux.HandleFunc("GET /api/v1/admin/overview", s.handleAdminOverview)
	s.mux.HandleFunc("GET /api/v1/admin/payment-gateways", s.handleAdminGetPaymentGateways)
	s.mux.HandleFunc("PUT /api/v1/admin/payment-gateways", s.handleAdminPutPaymentGateways)
	s.mux.HandleFunc("POST /api/v1/admin/ads", s.handleAdminCreateAd)
	s.mux.HandleFunc("DELETE /api/v1/admin/ads/{id}", s.handleAdminDeleteAd)
	s.mux.HandleFunc("POST /api/v1/admin/ads/{id}/broadcast", s.handleAdminBroadcastAd)
	s.mux.HandleFunc("POST /api/v1/admin/bots/{id}/expire-trial", s.handleAdminExpireTrial)
	s.mux.HandleFunc("POST /api/v1/admin/cloudflare/sync", s.handleAdminCloudflareSync)

	// Telegram Webhooks
	s.mux.HandleFunc("POST /api/v1/webhooks/main", s.handleMainWebhook)
	s.mux.HandleFunc("POST /api/v1/webhooks/bot/{id}", s.handleTenantWebhook)
}

// --- Auth & JSON Helpers ---

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]any{
		"ok":    false,
		"error": message,
	})
}

func decodeJSON(r *http.Request, dst any) error {
	if r.Body == nil {
		return nil
	}
	defer r.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(r.Body, 4<<20))
	if err != nil {
		return err
	}
	if len(strings.TrimSpace(string(raw))) == 0 {
		return nil
	}
	return json.Unmarshal(raw, dst)
}

func (s *Server) currentUser(r *http.Request) (*store.User, bool) {
	var tok string
	auth := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(auth), "bearer ") {
		tok = strings.TrimSpace(auth[7:])
	}
	if tok == "" {
		if c, err := r.Cookie("drendor_token"); err == nil {
			tok = strings.TrimSpace(c.Value)
		}
	}
	if tok == "" {
		tok = strings.TrimSpace(r.URL.Query().Get("token"))
	}
	if tok == "" {
		return nil, false
	}
	return s.store.GetUserByToken(tok)
}

func (s *Server) requireAuth(w http.ResponseWriter, r *http.Request) (*store.User, bool) {
	u, ok := s.currentUser(r)
	if !ok {
		writeError(w, http.StatusUnauthorized, "Требуется вход через Telegram")
		return nil, false
	}
	return u, true
}

func (s *Server) requireAdmin(w http.ResponseWriter, r *http.Request) (*store.User, bool) {
	if secret := r.Header.Get("X-Admin-Secret"); secret != "" && secret == s.cfg.AdminSecret {
		if admin, ok := s.store.GetUserByTGID(s.cfg.AdminTGID); ok {
			return admin, true
		}
	}
	u, ok := s.requireAuth(w, r)
	if !ok {
		return nil, false
	}
	if !u.IsAdmin && u.TGID != s.cfg.AdminTGID {
		writeError(w, http.StatusForbidden, "Доступ разрешён только владельцу платформы")
		return nil, false
	}
	return u, true
}

func (s *Server) requireBotAccess(w http.ResponseWriter, r *http.Request, botID string) (*store.User, *store.Bot, bool) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return nil, nil, false
	}
	b, exists := s.store.GetBot(botID)
	if !exists {
		writeError(w, http.StatusNotFound, "Бот не найден")
		return nil, nil, false
	}
	if !u.IsAdmin && u.TGID != s.cfg.AdminTGID && b.OwnerID != u.ID && b.OwnerTGID != u.TGID {
		writeError(w, http.StatusForbidden, "Нет доступа к этому боту")
		return nil, nil, false
	}
	return u, b, true
}

func setAuthCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{
		Name:     "drendor_token",
		Value:    token,
		Path:     "/",
		MaxAge:   30 * 86400,
		HttpOnly: false,
		SameSite: http.SameSiteLaxMode,
	})
}

// --- Handlers: Public & Auth ---

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"main_bot":    s.cfg.MainBotUsername,
		"base_domain": s.cfg.BaseDomain,
		"active_bots": s.engine.ActiveCount(),
		"mode":        s.cfg.ModeName(),
	})
}

func (s *Server) handlePresets(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"presets": presets.All(s.cfg.MiniAppPublicURL("demo")),
	})
}

func (s *Server) handleCreateChallenge(w http.ResponseWriter, r *http.Request) {
	ch, err := s.store.CreateLoginChallenge(s.cfg.MainBotUsername)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Не удалось создать сессию входа")
		return
	}
	writeJSON(w, http.StatusOK, ch)
}

func (s *Server) handleGetChallenge(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	ch, ok := s.store.GetLoginChallenge(id)
	if !ok {
		writeError(w, http.StatusNotFound, "Сессия входа не найдена")
		return
	}
	resp := map[string]any{
		"status": ch.Status,
		"code":   ch.Code,
	}
	if ch.Status == "confirmed" && ch.AccessToken != "" {
		setAuthCookie(w, ch.AccessToken)
		resp["access_token"] = ch.AccessToken
		if u, uok := s.store.GetUserByID(ch.UserID); uok {
			resp["user"] = u
		}
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleQuickAdminChallenge(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var body struct {
		AdminSecret string `json:"admin_secret"`
	}
	_ = decodeJSON(r, &body)

	if strings.EqualFold(os.Getenv("ALLOW_QUICK_ADMIN"), "false") {
		sec := r.Header.Get("X-Admin-Secret")
		if sec == "" {
			sec = body.AdminSecret
		}
		if sec != s.cfg.AdminSecret {
			writeError(w, http.StatusForbidden, "Быстрый вход отключён")
			return
		}
	}

	// If challenge doesn't exist yet (e.g. direct call), create one on the fly
	if _, ok := s.store.GetLoginChallenge(id); !ok {
		created, err := s.store.CreateLoginChallenge(s.cfg.MainBotUsername)
		if err == nil {
			id = created.ID
		}
	}

	ch, user, err := s.store.ConfirmLoginChallenge(id, s.cfg.AdminTGID, "owner", "Admin", s.cfg.AdminTGID)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	setAuthCookie(w, ch.AccessToken)
	writeJSON(w, http.StatusOK, map[string]any{
		"status":       "confirmed",
		"access_token": ch.AccessToken,
		"user":         user,
	})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name:   "drendor_token",
		Value:  "",
		Path:   "/",
		MaxAge: -1,
	})
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleAuthMe(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": u})
}

// --- Handlers: Bots & Flow Studio ---

func (s *Server) handleListBots(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	bots := s.store.ListBotsForUser(u.ID, u.IsAdmin || u.TGID == s.cfg.AdminTGID)
	if bots == nil {
		bots = []store.BotView{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"bots": bots})
}

type flexBotPaymentPayload struct {
	CryptoBotToken      *string `json:"cryptobot_token"`
	CryptoBotTestnet    *bool   `json:"cryptobot_testnet"`
	XRocketAPIKey       *string `json:"xrocket_api_key"`
	SBPPayURL           *string `json:"sbp_pay_url"`
	DefaultCryptoAsset  *string `json:"default_crypto_asset"`
	ClearCryptoBot      bool    `json:"clear_cryptobot"`
	ClearCryptoBotToken bool    `json:"clear_cryptobot_token"`
	ClearXRocket        bool    `json:"clear_xrocket"`
	ClearXRocketAPIKey  bool    `json:"clear_xrocket_api_key"`
	ClearSBP            bool    `json:"clear_sbp"`
	ClearSBPPayURL      bool    `json:"clear_sbp_pay_url"`
}

func applyBotPaymentPayload(dst *store.BotPaymentConfig, p *flexBotPaymentPayload) {
	if dst == nil || p == nil {
		return
	}
	if p.ClearCryptoBot || p.ClearCryptoBotToken {
		dst.CryptoBotToken = ""
	} else if p.CryptoBotToken != nil {
		dst.CryptoBotToken = strings.TrimSpace(*p.CryptoBotToken)
	}
	if p.CryptoBotTestnet != nil {
		dst.CryptoBotTestnet = *p.CryptoBotTestnet
	}
	if p.ClearXRocket || p.ClearXRocketAPIKey {
		dst.XRocketAPIKey = ""
	} else if p.XRocketAPIKey != nil {
		dst.XRocketAPIKey = strings.TrimSpace(*p.XRocketAPIKey)
	}
	if p.ClearSBP || p.ClearSBPPayURL {
		dst.SBPPayURL = ""
	} else if p.SBPPayURL != nil {
		dst.SBPPayURL = strings.TrimSpace(*p.SBPPayURL)
	}
	if p.DefaultCryptoAsset != nil {
		asset := strings.ToUpper(strings.TrimSpace(*p.DefaultCryptoAsset))
		if asset == "" {
			asset = "USDT"
		}
		dst.DefaultCryptoAsset = asset
	}
}

type flexSettingsPayload struct {
	AISystemPrompt       *string                `json:"ai_system_prompt"`
	AIKnowledgeBase      *string                `json:"ai_knowledge_base"`
	SupportChatID        json.RawMessage        `json:"support_chat_id"`
	MandatoryChannel     *string                `json:"mandatory_channel"`
	TargetChannel        *string                `json:"target_channel"`
	AdsEnabled           *bool                  `json:"ads_enabled"`
	AnonRevealStars      *int                   `json:"anon_reveal_stars"`
	AnonRevealPriceStars *int                   `json:"anon_reveal_price_stars"`
	WelcomeEffectID      *string                `json:"welcome_effect_id"`
	MiniAppSlug          *string                `json:"miniapp_slug"`
	Payments             *flexBotPaymentPayload `json:"payments"`
}

func parseFlexInt64(raw json.RawMessage) (int64, bool) {
	if len(raw) == 0 {
		return 0, false
	}
	var asInt int64
	if err := json.Unmarshal(raw, &asInt); err == nil {
		return asInt, true
	}
	var asStr string
	if err := json.Unmarshal(raw, &asStr); err == nil {
		asStr = strings.TrimSpace(asStr)
		if asStr == "" {
			return 0, true
		}
		if v, pErr := strconv.ParseInt(asStr, 10, 64); pErr == nil {
			return v, true
		}
	}
	return 0, false
}

func (s *Server) handleCreateBot(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}

	var req struct {
		Token    string              `json:"token"`
		PresetID string              `json:"preset_id"`
		Name     string              `json:"name"`
		Settings flexSettingsPayload `json:"settings"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON запроса")
		return
	}

	token := strings.TrimSpace(req.Token)
	if token == "" || !strings.Contains(token, ":") {
		writeError(w, http.StatusBadRequest, "Укажите корректный токен от @BotFather (формат 123456:AAH...)")
		return
	}

	var tgBotID int64
	botUsername := "bot_" + store.RandomHex(3)
	botName := strings.TrimSpace(req.Name)

	if !s.cfg.DisableTelegramNetwork {
		cctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		me, err := s.clientFactory(token).GetMe(cctx)
		cancel()
		if err != nil {
			writeError(w, http.StatusBadRequest, "Telegram отклонил токен: "+err.Error())
			return
		}
		tgBotID = me.ID
		if me.Username != "" {
			botUsername = me.Username
		}
		if botName == "" && me.FirstName != "" {
			botName = me.FirstName
		}
	} else if botName == "" {
		botName = "Test Drendor Bot"
	}

	preset, found := presets.Get(req.PresetID, s.cfg.MiniAppPublicURL("demo"))
	if !found {
		preset = presets.SuperComboPreset(s.cfg.MiniAppPublicURL("demo"))
	}

	existingID := ""
	if existing, ex := s.store.FindBotByToken(token); ex {
		if !u.IsAdmin && existing.OwnerID != u.ID {
			writeError(w, http.StatusConflict, "Этот бот уже подключён другим пользователем")
			return
		}
		existingID = existing.ID
	}

	supportID := u.TGID
	if parsed, has := parseFlexInt64(req.Settings.SupportChatID); has && parsed != 0 {
		supportID = parsed
	}
	revealStars := 49
	if req.Settings.AnonRevealPriceStars != nil && *req.Settings.AnonRevealPriceStars > 0 {
		revealStars = *req.Settings.AnonRevealPriceStars
	} else if req.Settings.AnonRevealStars != nil && *req.Settings.AnonRevealStars > 0 {
		revealStars = *req.Settings.AnonRevealStars
	}

	settings := store.BotSettings{
		SupportChatID:        supportID,
		AnonRevealStars:      revealStars,
		AnonRevealPriceStars: revealStars,
	}
	if req.Settings.AISystemPrompt != nil {
		settings.AISystemPrompt = *req.Settings.AISystemPrompt
	}
	if req.Settings.AIKnowledgeBase != nil {
		settings.AIKnowledgeBase = *req.Settings.AIKnowledgeBase
	}
	if req.Settings.MandatoryChannel != nil {
		settings.MandatoryChannel = *req.Settings.MandatoryChannel
	}
	if req.Settings.TargetChannel != nil {
		settings.TargetChannel = *req.Settings.TargetChannel
	}
	if req.Settings.Payments != nil {
		applyBotPaymentPayload(&settings.Payments, req.Settings.Payments)
	}

	now := time.Now().UTC()
	botObj := &store.Bot{
		ID:          existingID,
		OwnerID:     u.ID,
		OwnerTGID:   u.TGID,
		Token:       token,
		TGBotID:     tgBotID,
		Username:    botUsername,
		Name:        botName,
		PresetID:    preset.ID,
		Status:      "running",
		IsActive:    true,
		Mode:        s.cfg.ModeName(),
		Plan:        "trial",
		TrialEndsAt: now.Add(7 * 24 * time.Hour),
		AICredits:   50,
		MiniAppURL:  s.cfg.MiniAppPublicURL("demo"),
		Settings:    settings,
		Flow:        preset.DefaultFlow,
	}

	saved, err := s.store.CreateOrUpdateBot(botObj)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Не удалось сохранить бота")
		return
	}

	_ = s.engine.StartBot(saved.ID)
	eu, an := s.store.GetBotCounts(saved.ID)
	writeJSON(w, http.StatusCreated, map[string]any{
		"ok":  true,
		"bot": saved.ToView(eu, an),
	})
}

func (s *Server) handleGetBot(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	_, bot, ok := s.requireBotAccess(w, r, id)
	if !ok {
		return
	}
	eu, an := s.store.GetBotCounts(bot.ID)
	view := bot.ToView(eu, an)
	writeJSON(w, http.StatusOK, map[string]any{
		"bot":                 view,
		"flow":                bot.Flow,
		"triggers":            view.Triggers,
		"stats":               view.Stats,
		"anon_messages_count": an,
		"end_users_count":     eu,
	})
}

func (s *Server) handleSaveBotFlow(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	_, _, ok := s.requireBotAccess(w, r, id)
	if !ok {
		return
	}

	var wrapper struct {
		Flow  *store.FlowGraph `json:"flow"`
		Nodes []store.FlowNode `json:"nodes"`
		Edges []store.FlowEdge `json:"edges"`
	}
	if err := decodeJSON(r, &wrapper); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный формат графа блоков: "+err.Error())
		return
	}

	var fg store.FlowGraph
	if wrapper.Flow != nil {
		fg = *wrapper.Flow
	} else {
		fg = store.FlowGraph{Nodes: wrapper.Nodes, Edges: wrapper.Edges}
	}
	if fg.Nodes == nil {
		fg.Nodes = []store.FlowNode{}
	}
	if fg.Edges == nil {
		fg.Edges = []store.FlowEdge{}
	}

	updated, err := s.store.UpdateBotFlow(id, fg)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	_ = s.engine.ReloadBot(id)

	eu, an := s.store.GetBotCounts(id)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":   true,
		"bot":  updated.ToView(eu, an),
		"flow": updated.Flow,
	})
}

func (s *Server) handleUpdateBotSettings(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	u, _, ok := s.requireBotAccess(w, r, id)
	if !ok {
		return
	}

	var req struct {
		Name     *string              `json:"name"`
		Settings *flexSettingsPayload `json:"settings"`
		flexSettingsPayload
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректные настройки: "+err.Error())
		return
	}

	payload := req.flexSettingsPayload
	if req.Settings != nil {
		payload = *req.Settings
	}

	updated, err := s.store.MutateBot(id, func(b *store.Bot) error {
		if req.Name != nil && strings.TrimSpace(*req.Name) != "" {
			b.Name = strings.TrimSpace(*req.Name)
		}
		if payload.AISystemPrompt != nil {
			b.Settings.AISystemPrompt = *payload.AISystemPrompt
		}
		if payload.AIKnowledgeBase != nil {
			b.Settings.AIKnowledgeBase = *payload.AIKnowledgeBase
		}
		if parsed, has := parseFlexInt64(payload.SupportChatID); has {
			if parsed == 0 {
				b.Settings.SupportChatID = b.OwnerTGID
			} else {
				b.Settings.SupportChatID = parsed
			}
			b.Settings.SupportChatIDStr = fmt.Sprintf("%d", b.Settings.SupportChatID)
		}
		if payload.MandatoryChannel != nil {
			b.Settings.MandatoryChannel = strings.TrimSpace(*payload.MandatoryChannel)
		}
		if payload.TargetChannel != nil {
			b.Settings.TargetChannel = strings.TrimSpace(*payload.TargetChannel)
		}
		if payload.AnonRevealPriceStars != nil && *payload.AnonRevealPriceStars > 0 {
			b.Settings.AnonRevealStars = *payload.AnonRevealPriceStars
			b.Settings.AnonRevealPriceStars = *payload.AnonRevealPriceStars
		} else if payload.AnonRevealStars != nil && *payload.AnonRevealStars > 0 {
			b.Settings.AnonRevealStars = *payload.AnonRevealStars
			b.Settings.AnonRevealPriceStars = *payload.AnonRevealStars
		}
		if payload.WelcomeEffectID != nil {
			b.Settings.WelcomeEffectID = *payload.WelcomeEffectID
		}
		if payload.MiniAppSlug != nil && strings.TrimSpace(*payload.MiniAppSlug) != "" {
			slug := strings.TrimSpace(*payload.MiniAppSlug)
			b.Settings.MiniAppSlug = slug
			b.MiniAppURL = s.cfg.MiniAppPublicURL(slug)
		}
		if payload.Payments != nil {
			applyBotPaymentPayload(&b.Settings.Payments, payload.Payments)
		}
		if payload.AdsEnabled != nil {
			canControlAds := b.IsPaidPlan() || u.IsAdmin || u.Plan != "free"
			if canControlAds {
				b.AdsEnabled = *payload.AdsEnabled
				b.Settings.AdsEnabled = *payload.AdsEnabled
				if !*payload.AdsEnabled && b.Plan == "free_ads" {
					b.Plan = "pro"
				}
			}
		}
		return nil
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	_ = s.engine.ReloadBot(id)
	eu, an := s.store.GetBotCounts(id)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":  true,
		"bot": updated.ToView(eu, an),
	})
}

func (s *Server) handleToggleBot(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	_, bot, ok := s.requireBotAccess(w, r, id)
	if !ok {
		return
	}

	nextActive := !bot.IsActive
	updated, err := s.store.MutateBot(id, func(b *store.Bot) error {
		b.IsActive = nextActive
		if nextActive {
			b.Status = "running"
		} else {
			b.Status = "stopped"
		}
		return nil
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	if nextActive {
		_ = s.engine.StartBot(id)
	} else {
		s.engine.StopBot(id)
	}

	eu, an := s.store.GetBotCounts(id)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":  true,
		"bot": updated.ToView(eu, an),
	})
}

func (s *Server) handleDeleteBot(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	_, _, ok := s.requireBotAccess(w, r, id)
	if !ok {
		return
	}
	s.engine.StopBot(id)
	if err := s.store.DeleteBot(id); err != nil {
		writeError(w, http.StatusNotFound, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleSimulateBot(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	bot, exists := s.store.GetBot(id)
	if !exists {
		writeError(w, http.StatusNotFound, "Бот не найден")
		return
	}
	// Allow public simulation on the showcase bot; require owner/admin for private bots
	if bot.ID != "bot_showcase" {
		if _, _, ok := s.requireBotAccess(w, r, id); !ok {
			return
		}
	}

	var req engine.SimulateRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный запрос симуляции")
		return
	}
	res, err := s.engine.Simulate(r.Context(), id, req)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleListAnonMessages(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	u, bot, ok := s.requireBotAccess(w, r, id)
	if !ok {
		return
	}
	canSeeSender := u.IsAdmin || u.TGID == s.cfg.AdminTGID || u.Plan == "max" || bot.Plan == "max"
	list := s.store.ListAnonMessagesForBot(id, canSeeSender)
	if list == nil {
		list = []store.AnonMessage{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"messages": list,
	})
}

func (s *Server) handleRevealAnonMessage(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	msgID := r.PathValue("msgId")
	u, _, ok := s.requireBotAccess(w, r, id)
	if !ok {
		return
	}
	msg, exists := s.store.GetAnonMessage(msgID)
	if !exists || msg.BotID != id {
		writeError(w, http.StatusNotFound, "Анонимное сообщение не найдено")
		return
	}

	// Check balance if user doesn't have Max/Admin free privilege
	if !u.IsAdmin && u.Plan != "max" && !msg.IsRevealed {
		price := msg.RevealPriceStars
		if price <= 0 {
			price = 49
		}
		if u.BalanceStars < price && u.BalanceRub < float64(price)*2 {
			writeError(w, http.StatusPaymentRequired, fmt.Sprintf("Недостаточно Stars на балансе (нужно %d ⭐) или подключите тариф Max для бесплатного деанона", price))
			return
		}
	}

	revealed, err := s.store.RevealAnonMessage(msgID, u.TGID, false)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"message": revealed,
	})
}

// --- Handlers: Premium Emoji Pack Parser ---

func (s *Server) handleParseEmojiPack(w http.ResponseWriter, r *http.Request) {
	var req struct {
		LinkOrName string `json:"link_or_name"`
		Refresh    bool   `json:"refresh"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный запрос")
		return
	}

	shortName := tg.ExtractPackShortName(req.LinkOrName)
	if shortName == "" || strings.EqualFold(shortName, "starter") || strings.EqualFold(shortName, "drendor_starter") {
		starter := tg.StarterEmojiPack()
		writeJSON(w, http.StatusOK, starter)
		return
	}

	var userID string
	if u, ok := s.currentUser(r); ok {
		userID = u.ID
	}

	if !req.Refresh {
		if cached, hit := s.store.GetEmojiPack(shortName); hit && len(cached.Emojis) > 0 && time.Since(cached.UpdatedAt) < 10*time.Minute {
			if userID != "" {
				_ = s.store.SaveEmojiPack(cached, userID)
			}
			writeJSON(w, http.StatusOK, cached)
			return
		}
	}

	if s.cfg.DisableTelegramNetwork {
		writeError(w, http.StatusServiceUnavailable, "Сеть Telegram отключена в тестовом режиме")
		return
	}

	cctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()

	ss, err := s.clientFactory(s.cfg.MainBotToken).GetStickerSet(cctx, shortName)
	if err != nil {
		writeError(w, http.StatusBadRequest, fmt.Sprintf("Не удалось найти эмодзи-пак «%s»: %s", shortName, err.Error()))
		return
	}

	pack := tg.ConvertStickerSetToPack(ss)
	_ = s.store.SaveEmojiPack(pack, userID)
	writeJSON(w, http.StatusOK, pack)
}

func (s *Server) handleGetMyEmojis(w http.ResponseWriter, r *http.Request) {
	var packs []*store.EmojiPack

	if u, ok := s.currentUser(r); ok {
		if len(u.SavedEmojis) > 0 {
			packs = append(packs, &store.EmojiPack{
				Name:      "saved_forwarded",
				Title:     "✨ Мои извлечённые эмодзи",
				Emojis:    u.SavedEmojis,
				UpdatedAt: u.UpdatedAt,
			})
		}
		for _, pName := range u.SavedPacks {
			if strings.EqualFold(pName, "drendor_starter") {
				continue
			}
			if p, exists := s.store.GetEmojiPack(pName); exists {
				packs = append(packs, p)
			}
		}
	}

	packs = append(packs, tg.StarterEmojiPack())
	writeJSON(w, http.StatusOK, map[string]any{
		"packs":   packs,
		"effects": tg.PopularMessageEffects(),
	})
}

func (s *Server) handleGetEmojiFile(w http.ResponseWriter, r *http.Request) {
	fileID := strings.TrimSpace(r.PathValue("file_id"))
	if svgBytes, isBuiltin := tg.BuiltinEmojiSVG(fileID); isBuiltin {
		w.Header().Set("Content-Type", "image/svg+xml")
		w.Header().Set("Cache-Control", "public, max-age=86400")
		_, _ = w.Write(svgBytes)
		return
	}

	if !reSafeFileID.MatchString(fileID) {
		writeError(w, http.StatusBadRequest, "Invalid file_id")
		return
	}

	cacheDir := filepath.Join(s.store.DataDir(), "emoji_cache")
	binPath := filepath.Join(cacheDir, fileID+".bin")
	ctPath := filepath.Join(cacheDir, fileID+".ct")

	if data, err := os.ReadFile(binPath); err == nil && len(data) > 0 {
		ct := "image/webp"
		if rawCT, cErr := os.ReadFile(ctPath); cErr == nil && strings.TrimSpace(string(rawCT)) != "" {
			ct = strings.TrimSpace(string(rawCT))
		}
		w.Header().Set("Content-Type", ct)
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		_, _ = w.Write(data)
		return
	}

	if s.cfg.DisableTelegramNetwork {
		http.NotFound(w, r)
		return
	}

	// Limit concurrent uncached Telegram file downloads so 400-icon packs never flood Telegram API
	select {
	case s.emojiSem <- struct{}{}:
		defer func() { <-s.emojiSem }()
	case <-r.Context().Done():
		return
	}

	// Re-check disk cache after acquiring semaphore in case a duplicate request just saved it
	if data, err := os.ReadFile(binPath); err == nil && len(data) > 0 {
		ct := "image/webp"
		if rawCT, cErr := os.ReadFile(ctPath); cErr == nil && strings.TrimSpace(string(rawCT)) != "" {
			ct = strings.TrimSpace(string(rawCT))
		}
		w.Header().Set("Content-Type", ct)
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		_, _ = w.Write(data)
		return
	}

	cctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()

	client := s.clientFactory(s.cfg.MainBotToken)
	tgFile, err := client.GetFile(cctx, fileID)
	if err != nil || tgFile.FilePath == "" {
		http.NotFound(w, r)
		return
	}
	data, ct, err := client.DownloadFile(cctx, tgFile.FilePath)
	if err != nil {
		http.NotFound(w, r)
		return
	}

	_ = os.MkdirAll(cacheDir, 0o755)
	_ = os.WriteFile(binPath, data, 0o644)
	_ = os.WriteFile(ctPath, []byte(ct), 0o644)

	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	_, _ = w.Write(data)
}

// --- Handlers: Mini Apps & Subdomains ---

func (s *Server) handleListMiniApps(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	list := s.store.ListMiniAppsForUser(u.ID, u.IsAdmin || u.TGID == s.cfg.AdminTGID)
	if list == nil {
		list = []store.MiniApp{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"miniapps": list})
}

func (s *Server) handleCheckSubdomain(w http.ResponseWriter, r *http.Request) {
	rawSlug := r.URL.Query().Get("slug")
	clean, reason := miniapp.ValidateSubdomainSlug(rawSlug)
	isCustom := !strings.HasPrefix(clean, "app-")
	fullDomain := clean + "." + s.cfg.BaseDomain
	localURL := "/m/" + clean + "/"

	if reason != "" {
		writeJSON(w, http.StatusOK, map[string]any{
			"available":   false,
			"reason":      reason,
			"is_custom":   isCustom,
			"full_domain": fullDomain,
			"local_url":   localURL,
		})
		return
	}

	if s.store.IsSubdomainTaken(clean) {
		writeJSON(w, http.StatusOK, map[string]any{
			"available":   false,
			"reason":      "Этот поддомен уже занят другим Mini App",
			"is_custom":   isCustom,
			"full_domain": fullDomain,
			"local_url":   localURL,
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"available":   true,
		"is_custom":   isCustom,
		"full_domain": fullDomain,
		"local_url":   localURL,
	})
}

func (s *Server) handleCreateMiniApp(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}

	var req struct {
		BotID           string         `json:"bot_id"`
		Title           string         `json:"title"`
		TemplateID      string         `json:"template_id"`
		CustomSubdomain string         `json:"custom_subdomain"`
		Config          map[string]any `json:"config"`
		HTMLContent     string         `json:"html_content"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON запроса")
		return
	}

	// Verify paid hosting privilege (MiniApp Pro / Max / Admin, or auto-unlock from balance)
	hasAccess := u.IsAdmin || u.TGID == s.cfg.AdminTGID || u.Plan == "miniapp_pro" || u.Plan == "max"
	if !hasAccess {
		if u.BalanceRub >= 490 || u.BalanceStars >= 250 {
			method := "balance"
			if u.BalanceRub < 490 {
				method = "stars"
			}
			if upgradedUser, _, uErr := s.store.FulfillPlanUpgrade(u.ID, req.BotID, "miniapp_pro", 1, true, 490, 250, method); uErr == nil {
				u = upgradedUser
				hasAccess = true
			}
		}
	}
	if !hasAccess {
		writeError(w, http.StatusPaymentRequired, "Хостинг Mini Apps на *.drendor.com доступен на тарифах MiniApp Pro (490 ₽ / 250 ⭐) и Max")
		return
	}

	var slug string
	isCustom := false
	if strings.TrimSpace(req.CustomSubdomain) != "" {
		clean, reason := miniapp.ValidateSubdomainSlug(req.CustomSubdomain)
		if reason != "" {
			writeError(w, http.StatusBadRequest, reason)
			return
		}
		if s.store.IsSubdomainTaken(clean) {
			writeError(w, http.StatusConflict, "Поддомен "+clean+"."+s.cfg.BaseDomain+" уже занят")
			return
		}
		slug = clean
		isCustom = true
		// Paid Custom Subdomain check: included in Max/Admin, or +190 RUB / +100 Stars add-on on MiniApp Pro
		if !u.IsAdmin && u.TGID != s.cfg.AdminTGID && u.Plan != "max" {
			if u.BalanceRub >= 190 || u.BalanceStars >= 100 {
				method := "balance"
				if u.BalanceRub < 190 {
					method = "stars"
				}
				_, _, _ = s.store.FulfillPlanUpgrade(u.ID, req.BotID, u.Plan, 1, true, 190, 100, method)
			} else {
				writeError(w, http.StatusPaymentRequired, "Кастомный поддомен "+clean+"."+s.cfg.BaseDomain+" доступен на тарифе Max (790 ₽) или за доплату 190 ₽ / 100 ⭐ (авто-поддомен app-xxxx."+s.cfg.BaseDomain+" бесплатен в MiniApp Pro)")
				return
			}
		}
	} else {
		for i := 0; i < 10; i++ {
			cand := "app-" + store.RandomHex(3)
			if !s.store.IsSubdomainTaken(cand) {
				slug = cand
				break
			}
		}
	}

	title := strings.TrimSpace(req.Title)
	if title == "" {
		title = "Drendor Mini App"
	}
	tpl := strings.TrimSpace(req.TemplateID)
	if tpl == "" {
		tpl = "shop"
	}

	cfRecordID, dnsStatus, cfErr := s.cfProv.EnsureSubdomain(r.Context(), slug)
	if cfErr != nil {
		log.Printf("[miniapp] cloudflare provision warn for %s: %v", slug, cfErr)
	}

	publicURL := s.cfg.MiniAppSubdomainURL(slug)
	previewURL := "/m/" + slug + "/"

	mappObj := &store.MiniApp{
		OwnerID:           u.ID,
		OwnerTGID:         u.TGID,
		BotID:             req.BotID,
		Slug:              slug,
		IsCustomSubdomain: isCustom,
		Title:             title,
		TemplateID:        tpl,
		Config:            req.Config,
		HTMLContent:       req.HTMLContent,
		FullDomain:        slug + "." + s.cfg.BaseDomain,
		PublicURL:         publicURL,
		PreviewURL:        previewURL,
		DNSStatus:         dnsStatus,
		CFRecordID:        cfRecordID,
	}

	saved, err := s.store.SaveMiniApp(mappObj)
	if err != nil {
		if errors.Is(err, store.ErrConflict) {
			writeError(w, http.StatusConflict, "Поддомен уже занят")
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	if err := s.miniappSvc.RenderToDisk(saved); err != nil {
		writeError(w, http.StatusInternalServerError, "Ошибка записи файлов Mini App: "+err.Error())
		return
	}
	go s.pushMiniAppIndexToEdge(saved.Slug)

	writeJSON(w, http.StatusCreated, map[string]any{
		"ok":          true,
		"miniapp":     saved,
		"public_url":  saved.PublicURL,
		"preview_url": saved.PreviewURL,
	})
}

func (s *Server) handleUpdateMiniApp(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	id := r.PathValue("id")
	app, exists := s.store.GetMiniApp(id)
	if !exists {
		writeError(w, http.StatusNotFound, "Mini App не найдено")
		return
	}
	if !u.IsAdmin && u.TGID != s.cfg.AdminTGID && app.OwnerID != u.ID && app.OwnerTGID != u.TGID {
		writeError(w, http.StatusForbidden, "Нет прав на редактирование этого Mini App")
		return
	}

	var req struct {
		BotID       *string        `json:"bot_id"`
		Title       *string        `json:"title"`
		TemplateID  *string        `json:"template_id"`
		Config      map[string]any `json:"config"`
		HTMLContent *string        `json:"html_content"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON обновления Mini App")
		return
	}

	if req.BotID != nil {
		app.BotID = strings.TrimSpace(*req.BotID)
	}
	if req.Title != nil && strings.TrimSpace(*req.Title) != "" {
		app.Title = strings.TrimSpace(*req.Title)
	}
	if req.TemplateID != nil && strings.TrimSpace(*req.TemplateID) != "" {
		app.TemplateID = strings.TrimSpace(*req.TemplateID)
	}
	if req.Config != nil {
		app.Config = req.Config
	}
	if req.HTMLContent != nil {
		app.HTMLContent = *req.HTMLContent
	}

	saved, err := s.store.SaveMiniApp(app)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if err := s.miniappSvc.RenderToDisk(saved); err != nil {
		writeError(w, http.StatusInternalServerError, "Ошибка записи файлов Mini App: "+err.Error())
		return
	}
	go s.pushMiniAppIndexToEdge(saved.Slug)

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"miniapp":     saved,
		"public_url":  saved.PublicURL,
		"preview_url": saved.PreviewURL,
	})
}

func (s *Server) handleUploadMiniApp(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	id := r.PathValue("id")
	app, exists := s.store.GetMiniApp(id)
	if !exists {
		writeError(w, http.StatusNotFound, "Mini App не найдено")
		return
	}
	if !u.IsAdmin && u.TGID != s.cfg.AdminTGID && app.OwnerID != u.ID {
		writeError(w, http.StatusForbidden, "Нет прав на редактирование этого Mini App")
		return
	}

	if err := r.ParseMultipartForm(26 << 20); err != nil {
		writeError(w, http.StatusBadRequest, "Ожидается multipart/form-data с полем file (.zip или .html)")
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "Файл не передан (поле file)")
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, 26<<20))
	if err != nil {
		writeError(w, http.StatusBadRequest, "Не удалось прочитать загруженный файл")
		return
	}

	filesExtracted, err := s.miniappSvc.ExtractUpload(app.Slug, header.Filename, data)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	app.TemplateID = "custom_html"
	saved, _ := s.store.SaveMiniApp(app)
	go s.pushMiniAppIndexToEdge(app.Slug)

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":              true,
		"files_extracted": filesExtracted,
		"miniapp":         saved,
		"public_url":      app.PublicURL,
		"preview_url":     app.PreviewURL,
	})
}

// --- Payment Client & Platform Config Helpers ---

func (s *Server) newCryptoBotClient(token string, testnet bool) *payments.CryptoBotClient {
	if s.CryptoBotClientFactory != nil {
		return s.CryptoBotClientFactory(token, testnet)
	}
	return payments.NewCryptoBotClient(token, testnet)
}

func (s *Server) newXRocketClient(apiKey string) *payments.XRocketClient {
	if s.XRocketClientFactory != nil {
		return s.XRocketClientFactory(apiKey)
	}
	return payments.NewXRocketClient(apiKey)
}

func (s *Server) effectivePlatformPayments() store.PlatformPaymentConfig {
	plat := s.store.GetPlatformPaymentConfig()
	if plat.UpdatedAt.IsZero() && s.cfg != nil {
		if plat.CryptoBotToken == "" && strings.TrimSpace(s.cfg.CryptoBotAPIToken) != "" {
			plat.CryptoBotToken = strings.TrimSpace(s.cfg.CryptoBotAPIToken)
			plat.CryptoBotTestnet = s.cfg.CryptoBotTestnet
		}
		if plat.XRocketAPIKey == "" && strings.TrimSpace(s.cfg.XRocketAPIKey) != "" {
			plat.XRocketAPIKey = strings.TrimSpace(s.cfg.XRocketAPIKey)
		}
		if plat.SBPPayURL == "" && strings.TrimSpace(s.cfg.SBPPayURL) != "" {
			plat.SBPPayURL = strings.TrimSpace(s.cfg.SBPPayURL)
		}
	}
	if strings.TrimSpace(plat.DefaultCryptoAsset) == "" {
		plat.DefaultCryptoAsset = "USDT"
	}
	return plat
}

func buildPlatformSBPURL(baseURL, orderID, plan string, rub float64) string {
	clean := strings.TrimSpace(baseURL)
	if clean == "" {
		return ""
	}
	parsed, err := url.Parse(clean)
	if err != nil {
		return clean
	}
	q := parsed.Query()
	if orderID != "" {
		q.Set("order_id", orderID)
	}
	if plan != "" {
		q.Set("plan", plan)
	}
	if rub > 0 {
		q.Set("amount", strconv.FormatFloat(rub, 'f', 0, 64))
	}
	parsed.RawQuery = q.Encode()
	return parsed.String()
}

func (s *Server) handleTestPaymentProvider(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}

	var req struct {
		Provider string `json:"provider"` // "cryptobot" | "xrocket"
		Token    string `json:"token"`
		APIKey   string `json:"api_key"`
		Testnet  *bool  `json:"testnet"`
		BotID    string `json:"bot_id"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON запроса проверки платёжного шлюза")
		return
	}

	provider := strings.ToLower(strings.TrimSpace(req.Provider))
	if provider != "cryptobot" && provider != "xrocket" {
		writeError(w, http.StatusBadRequest, "Неизвестный провайдер (поддерживаются: cryptobot, xrocket)")
		return
	}

	tok := strings.TrimSpace(req.Token)
	if tok == "" {
		tok = strings.TrimSpace(req.APIKey)
	}
	testnet := false
	if req.Testnet != nil {
		testnet = *req.Testnet
	}

	// Optional fallback to saved bot token or platform token (admin) when testing without re-typing key
	if tok == "" && strings.TrimSpace(req.BotID) != "" {
		if b, exists := s.store.GetBot(strings.TrimSpace(req.BotID)); exists {
			if u.IsAdmin || u.TGID == s.cfg.AdminTGID || b.OwnerID == u.ID || b.OwnerTGID == u.TGID {
				if provider == "cryptobot" {
					tok = strings.TrimSpace(b.Settings.Payments.CryptoBotToken)
					if req.Testnet == nil {
						testnet = b.Settings.Payments.CryptoBotTestnet
					}
				} else {
					tok = strings.TrimSpace(b.Settings.Payments.XRocketAPIKey)
				}
			}
		}
	}
	if tok == "" && (u.IsAdmin || u.TGID == s.cfg.AdminTGID) {
		plat := s.effectivePlatformPayments()
		if provider == "cryptobot" {
			tok = strings.TrimSpace(plat.CryptoBotToken)
			if req.Testnet == nil {
				testnet = plat.CryptoBotTestnet
			}
		} else {
			tok = strings.TrimSpace(plat.XRocketAPIKey)
		}
	}

	if tok == "" {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":         false,
			"provider":   provider,
			"latency_ms": 0,
			"error":      "Укажите API-токен для проверки подключения",
		})
		return
	}

	cctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	started := time.Now()

	if provider == "cryptobot" {
		info, err := s.newCryptoBotClient(tok, testnet).GetMe(cctx)
		latency := int(time.Since(started).Milliseconds())
		if latency < 1 {
			latency = 1
		}
		if err != nil {
			writeJSON(w, http.StatusOK, map[string]any{
				"ok":         false,
				"provider":   "cryptobot",
				"latency_ms": latency,
				"error":      err.Error(),
			})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":           true,
			"provider":     "cryptobot",
			"app_id":       info.AppID,
			"app_name":     info.Name,
			"bot_username": info.PaymentProcessingBotUsername,
			"testnet":      testnet,
			"latency_ms":   latency,
		})
		return
	}

	// provider == "xrocket"
	info, err := s.newXRocketClient(tok).GetAppInfo(cctx)
	latency := int(time.Since(started).Milliseconds())
	if latency < 1 {
		latency = 1
	}
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":         false,
			"provider":   "xrocket",
			"latency_ms": latency,
			"error":      err.Error(),
		})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"provider":   "xrocket",
		"app_name":   info.Name,
		"balances":   info.Balances,
		"latency_ms": latency,
	})
}

// --- Handlers: Billing, Subscriptions & Monetization ---

func (s *Server) handleBillingUpgrade(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}

	var req struct {
		Plan        string `json:"plan"`
		Months      int    `json:"months"`
		BotID       string `json:"bot_id"`
		Method      string `json:"method"` // "stars" | "cryptobot" | "xrocket" | "sbp" | "balance"
		CryptoAsset string `json:"crypto_asset"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный запрос оплаты")
		return
	}

	if req.Months <= 0 {
		req.Months = 1
	}
	if req.Plan == "" {
		req.Plan = "pro"
	}
	method := strings.ToLower(strings.TrimSpace(req.Method))
	if method == "" {
		method = "stars"
	}

	stars, rub, label := mainbot.PlanPricing(req.Plan, req.Months)
	plat := s.effectivePlatformPayments()

	// Real CryptoBot / xRocket invoice flow
	if method == "cryptobot" || method == "xrocket" {
		asset := strings.ToUpper(strings.TrimSpace(req.CryptoAsset))
		if asset == "" {
			asset = plat.DefaultCryptoAsset
		}
		if asset == "" {
			asset = "USDT"
		}
		amountFloat := rub / 92.0
		if amountFloat < 0.50 {
			amountFloat = 0.50
		}
		amountFloat = math.Round(amountFloat*100) / 100
		amountStr := fmt.Sprintf("%.2f", amountFloat)

		ord, err := s.store.CreateOrder(&store.PaymentOrder{
			UserID:       u.ID,
			UserTGID:     u.TGID,
			BotID:        req.BotID,
			Kind:         "plan_upgrade",
			Plan:         req.Plan,
			Months:       req.Months,
			Method:       method,
			AmountRub:    rub,
			AmountStars:  stars,
			CryptoAsset:  asset,
			CryptoAmount: amountStr,
			Status:       "pending",
		})
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Не удалось создать заказ оплаты")
			return
		}

		fallbackURL := fmt.Sprintf("https://t.me/%s?start=order_%s", s.cfg.MainBotUsername, ord.ID)

		if method == "cryptobot" {
			if strings.TrimSpace(plat.CryptoBotToken) == "" {
				writeJSON(w, http.StatusOK, map[string]any{
					"ok":               true,
					"upgraded":         false,
					"requires_payment": true,
					"setup_required":   true,
					"order_id":         ord.ID,
					"payment_url":      fallbackURL,
					"invoice_url":      fallbackURL,
					"provider":         "cryptobot",
					"amount_crypto":    amountStr,
					"amount_usdt":      amountStr,
					"crypto_asset":     asset,
					"rub":              rub,
					"stars":            stars,
					"configured":       false,
					"note":             "Токен CryptoBot ещё не настроен в Админ-центре (Платёжные шлюзы). Добавьте токен от @CryptoBot для автоматического приёма оплаты.",
				})
				return
			}

			cctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
			inv, invErr := s.newCryptoBotClient(plat.CryptoBotToken, plat.CryptoBotTestnet).CreateInvoice(
				cctx,
				asset,
				amountStr,
				"Drendor — тариф "+label,
				"order:"+ord.ID,
			)
			cancel()
			if invErr != nil {
				writeError(w, http.StatusBadGateway, "Ошибка создания счёта CryptoBot: "+invErr.Error())
				return
			}
			_, _ = s.store.UpdateOrderInvoice(ord.ID, inv.InvoiceID, inv.PayURL)

			writeJSON(w, http.StatusOK, map[string]any{
				"ok":                  true,
				"upgraded":            false,
				"requires_payment":    true,
				"order_id":            ord.ID,
				"payment_url":         inv.PayURL,
				"invoice_url":         inv.PayURL,
				"external_invoice_id": inv.InvoiceID,
				"provider":            "cryptobot",
				"amount_crypto":       amountStr,
				"amount_usdt":         amountStr,
				"crypto_asset":        asset,
				"rub":                 rub,
				"stars":               stars,
				"configured":          true,
				"message":             fmt.Sprintf("Счёт CryptoBot на %s %s создан! Оплатите и нажмите «Проверить оплату».", amountStr, asset),
			})
			return
		}

		// method == "xrocket"
		if strings.TrimSpace(plat.XRocketAPIKey) == "" {
			writeJSON(w, http.StatusOK, map[string]any{
				"ok":               true,
				"upgraded":         false,
				"requires_payment": true,
				"setup_required":   true,
				"order_id":         ord.ID,
				"payment_url":      fallbackURL,
				"invoice_url":      fallbackURL,
				"provider":         "xrocket",
				"amount_crypto":    amountStr,
				"amount_usdt":      amountStr,
				"crypto_asset":     asset,
				"rub":              rub,
				"stars":            stars,
				"configured":       false,
				"note":             "API-ключ xRocket ещё не настроен в Админ-центре (Платёжные шлюзы). Добавьте ключ от @xrocket для автоматического приёма оплаты.",
			})
			return
		}

		cctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
		inv, invErr := s.newXRocketClient(plat.XRocketAPIKey).CreateInvoice(
			cctx,
			asset,
			amountFloat,
			"Drendor — тариф "+label,
			"order:"+ord.ID,
		)
		cancel()
		if invErr != nil {
			writeError(w, http.StatusBadGateway, "Ошибка создания счёта xRocket: "+invErr.Error())
			return
		}
		_, _ = s.store.UpdateOrderInvoice(ord.ID, inv.InvoiceID, inv.PayURL)

		writeJSON(w, http.StatusOK, map[string]any{
			"ok":                  true,
			"upgraded":            false,
			"requires_payment":    true,
			"order_id":            ord.ID,
			"payment_url":         inv.PayURL,
			"invoice_url":         inv.PayURL,
			"external_invoice_id": inv.InvoiceID,
			"provider":            "xrocket",
			"amount_crypto":       amountStr,
			"amount_usdt":         amountStr,
			"crypto_asset":        asset,
			"rub":                 rub,
			"stars":               stars,
			"configured":          true,
			"message":             fmt.Sprintf("Счёт xRocket на %s %s создан! Оплатите и нажмите «Проверить оплату».", amountStr, asset),
		})
		return
	}

	// SBP / Platega checkout order
	if method == "sbp" {
		ord, err := s.store.CreateOrder(&store.PaymentOrder{
			UserID:      u.ID,
			UserTGID:    u.TGID,
			BotID:       req.BotID,
			Kind:        "plan_upgrade",
			Plan:        req.Plan,
			Months:      req.Months,
			Method:      "sbp",
			AmountRub:   rub,
			AmountStars: stars,
			Status:      "pending",
		})
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Не удалось создать заказ СБП")
			return
		}

		if strings.TrimSpace(plat.SBPPayURL) != "" {
			payURL := buildPlatformSBPURL(plat.SBPPayURL, ord.ID, req.Plan, rub)
			_, _ = s.store.UpdateOrderInvoice(ord.ID, "", payURL)
			writeJSON(w, http.StatusOK, map[string]any{
				"ok":               true,
				"upgraded":         false,
				"requires_payment": true,
				"order_id":         ord.ID,
				"payment_url":      payURL,
				"invoice_url":      payURL,
				"provider":         "sbp",
				"rub":              rub,
				"stars":            stars,
				"configured":       true,
				"message":          fmt.Sprintf("Заказ СБП на %.0f ₽ создан! Перейдите к оплате по ссылке.", rub),
			})
			return
		}

		fallbackURL := fmt.Sprintf("https://t.me/%s?start=order_%s", s.cfg.MainBotUsername, ord.ID)
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":               true,
			"upgraded":         false,
			"requires_payment": true,
			"setup_required":   true,
			"order_id":         ord.ID,
			"payment_url":      fallbackURL,
			"invoice_url":      fallbackURL,
			"provider":         "sbp",
			"rub":              rub,
			"stars":            stars,
			"configured":       false,
			"note":             "Ссылка СБП / Platega ещё не настроена в Админ-центре (Платёжные шлюзы).",
		})
		return
	}

	// Real Telegram Stars invoice link via Main Bot
	if method == "stars" && !s.cfg.DisableTelegramNetwork && s.cfg.MainBotToken != "" {
		ord, _ := s.store.CreateOrder(&store.PaymentOrder{
			UserID:      u.ID,
			UserTGID:    u.TGID,
			BotID:       req.BotID,
			Kind:        "plan_upgrade",
			Plan:        req.Plan,
			Months:      req.Months,
			Method:      "stars",
			AmountRub:   rub,
			AmountStars: stars,
		})

		cctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		link, err := s.clientFactory(s.cfg.MainBotToken).CreateInvoiceLink(cctx, tg.CreateInvoiceLinkParams{
			Title:       "Тариф " + label,
			Description: "Отключение рекламы + хостинг и монетизация ботов на Drendor",
			Payload:     "order:" + ord.ID,
			Currency:    "XTR",
			Prices:      []tg.LabeledPrice{{Label: label, Amount: stars}},
		})
		cancel()

		if err == nil && link != "" {
			_, _ = s.store.UpdateOrderInvoice(ord.ID, "", link)
			writeJSON(w, http.StatusOK, map[string]any{
				"ok":               true,
				"upgraded":         false,
				"requires_payment": true,
				"provider":         "stars",
				"invoice_url":      link,
				"payment_url":      link,
				"order_id":         ord.ID,
				"stars":            stars,
				"rub":              rub,
				"configured":       true,
				"message":          fmt.Sprintf("Счёт на %d ⭐ создан! Оплатите в Telegram для мгновенной активации.", stars),
			})
			return
		}
	}

	// Direct upgrade from balance (or fallback for Stars when Telegram network is disabled)
	deduct := method == "balance" || method == "stars"
	updatedUser, _, err := s.store.FulfillPlanUpgrade(u.ID, req.BotID, req.Plan, req.Months, deduct, rub, stars, method)
	if err != nil {
		writeError(w, http.StatusPaymentRequired, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":       true,
		"upgraded": true,
		"user":     updatedUser,
		"message":  fmt.Sprintf("Тариф %s успешно подключён! Реклама и водяной знак отключены.", label),
	})
}

func (s *Server) handleBillingOrderCheck(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}

	orderID := strings.TrimSpace(r.PathValue("orderId"))
	ord, exists := s.store.GetOrder(orderID)
	if !exists {
		writeError(w, http.StatusNotFound, "Заказ не найден")
		return
	}
	if !u.IsAdmin && u.TGID != s.cfg.AdminTGID && ord.UserID != u.ID && ord.UserTGID != u.TGID {
		writeError(w, http.StatusForbidden, "Нет доступа к этому заказу")
		return
	}

	if ord.Status == "paid" {
		freshUser, _ := s.store.GetUserByID(ord.UserID)
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":     true,
			"status": "paid",
			"paid":   true,
			"order":  ord,
			"user":   freshUser,
		})
		return
	}

	if (ord.Method == "cryptobot" || ord.Method == "xrocket") && strings.TrimSpace(ord.ExternalInvoiceID) != "" {
		plat := s.effectivePlatformPayments()
		cctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
		defer cancel()

		var (
			rawStatus string
			paid      bool
			chkErr    error
		)
		if ord.Method == "cryptobot" {
			if strings.TrimSpace(plat.CryptoBotToken) == "" {
				writeJSON(w, http.StatusOK, map[string]any{
					"ok":     true,
					"status": "pending",
					"paid":   false,
					"order":  ord,
					"note":   "Токен CryptoBot не настроен на платформе",
				})
				return
			}
			rawStatus, paid, chkErr = s.newCryptoBotClient(plat.CryptoBotToken, plat.CryptoBotTestnet).CheckInvoicePaid(cctx, ord.ExternalInvoiceID)
		} else {
			if strings.TrimSpace(plat.XRocketAPIKey) == "" {
				writeJSON(w, http.StatusOK, map[string]any{
					"ok":     true,
					"status": "pending",
					"paid":   false,
					"order":  ord,
					"note":   "API-ключ xRocket не настроен на платформе",
				})
				return
			}
			rawStatus, paid, chkErr = s.newXRocketClient(plat.XRocketAPIKey).CheckInvoicePaid(cctx, ord.ExternalInvoiceID)
		}

		if chkErr != nil {
			writeJSON(w, http.StatusOK, map[string]any{
				"ok":     false,
				"status": "pending",
				"paid":   false,
				"order":  ord,
				"error":  chkErr.Error(),
			})
			return
		}

		if paid {
			fulfilledOrd, updatedUser, updatedBot, fErr := s.store.FulfillOrder(ord.ID)
			if fErr != nil {
				writeError(w, http.StatusInternalServerError, fErr.Error())
				return
			}
			resp := map[string]any{
				"ok":     true,
				"status": "paid",
				"paid":   true,
				"order":  fulfilledOrd,
				"user":   updatedUser,
			}
			if updatedBot != nil {
				resp["bot"] = updatedBot
			}
			writeJSON(w, http.StatusOK, resp)
			return
		}

		normStatus := "pending"
		if strings.EqualFold(rawStatus, "expired") {
			normStatus = "expired"
			if expOrd, mErr := s.store.MarkOrderExpired(ord.ID); mErr == nil {
				ord = expOrd
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":     true,
			"status": normStatus,
			"paid":   false,
			"order":  ord,
		})
		return
	}

	curStatus := ord.Status
	if curStatus == "" {
		curStatus = "pending"
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":     true,
		"status": curStatus,
		"paid":   curStatus == "paid",
		"order":  ord,
	})
}

func (s *Server) handleBillingTopupAI(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	var req struct {
		BotID  string `json:"bot_id"`
		Method string `json:"method"`
	}
	_ = decodeJSON(r, &req)

	if req.Method == "stars" && !s.cfg.DisableTelegramNetwork && s.cfg.MainBotToken != "" {
		ord, _ := s.store.CreateOrder(&store.PaymentOrder{
			UserID:      u.ID,
			UserTGID:    u.TGID,
			BotID:       req.BotID,
			Kind:        "topup_ai",
			Method:      "stars",
			AmountRub:   199,
			AmountStars: 100,
		})
		cctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		link, err := s.clientFactory(s.cfg.MainBotToken).CreateInvoiceLink(cctx, tg.CreateInvoiceLinkParams{
			Title:       "Пакет +1000 ответов ИИ",
			Description: "Дополнительные ответы умного ИИ-агента Drendor",
			Payload:     "order:" + ord.ID,
			Currency:    "XTR",
			Prices:      []tg.LabeledPrice{{Label: "+1000 ИИ-ответов", Amount: 100}},
		})
		cancel()
		if err == nil && link != "" {
			writeJSON(w, http.StatusOK, map[string]any{
				"ok":          true,
				"invoice_url": link,
				"ai_credits":  u.AICredits,
			})
			return
		}
	}

	updatedUser, err := s.store.AddUserAICredits(u.ID, req.BotID, 1000, true, 199, 100)
	if err != nil {
		writeError(w, http.StatusPaymentRequired, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"ai_credits": updatedUser.AICredits,
		"user":       updatedUser,
	})
}

func (s *Server) handleBillingDemoTopup(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	updatedUser, err := s.store.DemoTopupBalance(u.ID, 200, 500)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":            true,
		"user":          updatedUser,
		"balance_stars": updatedUser.BalanceStars,
		"balance_rub":   updatedUser.BalanceRub,
		"message":       "Тестовый баланс успешно пополнен (+200 ⭐ и +500 ₽)",
	})
}

// --- Handlers: v2 Paid AI Bot Architect ---

func (s *Server) handleAIGenerateFlow(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}

	var req struct {
		Prompt        string `json:"prompt"`
		BotID         string `json:"bot_id"`
		ApplyToBot    bool   `json:"apply_to_bot"`
		PaymentMethod string `json:"payment_method"` // "preview_quote" | "balance_stars" | "balance_rub" | "stars_invoice"
		PremiumEmojis *bool  `json:"premium_emojis"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON запроса")
		return
	}

	method := strings.TrimSpace(req.PaymentMethod)
	if method == "" {
		method = "balance_stars"
	}

	isAdmin := u.IsAdmin || u.TGID == s.cfg.AdminTGID
	hasPaidPlan := isAdmin || u.Plan == "pro" || u.Plan == "miniapp_pro" || u.Plan == "max"

	if method == "preview_quote" {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":                         true,
			"admin_free":                 isAdmin,
			"has_paid_plan":              hasPaidPlan,
			"premium_emojis_recommended": true,
			"price_stars":                aigen.PriceStars,
			"price_rub":                  aigen.PriceRub,
			"user_balance_stars":         u.BalanceStars,
			"user_balance_rub":           u.BalanceRub,
		})
		return
	}

	buildStarsInvoice := func() (string, string) {
		ord, _ := s.store.CreateOrder(&store.PaymentOrder{
			UserID:      u.ID,
			UserTGID:    u.TGID,
			BotID:       req.BotID,
			Kind:        "ai_architect",
			Method:      "stars",
			AmountRub:   aigen.PriceRub,
			AmountStars: aigen.PriceStars,
		})
		invLink := fmt.Sprintf("https://t.me/%s?start=ai_architect", s.cfg.MainBotUsername)
		if !s.cfg.DisableTelegramNetwork && s.cfg.MainBotToken != "" {
			cctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
			if created, err := s.clientFactory(s.cfg.MainBotToken).CreateInvoiceLink(cctx, tg.CreateInvoiceLinkParams{
				Title:       "ИИ-Архитектор Бота (Drendor v2)",
				Description: "Генерация полного графа сценария (8–11 блоков), цветных связей и триггеров по вашему ТЗ",
				Payload:     "order:" + ord.ID,
				Currency:    "XTR",
				Prices:      []tg.LabeledPrice{{Label: "ИИ-Генерация сценария", Amount: aigen.PriceStars}},
			}); err == nil && created != "" {
				invLink = created
			}
			cancel()
		}
		return invLink, ord.ID
	}

	if method == "stars_invoice" {
		invURL, ordID := buildStarsInvoice()
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":                 true,
			"requires_payment":   true,
			"invoice_url":        invURL,
			"order_id":           ordID,
			"price_stars":        aigen.PriceStars,
			"price_rub":          aigen.PriceRub,
			"user_balance_stars": u.BalanceStars,
			"user_balance_rub":   u.BalanceRub,
		})
		return
	}

	if strings.TrimSpace(req.Prompt) == "" {
		writeError(w, http.StatusBadRequest, "Опишите задачу и функции будущего бота в поле prompt")
		return
	}

	// If apply_to_bot is requested, verify ownership BEFORE charging user's wallet!
	var targetBot *store.Bot
	if strings.TrimSpace(req.BotID) != "" {
		b, exists := s.store.GetBot(req.BotID)
		if !exists {
			if req.ApplyToBot {
				writeError(w, http.StatusNotFound, "Указанный бот не найден")
				return
			}
		} else {
			if req.ApplyToBot && !u.IsAdmin && u.TGID != s.cfg.AdminTGID && b.OwnerID != u.ID && b.OwnerTGID != u.TGID {
				writeError(w, http.StatusForbidden, "Нет прав на изменение этого бота")
				return
			}
			targetBot = b
		}
	}

	var (
		updatedUser  *store.User
		chargedStars int
		chargedRub   float64
		err          error
	)
	if method == "admin_free" {
		if !isAdmin {
			writeError(w, http.StatusForbidden, "Бесплатная тестовая генерация доступна только администратору")
			return
		}
		updatedUser = u
		chargedStars = 0
		chargedRub = 0
	} else {
		updatedUser, chargedStars, chargedRub, err = s.store.ChargeAIArchitect(u.ID, method, aigen.PriceStars, aigen.PriceRub)
	}
	if err != nil {
		if errors.Is(err, store.ErrInsufficientBalance) {
			invURL, _ := buildStarsInvoice()
			writeJSON(w, http.StatusPaymentRequired, map[string]any{
				"ok":                 false,
				"error":              fmt.Sprintf("Недостаточно средств для запуска ИИ-Архитектора (стоимость: %d ⭐ или %.0f ₽)", aigen.PriceStars, aigen.PriceRub),
				"requires_payment":   true,
				"invoice_url":        invURL,
				"price_stars":        aigen.PriceStars,
				"price_rub":          aigen.PriceRub,
				"user_balance_stars": u.BalanceStars,
				"user_balance_rub":   u.BalanceRub,
			})
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	miniAppURL := s.cfg.MiniAppPublicURL("demo")
	if targetBot != nil && targetBot.MiniAppURL != "" {
		miniAppURL = targetBot.MiniAppURL
	}

	creds := engine.ResolveUserAICredentials(nil, &u.AIConfig, s.cfg)
	generated := aigen.BuildFromChatWithOptions(
		r.Context(),
		creds,
		[]aigen.ChatMessage{{Role: "user", Content: req.Prompt}},
		store.FlowGraph{},
		"friendly",
		miniAppURL,
		aigen.BuildOptions{
			HasPaidPlan:   hasPaidPlan,
			PremiumEmojis: req.PremiumEmojis,
			SavedEmojis:   u.SavedEmojis,
		},
	)

	if req.ApplyToBot && targetBot != nil {
		_, _ = s.store.UpdateBotFlowAndTriggers(targetBot.ID, generated.Flow, generated.Triggers)
		_ = s.engine.ReloadBot(targetBot.ID)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":             true,
		"model_used":     generated.ModelUsed,
		"is_real_llm":    generated.IsRealLLM,
		"charged_stars":  chargedStars,
		"charged_rub":    chargedRub,
		"user":           updatedUser,
		"summary":        generated.Summary,
		"reply":          generated.Reply,
		"build_log":      generated.BuildLog,
		"suggested_name": generated.SuggestedName,
		"flow":           generated.Flow,
		"triggers":       generated.Triggers,
	})
}

// --- Handlers: v3 BYOK AI Config, Connection Test, IDE Copilot Chat & Copywriter ---

func (s *Server) buildAIConfigResponse(u *store.User) map[string]any {
	prov := strings.ToLower(strings.TrimSpace(u.AIConfig.Provider))
	if prov == "" {
		prov = "platform"
	}
	defURL, defModel := engine.ProviderDefaults(prov)
	apiURL := strings.TrimSpace(u.AIConfig.APIURL)
	if apiURL == "" && defURL != "" {
		apiURL = defURL
	}
	model := strings.TrimSpace(u.AIConfig.Model)
	if model == "" && defModel != "" {
		model = defModel
	}
	creds := engine.ResolveUserAICredentials(nil, &u.AIConfig, s.cfg)
	isAdmin := u.IsAdmin || u.TGID == s.cfg.AdminTGID

	return map[string]any{
		"ok":                  true,
		"provider":            prov,
		"api_url":             apiURL,
		"api_key_masked":      store.MaskAPIKey(u.AIConfig.APIKey),
		"has_api_key":         strings.TrimSpace(u.AIConfig.APIKey) != "",
		"model":               model,
		"active_engine_label": creds.EngineLabel(),
		"is_real_llm":         creds.IsRealLLM,
		"admin_free":          isAdmin,
	}
}

func (s *Server) handleGetAIConfig(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, s.buildAIConfigResponse(u))
}

func (s *Server) handlePutAIConfig(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}

	var req struct {
		Provider string `json:"provider"`
		APIURL   string `json:"api_url"`
		APIKey   string `json:"api_key"`
		Model    string `json:"model"`
		ClearKey bool   `json:"clear_key"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON настроек ИИ")
		return
	}

	prov := strings.ToLower(strings.TrimSpace(req.Provider))
	if prov == "" {
		if strings.TrimSpace(req.APIURL) != "" {
			prov = "custom"
		} else if strings.TrimSpace(req.APIKey) != "" {
			prov = "openai"
		} else {
			prov = "platform"
		}
	}
	switch prov {
	case "platform", "openai", "openrouter", "deepseek", "gemini", "custom":
	default:
		writeError(w, http.StatusBadRequest, "Неизвестный провайдер ИИ (допустимо: platform, openai, openrouter, deepseek, gemini, custom)")
		return
	}

	defURL, defModel := engine.ProviderDefaults(prov)
	apiURL := strings.TrimSpace(req.APIURL)
	if apiURL == "" && defURL != "" {
		apiURL = defURL
	}
	model := strings.TrimSpace(req.Model)
	if model == "" && defModel != "" {
		model = defModel
	}

	updated, err := s.store.UpdateUserAIConfig(u.ID, prov, apiURL, req.APIKey, model, true, req.ClearKey)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, s.buildAIConfigResponse(updated))
}

func (s *Server) handleTestAIConnection(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}

	var req struct {
		Provider string `json:"provider"`
		APIURL   string `json:"api_url"`
		APIKey   string `json:"api_key"`
		Model    string `json:"model"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON проверки соединения")
		return
	}

	prov := strings.ToLower(strings.TrimSpace(req.Provider))
	apiURL := strings.TrimSpace(req.APIURL)
	apiKey := strings.TrimSpace(req.APIKey)
	model := strings.TrimSpace(req.Model)

	var creds engine.AICredentials
	if prov != "" && prov != "platform" {
		// Explicit provider requested in form: inherit stored key only if same provider (or server key for openai).
		effectiveKey := apiKey
		if effectiveKey == "" && strings.EqualFold(strings.TrimSpace(u.AIConfig.Provider), prov) {
			effectiveKey = strings.TrimSpace(u.AIConfig.APIKey)
		}
		if effectiveKey == "" && strings.TrimSpace(s.cfg.OpenAIAPIKey) != "" {
			srvIsOpenRouter := strings.Contains(strings.ToLower(s.cfg.OpenAIAPIURL), "openrouter.ai")
			if (prov == "openrouter" && srvIsOpenRouter) || (prov == "openai" && !srvIsOpenRouter) {
				effectiveKey = strings.TrimSpace(s.cfg.OpenAIAPIKey)
			}
		}
		if effectiveKey == "" && !(prov == "custom" && apiURL != "") {
			defModel := model
			if defModel == "" {
				_, defModel = engine.ProviderDefaults(prov)
			}
			writeJSON(w, http.StatusOK, engine.TestConnectionResult{
				OK:        false,
				LatencyMs: 0,
				Model:     defModel,
				Error:     fmt.Sprintf("API-ключ не указан для провайдера %s — сейчас активен встроенный режим. Введите API Key и повторите проверку.", prov),
			})
			return
		}
		override := &store.AIConfig{
			Provider: prov,
			APIURL:   apiURL,
			APIKey:   effectiveKey,
			Model:    model,
		}
		creds = engine.ResolveUserAICredentials(override, &u.AIConfig, s.cfg)
	} else {
		var override *store.AIConfig
		if apiURL != "" || apiKey != "" || model != "" {
			override = &store.AIConfig{
				Provider: prov,
				APIURL:   apiURL,
				APIKey:   apiKey,
				Model:    model,
			}
		}
		creds = engine.ResolveUserAICredentials(override, &u.AIConfig, s.cfg)
	}

	res := engine.TestAIConnection(r.Context(), creds)
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleAIChat(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}

	var req struct {
		BotID         string              `json:"bot_id"`
		Messages      []aigen.ChatMessage `json:"messages"`
		CurrentFlow   store.FlowGraph     `json:"current_flow"`
		Action        string              `json:"action"`         // "chat" | "build"
		Tone          string              `json:"tone"`           // "friendly" | "sales" | "bold" | "formal"
		PremiumEmojis *bool               `json:"premium_emojis"`
		PaymentMethod string              `json:"payment_method"` // "admin_free" | "balance_stars" | "balance_rub" | "stars_invoice"
		ApplyToBot    *bool               `json:"apply_to_bot"`
		AIOverride    *store.AIConfig     `json:"ai_override"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON запроса ИИ-чата")
		return
	}

	action := strings.ToLower(strings.TrimSpace(req.Action))
	if action == "" || action == "plan" {
		action = "chat"
	}
	isAdmin := u.IsAdmin || u.TGID == s.cfg.AdminTGID
	hasPaidPlan := isAdmin || u.Plan == "pro" || u.Plan == "miniapp_pro" || u.Plan == "max"
	creds := engine.ResolveUserAICredentials(req.AIOverride, &u.AIConfig, s.cfg)

	// Action "chat": ALWAYS FREE multi-turn planning & clarifying questions
	if action == "chat" {
		plan := aigen.PlanChatWithOptions(r.Context(), creds, req.Messages, req.CurrentFlow, req.Tone, aigen.PlanOptions{
			HasPaidPlan:   hasPaidPlan,
			PremiumEmojis: req.PremiumEmojis,
		})
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":                         true,
			"model_used":                 plan.ModelUsed,
			"is_real_llm":                plan.IsRealLLM,
			"reply":                      plan.Reply,
			"plan_steps":                 plan.PlanSteps,
			"quick_replies":              plan.QuickReplies,
			"ready_to_build":             plan.ReadyToBuild,
			"admin_free":                 isAdmin,
			"has_paid_plan":              hasPaidPlan,
			"premium_emojis_recommended": true,
			"price_stars":                aigen.PriceStars,
			"price_rub":                  aigen.PriceRub,
		})
		return
	}

	if action != "build" {
		writeError(w, http.StatusBadRequest, "Недопустимое действие action (ожидается chat или build)")
		return
	}

	if len(req.Messages) == 0 {
		writeError(w, http.StatusBadRequest, "Опишите задачу бота в сообщениях чата перед сборкой")
		return
	}

	applyToBot := true
	if req.ApplyToBot != nil {
		applyToBot = *req.ApplyToBot
	}

	// Verify bot ownership BEFORE charging user's wallet!
	var targetBot *store.Bot
	if strings.TrimSpace(req.BotID) != "" {
		b, exists := s.store.GetBot(req.BotID)
		if !exists {
			if applyToBot {
				writeError(w, http.StatusNotFound, "Указанный бот не найден")
				return
			}
		} else {
			if applyToBot && !isAdmin && b.OwnerID != u.ID && b.OwnerTGID != u.TGID {
				writeError(w, http.StatusForbidden, "Нет прав на изменение этого бота")
				return
			}
			targetBot = b
		}
	}

	buildStarsInvoice := func() (string, string) {
		ord, _ := s.store.CreateOrder(&store.PaymentOrder{
			UserID:      u.ID,
			UserTGID:    u.TGID,
			BotID:       req.BotID,
			Kind:        "ai_architect",
			Method:      "stars",
			AmountRub:   aigen.PriceRub,
			AmountStars: aigen.PriceStars,
		})
		invLink := fmt.Sprintf("https://t.me/%s?start=ai_architect", s.cfg.MainBotUsername)
		if !s.cfg.DisableTelegramNetwork && s.cfg.MainBotToken != "" {
			cctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
			if created, err := s.clientFactory(s.cfg.MainBotToken).CreateInvoiceLink(cctx, tg.CreateInvoiceLinkParams{
				Title:       "ИИ-Архитектор Бота (Drendor v3)",
				Description: "Сборка полного графа сценария (7–11 блоков), живых текстов, цветных связей и триггеров",
				Payload:     "order:" + ord.ID,
				Currency:    "XTR",
				Prices:      []tg.LabeledPrice{{Label: "ИИ-Сборка сценария", Amount: aigen.PriceStars}},
			}); err == nil && created != "" {
				invLink = created
			}
			cancel()
		}
		return invLink, ord.ID
	}

	method := strings.ToLower(strings.TrimSpace(req.PaymentMethod))
	if method == "" {
		if isAdmin {
			method = "admin_free"
		} else {
			method = "balance_stars"
		}
	}

	if method == "stars_invoice" {
		invURL, ordID := buildStarsInvoice()
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":                 true,
			"requires_payment":   true,
			"invoice_url":        invURL,
			"order_id":           ordID,
			"price_stars":        aigen.PriceStars,
			"price_rub":          aigen.PriceRub,
			"user_balance_stars": u.BalanceStars,
			"user_balance_rub":   u.BalanceRub,
		})
		return
	}

	var (
		updatedUser  *store.User
		chargedStars int
		chargedRub   float64
		chargeErr    error
	)
	if method == "admin_free" {
		if !isAdmin {
			writeError(w, http.StatusForbidden, "Бесплатная генерация доступна только администратору")
			return
		}
		updatedUser = u
		chargedStars = 0
		chargedRub = 0
	} else {
		updatedUser, chargedStars, chargedRub, chargeErr = s.store.ChargeAIArchitect(u.ID, method, aigen.PriceStars, aigen.PriceRub)
	}
	if chargeErr != nil {
		if errors.Is(chargeErr, store.ErrInsufficientBalance) {
			invURL, _ := buildStarsInvoice()
			writeJSON(w, http.StatusPaymentRequired, map[string]any{
				"ok":                 false,
				"error":              fmt.Sprintf("Недостаточно средств для сборки бота ИИ-Архитектором (стоимость: %d ⭐ или %.0f ₽)", aigen.PriceStars, aigen.PriceRub),
				"requires_payment":   true,
				"invoice_url":        invURL,
				"price_stars":        aigen.PriceStars,
				"price_rub":          aigen.PriceRub,
				"user_balance_stars": u.BalanceStars,
				"user_balance_rub":   u.BalanceRub,
			})
			return
		}
		writeError(w, http.StatusInternalServerError, chargeErr.Error())
		return
	}

	miniAppURL := s.cfg.MiniAppPublicURL("demo")
	if targetBot != nil && targetBot.MiniAppURL != "" {
		miniAppURL = targetBot.MiniAppURL
	}

	built := aigen.BuildFromChatWithOptions(r.Context(), creds, req.Messages, req.CurrentFlow, req.Tone, miniAppURL, aigen.BuildOptions{
		HasPaidPlan:   hasPaidPlan,
		PremiumEmojis: req.PremiumEmojis,
		SavedEmojis:   u.SavedEmojis,
	})

	if applyToBot && targetBot != nil {
		_, _ = s.store.UpdateBotFlowAndTriggers(targetBot.ID, built.Flow, built.Triggers)
		_ = s.engine.ReloadBot(targetBot.ID)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":             true,
		"model_used":     built.ModelUsed,
		"is_real_llm":    built.IsRealLLM,
		"charged_stars":  chargedStars,
		"charged_rub":    chargedRub,
		"user":           updatedUser,
		"suggested_name": built.SuggestedName,
		"summary":        built.Summary,
		"reply":          built.Reply,
		"build_log":      built.BuildLog,
		"flow":           built.Flow,
		"triggers":       built.Triggers,
	})
}

func (s *Server) handleAICopywrite(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}

	var req struct {
		NodeType    string          `json:"node_type"`
		Label       string          `json:"label"`
		BotName     string          `json:"bot_name"`
		Context     string          `json:"context"`
		Tone        string          `json:"tone"`
		CurrentText string          `json:"current_text"`
		AIOverride  *store.AIConfig `json:"ai_override"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON запроса копирайтера")
		return
	}

	creds := engine.ResolveUserAICredentials(req.AIOverride, &u.AIConfig, s.cfg)
	res := aigen.CopywriteBlock(r.Context(), creds, aigen.CopywriteRequest{
		NodeType:    req.NodeType,
		Label:       req.Label,
		BotName:     req.BotName,
		Context:     req.Context,
		Tone:        req.Tone,
		CurrentText: req.CurrentText,
	})

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"text":        res.Text,
		"model_used":  res.ModelUsed,
		"is_real_llm": res.IsRealLLM,
	})
}

func (s *Server) handleAIMiniApp(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}

	var req struct {
		Action        string                  `json:"action"` // "plan" | "build"
		Messages      []aigen.ChatMessage     `json:"messages"`
		Style         aigen.MiniAppStylePrefs `json:"style"`
		CurrentHTML   string                  `json:"current_html"`
		PaymentMethod string                  `json:"payment_method"` // "admin_free" | "balance_rub" | "balance_stars" | "stars_invoice" | "cryptobot" | "xrocket"
		AIOverride    *store.AIConfig         `json:"ai_override"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON запроса ИИ-вёрстки Mini App")
		return
	}

	isAdmin := u.IsAdmin || u.TGID == s.cfg.AdminTGID
	creds := engine.ResolveUserAICredentials(req.AIOverride, &u.AIConfig, s.cfg)
	action := strings.ToLower(strings.TrimSpace(req.Action))
	if action == "" || action == "chat" {
		action = "plan"
	}

	// Step 1: Planning is always free
	if action == "plan" {
		plan := aigen.PlanMiniAppChat(r.Context(), creds, req.Messages, req.Style)
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":             true,
			"model_used":     plan.ModelUsed,
			"is_real_llm":    plan.IsRealLLM,
			"reply":          plan.Reply,
			"plan_steps":     plan.PlanSteps,
			"quick_replies":  plan.QuickReplies,
			"ready_to_build": plan.ReadyToBuild,
			"admin_free":     isAdmin,
			"price_rub":      aigen.MiniAppAIPriceRub,
			"price_stars":    aigen.MiniAppAIPriceStars,
		})
		return
	}

	if action != "build" {
		writeError(w, http.StatusBadRequest, "Недопустимое действие action (ожидается plan или build)")
		return
	}
	if len(req.Messages) == 0 {
		writeError(w, http.StatusBadRequest, "Опишите задачу Mini App перед генерацией вёрстки")
		return
	}

	method := strings.ToLower(strings.TrimSpace(req.PaymentMethod))
	if method == "" {
		if isAdmin {
			method = "admin_free"
		} else {
			method = "balance_rub"
		}
	}

	buildStarsInvoice := func() (string, string) {
		ord, _ := s.store.CreateOrder(&store.PaymentOrder{
			UserID:      u.ID,
			UserTGID:    u.TGID,
			Kind:        "ai_miniapp",
			Method:      "stars",
			AmountRub:   aigen.MiniAppAIPriceRub,
			AmountStars: aigen.MiniAppAIPriceStars,
		})
		invLink := fmt.Sprintf("https://t.me/%s?start=ai_miniapp", s.cfg.MainBotUsername)
		if !s.cfg.DisableTelegramNetwork && s.cfg.MainBotToken != "" {
			cctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
			if created, err := s.clientFactory(s.cfg.MainBotToken).CreateInvoiceLink(cctx, tg.CreateInvoiceLinkParams{
				Title:       "ИИ-Вёрстка Telegram Mini App (Apple Minimal)",
				Description: "Индивидуальная разработка интерактивного Mini App (HTML/CSS/JS) под ключ",
				Payload:     "order:" + ord.ID,
				Currency:    "XTR",
				Prices:      []tg.LabeledPrice{{Label: "ИИ-Разработка Mini App", Amount: aigen.MiniAppAIPriceStars}},
			}); err == nil && created != "" {
				invLink = created
			}
			cancel()
		}
		return invLink, ord.ID
	}

	if method == "stars_invoice" {
		invURL, ordID := buildStarsInvoice()
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":                 true,
			"requires_payment":   true,
			"invoice_url":        invURL,
			"order_id":           ordID,
			"price_rub":          aigen.MiniAppAIPriceRub,
			"price_stars":        aigen.MiniAppAIPriceStars,
			"user_balance_stars": u.BalanceStars,
			"user_balance_rub":   u.BalanceRub,
		})
		return
	}

	if method == "cryptobot" || method == "xrocket" {
		plat := s.effectivePlatformPayments()
		asset := "USDT"
		amountFloat := math.Max(1.0, math.Round((aigen.MiniAppAIPriceRub/92.0)*100)/100)
		amountStr := fmt.Sprintf("%.2f", amountFloat)
		ord, _ := s.store.CreateOrder(&store.PaymentOrder{
			UserID:       u.ID,
			UserTGID:     u.TGID,
			Kind:         "ai_miniapp",
			Method:       method,
			AmountRub:    aigen.MiniAppAIPriceRub,
			AmountStars:  aigen.MiniAppAIPriceStars,
			CryptoAmount: amountStr,
			CryptoAsset:  asset,
			Status:       "pending",
		})
		fallbackURL := fmt.Sprintf("https://t.me/%s?start=ai_miniapp", s.cfg.MainBotUsername)
		if method == "cryptobot" {
			if strings.TrimSpace(plat.CryptoBotToken) == "" {
				writeJSON(w, http.StatusOK, map[string]any{
					"ok":               true,
					"requires_payment": true,
					"setup_required":   true,
					"order_id":         ord.ID,
					"invoice_url":      fallbackURL,
					"price_rub":        aigen.MiniAppAIPriceRub,
					"price_stars":      aigen.MiniAppAIPriceStars,
					"message":          "Токен CryptoBot ещё не настроен в /admin → Платёжные шлюзы.",
				})
				return
			}
			cctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
			inv, err := s.newCryptoBotClient(plat.CryptoBotToken, plat.CryptoBotTestnet).CreateInvoice(
				cctx, asset, amountStr, "Drendor — ИИ-вёрстка Mini App", "order:"+ord.ID,
			)
			cancel()
			if err != nil {
				writeError(w, http.StatusBadGateway, "Ошибка создания счёта CryptoBot: "+err.Error())
				return
			}
			_, _ = s.store.UpdateOrderInvoice(ord.ID, inv.InvoiceID, inv.PayURL)
			writeJSON(w, http.StatusOK, map[string]any{
				"ok":               true,
				"requires_payment": true,
				"order_id":         ord.ID,
				"invoice_url":      inv.PayURL,
				"price_rub":        aigen.MiniAppAIPriceRub,
				"price_stars":      aigen.MiniAppAIPriceStars,
				"amount_usdt":      amountStr,
			})
			return
		}
		if strings.TrimSpace(plat.XRocketAPIKey) == "" {
			writeJSON(w, http.StatusOK, map[string]any{
				"ok":               true,
				"requires_payment": true,
				"setup_required":   true,
				"order_id":         ord.ID,
				"invoice_url":      fallbackURL,
				"price_rub":        aigen.MiniAppAIPriceRub,
				"price_stars":      aigen.MiniAppAIPriceStars,
				"message":          "API-ключ xRocket ещё не настроен в /admin → Платёжные шлюзы.",
			})
			return
		}
		cctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
		inv, err := s.newXRocketClient(plat.XRocketAPIKey).CreateInvoice(
			cctx, asset, amountFloat, "Drendor — ИИ-вёрстка Mini App", "order:"+ord.ID,
		)
		cancel()
		if err != nil {
			writeError(w, http.StatusBadGateway, "Ошибка создания счёта xRocket: "+err.Error())
			return
		}
		_, _ = s.store.UpdateOrderInvoice(ord.ID, inv.InvoiceID, inv.PayURL)
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":               true,
			"requires_payment": true,
			"order_id":         ord.ID,
			"invoice_url":      inv.PayURL,
			"price_rub":        aigen.MiniAppAIPriceRub,
			"price_stars":      aigen.MiniAppAIPriceStars,
			"amount_usdt":      amountStr,
		})
		return
	}

	var (
		updatedUser  *store.User
		chargedStars int
		chargedRub   float64
		chargeErr    error
	)
	if method == "admin_free" {
		if !isAdmin {
			writeError(w, http.StatusForbidden, "Бесплатная тестовая генерация доступна только администратору")
			return
		}
		updatedUser = u
	} else {
		updatedUser, chargedStars, chargedRub, chargeErr = s.store.ChargeAIArchitect(
			u.ID, method, aigen.MiniAppAIPriceStars, aigen.MiniAppAIPriceRub,
		)
	}
	if chargeErr != nil {
		if errors.Is(chargeErr, store.ErrInsufficientBalance) {
			invURL, _ := buildStarsInvoice()
			writeJSON(w, http.StatusPaymentRequired, map[string]any{
				"ok":                 false,
				"error":              fmt.Sprintf("Недостаточно средств для ИИ-вёрстки Mini App (стоимость: %.0f ₽ или %d ⭐)", aigen.MiniAppAIPriceRub, aigen.MiniAppAIPriceStars),
				"requires_payment":   true,
				"invoice_url":        invURL,
				"price_rub":          aigen.MiniAppAIPriceRub,
				"price_stars":        aigen.MiniAppAIPriceStars,
				"user_balance_stars": u.BalanceStars,
				"user_balance_rub":   u.BalanceRub,
			})
			return
		}
		writeError(w, http.StatusInternalServerError, chargeErr.Error())
		return
	}

	built := aigen.BuildMiniAppHTML(r.Context(), creds, req.Messages, req.Style, req.CurrentHTML)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":             true,
		"model_used":     built.ModelUsed,
		"is_real_llm":    built.IsRealLLM,
		"charged_stars":  chargedStars,
		"charged_rub":    chargedRub,
		"price_rub":      aigen.MiniAppAIPriceRub,
		"price_stars":    aigen.MiniAppAIPriceStars,
		"user":           updatedUser,
		"suggested_name": built.SuggestedName,
		"summary":        built.Summary,
		"reply":          built.Reply,
		"build_log":      built.BuildLog,
		"html":           built.HTML,
	})
}

// --- Handlers: v2 Bot CRM, Owner Broadcasts & Keyword Triggers ---

func (s *Server) handleListBotUsers(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if _, _, ok := s.requireBotAccess(w, r, id); !ok {
		return
	}
	users := s.store.ListBotEndUsers(id)
	if users == nil {
		users = []store.BotEndUser{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":    true,
		"users": users,
	})
}

func (s *Server) handleMutateBotUserCRM(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if _, _, ok := s.requireBotAccess(w, r, id); !ok {
		return
	}
	tgID, err := strconv.ParseInt(strings.TrimSpace(r.PathValue("tgId")), 10, 64)
	if err != nil || tgID == 0 {
		writeError(w, http.StatusBadRequest, "Некорректный tgId пользователя")
		return
	}

	var req struct {
		AddTag      string `json:"add_tag"`
		RemoveTag   string `json:"remove_tag"`
		IsBanned    *bool  `json:"is_banned"`
		PointsDelta int    `json:"points_delta"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON запроса")
		return
	}

	updatedUser, err := s.store.MutateEndUserCRM(id, tgID, req.AddTag, req.RemoveTag, req.PointsDelta, req.IsBanned)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":   true,
		"user": updatedUser,
	})
}

func (s *Server) handleSendDirectBotUserMessage(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if _, _, ok := s.requireBotAccess(w, r, id); !ok {
		return
	}
	tgID, err := strconv.ParseInt(strings.TrimSpace(r.PathValue("tgId")), 10, 64)
	if err != nil || tgID == 0 {
		writeError(w, http.StatusBadRequest, "Некорректный tgId пользователя")
		return
	}

	var req struct {
		Text string `json:"text"`
	}
	if err := decodeJSON(r, &req); err != nil || strings.TrimSpace(req.Text) == "" {
		writeError(w, http.StatusBadRequest, "Введите текст сообщения")
		return
	}

	delivered, err := s.engine.SendDirectMessageToEndUser(r.Context(), id, tgID, req.Text)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":        true,
		"delivered": delivered,
	})
}

func (s *Server) handleOwnerBotBroadcast(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if _, _, ok := s.requireBotAccess(w, r, id); !ok {
		return
	}

	var req struct {
		Text       string `json:"text"`
		PhotoURL   string `json:"photo_url"`
		ButtonText string `json:"button_text"`
		ButtonURL  string `json:"button_url"`
		FilterTag  string `json:"filter_tag"`
	}
	if err := decodeJSON(r, &req); err != nil || strings.TrimSpace(req.Text) == "" {
		writeError(w, http.StatusBadRequest, "Введите текст рассылки")
		return
	}

	sent, matched, err := s.engine.BroadcastToBotUsers(r.Context(), id, req.Text, req.PhotoURL, req.ButtonText, req.ButtonURL, req.FilterTag)
	if err != nil && !errors.Is(err, context.Canceled) {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":            true,
		"sent":          sent,
		"total_matched": matched,
	})
}

func (s *Server) handleGetBotTriggers(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	_, bot, ok := s.requireBotAccess(w, r, id)
	if !ok {
		return
	}
	triggers := bot.Triggers
	if triggers == nil {
		triggers = []store.KeywordTrigger{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":       true,
		"triggers": triggers,
	})
}

func (s *Server) handleSaveBotTriggers(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if _, _, ok := s.requireBotAccess(w, r, id); !ok {
		return
	}

	raw, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeError(w, http.StatusBadRequest, "Ошибка чтения запроса")
		return
	}

	var triggers []store.KeywordTrigger
	var wrapped struct {
		Triggers []store.KeywordTrigger `json:"triggers"`
	}
	if err := json.Unmarshal(raw, &wrapped); err == nil && wrapped.Triggers != nil {
		triggers = wrapped.Triggers
	} else if err := json.Unmarshal(raw, &triggers); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный список триггеров")
		return
	}

	updated, err := s.store.UpdateBotTriggers(id, triggers)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	_ = s.engine.ReloadBot(id)

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":       true,
		"triggers": updated.Triggers,
	})
}

// --- Handlers: Bot Custom Database & Channel Posting / Moderation ---

func (s *Server) handleListBotDB(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if _, _, ok := s.requireBotAccess(w, r, id); !ok {
		return
	}
	tables := s.store.ListBotDBTables(id)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":     true,
		"tables": tables,
	})
}

func (s *Server) handleInsertBotDBRow(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	u, _, ok := s.requireBotAccess(w, r, id)
	if !ok {
		return
	}
	table := r.PathValue("table")

	var req struct {
		Data     map[string]string `json:"data"`
		UserTGID int64             `json:"user_tg_id"`
		UserName string            `json:"user_name"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON строки")
		return
	}
	if req.Data == nil {
		req.Data = map[string]string{}
	}
	tgID := req.UserTGID
	if tgID == 0 {
		tgID = u.TGID
	}
	uname := strings.TrimSpace(req.UserName)
	if uname == "" {
		uname = u.FirstName
		if u.Username != "" {
			uname += " (@" + u.Username + ")"
		}
	}

	row, err := s.store.InsertBotDBRow(id, table, tgID, uname, req.Data)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"ok":  true,
		"row": row,
	})
}

func (s *Server) handleUpdateBotDBRow(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if _, _, ok := s.requireBotAccess(w, r, id); !ok {
		return
	}
	table := r.PathValue("table")
	rowID := r.PathValue("rowId")

	var req struct {
		Data map[string]string `json:"data"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON обновления")
		return
	}
	row, err := s.store.UpdateBotDBRow(id, table, rowID, req.Data)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "Запись не найдена")
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":  true,
		"row": row,
	})
}

func (s *Server) handleDeleteBotDBRow(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if _, _, ok := s.requireBotAccess(w, r, id); !ok {
		return
	}
	table := r.PathValue("table")
	rowID := r.PathValue("rowId")

	if err := s.store.DeleteBotDBRow(id, table, rowID); err != nil {
		writeError(w, http.StatusNotFound, "Запись не найдена")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleListChannelPosts(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	_, bot, ok := s.requireBotAccess(w, r, id)
	if !ok {
		return
	}
	targetCh := strings.TrimSpace(bot.Settings.TargetChannel)
	if targetCh == "" {
		targetCh = strings.TrimSpace(bot.Settings.MandatoryChannel)
	}
	if targetCh == "" {
		targetCh = "@drendor_news"
	}
	posts := s.store.ListChannelPostsForBot(id)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":             true,
		"target_channel": targetCh,
		"posts":          posts,
	})
}

func (s *Server) handleCreateChannelPost(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	u, bot, ok := s.requireBotAccess(w, r, id)
	if !ok {
		return
	}

	var req struct {
		Channel    string `json:"channel"`
		Text       string `json:"text"`
		PhotoURL   string `json:"photo_url"`
		ButtonText string `json:"button_text"`
		ButtonURL  string `json:"button_url"`
	}
	if err := decodeJSON(r, &req); err != nil || strings.TrimSpace(req.Text) == "" {
		writeError(w, http.StatusBadRequest, "Введите текст поста для публикации")
		return
	}

	ch := strings.TrimSpace(req.Channel)
	if ch != "" && ch != bot.Settings.TargetChannel {
		_, _ = s.store.MutateBot(id, func(b *store.Bot) error {
			b.Settings.TargetChannel = ch
			return nil
		})
	}

	post, pubLive, tgNote, _ := s.engine.PublishDirectChannelPost(
		r.Context(),
		id,
		ch,
		req.Text,
		req.PhotoURL,
		req.ButtonText,
		req.ButtonURL,
		u.TGID,
		u.FirstName,
		u.Username,
	)

	resp := map[string]any{
		"ok":             true,
		"post":           post,
		"published_live": pubLive,
	}
	if tgNote != "" {
		resp["telegram_note"] = tgNote
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleModerateChannelPost(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	postID := r.PathValue("postId")
	if _, _, ok := s.requireBotAccess(w, r, id); !ok {
		return
	}

	var req struct {
		Action  string `json:"action"` // "approve" | "approve_anon" | "reject"
		Channel string `json:"channel"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON модерации")
		return
	}
	action := strings.ToLower(strings.TrimSpace(req.Action))
	if action != "approve" && action != "approve_anon" && action != "reject" {
		writeError(w, http.StatusBadRequest, "Допустимые действия: approve, approve_anon, reject")
		return
	}

	post, pubLive, tgNote, err := s.engine.ModerateChannelPost(r.Context(), id, postID, action, req.Channel)
	if err != nil {
		writeError(w, http.StatusNotFound, "Предложенный пост не найден")
		return
	}

	resp := map[string]any{
		"ok":             true,
		"post":           post,
		"published_live": pubLive,
	}
	if tgNote != "" {
		resp["telegram_note"] = tgNote
	}
	writeJSON(w, http.StatusOK, resp)
}

// --- Handlers: Admin Center ---

func (s *Server) handleAdminOverview(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}
	ov := s.store.GetAdminOverview()
	if ov.Bots == nil {
		ov.Bots = []store.BotView{}
	}
	if ov.Campaigns == nil {
		ov.Campaigns = []store.AdCampaign{}
	}
	if ov.Subdomains == nil {
		ov.Subdomains = []store.MiniApp{}
	}
	writeJSON(w, http.StatusOK, ov)
}

func buildAdminPaymentGatewaysResponse(cfg store.PlatformPaymentConfig) map[string]any {
	view := cfg.MaskedView()
	return map[string]any{
		"ok":                     true,
		"gateways":               view,
		"has_cryptobot_token":    view.HasCryptoBotToken,
		"cryptobot_token_masked": view.CryptoBotTokenMasked,
		"cryptobot_testnet":      view.CryptoBotTestnet,
		"has_xrocket_api_key":    view.HasXRocketAPIKey,
		"xrocket_api_key_masked": view.XRocketAPIKeyMasked,
		"has_sbp_pay_url":        view.HasSBPPayURL,
		"sbp_pay_url":            view.SBPPayURL,
		"default_crypto_asset":   view.DefaultCryptoAsset,
		"updated_at":             view.UpdatedAt,
	}
}

func (s *Server) handleAdminGetPaymentGateways(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}
	writeJSON(w, http.StatusOK, buildAdminPaymentGatewaysResponse(s.effectivePlatformPayments()))
}

func (s *Server) handleAdminPutPaymentGateways(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}

	var req struct {
		CryptoBotToken      *string `json:"cryptobot_token"`
		CryptoBotTestnet    *bool   `json:"cryptobot_testnet"`
		XRocketAPIKey       *string `json:"xrocket_api_key"`
		SBPPayURL           *string `json:"sbp_pay_url"`
		DefaultCryptoAsset  *string `json:"default_crypto_asset"`
		ClearCryptoBot      bool    `json:"clear_cryptobot"`
		ClearCryptoBotToken bool    `json:"clear_cryptobot_token"`
		ClearXRocket        bool    `json:"clear_xrocket"`
		ClearXRocketAPIKey  bool    `json:"clear_xrocket_api_key"`
		ClearSBP            bool    `json:"clear_sbp"`
		ClearSBPPayURL      bool    `json:"clear_sbp_pay_url"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON настроек платёжных шлюзов")
		return
	}

	updated, err := s.store.UpdatePlatformPaymentConfig(store.PlatformPaymentUpdate{
		CryptoBotToken:     req.CryptoBotToken,
		CryptoBotTestnet:   req.CryptoBotTestnet,
		XRocketAPIKey:      req.XRocketAPIKey,
		SBPPayURL:          req.SBPPayURL,
		DefaultCryptoAsset: req.DefaultCryptoAsset,
		ClearCryptoBot:     req.ClearCryptoBot || req.ClearCryptoBotToken,
		ClearXRocket:       req.ClearXRocket || req.ClearXRocketAPIKey,
		ClearSBP:           req.ClearSBP || req.ClearSBPPayURL,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, buildAdminPaymentGatewaysResponse(updated))
}

func (s *Server) handleAdminCreateAd(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}
	var req store.AdCampaign
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректные данные рекламной кампании")
		return
	}
	if strings.TrimSpace(req.Title) == "" || strings.TrimSpace(req.TextHTML) == "" {
		writeError(w, http.StatusBadRequest, "Укажите название и текст рекламного объявления")
		return
	}
	saved, err := s.store.CreateAdCampaign(&req)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"ok":       true,
		"campaign": saved,
	})
}

func (s *Server) handleAdminDeleteAd(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}
	id := r.PathValue("id")
	if err := s.store.DeleteAdCampaign(id); err != nil {
		writeError(w, http.StatusNotFound, "Кампания не найдена")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleAdminBroadcastAd(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}
	id := r.PathValue("id")
	sent, failed, err := s.engine.BroadcastAdCampaign(r.Context(), id)
	if err != nil && !errors.Is(err, context.Canceled) {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":     true,
		"sent":   sent,
		"failed": failed,
	})
}

func (s *Server) handleAdminExpireTrial(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}
	botID := r.PathValue("id")
	updated, notified, err := s.engine.ExpireBotTrial(r.Context(), botID)
	if err != nil {
		writeError(w, http.StatusNotFound, "Бот не найден")
		return
	}
	eu, an := s.store.GetBotCounts(updated.ID)
	msg := fmt.Sprintf("7-дневный триал @%s завершён: включён режим free_ads!", updated.Username)
	if notified {
		msg += " Владельцу отправлено уведомление в Telegram."
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":             true,
		"bot":            updated.ToView(eu, an),
		"notified_owner": notified,
		"message":        msg,
	})
}

func (s *Server) handleAdminCloudflareSync(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}
	ov := s.store.GetAdminOverview()
	var slugs []string
	for _, sub := range ov.Subdomains {
		slugs = append(slugs, sub.Slug)
	}
	rep := s.cfProv.SyncAll(r.Context(), slugs)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      rep.OK,
		"synced":  rep.SyncedCount,
		"status":  rep.Status,
		"message": rep.Message,
		"report":  rep,
	})
}

// --- Handlers: Webhooks ---

func (s *Server) handleMainWebhook(w http.ResponseWriter, r *http.Request) {
	raw, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad body")
		return
	}
	upd, err := tg.DecodeUpdate(raw)
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad update json")
		return
	}
	secret := r.Header.Get("X-Telegram-Bot-Api-Secret-Token")
	if err := s.mainBot.HandleWebhook(r.Context(), secret, upd); err != nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleTenantWebhook(w http.ResponseWriter, r *http.Request) {
	botID := r.PathValue("id")
	raw, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad body")
		return
	}
	upd, err := tg.DecodeUpdate(raw)
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad update json")
		return
	}
	secret := r.Header.Get("X-Telegram-Bot-Api-Secret-Token")
	if err := s.engine.HandleWebhookUpdate(r.Context(), botID, secret, upd); err != nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) pushMiniAppIndexToEdge(slug string) {
	if s.cfProv == nil || slug == "" {
		return
	}
	idxPath := filepath.Join(s.store.DataDir(), "miniapps", slug, "index.html")
	raw, err := os.ReadFile(idxPath)
	if err != nil || len(raw) == 0 {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	s.cfProv.PushMiniAppHTML(ctx, slug, raw)
}

// handleSyncBotCommands builds clean "/" commands from the bot's flow & triggers (or uses explicit commands)
// and pushes them straight to Telegram via setMyCommands — eliminating manual @BotFather /setcommands setup!
func (s *Server) handleSyncBotCommands(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	botID := r.PathValue("id")
	bot, exists := s.store.GetBot(botID)
	if !exists {
		writeError(w, http.StatusNotFound, "Бот не найден")
		return
	}
	isAdmin := u.IsAdmin || u.TGID == s.cfg.AdminTGID
	if !isAdmin && bot.OwnerID != u.ID && bot.OwnerTGID != u.TGID {
		writeError(w, http.StatusForbidden, "Нет прав на управление этим ботом")
		return
	}

	var req struct {
		Commands []tg.BotCommand `json:"commands"`
	}
	_ = decodeJSON(r, &req)

	cmds := req.Commands
	if len(cmds) == 0 {
		// Auto-derive smart Telegram menu commands from bot's flow & modules
		seen := map[string]bool{}
		addCmd := func(name, desc string) {
			name = strings.ToLower(strings.TrimPrefix(strings.TrimSpace(name), "/"))
			if name == "" || seen[name] {
				return
			}
			seen[name] = true
			cmds = append(cmds, tg.BotCommand{Command: name, Description: desc})
		}
		addCmd("start", "Запустить бота и открыть главное меню")
		hasAnon, hasAI, hasShop, hasMiniApp, hasChannel := false, false, false, bot.MiniAppURL != "", false
		for _, n := range bot.Flow.Nodes {
			switch n.Type {
			case "anon_hub":
				hasAnon = true
			case "ai":
				hasAI = true
			case "payment", "delivery":
				hasShop = true
			case "channel_post":
				hasChannel = true
			case "message":
				for _, b := range n.Data.Buttons {
					if b.Kind == "webapp" {
						hasMiniApp = true
					}
				}
			}
		}
		if hasShop {
			addCmd("shop", "Каталог и оплата")
		}
		if hasMiniApp {
			addCmd("app", "Открыть Telegram Mini App")
		}
		if hasAnon {
			addCmd("anon", "Анонимные вопросы и ссылки")
		}
		if hasChannel {
			addCmd("suggest", "Предложить пост в канал")
		}
		if hasAI {
			addCmd("ai", "Спросить ИИ-консультанта")
		}
		addCmd("help", "Поддержка и помощь")
	}

	syncedLive := false
	note := "Команды сформированы (локальный режим)"
	if !s.cfg.DisableTelegramNetwork && strings.TrimSpace(bot.Token) != "" {
		cctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		if err := s.clientFactory(bot.Token).SetMyCommands(cctx, cmds); err != nil {
			note = "Не удалось отправить setMyCommands в Telegram: " + err.Error()
		} else {
			syncedLive = true
			note = fmt.Sprintf("Синхронизировано %d команд в меню @%s", len(cmds), bot.Username)
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"commands":    cmds,
		"synced_live": syncedLive,
		"note":        note,
	})
}


func (s *Server) allowRateLimit(key string, limit int, window time.Duration) bool {
	now := time.Now()
	cutoff := now.Add(-window)
	s.rlMu.Lock()
	defer s.rlMu.Unlock()
	if s.rlHits == nil {
		s.rlHits = make(map[string][]time.Time)
	}
	prev := s.rlHits[key]
	kept := prev[:0]
	for _, ts := range prev {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= limit {
		s.rlHits[key] = kept
		return false
	}
	kept = append(kept, now)
	s.rlHits[key] = kept
	return true
}

func clientIP(r *http.Request) string {
	if cf := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); cf != "" {
		return cf
	}
	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		return strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return host
	}
	return r.RemoteAddr
}

// POST /api/v1/miniapps/{slug}/verify-init
// Cryptographically verifies Telegram WebApp initData (HMAC-SHA256) using the bound bot token.
func (s *Server) handleVerifyMiniAppInitData(w http.ResponseWriter, r *http.Request) {
	ip := clientIP(r)
	if !s.allowRateLimit("verify:"+ip, 60, time.Minute) {
		writeError(w, http.StatusTooManyRequests, "Слишком много попыток проверки, повторите через минуту")
		return
	}

	slug := strings.ToLower(strings.TrimSpace(r.PathValue("slug")))
	app, ok := s.store.GetMiniAppBySlug(slug)
	if !ok {
		writeError(w, http.StatusNotFound, "Mini App не найден")
		return
	}

	var req struct {
		InitData string `json:"init_data"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON")
		return
	}

	type tokenCandidate struct {
		token    string
		username string
		botID    string
	}
	var candidates []tokenCandidate
	seenTokens := map[string]bool{}
	addCand := func(tok, uname, bid string) {
		tok = strings.TrimSpace(tok)
		if tok == "" || seenTokens[tok] {
			return
		}
		seenTokens[tok] = true
		candidates = append(candidates, tokenCandidate{token: tok, username: uname, botID: bid})
	}

	if strings.TrimSpace(app.BotID) != "" {
		if b, bOk := s.store.GetBot(app.BotID); bOk {
			addCand(b.Token, b.Username, b.ID)
		}
	}
	if app.OwnerTGID != 0 {
		for _, ob := range s.store.ListBotsByOwnerTGID(app.OwnerTGID) {
			addCand(ob.Token, ob.Username, ob.ID)
		}
	}
	addCand(s.cfg.MainBotToken, s.cfg.MainBotUsername, "")

	var verified *miniapp.VerifiedInitData
	var matched tokenCandidate
	var lastErr error
	for _, cand := range candidates {
		v, vErr := miniapp.VerifyTelegramInitData(req.InitData, cand.token, 24*time.Hour)
		if vErr == nil {
			verified = v
			matched = cand
			break
		}
		lastErr = vErr
	}
	if verified == nil {
		log.Printf("[miniapp-auth] verify failed for slug=%s candidates=%d err=%v", slug, len(candidates), lastErr)
		writeError(w, http.StatusUnauthorized, "Недействительная или просроченная подпись Telegram initData")
		return
	}

	// Block banned CRM end-users of the bound/matched bot
	checkBotID := strings.TrimSpace(app.BotID)
	if checkBotID == "" {
		checkBotID = matched.botID
	}
	if checkBotID != "" && verified.User != nil {
		if eu, euOk := s.store.GetBotEndUser(checkBotID, verified.User.ID); euOk && eu.IsBanned {
			writeError(w, http.StatusForbidden, "Доступ ограничен владельцем бота")
			return
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"user":         verified.User,
		"bot_username": matched.username,
		"verified_at":  time.Now().UTC().Format(time.RFC3339),
	})
}

// POST /api/v1/bots/{id}/bind-miniapp
// Binds (or unbinds when miniapp_id == "") a Mini App to a specific Bot.
func (s *Server) handleBindMiniAppToBot(w http.ResponseWriter, r *http.Request) {
	u, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	botID := strings.TrimSpace(r.PathValue("id"))
	bot, exists := s.store.GetBot(botID)
	if !exists {
		writeError(w, http.StatusNotFound, "Бот не найден")
		return
	}
	isAdmin := u.IsAdmin || u.TGID == s.cfg.AdminTGID
	if bot.OwnerID != u.ID && !isAdmin {
		writeError(w, http.StatusForbidden, "Нет доступа к этому боту")
		return
	}

	var req struct {
		MiniAppID string `json:"miniapp_id"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 8*1024)).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный JSON")
		return
	}

	mappID := strings.TrimSpace(req.MiniAppID)
	if mappID == "" {
		// Unbind any miniapps linked to this bot
		for _, m := range s.store.ListMiniAppsForUser(u.ID, isAdmin) {
			if m.BotID == botID {
				cp := m
				cp.BotID = ""
				_, _ = s.store.SaveMiniApp(&cp)
			}
		}
		bot.Settings.MiniAppSlug = ""
		bot.MiniAppURL = ""
		updated, err := s.store.CreateOrUpdateBot(bot)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "bot": updated})
		return
	}

	var target *store.MiniApp
	for _, m := range s.store.ListMiniAppsForUser(u.ID, isAdmin) {
		if m.ID == mappID || m.Slug == mappID {
			cp := m
			target = &cp
			break
		}
	}
	if target == nil {
		writeError(w, http.StatusNotFound, "Mini App не найден")
		return
	}

	target.BotID = botID
	savedApp, err := s.store.SaveMiniApp(target)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	bot.Settings.MiniAppSlug = savedApp.Slug
	bot.MiniAppURL = savedApp.PublicURL
	updatedBot, err := s.store.CreateOrUpdateBot(bot)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"bot":     updatedBot,
		"miniapp": savedApp,
	})
}
