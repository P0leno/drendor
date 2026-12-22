package store

import (
	"fmt"
	"strings"
	"time"
)

type AIConfig struct {
	Provider string `json:"provider,omitempty"` // "platform" | "openai" | "openrouter" | "deepseek" | "gemini" | "custom"
	APIURL   string `json:"api_url,omitempty"`
	APIKey   string `json:"api_key,omitempty"`
	Model    string `json:"model,omitempty"`
}

func MaskAPIKey(key string) string {
	k := strings.TrimSpace(key)
	if k == "" {
		return ""
	}
	if len(k) <= 8 {
		return "***"
	}
	if len(k) <= 12 {
		return k[:3] + "..." + k[len(k)-3:]
	}
	return k[:6] + "..." + k[len(k)-4:]
}

type User struct {
	ID            string      `json:"id"`
	TGID          int64       `json:"tg_id"`
	Username      string      `json:"username"`
	FirstName     string      `json:"first_name"`
	LastName      string      `json:"last_name,omitempty"`
	IsAdmin       bool        `json:"is_admin"`
	Plan          string      `json:"plan"` // "free" | "pro" | "miniapp_pro" | "max"
	PlanExpiresAt string      `json:"plan_expires_at,omitempty"`
	BalanceRub    float64     `json:"balance_rub"`
	BalanceStars  int         `json:"balance_stars"`
	EarnedStars   int         `json:"earned_stars"`
	EarnedRub     float64     `json:"earned_rub"`
	AICredits     int         `json:"ai_credits"`
	AIConfig      AIConfig    `json:"ai_config,omitempty"`
	SavedEmojis   []EmojiItem `json:"saved_emojis"`
	SavedPacks    []string    `json:"saved_packs"`
	CreatedAt     time.Time   `json:"created_at"`
	UpdatedAt     time.Time   `json:"updated_at"`
}

type Session struct {
	Token     string    `json:"token"`
	UserID    string    `json:"user_id"`
	CreatedAt time.Time `json:"created_at"`
	ExpiresAt time.Time `json:"expires_at"`
}

type LoginChallenge struct {
	ID          string    `json:"challenge_id"`
	Code        string    `json:"code"`
	Status      string    `json:"status"` // "pending" | "confirmed" | "expired"
	BotUsername string    `json:"bot_username"`
	DeepLink    string    `json:"deep_link"`
	AccessToken string    `json:"access_token,omitempty"`
	UserID      string    `json:"user_id,omitempty"`
	CreatedAt   time.Time `json:"created_at"`
	ExpiresAt   time.Time `json:"expires_at"`
}

type Position struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type FlowButton struct {
	ID                string `json:"id"`
	Text              string `json:"text"`
	Kind              string `json:"kind"` // "next" | "url" | "webapp" | "pay_stars"
	URL               string `json:"url,omitempty"`
	StarsPrice        int    `json:"stars_price,omitempty"`
	StarsAmount       int    `json:"stars_amount,omitempty"`
	Payload           string `json:"payload,omitempty"`
	Style             string `json:"style,omitempty"`                  // "" | "primary" | "success" | "danger"
	IconCustomEmojiID string `json:"icon_custom_emoji_id,omitempty"`   // Telegram Premium custom emoji ID for inline button
	IconEmoji         string `json:"icon_emoji,omitempty"`             // Fallback Unicode glyph shown in web preview/simulator
}

type FlowNodeData struct {
	Label   string `json:"label"`
	Trigger string `json:"trigger,omitempty"`

	// 2. message node
	Text           string       `json:"text,omitempty"`
	PhotoURL       string       `json:"photo_url,omitempty"`
	MediaURL       string       `json:"media_url,omitempty"`
	MediaKind      string       `json:"media_kind,omitempty"` // "photo" | "video" | "document"
	ProtectContent bool         `json:"protect_content,omitempty"`
	RequestContact bool         `json:"request_contact,omitempty"`
	EffectID       string       `json:"effect_id,omitempty"`
	Buttons        []FlowButton `json:"buttons,omitempty"`

	// 3. input node
	PromptText     string `json:"prompt_text,omitempty"`
	Variable       string `json:"variable,omitempty"`
	InputKind      string `json:"input_kind,omitempty"` // "text" | "contact" | "photo"
	ForwardToOwner bool   `json:"forward_to_owner,omitempty"`
	AsTicket       bool   `json:"as_ticket,omitempty"`

	// 4. condition node
	Check           string `json:"check,omitempty"` // "sub_channel" | "has_tag" | "min_referrals" | "is_pro" | "text_contains" | "var_equals"
	ChannelUsername string `json:"channel_username,omitempty"`
	TagName         string `json:"tag_name,omitempty"`
	MinReferrals    int    `json:"min_referrals,omitempty"`
	Value           string `json:"value,omitempty"`

	// 5. delay node
	DelaySeconds int  `json:"delay_seconds,omitempty"`
	ShowTyping   bool `json:"show_typing,omitempty"`

	// 6. payment node
	ProductTitle   string   `json:"product_title,omitempty"`
	ProductDesc    string   `json:"product_desc,omitempty"`
	StarsAmount    int      `json:"stars_amount,omitempty"`
	RubAmount      int      `json:"rub_amount,omitempty"`
	PayProviders   []string `json:"pay_providers,omitempty"`
	CryptoAsset    string   `json:"crypto_asset,omitempty"`
	CryptoAmount   string   `json:"crypto_amount,omitempty"`
	CryptoBotToken string   `json:"cryptobot_token,omitempty"`
	XRocketAPIKey  string   `json:"xrocket_api_key,omitempty"`
	SBPPayURL      string   `json:"sbp_pay_url,omitempty"`

	// 7. delivery node
	DeliveryMode string   `json:"delivery_mode,omitempty"` // "stock_list" | "reusable"
	StockItems   []string `json:"stock_items,omitempty"`
	DeliveryText string   `json:"delivery_text,omitempty"`

	// 8. tag_crm node
	AddTag           string `json:"add_tag,omitempty"`
	RemoveTag        string `json:"remove_tag,omitempty"`
	PointsDelta      int    `json:"points_delta,omitempty"`
	SendReferralCard bool   `json:"send_referral_card,omitempty"`

	// 9. random node
	ChancePercent int `json:"chance_percent,omitempty"`

	// 10. webhook node
	NotifyOwner   bool   `json:"notify_owner,omitempty"`
	NoteTemplate  string `json:"note_template,omitempty"`
	WebhookURL    string `json:"webhook_url,omitempty"`
	WebhookMethod string `json:"webhook_method,omitempty"` // "POST" | "GET"

	// 11. ai node
	SystemPrompt  string  `json:"system_prompt,omitempty"`
	KnowledgeBase string  `json:"knowledge_base,omitempty"`
	ModelHint     string  `json:"model_hint,omitempty"`
	AIProvider    string  `json:"ai_provider,omitempty"`    // "platform" | "openai" | "openrouter" | "deepseek" | "gemini" | "custom"
	AIAPIURL      string  `json:"ai_api_url,omitempty"`
	AIAPIKey      string  `json:"ai_api_key,omitempty"`
	AIModel       string  `json:"ai_model,omitempty"`
	AITemperature float64 `json:"ai_temperature,omitempty"` // 0.0 - 1.5, default 0.7
	AIMaxHistory  int     `json:"ai_max_history,omitempty"` // 0 - 20, default 8

	// 12. anon_hub node
	RevealPriceStars int    `json:"reveal_price_stars,omitempty"`
	WelcomeAnonText  string `json:"welcome_anon_text,omitempty"`
	IntroText        string `json:"intro_text,omitempty"`

	// 13. db_action node
	DBTable      string `json:"db_table,omitempty"`
	DBOp         string `json:"db_op,omitempty"` // "insert" | "find_latest" | "count"
	DBFieldKey   string `json:"db_field_key,omitempty"`
	DBFieldValue string `json:"db_field_value,omitempty"`
	OnlyMyRows   bool   `json:"only_my_rows,omitempty"`
	ResultVar    string `json:"result_var,omitempty"`

	// 14. channel_post node
	ChannelTarget     string `json:"channel_target,omitempty"`
	PostMode          string `json:"post_mode,omitempty"` // "moderation" | "direct"
	PostTemplate      string `json:"post_template,omitempty"`
	AnonTemplate      string `json:"anon_template,omitempty"`
	ChannelButtonText string `json:"channel_button_text,omitempty"`
}

type FlowNode struct {
	ID       string       `json:"id"`
	Type     string       `json:"type"` // "start"|"message"|"input"|"condition"|"delay"|"payment"|"delivery"|"tag_crm"|"random"|"webhook"|"ai"|"anon_hub"
	Position Position     `json:"position"`
	Data     FlowNodeData `json:"data"`
}

type FlowEdge struct {
	ID           string  `json:"id"`
	Source       string  `json:"source"`
	SourceHandle string  `json:"sourceHandle"` // "out" | "btn:<id>" | "yes" | "no" | "paid" | "cancel" | "empty" | "win" | "lose" | "err"
	Target       string  `json:"target"`
	TargetHandle string  `json:"targetHandle,omitempty"`
	Color        string  `json:"color,omitempty"`
	PathStyle    string  `json:"pathStyle,omitempty"` // "smoothstep" | "bezier" | "straight"
	Animated     bool    `json:"animated,omitempty"`
	Label        string  `json:"label,omitempty"`
	StrokeWidth  float64 `json:"strokeWidth,omitempty"`
}

type FlowGraph struct {
	Nodes []FlowNode `json:"nodes"`
	Edges []FlowEdge `json:"edges"`
}

type KeywordTrigger struct {
	ID           string `json:"id"`
	Keyword      string `json:"keyword"`
	MatchMode    string `json:"match_mode"` // "contains" | "exact" | "starts_with"
	TargetNodeID string `json:"target_node_id,omitempty"`
	ReplyText    string `json:"reply_text,omitempty"`
}

type BotPaymentConfig struct {
	CryptoBotToken     string `json:"cryptobot_token"`
	CryptoBotTestnet   bool   `json:"cryptobot_testnet"`
	XRocketAPIKey      string `json:"xrocket_api_key"`
	SBPPayURL          string `json:"sbp_pay_url"`
	DefaultCryptoAsset string `json:"default_crypto_asset"`
}

type PlatformPaymentConfig struct {
	CryptoBotToken     string    `json:"cryptobot_token"`
	CryptoBotTestnet   bool      `json:"cryptobot_testnet"`
	XRocketAPIKey      string    `json:"xrocket_api_key"`
	SBPPayURL          string    `json:"sbp_pay_url"`
	DefaultCryptoAsset string    `json:"default_crypto_asset,omitempty"`
	UpdatedAt          time.Time `json:"updated_at,omitempty"`
}

type PlatformPaymentConfigView struct {
	HasCryptoBotToken    bool      `json:"has_cryptobot_token"`
	CryptoBotTokenMasked string    `json:"cryptobot_token_masked"`
	CryptoBotTestnet     bool      `json:"cryptobot_testnet"`
	HasXRocketAPIKey     bool      `json:"has_xrocket_api_key"`
	XRocketAPIKeyMasked  string    `json:"xrocket_api_key_masked"`
	HasSBPPayURL         bool      `json:"has_sbp_pay_url"`
	SBPPayURL            string    `json:"sbp_pay_url"`
	DefaultCryptoAsset   string    `json:"default_crypto_asset"`
	UpdatedAt            time.Time `json:"updated_at,omitempty"`
}

func (c PlatformPaymentConfig) MaskedView() PlatformPaymentConfigView {
	asset := strings.ToUpper(strings.TrimSpace(c.DefaultCryptoAsset))
	if asset == "" {
		asset = "USDT"
	}
	return PlatformPaymentConfigView{
		HasCryptoBotToken:    strings.TrimSpace(c.CryptoBotToken) != "",
		CryptoBotTokenMasked: MaskAPIKey(c.CryptoBotToken),
		CryptoBotTestnet:     c.CryptoBotTestnet,
		HasXRocketAPIKey:     strings.TrimSpace(c.XRocketAPIKey) != "",
		XRocketAPIKeyMasked:  MaskAPIKey(c.XRocketAPIKey),
		HasSBPPayURL:         strings.TrimSpace(c.SBPPayURL) != "",
		SBPPayURL:            strings.TrimSpace(c.SBPPayURL),
		DefaultCryptoAsset:   asset,
		UpdatedAt:            c.UpdatedAt,
	}
}

type BotSettings struct {
	AISystemPrompt       string           `json:"ai_system_prompt"`
	AIKnowledgeBase      string           `json:"ai_knowledge_base"`
	SupportChatID        int64            `json:"-"`
	SupportChatIDStr     string           `json:"support_chat_id"`
	MandatoryChannel     string           `json:"mandatory_channel"`
	TargetChannel        string           `json:"target_channel"`
	AdsEnabled           bool             `json:"ads_enabled"`
	AnonRevealStars      int              `json:"anon_reveal_stars"`
	AnonRevealPriceStars int              `json:"anon_reveal_price_stars"`
	WelcomeEffectID      string           `json:"welcome_effect_id,omitempty"`
	MiniAppSlug          string           `json:"miniapp_slug,omitempty"`
	Payments             BotPaymentConfig `json:"payments"`
}

type BotStats struct {
	TotalMessages int `json:"total_messages"`
	TotalUsers    int `json:"total_users"`
	AnonQuestions int `json:"anon_questions"`
	AnonReveals   int `json:"anon_reveals"`
	TicketsCount  int `json:"tickets_count"`
	AIReplies     int `json:"ai_replies"`
	StarsEarned   int `json:"stars_earned"`
}

type Bot struct {
	ID                   string           `json:"id"`
	OwnerID              string           `json:"owner_id"`
	OwnerTGID            int64            `json:"owner_tg_id"`
	Token                string           `json:"token"`
	TGBotID              int64            `json:"tg_bot_id"`
	Username             string           `json:"username"`
	Name                 string           `json:"name"`
	PresetID             string           `json:"preset_id"`
	Status               string           `json:"status"` // "running" | "stopped" | "error"
	IsActive             bool             `json:"is_active"`
	Mode                 string           `json:"mode"` // "polling" | "webhook"
	Plan                 string           `json:"plan"` // "trial" | "free_ads" | "pro" | "miniapp_pro" | "max"
	TrialEndsAt          time.Time        `json:"trial_ends_at"`
	TrialExpiredNotified bool             `json:"trial_expired_notified"`
	PlanExpiresAt        string           `json:"plan_expires_at,omitempty"`
	AdsEnabled           bool             `json:"ads_enabled"`
	AICredits            int              `json:"ai_credits"`
	WebhookSecret        string           `json:"webhook_secret"`
	MiniAppURL           string           `json:"miniapp_url"`
	Settings             BotSettings      `json:"settings"`
	Flow                 FlowGraph        `json:"flow"`
	Triggers             []KeywordTrigger `json:"triggers"`
	Stats                BotStats         `json:"stats"`
	CreatedAt            time.Time        `json:"created_at"`
	UpdatedAt            time.Time        `json:"updated_at"`
}

type BotView struct {
	ID                string           `json:"id"`
	OwnerID           string           `json:"owner_id"`
	OwnerTGID         int64            `json:"owner_tg_id"`
	TGBotID           int64            `json:"tg_bot_id"`
	Username          string           `json:"username"`
	Name              string           `json:"name"`
	TokenMasked       string           `json:"token_masked"`
	PresetID          string           `json:"preset_id"`
	Status            string           `json:"status"`
	IsActive          bool             `json:"is_active"`
	IsRunning         bool             `json:"is_running"`
	Mode              string           `json:"mode"`
	Plan              string           `json:"plan"`
	PlanMode          string           `json:"plan_mode"`
	TrialEndsAt       time.Time        `json:"trial_ends_at"`
	TrialDaysLeft     int              `json:"trial_days_left"`
	PlanExpiresAt     string           `json:"plan_expires_at,omitempty"`
	AdsEnabled        bool             `json:"ads_enabled"`
	AICredits         int              `json:"ai_credits"`
	MiniAppURL        string           `json:"miniapp_url"`
	Settings          BotSettings      `json:"settings"`
	Flow              FlowGraph        `json:"flow"`
	Triggers          []KeywordTrigger `json:"triggers"`
	Stats             BotStats         `json:"stats"`
	EndUsersCount     int              `json:"end_users_count"`
	AnonMessagesCount int              `json:"anon_messages_count"`
	RevenueStars      int              `json:"revenue_stars"`
	CreatedAt         time.Time        `json:"created_at"`
	UpdatedAt         time.Time        `json:"updated_at"`
}

func MaskToken(tok string) string {
	if len(tok) <= 12 {
		return "***"
	}
	colon := strings.IndexByte(tok, ':')
	if colon > 0 && len(tok) > colon+7 {
		return tok[:colon+4] + "..." + tok[len(tok)-4:]
	}
	return tok[:6] + "..." + tok[len(tok)-4:]
}

func (b *Bot) IsPaidPlan() bool {
	switch b.Plan {
	case "pro", "miniapp_pro", "max":
		return true
	default:
		return false
	}
}

func (b *Bot) ShouldShowAds() bool {
	if b.IsPaidPlan() {
		return false
	}
	return b.Plan == "free_ads" || b.AdsEnabled
}

func (b *Bot) ToView(endUsersCount, anonCount int) BotView {
	daysLeft := 0
	if b.Plan == "trial" && !b.TrialEndsAt.IsZero() {
		rem := time.Until(b.TrialEndsAt)
		if rem > 0 {
			daysLeft = int((rem + 23*time.Hour) / (24 * time.Hour))
		}
	}
	stats := b.Stats
	if endUsersCount > stats.TotalUsers {
		stats.TotalUsers = endUsersCount
	}
	settings := b.Settings
	if settings.AnonRevealStars <= 0 && settings.AnonRevealPriceStars > 0 {
		settings.AnonRevealStars = settings.AnonRevealPriceStars
	}
	if settings.AnonRevealStars <= 0 {
		settings.AnonRevealStars = 49
	}
	settings.AnonRevealPriceStars = settings.AnonRevealStars
	if settings.SupportChatIDStr == "" && settings.SupportChatID != 0 {
		settings.SupportChatIDStr = fmt.Sprintf("%d", settings.SupportChatID)
	}
	if strings.TrimSpace(settings.Payments.DefaultCryptoAsset) == "" {
		settings.Payments.DefaultCryptoAsset = "USDT"
	}
	settings.AdsEnabled = b.ShouldShowAds()

	triggers := b.Triggers
	if triggers == nil {
		triggers = []KeywordTrigger{}
	}

	return BotView{
		ID:                b.ID,
		OwnerID:           b.OwnerID,
		OwnerTGID:         b.OwnerTGID,
		TGBotID:           b.TGBotID,
		Username:          b.Username,
		Name:              b.Name,
		TokenMasked:       MaskToken(b.Token),
		PresetID:          b.PresetID,
		Status:            b.Status,
		IsActive:          b.IsActive,
		IsRunning:         b.IsActive && b.Status == "running",
		Mode:              b.Mode,
		Plan:              b.Plan,
		PlanMode:          b.Plan,
		TrialEndsAt:       b.TrialEndsAt,
		TrialDaysLeft:     daysLeft,
		PlanExpiresAt:     b.PlanExpiresAt,
		AdsEnabled:        b.ShouldShowAds(),
		AICredits:         b.AICredits,
		MiniAppURL:        b.MiniAppURL,
		Settings:          settings,
		Flow:              b.Flow,
		Triggers:          triggers,
		Stats:             stats,
		EndUsersCount:     endUsersCount,
		AnonMessagesCount: anonCount,
		RevenueStars:      stats.StarsEarned,
		CreatedAt:         b.CreatedAt,
		UpdatedAt:         b.UpdatedAt,
	}
}

type AIChatTurn struct {
	Role    string `json:"role"`    // "user" | "assistant"
	Content string `json:"content"`
}

type EndUserSessionState struct {
	CurrentNodeID      string            `json:"current_node_id,omitempty"`
	WaitingInputNodeID string            `json:"waiting_input_node_id,omitempty"`
	AnonTargetTGID     int64             `json:"anon_target_tg_id,omitempty"`
	ReplyToAnonID      string            `json:"reply_to_anon_id,omitempty"`
	ReplyToTicketID    string            `json:"reply_to_ticket_id,omitempty"`
	Variables          map[string]string `json:"variables,omitempty"`
	AIHistory          []AIChatTurn      `json:"ai_history,omitempty"`
}

type BotEndUser struct {
	ID             string              `json:"id"` // "<bot_id>:<tg_id>"
	BotID          string              `json:"bot_id"`
	TGID           int64               `json:"tg_id"`
	Username       string              `json:"username"`
	FirstName      string              `json:"first_name"`
	LastName       string              `json:"last_name,omitempty"`
	Tags           []string            `json:"tags"`
	Points         int                 `json:"points"`
	ReferredBy     int64               `json:"referred_by,omitempty"`
	ReferralsCount int                 `json:"referrals_count"`
	Variables      map[string]string   `json:"variables"`
	IsBanned       bool                `json:"is_banned"`
	State          EndUserSessionState `json:"state"`
	MessagesCount  int                 `json:"messages_count"`
	FirstSeenAt    time.Time           `json:"first_seen_at"`
	LastSeenAt     time.Time           `json:"last_seen_at"`
}

type AnonMessage struct {
	ID               string    `json:"id"`
	BotID            string    `json:"bot_id"`
	RecipientTGID    int64     `json:"recipient_tg_id"`
	SenderTGID       int64     `json:"sender_tg_id,omitempty"`
	SenderUsername   string    `json:"sender_username,omitempty"`
	SenderFirstName  string    `json:"sender_first_name"`
	Text             string    `json:"text"`
	IsRevealed       bool      `json:"is_revealed"`
	RevealPriceStars int       `json:"reveal_price_stars"`
	RepliedText      string    `json:"replied_text,omitempty"`
	CreatedAt        time.Time `json:"created_at"`
}

func (m AnonMessage) Sanitized(canSeeSender bool) AnonMessage {
	if m.IsRevealed || canSeeSender {
		m.IsRevealed = true
		return m
	}
	m.SenderTGID = 0
	m.SenderUsername = ""
	m.SenderFirstName = "Скрытый отправитель"
	return m
}

type SupportTicket struct {
	ID        string    `json:"id"`
	Number    int       `json:"number"`
	BotID     string    `json:"bot_id"`
	UserTGID  int64     `json:"user_tg_id"`
	Username  string    `json:"username"`
	FirstName string    `json:"first_name"`
	Text      string    `json:"text"`
	Status    string    `json:"status"` // "open" | "answered" | "closed"
	ReplyText string    `json:"reply_text,omitempty"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type EmojiItem struct {
	CustomEmojiID string `json:"custom_emoji_id"`
	Emoji         string `json:"emoji"`
	FileID        string `json:"file_id"`
	ThumbURL      string `json:"thumb_url"`
	IsAnimated    bool   `json:"is_animated"`
	IsVideo       bool   `json:"is_video"`
	PackName      string `json:"pack_name,omitempty"`
}

type EmojiPack struct {
	Name      string      `json:"name"`
	Title     string      `json:"title"`
	Emojis    []EmojiItem `json:"emojis"`
	UpdatedAt time.Time   `json:"updated_at"`
}

type MiniApp struct {
	ID                string         `json:"id"`
	OwnerID           string         `json:"owner_id"`
	OwnerTGID         int64          `json:"owner_tg_id"`
	BotID             string         `json:"bot_id"`
	Slug              string         `json:"slug"`
	IsCustomSubdomain bool           `json:"is_custom_subdomain"`
	IsCustom          bool           `json:"is_custom"`
	Title             string         `json:"title"`
	MiniAppTitle      string         `json:"miniapp_title"`
	TemplateID        string         `json:"template_id"` // "bio" | "shop" | "wheel" | "booking" | "custom_html"
	Config            map[string]any `json:"config"`
	HTMLContent       string         `json:"html_content,omitempty"`
	FullDomain        string         `json:"full_domain"`
	PublicURL         string         `json:"public_url"`
	PreviewURL        string         `json:"preview_url"`
	LocalURL          string         `json:"local_url"`
	DNSStatus         string         `json:"dns_status"` // "synced" | "wildcard" | "local_ready"
	CFSynced          bool           `json:"cf_synced"`
	CFRecordID        string         `json:"cf_record_id,omitempty"`
	Visits            int            `json:"visits"`
	CreatedAt         time.Time      `json:"created_at"`
	UpdatedAt         time.Time      `json:"updated_at"`
}

type AdCampaign struct {
	ID             string    `json:"id"`
	Title          string    `json:"title"`
	TextHTML       string    `json:"text_html"`
	ButtonText     string    `json:"button_text"`
	ButtonURL      string    `json:"button_url"`
	SponsorChannel string    `json:"sponsor_channel,omitempty"`
	Placement      string    `json:"placement"` // "footer" | "op" | "both"
	IsActive       bool      `json:"is_active"`
	Impressions    int       `json:"impressions"`
	BroadcastSent  int       `json:"broadcast_sent"`
	CreatedAt      time.Time `json:"created_at"`
}

type PaymentOrder struct {
	ID                string    `json:"id"`
	UserID            string    `json:"user_id"`
	UserTGID          int64     `json:"user_tg_id"`
	BotID             string    `json:"bot_id,omitempty"`
	AnonMsgID         string    `json:"anon_msg_id,omitempty"`
	Kind              string    `json:"kind"` // "plan_upgrade" | "anon_reveal" | "topup_ai" | "shop_order" | "ai_architect"
	Plan              string    `json:"plan,omitempty"`
	Months            int       `json:"months,omitempty"`
	Method            string    `json:"method"` // "stars" | "cryptobot" | "xrocket" | "sbp" | "balance"
	AmountRub         float64   `json:"amount_rub"`
	AmountStars       int       `json:"amount_stars"`
	CryptoAsset       string    `json:"crypto_asset,omitempty"`
	CryptoAmount      string    `json:"crypto_amount,omitempty"`
	Status            string    `json:"status"` // "pending" | "paid" | "expired"
	InvoiceURL        string    `json:"invoice_url,omitempty"`
	ExternalInvoiceID string    `json:"external_invoice_id,omitempty"`
	PayURL            string    `json:"pay_url,omitempty"`
	CreatedAt         time.Time `json:"created_at"`
}

type Preset struct {
	ID           string    `json:"id"`
	Name         string    `json:"name"`
	Badge        string    `json:"badge"`
	Icon         string    `json:"icon"`
	Description  string    `json:"description"`
	Category     string    `json:"category"`
	MonetizeHint string    `json:"monetize_hint"`
	DefaultFlow  FlowGraph `json:"default_flow"`
}

type MainBotChatState struct {
	Step               string `json:"step,omitempty"` // "" | "await_token" | "await_preset"
	PendingToken       string `json:"pending_token,omitempty"`
	PendingBotUsername string `json:"pending_bot_username,omitempty"`
	PendingBotName     string `json:"pending_bot_name,omitempty"`
	PendingBotTGID     int64  `json:"pending_bot_tg_id,omitempty"`
}

type BotDBRow struct {
	ID        string            `json:"id"`
	BotID     string            `json:"bot_id"`
	Table     string            `json:"table"`
	UserTGID  int64             `json:"user_tg_id"`
	UserName  string            `json:"user_name"`
	Data      map[string]string `json:"data"`
	CreatedAt time.Time         `json:"created_at"`
	UpdatedAt time.Time         `json:"updated_at"`
}

type BotDBTableView struct {
	Name     string     `json:"name"`
	RowCount int        `json:"row_count"`
	Columns  []string   `json:"columns"`
	Rows     []BotDBRow `json:"rows"`
}

type ChannelPost struct {
	ID             string    `json:"id"`
	BotID          string    `json:"bot_id"`
	Channel        string    `json:"channel"`
	AuthorTGID     int64     `json:"author_tg_id"`
	AuthorName     string    `json:"author_name"`
	AuthorUsername string    `json:"author_username"`
	Text           string    `json:"text"`
	PostTemplate   string    `json:"post_template,omitempty"`
	AnonTemplate   string    `json:"anon_template,omitempty"`
	PhotoURL       string    `json:"photo_url,omitempty"`
	ButtonText     string    `json:"button_text,omitempty"`
	ButtonURL      string    `json:"button_url,omitempty"`
	Status         string    `json:"status"` // "pending" | "published" | "rejected"
	IsAnonymous    bool      `json:"is_anonymous"`
	TGMessageID    int       `json:"tg_message_id,omitempty"`
	TelegramNote   string    `json:"telegram_note,omitempty"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}
