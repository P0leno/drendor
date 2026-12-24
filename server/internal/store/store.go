package store

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

var (
	ErrNotFound            = errors.New("not found")
	ErrUnauthorized        = errors.New("unauthorized")
	ErrForbidden           = errors.New("forbidden")
	ErrConflict            = errors.New("conflict")
	ErrInsufficientBalance = errors.New("insufficient balance")
)

type dbSnapshot struct {
	Users            map[string]*User           `json:"users"`
	Sessions         map[string]Session         `json:"sessions"`
	Challenges       map[string]*LoginChallenge `json:"challenges"`
	Bots             map[string]*Bot            `json:"bots"`
	BotEndUsers      map[string]*BotEndUser     `json:"bot_end_users"`
	BotDBRows        map[string]*BotDBRow       `json:"bot_db_rows"`
	ChannelPosts     map[string]*ChannelPost    `json:"channel_posts"`
	AnonMessages     map[string]*AnonMessage    `json:"anon_messages"`
	Tickets          map[string]*SupportTicket  `json:"tickets"`
	EmojiPacks       map[string]*EmojiPack      `json:"emoji_packs"`
	MiniApps         map[string]*MiniApp        `json:"miniapps"`
	AdCampaigns      map[string]*AdCampaign     `json:"ad_campaigns"`
	Orders           map[string]*PaymentOrder   `json:"orders"`
	MainBotStates    map[int64]MainBotChatState `json:"main_bot_states"`
	PlatformPayments PlatformPaymentConfig      `json:"platform_payments"`
	NextTicketNumber int                        `json:"next_ticket_number"`
	RevenueRub       float64                    `json:"revenue_rub"`
	RevenueStars     int                        `json:"revenue_stars"`
}

type Store struct {
	mu               sync.RWMutex
	filePath         string
	dataDir          string
	db               dbSnapshot
	endUserCounts    map[string]int
	endUsersByBot    map[string]map[string]*BotEndUser

	flushCh chan struct{}
	stopCh  chan struct{}
	doneCh  chan struct{}
	dirty   bool
	flushMu sync.Mutex
}

func Open(dataDir string) (*Store, error) {
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		return nil, fmt.Errorf("mkdir data dir: %w", err)
	}
	if err := os.MkdirAll(filepath.Join(dataDir, "miniapps"), 0o755); err != nil {
		return nil, fmt.Errorf("mkdir miniapps dir: %w", err)
	}
	if err := os.MkdirAll(filepath.Join(dataDir, "emoji_cache"), 0o755); err != nil {
		return nil, fmt.Errorf("mkdir emoji_cache dir: %w", err)
	}

	fp := filepath.Join(dataDir, "drendor_db.json")
	s := &Store{
		filePath:      fp,
		dataDir:       dataDir,
		db:            emptySnapshot(),
		endUserCounts: make(map[string]int),
		flushCh:       make(chan struct{}, 1),
		stopCh:        make(chan struct{}),
		doneCh:        make(chan struct{}),
	}

	raw, err := os.ReadFile(fp)
	if err == nil && len(raw) > 0 {
		if uErr := json.Unmarshal(raw, &s.db); uErr != nil {
			return nil, fmt.Errorf("unmarshal db %s: %w", fp, uErr)
		}
		s.ensureMapsLocked()
	} else if err != nil && !os.IsNotExist(err) {
		return nil, fmt.Errorf("read db %s: %w", fp, err)
	}

	s.rebuildEndUserCountsLocked()
	go s.backgroundLoop()
	return s, nil
}

func (s *Store) rebuildEndUserCountsLocked() {
	s.endUserCounts = make(map[string]int, len(s.db.Bots))
	s.endUsersByBot = make(map[string]map[string]*BotEndUser, len(s.db.Bots))
	for k, eu := range s.db.BotEndUsers {
		s.endUserCounts[eu.BotID]++
		if s.endUsersByBot[eu.BotID] == nil {
			s.endUsersByBot[eu.BotID] = make(map[string]*BotEndUser)
		}
		s.endUsersByBot[eu.BotID][k] = eu
	}
}

func (s *Store) indexEndUserLocked(key string, eu *BotEndUser) {
	if s.endUsersByBot == nil {
		s.endUsersByBot = make(map[string]map[string]*BotEndUser)
	}
	if s.endUsersByBot[eu.BotID] == nil {
		s.endUsersByBot[eu.BotID] = make(map[string]*BotEndUser)
	}
	if _, existed := s.endUsersByBot[eu.BotID][key]; !existed {
		if s.endUserCounts == nil {
			s.endUserCounts = make(map[string]int)
		}
		s.endUserCounts[eu.BotID]++
	}
	s.endUsersByBot[eu.BotID][key] = eu
}

func (s *Store) backgroundLoop() {
	defer close(s.doneCh)
	gcTicker := time.NewTicker(5 * time.Minute)
	defer gcTicker.Stop()

	var debounce *time.Timer
	var debounceC <-chan time.Time

	for {
		select {
		case <-s.stopCh:
			if debounce != nil {
				debounce.Stop()
			}
			_ = s.Flush()
			return
		case <-s.flushCh:
			if debounce == nil {
				debounce = time.NewTimer(250 * time.Millisecond)
				debounceC = debounce.C
			}
		case <-debounceC:
			debounce = nil
			debounceC = nil
			_ = s.Flush()
		case <-gcTicker.C:
			s.PurgeExpiredTTL()
		}
	}
}

// PurgeExpiredTTL removes expired login sessions and challenges to prevent unbounded memory growth.
func (s *Store) PurgeExpiredTTL() int {
	now := time.Now().UTC()
	s.mu.Lock()
	removed := 0
	for k, sess := range s.db.Sessions {
		if !sess.ExpiresAt.IsZero() && now.After(sess.ExpiresAt) {
			delete(s.db.Sessions, k)
			removed++
		}
	}
	for k, ch := range s.db.Challenges {
		if (!ch.ExpiresAt.IsZero() && now.After(ch.ExpiresAt)) ||
			(ch.ExpiresAt.IsZero() && !ch.CreatedAt.IsZero() && now.Sub(ch.CreatedAt) > 15*time.Minute) {
			delete(s.db.Challenges, k)
			removed++
		}
	}
	if removed > 0 {
		s.dirty = true
		s.signalFlushLocked()
	}
	s.mu.Unlock()
	return removed
}

func (s *Store) signalFlushLocked() {
	if s.flushCh == nil {
		return
	}
	select {
	case s.flushCh <- struct{}{}:
	default:
	}
}

// Flush atomically writes the current compact JSON snapshot to disk if dirty.
// Serialization happens under a read-lock; disk I/O runs completely outside s.mu.
func (s *Store) Flush() error {
	s.flushMu.Lock()
	defer s.flushMu.Unlock()

	s.mu.RLock()
	if !s.dirty {
		s.mu.RUnlock()
		return nil
	}
	raw, err := json.Marshal(&s.db)
	s.mu.RUnlock()
	if err != nil {
		return err
	}

	tmp := fmt.Sprintf("%s.tmp.%s", s.filePath, RandomHex(4))
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	if err := os.Rename(tmp, s.filePath); err != nil {
		_ = os.Remove(tmp)
		return err
	}

	s.mu.Lock()
	s.dirty = false
	s.mu.Unlock()
	return nil
}

// Close flushes all pending writes and stops background goroutines cleanly.
func (s *Store) Close() error {
	if s.stopCh == nil {
		return s.Flush()
	}
	select {
	case <-s.stopCh:
	default:
		close(s.stopCh)
	}
	<-s.doneCh
	return nil
}

func emptySnapshot() dbSnapshot {
	return dbSnapshot{
		Users:            make(map[string]*User),
		Sessions:         make(map[string]Session),
		Challenges:       make(map[string]*LoginChallenge),
		Bots:             make(map[string]*Bot),
		BotEndUsers:      make(map[string]*BotEndUser),
		BotDBRows:        make(map[string]*BotDBRow),
		ChannelPosts:     make(map[string]*ChannelPost),
		AnonMessages:     make(map[string]*AnonMessage),
		Tickets:          make(map[string]*SupportTicket),
		EmojiPacks:       make(map[string]*EmojiPack),
		MiniApps:         make(map[string]*MiniApp),
		AdCampaigns:      make(map[string]*AdCampaign),
		Orders:           make(map[string]*PaymentOrder),
		MainBotStates:    make(map[int64]MainBotChatState),
		NextTicketNumber: 100,
	}
}

func (s *Store) ensureMapsLocked() {
	if s.db.Users == nil {
		s.db.Users = make(map[string]*User)
	}
	if s.db.Sessions == nil {
		s.db.Sessions = make(map[string]Session)
	}
	if s.db.Challenges == nil {
		s.db.Challenges = make(map[string]*LoginChallenge)
	}
	if s.db.Bots == nil {
		s.db.Bots = make(map[string]*Bot)
	}
	if s.db.BotEndUsers == nil {
		s.db.BotEndUsers = make(map[string]*BotEndUser)
	}
	if s.db.BotDBRows == nil {
		s.db.BotDBRows = make(map[string]*BotDBRow)
	}
	if s.db.ChannelPosts == nil {
		s.db.ChannelPosts = make(map[string]*ChannelPost)
	}
	if s.db.AnonMessages == nil {
		s.db.AnonMessages = make(map[string]*AnonMessage)
	}
	if s.db.Tickets == nil {
		s.db.Tickets = make(map[string]*SupportTicket)
	}
	if s.db.EmojiPacks == nil {
		s.db.EmojiPacks = make(map[string]*EmojiPack)
	}
	if s.db.MiniApps == nil {
		s.db.MiniApps = make(map[string]*MiniApp)
	}
	if s.db.AdCampaigns == nil {
		s.db.AdCampaigns = make(map[string]*AdCampaign)
	}
	if s.db.Orders == nil {
		s.db.Orders = make(map[string]*PaymentOrder)
	}
	if s.db.MainBotStates == nil {
		s.db.MainBotStates = make(map[int64]MainBotChatState)
	}
	if s.db.NextTicketNumber < 100 {
		s.db.NextTicketNumber = 100
	}
}

func (s *Store) saveLocked() error {
	s.dirty = true
	s.signalFlushLocked()
	return nil
}

func (s *Store) DataDir() string {
	return s.dataDir
}

func RandomHex(nBytes int) string {
	b := make([]byte, nBytes)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func RandomTwoDigitCode() string {
	n, err := rand.Int(rand.Reader, big.NewInt(90))
	if err != nil {
		return "51"
	}
	return fmt.Sprintf("%02d", n.Int64()+10)
}

// --- Seeding Helpers ---

func (s *Store) EnsureAdminAndDefaultAd(adminTGID int64) (*User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	changed := false
	var admin *User
	for _, u := range s.db.Users {
		if u.TGID == adminTGID {
			admin = u
			if !admin.IsAdmin {
				admin.IsAdmin = true
				changed = true
			}
			break
		}
	}

	now := time.Now().UTC()
	if admin == nil {
		admin = &User{
			ID:           "usr_admin",
			TGID:         adminTGID,
			Username:     "owner",
			FirstName:    "Admin",
			IsAdmin:      true,
			Plan:         "max",
			BalanceRub:   5000,
			BalanceStars: 500,
			AICredits:    1000,
			SavedEmojis:  []EmojiItem{},
			SavedPacks:   []string{"drendor_starter"},
			CreatedAt:    now,
			UpdatedAt:    now,
		}
		s.db.Users[admin.ID] = admin
		changed = true
	}

	if len(s.db.AdCampaigns) == 0 {
		ad := &AdCampaign{
			ID:         "ad_default",
			Title:      "Drendor Cloud",
			TextHTML:   "🔥 <b>Drendor</b> — создай своего бота и Mini App за 60 секунд!",
			ButtonText: "🚀 Создать бота бесплатно",
			ButtonURL:  "https://drendor.com",
			Placement:  "footer",
			IsActive:   true,
			CreatedAt:  now,
		}
		s.db.AdCampaigns[ad.ID] = ad
		changed = true
	}

	if changed {
		if err := s.saveLocked(); err != nil {
			return nil, err
		}
	}
	cp := *admin
	return &cp, nil
}

// --- Users & Auth ---

func (s *Store) UpsertTelegramUser(tgID int64, username, firstName, lastName string, adminTGID int64) (*User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	username = strings.TrimPrefix(strings.TrimSpace(username), "@")
	if firstName == "" {
		firstName = "Пользователь"
	}

	for _, u := range s.db.Users {
		if u.TGID == tgID {
			if username != "" {
				u.Username = username
			}
			if firstName != "" {
				u.FirstName = firstName
			}
			if lastName != "" {
				u.LastName = lastName
			}
			if tgID == adminTGID {
				u.IsAdmin = true
				if u.Plan == "" || u.Plan == "free" {
					u.Plan = "max"
				}
			}
			u.UpdatedAt = now
			if err := s.saveLocked(); err != nil {
				return nil, err
			}
			cp := *u
			return &cp, nil
		}
	}

	isAdmin := tgID == adminTGID
	plan := "free"
	balRub := 0.0
	balStars := 0
	aiCreds := 50
	if isAdmin {
		plan = "max"
		balRub = 5000
		balStars = 500
		aiCreds = 1000
	}

	u := &User{
		ID:           "usr_" + RandomHex(6),
		TGID:         tgID,
		Username:     username,
		FirstName:    firstName,
		LastName:     lastName,
		IsAdmin:      isAdmin,
		Plan:         plan,
		BalanceRub:   balRub,
		BalanceStars: balStars,
		AICredits:    aiCreds,
		SavedEmojis:  []EmojiItem{},
		SavedPacks:   []string{"drendor_starter"},
		CreatedAt:    now,
		UpdatedAt:    now,
	}
	s.db.Users[u.ID] = u
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *u
	return &cp, nil
}

func (s *Store) GetUserByID(id string) (*User, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	u, ok := s.db.Users[id]
	if !ok {
		return nil, false
	}
	cp := *u
	return &cp, true
}

func (s *Store) GetUserByTGID(tgID int64) (*User, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, u := range s.db.Users {
		if u.TGID == tgID {
			cp := *u
			return &cp, true
		}
	}
	return nil, false
}

func (s *Store) UpdateUserAIConfig(userID, provider, apiURL, apiKey, model string, keepExistingKeyIfEmpty, clearKey bool) (*User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	u, ok := s.db.Users[userID]
	if !ok {
		return nil, ErrNotFound
	}

	u.AIConfig.Provider = strings.ToLower(strings.TrimSpace(provider))
	if u.AIConfig.Provider == "" {
		u.AIConfig.Provider = "platform"
	}
	u.AIConfig.APIURL = strings.TrimSpace(apiURL)
	u.AIConfig.Model = strings.TrimSpace(model)

	trimmedKey := strings.TrimSpace(apiKey)
	switch {
	case clearKey:
		u.AIConfig.APIKey = ""
	case trimmedKey != "":
		u.AIConfig.APIKey = trimmedKey
	case !keepExistingKeyIfEmpty:
		u.AIConfig.APIKey = ""
	}

	u.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *u
	return &cp, nil
}

func (s *Store) RecordBYOKAIReply(botID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if b, ok := s.db.Bots[botID]; ok {
		b.Stats.AIReplies++
		_ = s.saveLocked()
	}
}

func (s *Store) CreateSession(userID string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if _, ok := s.db.Users[userID]; !ok {
		return "", ErrNotFound
	}
	tok := "drn_" + RandomHex(20)
	now := time.Now().UTC()
	s.db.Sessions[tok] = Session{
		Token:     tok,
		UserID:    userID,
		CreatedAt: now,
		ExpiresAt: now.Add(30 * 24 * time.Hour),
	}
	if err := s.saveLocked(); err != nil {
		return "", err
	}
	return tok, nil
}

func (s *Store) GetUserByToken(token string) (*User, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	sess, ok := s.db.Sessions[token]
	if !ok {
		return nil, false
	}
	if !sess.ExpiresAt.IsZero() && time.Now().UTC().After(sess.ExpiresAt) {
		return nil, false
	}
	u, ok := s.db.Users[sess.UserID]
	if !ok {
		return nil, false
	}
	cp := *u
	return &cp, true
}

func (s *Store) CreateLoginChallenge(botUsername string) (*LoginChallenge, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	id := "chl_" + RandomHex(8)
	code := RandomTwoDigitCode()
	ch := &LoginChallenge{
		ID:          id,
		Code:        code,
		Status:      "pending",
		BotUsername: botUsername,
		DeepLink:    fmt.Sprintf("https://t.me/%s?start=login_%s", botUsername, id),
		CreatedAt:   now,
		ExpiresAt:   now.Add(15 * time.Minute),
	}
	s.db.Challenges[id] = ch
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *ch
	return &cp, nil
}

func (s *Store) GetLoginChallenge(id string) (*LoginChallenge, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	ch, ok := s.db.Challenges[id]
	if !ok {
		return nil, false
	}
	cp := *ch
	if cp.Status == "pending" && time.Now().UTC().After(cp.ExpiresAt) {
		cp.Status = "expired"
	}
	return &cp, true
}

func (s *Store) ConfirmLoginChallenge(id string, tgID int64, username, firstName string, adminTGID int64) (*LoginChallenge, *User, error) {
	u, err := s.UpsertTelegramUser(tgID, username, firstName, "", adminTGID)
	if err != nil {
		return nil, nil, err
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	ch, ok := s.db.Challenges[id]
	if !ok {
		return nil, nil, ErrNotFound
	}
	if time.Now().UTC().After(ch.ExpiresAt) && ch.Status != "confirmed" {
		ch.Status = "expired"
		_ = s.saveLocked()
		return nil, nil, fmt.Errorf("challenge expired")
	}

	tok := "drn_" + RandomHex(20)
	now := time.Now().UTC()
	s.db.Sessions[tok] = Session{
		Token:     tok,
		UserID:    u.ID,
		CreatedAt: now,
		ExpiresAt: now.Add(30 * 24 * time.Hour),
	}
	ch.Status = "confirmed"
	ch.AccessToken = tok
	ch.UserID = u.ID

	if err := s.saveLocked(); err != nil {
		return nil, nil, err
	}
	cp := *ch
	return &cp, u, nil
}

func (s *Store) ExpireLoginChallenge(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if ch, ok := s.db.Challenges[id]; ok && ch.Status == "pending" {
		ch.Status = "expired"
		_ = s.saveLocked()
	}
}

// --- MainBot Chat State ---

func (s *Store) GetMainBotState(tgID int64) MainBotChatState {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.db.MainBotStates[tgID]
}

func (s *Store) SetMainBotState(tgID int64, st MainBotChatState) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if st.Step == "" {
		delete(s.db.MainBotStates, tgID)
	} else {
		s.db.MainBotStates[tgID] = st
	}
	_ = s.saveLocked()
}

// --- Bots ---

func (s *Store) FindBotByToken(token string) (*Bot, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, b := range s.db.Bots {
		if b.Token == token {
			cp := cloneBot(b)
			return &cp, true
		}
	}
	return nil, false
}

func (s *Store) CreateOrUpdateBot(bot *Bot) (*Bot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	if bot.ID == "" {
		bot.ID = "bot_" + RandomHex(6)
	}
	if bot.CreatedAt.IsZero() {
		bot.CreatedAt = now
	}
	bot.UpdatedAt = now
	if bot.WebhookSecret == "" {
		bot.WebhookSecret = "whsec_" + RandomHex(12)
	}
	if bot.Settings.AnonRevealStars <= 0 && bot.Settings.AnonRevealPriceStars > 0 {
		bot.Settings.AnonRevealStars = bot.Settings.AnonRevealPriceStars
	}
	if bot.Settings.AnonRevealStars <= 0 {
		bot.Settings.AnonRevealStars = 49
	}
	bot.Settings.AnonRevealPriceStars = bot.Settings.AnonRevealStars
	if bot.Settings.SupportChatID == 0 && bot.Settings.SupportChatIDStr != "" {
		if parsed, pErr := strconv.ParseInt(strings.TrimSpace(bot.Settings.SupportChatIDStr), 10, 64); pErr == nil {
			bot.Settings.SupportChatID = parsed
		}
	}
	if bot.Settings.SupportChatID == 0 {
		bot.Settings.SupportChatID = bot.OwnerTGID
	}
	bot.Settings.SupportChatIDStr = fmt.Sprintf("%d", bot.Settings.SupportChatID)
	if strings.TrimSpace(bot.Settings.Payments.DefaultCryptoAsset) == "" {
		bot.Settings.Payments.DefaultCryptoAsset = "USDT"
	}
	cp := cloneBot(bot)
	s.db.Bots[cp.ID] = &cp
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	out := cloneBot(&cp)
	return &out, nil
}

func (s *Store) GetBot(id string) (*Bot, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	b, ok := s.db.Bots[id]
	if !ok {
		return nil, false
	}
	cp := cloneBot(b)
	return &cp, true
}

func (s *Store) ListBotsForUser(userID string, isAdmin bool) []BotView {
	s.mu.RLock()
	defer s.mu.RUnlock()

	var out []BotView
	for _, b := range s.db.Bots {
		if isAdmin || b.OwnerID == userID {
			euCount := s.countBotEndUsersLocked(b.ID)
			anonCount := s.countBotAnonMessagesLocked(b.ID)
			out = append(out, b.ToView(euCount, anonCount))
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out
}

func (s *Store) ListBotsByOwnerTGID(tgID int64) []Bot {
	s.mu.RLock()
	defer s.mu.RUnlock()

	var out []Bot
	for _, b := range s.db.Bots {
		if b.OwnerTGID == tgID {
			out = append(out, cloneBot(b))
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out
}

func (s *Store) ListAllBots() []Bot {
	s.mu.RLock()
	defer s.mu.RUnlock()

	out := make([]Bot, 0, len(s.db.Bots))
	for _, b := range s.db.Bots {
		out = append(out, cloneBot(b))
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out
}

func (s *Store) GetBotCounts(botID string) (endUsers int, anonMsgs int) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.countBotEndUsersLocked(botID), s.countBotAnonMessagesLocked(botID)
}

func (s *Store) countBotEndUsersLocked(botID string) int {
	if s.endUserCounts != nil {
		return s.endUserCounts[botID]
	}
	n := 0
	for _, eu := range s.db.BotEndUsers {
		if eu.BotID == botID {
			n++
		}
	}
	return n
}

func (s *Store) countBotAnonMessagesLocked(botID string) int {
	n := 0
	for _, m := range s.db.AnonMessages {
		if m.BotID == botID {
			n++
		}
	}
	return n
}

func (s *Store) UpdateBotFlow(botID string, flow FlowGraph) (*Bot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	b, ok := s.db.Bots[botID]
	if !ok {
		return nil, ErrNotFound
	}
	b.Flow = cloneFlow(flow)
	b.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := cloneBot(b)
	return &cp, nil
}

func (s *Store) UpdateBotTriggers(botID string, triggers []KeywordTrigger) (*Bot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	b, ok := s.db.Bots[botID]
	if !ok {
		return nil, ErrNotFound
	}
	trCopy := make([]KeywordTrigger, len(triggers))
	for i, tr := range triggers {
		if tr.ID == "" {
			tr.ID = fmt.Sprintf("tr_%d", i+1)
		}
		if tr.MatchMode == "" {
			tr.MatchMode = "contains"
		}
		trCopy[i] = tr
	}
	b.Triggers = trCopy
	b.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := cloneBot(b)
	return &cp, nil
}

func (s *Store) UpdateBotFlowAndTriggers(botID string, flow FlowGraph, triggers []KeywordTrigger) (*Bot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	b, ok := s.db.Bots[botID]
	if !ok {
		return nil, ErrNotFound
	}
	b.Flow = cloneFlow(flow)
	if triggers != nil {
		trCopy := make([]KeywordTrigger, len(triggers))
		copy(trCopy, triggers)
		b.Triggers = trCopy
	}
	b.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := cloneBot(b)
	return &cp, nil
}

// PopNodeStockItem atomically pops the first stock item from a delivery node's stock_items slice and persists the bot.
func (s *Store) PopNodeStockItem(botID, nodeID string) (string, int, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()

	b, ok := s.db.Bots[botID]
	if !ok {
		return "", 0, false
	}
	for i := range b.Flow.Nodes {
		if b.Flow.Nodes[i].ID == nodeID {
			items := b.Flow.Nodes[i].Data.StockItems
			// Filter empty whitespace lines
			var valid []string
			for _, it := range items {
				if trimmed := strings.TrimSpace(it); trimmed != "" {
					valid = append(valid, trimmed)
				}
			}
			if len(valid) == 0 {
				b.Flow.Nodes[i].Data.StockItems = []string{}
				_ = s.saveLocked()
				return "", 0, false
			}
			popped := valid[0]
			rest := valid[1:]
			b.Flow.Nodes[i].Data.StockItems = rest
			b.UpdatedAt = time.Now().UTC()
			_ = s.saveLocked()
			return popped, len(rest), true
		}
	}
	return "", 0, false
}

func (s *Store) MutateBot(botID string, fn func(b *Bot) error) (*Bot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	b, ok := s.db.Bots[botID]
	if !ok {
		return nil, ErrNotFound
	}
	if err := fn(b); err != nil {
		return nil, err
	}
	b.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := cloneBot(b)
	return &cp, nil
}

func (s *Store) DeleteBot(botID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	if _, ok := s.db.Bots[botID]; !ok {
		return ErrNotFound
	}
	delete(s.db.Bots, botID)
	if bucket, ok := s.endUsersByBot[botID]; ok {
		for k := range bucket {
			delete(s.db.BotEndUsers, k)
		}
		delete(s.endUsersByBot, botID)
	}
	delete(s.endUserCounts, botID)
	for k, m := range s.db.AnonMessages {
		if m.BotID == botID {
			delete(s.db.AnonMessages, k)
		}
	}
	for k, r := range s.db.BotDBRows {
		if r.BotID == botID {
			delete(s.db.BotDBRows, k)
		}
	}
	for k, cp := range s.db.ChannelPosts {
		if cp.BotID == botID {
			delete(s.db.ChannelPosts, k)
		}
	}
	return s.saveLocked()
}

// --- Bot End Users & Session State ---

func (s *Store) TouchBotEndUser(botID string, tgID int64, username, firstName, lastName string, incrementMsg bool) (*BotEndUser, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	key := fmt.Sprintf("%s:%d", botID, tgID)
	eu, exists := s.db.BotEndUsers[key]
	if !exists {
		eu = &BotEndUser{
			ID:          key,
			BotID:       botID,
			TGID:        tgID,
			Username:    strings.TrimPrefix(username, "@"),
			FirstName:   firstName,
			LastName:    lastName,
			Tags:        []string{},
			Variables:   make(map[string]string),
			FirstSeenAt: now,
			LastSeenAt:  now,
			State: EndUserSessionState{
				Variables: make(map[string]string),
			},
		}
		s.db.BotEndUsers[key] = eu
		s.indexEndUserLocked(key, eu)
		if b, ok := s.db.Bots[botID]; ok {
			b.Stats.TotalUsers = s.endUserCounts[botID]
		}
	} else {
		if username != "" {
			eu.Username = strings.TrimPrefix(username, "@")
		}
		if firstName != "" {
			eu.FirstName = firstName
		}
		if lastName != "" {
			eu.LastName = lastName
		}
		eu.LastSeenAt = now
		if eu.State.Variables == nil {
			eu.State.Variables = make(map[string]string)
		}
		if eu.Variables == nil {
			eu.Variables = make(map[string]string)
		}
		if eu.Tags == nil {
			eu.Tags = []string{}
		}
	}

	if incrementMsg {
		eu.MessagesCount++
		if b, ok := s.db.Bots[botID]; ok {
			b.Stats.TotalMessages++
		}
	}

	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := cloneEndUser(eu)
	return &cp, nil
}

func (s *Store) UpdateEndUserState(botID string, tgID int64, state EndUserSessionState) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	key := fmt.Sprintf("%s:%d", botID, tgID)
	eu, ok := s.db.BotEndUsers[key]
	if !ok {
		now := time.Now().UTC()
		eu = &BotEndUser{
			ID:          key,
			BotID:       botID,
			TGID:        tgID,
			FirstSeenAt: now,
			LastSeenAt:  now,
		}
		s.db.BotEndUsers[key] = eu
	}
	if state.Variables == nil {
		state.Variables = make(map[string]string)
	}
	eu.State = cloneState(state)
	if eu.Variables == nil {
		eu.Variables = make(map[string]string)
	}
	for k, v := range state.Variables {
		eu.Variables[k] = v
	}
	return s.saveLocked()
}

func (s *Store) GetBotEndUser(botID string, tgID int64) (*BotEndUser, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	key := fmt.Sprintf("%s:%d", botID, tgID)
	eu, ok := s.db.BotEndUsers[key]
	if !ok {
		return nil, false
	}
	cp := cloneEndUser(eu)
	return &cp, true
}

func (s *Store) ListBotEndUsers(botID string) []BotEndUser {
	s.mu.RLock()
	defer s.mu.RUnlock()

	var out []BotEndUser
	if bucket, ok := s.endUsersByBot[botID]; ok {
		out = make([]BotEndUser, 0, len(bucket))
		for _, eu := range bucket {
			out = append(out, cloneEndUser(eu))
		}
	} else {
		for _, eu := range s.db.BotEndUsers {
			if eu.BotID == botID {
				out = append(out, cloneEndUser(eu))
			}
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].LastSeenAt.After(out[j].LastSeenAt)
	})
	return out
}

func (s *Store) MutateEndUserCRM(botID string, tgID int64, addTag, removeTag string, pointsDelta int, isBanned *bool) (*BotEndUser, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	key := fmt.Sprintf("%s:%d", botID, tgID)
	eu, ok := s.db.BotEndUsers[key]
	if !ok {
		now := time.Now().UTC()
		eu = &BotEndUser{
			ID:          key,
			BotID:       botID,
			TGID:        tgID,
			FirstName:   "Пользователь",
			Tags:        []string{},
			Variables:   make(map[string]string),
			FirstSeenAt: now,
			LastSeenAt:  now,
			State: EndUserSessionState{
				Variables: make(map[string]string),
			},
		}
		s.db.BotEndUsers[key] = eu
	}

	if add := strings.TrimSpace(addTag); add != "" {
		exists := false
		for _, t := range eu.Tags {
			if strings.EqualFold(t, add) {
				exists = true
				break
			}
		}
		if !exists {
			eu.Tags = append(eu.Tags, add)
		}
	}

	if rem := strings.TrimSpace(removeTag); rem != "" {
		var filtered []string
		for _, t := range eu.Tags {
			if !strings.EqualFold(t, rem) {
				filtered = append(filtered, t)
			}
		}
		if filtered == nil {
			filtered = []string{}
		}
		eu.Tags = filtered
	}

	if pointsDelta != 0 {
		eu.Points += pointsDelta
		if eu.Points < 0 {
			eu.Points = 0
		}
	}

	if isBanned != nil {
		eu.IsBanned = *isBanned
	}

	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := cloneEndUser(eu)
	return &cp, nil
}

func (s *Store) ApplyReferralAttribution(botID string, newUserTGID, inviterTGID int64) (bool, *BotEndUser) {
	if newUserTGID == 0 || inviterTGID == 0 || newUserTGID == inviterTGID {
		return false, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	newKey := fmt.Sprintf("%s:%d", botID, newUserTGID)
	eu, ok := s.db.BotEndUsers[newKey]
	if !ok {
		eu = &BotEndUser{
			ID:          newKey,
			BotID:       botID,
			TGID:        newUserTGID,
			Tags:        []string{},
			Variables:   make(map[string]string),
			FirstSeenAt: now,
			LastSeenAt:  now,
			State: EndUserSessionState{
				Variables: make(map[string]string),
			},
		}
		s.db.BotEndUsers[newKey] = eu
	}
	if eu.ReferredBy != 0 {
		return false, nil
	}
	eu.ReferredBy = inviterTGID
	hasRefTag := false
	for _, t := range eu.Tags {
		if strings.EqualFold(t, "реферал") {
			hasRefTag = true
			break
		}
	}
	if !hasRefTag {
		eu.Tags = append(eu.Tags, "реферал")
	}

	invKey := fmt.Sprintf("%s:%d", botID, inviterTGID)
	inv, invExists := s.db.BotEndUsers[invKey]
	if !invExists {
		inv = &BotEndUser{
			ID:          invKey,
			BotID:       botID,
			TGID:        inviterTGID,
			FirstName:   "Пригласивший",
			Tags:        []string{"амбассадор"},
			Variables:   make(map[string]string),
			FirstSeenAt: now,
			LastSeenAt:  now,
			State: EndUserSessionState{
				Variables: make(map[string]string),
			},
		}
		s.db.BotEndUsers[invKey] = inv
	}
	inv.ReferralsCount++
	inv.Points += 10
	_ = s.saveLocked()
	cpInv := cloneEndUser(inv)
	return true, &cpInv
}

// SeedShowcaseCRMAndTriggers ensures bot_showcase has realistic demo CRM users and keyword triggers on first boot or backfill.
func (s *Store) SeedShowcaseCRMAndTriggers(botID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	b, ok := s.db.Bots[botID]
	if !ok {
		return nil
	}
	changed := false
	now := time.Now().UTC()

	if b.Settings.TargetChannel == "" {
		b.Settings.TargetChannel = "@drendor_news"
		changed = true
	}

	if len(b.Triggers) == 0 {
		b.Triggers = []KeywordTrigger{
			{
				ID:        "tr_price",
				Keyword:   "прайс",
				MatchMode: "contains",
				ReplyText: "💎 <b>Актуальные тарифы Drendor:</b>\n• 7 дней — <b>Бесплатно без рекламы</b>\n• Pro — <b>299 ₽ / 150 ⭐</b>\n• MiniApp Pro — <b>490 ₽ / 250 ⭐</b>\n• Max — <b>790 ₽ / 390 ⭐</b>",
			},
			{
				ID:           "tr_help",
				Keyword:      "помощь",
				MatchMode:    "contains",
				TargetNodeID: "n_support_in",
			},
			{
				ID:           "tr_anon",
				Keyword:      "анон",
				MatchMode:    "contains",
				TargetNodeID: "n_anon",
			},
		}
		changed = true
	}

	if s.countBotEndUsersLocked(botID) == 0 {
		samples := []*BotEndUser{
			{
				ID:             fmt.Sprintf("%s:%d", botID, 501882310),
				BotID:          botID,
				TGID:           501882310,
				Username:       "alina_k",
				FirstName:      "Алина Ковалёва",
				Tags:           []string{"vip", "покупатель"},
				Points:         140,
				ReferralsCount: 3,
				Variables: map[string]string{
					"phone": "+7 999 412-88-10",
					"city":  "Москва",
				},
				MessagesCount: 18,
				FirstSeenAt:   now.Add(-48 * time.Hour),
				LastSeenAt:    now.Add(-15 * time.Minute),
				State: EndUserSessionState{
					Variables: map[string]string{"phone": "+7 999 412-88-10", "city": "Москва"},
				},
			},
			{
				ID:             fmt.Sprintf("%s:%d", botID, 502991420),
				BotID:          botID,
				TGID:           502991420,
				Username:       "dmitry_dev",
				FirstName:      "Дмитрий Соколов",
				Tags:           []string{"лид", "интерес_pro"},
				Points:         50,
				ReferralsCount: 1,
				Variables: map[string]string{
					"support_msg": "Можно ли подключить свой домен к Mini App?",
				},
				MessagesCount: 7,
				FirstSeenAt:   now.Add(-24 * time.Hour),
				LastSeenAt:    now.Add(-2 * time.Hour),
				State: EndUserSessionState{
					Variables: map[string]string{"support_msg": "Можно ли подключить свой домен к Mini App?"},
				},
			},
			{
				ID:             fmt.Sprintf("%s:%d", botID, 503774190),
				BotID:          botID,
				TGID:           503774190,
				Username:       "maks_crypto",
				FirstName:      "Максим Орлов",
				Tags:           []string{"реферал", "подписчик"},
				Points:         20,
				ReferredBy:     501882310,
				ReferralsCount: 0,
				Variables: map[string]string{
					"promo": "DRENDOR2026",
				},
				MessagesCount: 4,
				FirstSeenAt:   now.Add(-6 * time.Hour),
				LastSeenAt:    now.Add(-45 * time.Minute),
				State: EndUserSessionState{
					Variables: map[string]string{"promo": "DRENDOR2026"},
				},
			},
		}
		for _, sample := range samples {
			s.db.BotEndUsers[sample.ID] = sample
		}
		b.Stats.TotalUsers = s.countBotEndUsersLocked(botID)
		b.Stats.TotalMessages = 29
		changed = true
	}

	hasDBRows := false
	for _, r := range s.db.BotDBRows {
		if r.BotID == botID {
			hasDBRows = true
			break
		}
	}
	if !hasDBRows {
		seedRows := []*BotDBRow{
			{
				ID:        "row_ord_1",
				BotID:     botID,
				Table:     "orders",
				UserTGID:  501882310,
				UserName:  "Алина Ковалёва (@alina_k)",
				Data:      map[string]string{"item": "VIP Лицензия Drendor Club", "amount": "99 ⭐", "status": "paid", "user": "@alina_k"},
				CreatedAt: now.Add(-3 * time.Hour),
				UpdatedAt: now.Add(-3 * time.Hour),
			},
			{
				ID:        "row_ord_2",
				BotID:     botID,
				Table:     "orders",
				UserTGID:  502991420,
				UserName:  "Дмитрий Соколов (@dmitry_dev)",
				Data:      map[string]string{"item": "Набор Premium Эмодзи", "amount": "150 ⭐", "status": "paid", "user": "@dmitry_dev"},
				CreatedAt: now.Add(-50 * time.Minute),
				UpdatedAt: now.Add(-50 * time.Minute),
			},
			{
				ID:        "row_sub_1",
				BotID:     botID,
				Table:     "submissions",
				UserTGID:  501882310,
				UserName:  "Алина Ковалёва (@alina_k)",
				Data:      map[string]string{"author": "@alina_k", "text": "Собрала автомагазин ключей на Drendor за 5 минут, первые 12 оплат в Stars уже пришли! 🔥", "status": "pending", "channel": "@drendor_news"},
				CreatedAt: now.Add(-40 * time.Minute),
				UpdatedAt: now.Add(-40 * time.Minute),
			},
			{
				ID:        "row_sub_2",
				BotID:     botID,
				Table:     "submissions",
				UserTGID:  503774190,
				UserName:  "Максим Орлов (@maks_crypto)",
				Data:      map[string]string{"author": "@maks_crypto", "text": "Подборка: 5 лучших связок с проверкой подписки и реферальной программой в 2026 году 🚀", "status": "pending", "channel": "@drendor_news"},
				CreatedAt: now.Add(-12 * time.Minute),
				UpdatedAt: now.Add(-12 * time.Minute),
			},
		}
		for _, r := range seedRows {
			s.db.BotDBRows[r.ID] = r
		}
		changed = true
	}

	hasChannelPosts := false
	for _, cp := range s.db.ChannelPosts {
		if cp.BotID == botID {
			hasChannelPosts = true
			break
		}
	}
	if !hasChannelPosts {
		seedPosts := []*ChannelPost{
			{
				ID:             "cp_demo_1",
				BotID:          botID,
				Channel:        "@drendor_news",
				AuthorTGID:     501882310,
				AuthorName:     "Алина Ковалёва",
				AuthorUsername: "alina_k",
				Text:           "Собрала автомагазин ключей на Drendor за 5 минут, первые 12 оплат в Stars уже пришли! 🔥",
				ButtonText:     "✍️ Предложить новость",
				Status:         "pending",
				CreatedAt:      now.Add(-40 * time.Minute),
				UpdatedAt:      now.Add(-40 * time.Minute),
			},
			{
				ID:             "cp_demo_2",
				BotID:          botID,
				Channel:        "@drendor_news",
				AuthorTGID:     503774190,
				AuthorName:     "Максим Орлов",
				AuthorUsername: "maks_crypto",
				Text:           "Подборка: 5 лучших связок с проверкой подписки и реферальной программой в 2026 году 🚀",
				ButtonText:     "✍️ Предложить новость",
				Status:         "pending",
				CreatedAt:      now.Add(-12 * time.Minute),
				UpdatedAt:      now.Add(-12 * time.Minute),
			},
		}
		for _, cp := range seedPosts {
			s.db.ChannelPosts[cp.ID] = cp
		}
		changed = true
	}

	if changed {
		return s.saveLocked()
	}
	return nil
}

// --- Bot Custom Database (Tables & Rows) ---

func normalizeTableName(raw string) string {
	t := strings.ToLower(strings.TrimSpace(raw))
	if t == "" {
		return "records"
	}
	var sb strings.Builder
	for _, r := range t {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_' || r == '-' || (r >= 'а' && r <= 'я') {
			sb.WriteRune(r)
		}
	}
	if sb.Len() == 0 {
		return "records"
	}
	return sb.String()
}

func cloneDBRow(r *BotDBRow) BotDBRow {
	cp := *r
	d := make(map[string]string, len(r.Data))
	for k, v := range r.Data {
		d[k] = v
	}
	cp.Data = d
	return cp
}

func (s *Store) InsertBotDBRow(botID, table string, userTGID int64, userName string, data map[string]string) (*BotDBRow, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	tName := normalizeTableName(table)
	now := time.Now().UTC()
	d := make(map[string]string, len(data))
	for k, v := range data {
		kClean := strings.TrimSpace(k)
		if kClean != "" {
			d[kClean] = v
		}
	}
	row := &BotDBRow{
		ID:        "row_" + RandomHex(5),
		BotID:     botID,
		Table:     tName,
		UserTGID:  userTGID,
		UserName:  userName,
		Data:      d,
		CreatedAt: now,
		UpdatedAt: now,
	}
	s.db.BotDBRows[row.ID] = row
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := cloneDBRow(row)
	return &cp, nil
}

func (s *Store) UpdateBotDBRow(botID, table, rowID string, data map[string]string) (*BotDBRow, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	row, ok := s.db.BotDBRows[rowID]
	if !ok || row.BotID != botID {
		return nil, ErrNotFound
	}
	if table != "" && !strings.EqualFold(row.Table, normalizeTableName(table)) {
		row.Table = normalizeTableName(table)
	}
	d := make(map[string]string, len(data))
	for k, v := range data {
		kClean := strings.TrimSpace(k)
		if kClean != "" {
			d[kClean] = v
		}
	}
	row.Data = d
	row.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := cloneDBRow(row)
	return &cp, nil
}

func (s *Store) DeleteBotDBRow(botID, table, rowID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	row, ok := s.db.BotDBRows[rowID]
	if !ok || row.BotID != botID {
		return ErrNotFound
	}
	delete(s.db.BotDBRows, rowID)
	return s.saveLocked()
}

func (s *Store) QueryBotDBRows(botID, table string, onlyUserTGID int64, limit int) ([]BotDBRow, int) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	tName := normalizeTableName(table)
	var matched []BotDBRow
	for _, r := range s.db.BotDBRows {
		if r.BotID != botID || !strings.EqualFold(r.Table, tName) {
			continue
		}
		if onlyUserTGID != 0 && r.UserTGID != onlyUserTGID {
			continue
		}
		matched = append(matched, cloneDBRow(r))
	}
	sort.Slice(matched, func(i, j int) bool {
		return matched[i].CreatedAt.After(matched[j].CreatedAt)
	})
	total := len(matched)
	if limit > 0 && len(matched) > limit {
		matched = matched[:limit]
	}
	return matched, total
}

func (s *Store) ListBotDBTables(botID string) []BotDBTableView {
	s.mu.RLock()
	defer s.mu.RUnlock()

	grouped := make(map[string][]BotDBRow)
	colSets := make(map[string]map[string]bool)

	for _, r := range s.db.BotDBRows {
		if r.BotID != botID {
			continue
		}
		tName := r.Table
		if tName == "" {
			tName = "records"
		}
		grouped[tName] = append(grouped[tName], cloneDBRow(r))
		if colSets[tName] == nil {
			colSets[tName] = make(map[string]bool)
		}
		for col := range r.Data {
			colSets[tName][col] = true
		}
	}

	var views []BotDBTableView
	for tName, rows := range grouped {
		sort.Slice(rows, func(i, j int) bool {
			return rows[i].CreatedAt.After(rows[j].CreatedAt)
		})
		cols := make([]string, 0, len(colSets[tName]))
		for col := range colSets[tName] {
			cols = append(cols, col)
		}
		sort.Strings(cols)
		views = append(views, BotDBTableView{
			Name:     tName,
			RowCount: len(rows),
			Columns:  cols,
			Rows:     rows,
		})
	}
	sort.Slice(views, func(i, j int) bool {
		return views[i].Name < views[j].Name
	})
	if views == nil {
		views = []BotDBTableView{}
	}
	return views
}

// --- Channel Posts & Moderation Queue ---

func (s *Store) CreateChannelPost(cp *ChannelPost) (*ChannelPost, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	if cp.ID == "" {
		cp.ID = "cp_" + RandomHex(5)
	}
	if cp.Status == "" {
		cp.Status = "pending"
	}
	if cp.CreatedAt.IsZero() {
		cp.CreatedAt = now
	}
	cp.UpdatedAt = now
	stored := *cp
	s.db.ChannelPosts[stored.ID] = &stored
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	out := stored
	return &out, nil
}

func (s *Store) GetChannelPost(id string) (*ChannelPost, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	cp, ok := s.db.ChannelPosts[id]
	if !ok {
		return nil, false
	}
	out := *cp
	return &out, true
}

func (s *Store) MutateChannelPost(id string, fn func(cp *ChannelPost) error) (*ChannelPost, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	cp, ok := s.db.ChannelPosts[id]
	if !ok {
		return nil, ErrNotFound
	}
	if err := fn(cp); err != nil {
		return nil, err
	}
	cp.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	out := *cp
	return &out, nil
}

func (s *Store) ListChannelPostsForBot(botID string) []ChannelPost {
	s.mu.RLock()
	defer s.mu.RUnlock()

	var out []ChannelPost
	for _, cp := range s.db.ChannelPosts {
		if cp.BotID == botID {
			out = append(out, *cp)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	if out == nil {
		out = []ChannelPost{}
	}
	return out
}

func (s *Store) SetEndUserBanned(botID string, tgID int64, banned bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	key := fmt.Sprintf("%s:%d", botID, tgID)
	eu, ok := s.db.BotEndUsers[key]
	if !ok {
		return ErrNotFound
	}
	eu.IsBanned = banned
	return s.saveLocked()
}

func (s *Store) ListFreeAdsEndUsers() []BotEndUser {
	s.mu.RLock()
	defer s.mu.RUnlock()

	var out []BotEndUser
	for _, eu := range s.db.BotEndUsers {
		if eu.IsBanned {
			continue
		}
		b, ok := s.db.Bots[eu.BotID]
		if !ok {
			continue
		}
		if b.ShouldShowAds() {
			out = append(out, cloneEndUser(eu))
		}
	}
	return out
}

// --- Anonymous Messages & Support Tickets ---

func (s *Store) CreateAnonMessage(botID string, recipientTGID, senderTGID int64, senderUsername, senderFirstName, text string, priceStars int) (*AnonMessage, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if priceStars <= 0 {
		priceStars = 49
	}
	msg := &AnonMessage{
		ID:               "anon_" + RandomHex(5),
		BotID:            botID,
		RecipientTGID:    recipientTGID,
		SenderTGID:       senderTGID,
		SenderUsername:   strings.TrimPrefix(senderUsername, "@"),
		SenderFirstName:  senderFirstName,
		Text:             text,
		IsRevealed:       false,
		RevealPriceStars: priceStars,
		CreatedAt:        time.Now().UTC(),
	}
	s.db.AnonMessages[msg.ID] = msg
	if b, ok := s.db.Bots[botID]; ok {
		b.Stats.AnonQuestions++
	}
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *msg
	return &cp, nil
}

func (s *Store) GetAnonMessage(id string) (*AnonMessage, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	m, ok := s.db.AnonMessages[id]
	if !ok {
		return nil, false
	}
	cp := *m
	return &cp, true
}

func (s *Store) SaveAnonReply(id, reply string) (*AnonMessage, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	m, ok := s.db.AnonMessages[id]
	if !ok {
		return nil, ErrNotFound
	}
	m.RepliedText = reply
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *m
	return &cp, nil
}

func (s *Store) ListAnonMessagesForBot(botID string, canSeeSender bool) []AnonMessage {
	s.mu.RLock()
	defer s.mu.RUnlock()

	var out []AnonMessage
	for _, m := range s.db.AnonMessages {
		if m.BotID == botID {
			out = append(out, m.Sanitized(canSeeSender))
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out
}

// RevealAnonMessage marks message revealed, applies Stars payment/balance deduction if needed, and splits revshare (50% to Pro bot owner, 100% platform on Free).
func (s *Store) RevealAnonMessage(msgID string, payerTGID int64, paidExternally bool) (*AnonMessage, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	m, ok := s.db.AnonMessages[msgID]
	if !ok {
		return nil, ErrNotFound
	}
	if m.IsRevealed {
		cp := *m
		return &cp, nil
	}

	b := s.db.Bots[m.BotID]
	price := m.RevealPriceStars
	if price <= 0 {
		price = 49
	}

	// Check if payer has free reveal privilege (Admin or Max plan)
	freePriv := false
	var payer *User
	for _, u := range s.db.Users {
		if u.TGID == payerTGID {
			payer = u
			if u.IsAdmin || u.Plan == "max" {
				freePriv = true
			}
			break
		}
	}
	if b != nil && b.Plan == "max" && payerTGID == b.OwnerTGID {
		freePriv = true
	}

	if !paidExternally && !freePriv {
		if payer != nil && payer.BalanceStars >= price {
			payer.BalanceStars -= price
		} else if payer != nil && payer.BalanceRub >= float64(price)*2 {
			payer.BalanceRub -= float64(price) * 2
		}
		// Note: In test/balance callback mode on demo, if user has 0 balance we still allow demo test unlock if explicitly requested by paidExternally=true.
	}

	m.IsRevealed = true
	if !freePriv {
		if b != nil {
			b.Stats.AnonReveals++
			if b.IsPaidPlan() {
				ownerShare := price / 2
				platShare := price - ownerShare
				b.Stats.StarsEarned += ownerShare
				s.db.RevenueStars += platShare
				if owner, ok := s.db.Users[b.OwnerID]; ok {
					owner.BalanceStars += ownerShare
					owner.EarnedStars += ownerShare
				}
			} else {
				s.db.RevenueStars += price
			}
		} else {
			s.db.RevenueStars += price
		}
	}

	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *m
	return &cp, nil
}

func (s *Store) CreateSupportTicket(botID string, userTGID int64, username, firstName, text string) (*SupportTicket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.db.NextTicketNumber++
	num := s.db.NextTicketNumber
	now := time.Now().UTC()
	tkt := &SupportTicket{
		ID:        fmt.Sprintf("tkt_%d", num),
		Number:    num,
		BotID:     botID,
		UserTGID:  userTGID,
		Username:  strings.TrimPrefix(username, "@"),
		FirstName: firstName,
		Text:      text,
		Status:    "open",
		CreatedAt: now,
		UpdatedAt: now,
	}
	s.db.Tickets[tkt.ID] = tkt
	if b, ok := s.db.Bots[botID]; ok {
		b.Stats.TicketsCount++
	}
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *tkt
	return &cp, nil
}

func (s *Store) AnswerSupportTicket(ticketID, reply string) (*SupportTicket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	tkt, ok := s.db.Tickets[ticketID]
	if !ok {
		return nil, ErrNotFound
	}
	tkt.Status = "answered"
	tkt.ReplyText = reply
	tkt.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *tkt
	return &cp, nil
}

func (s *Store) GetSupportTicket(ticketID string) (*SupportTicket, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	tkt, ok := s.db.Tickets[ticketID]
	if !ok {
		return nil, false
	}
	cp := *tkt
	return &cp, true
}

// --- AI Credits ---

func (s *Store) ConsumeAICredit(botID string) (bool, int) {
	s.mu.Lock()
	defer s.mu.Unlock()

	b, ok := s.db.Bots[botID]
	if !ok {
		return false, 0
	}
	owner := s.db.Users[b.OwnerID]
	if b.AICredits > 0 {
		b.AICredits--
		b.Stats.AIReplies++
		_ = s.saveLocked()
		return true, b.AICredits
	}
	if owner != nil && owner.AICredits > 0 {
		owner.AICredits--
		b.Stats.AIReplies++
		_ = s.saveLocked()
		return true, owner.AICredits
	}
	if owner != nil && owner.IsAdmin {
		b.Stats.AIReplies++
		_ = s.saveLocked()
		return true, 999
	}
	return false, 0
}

// --- Emoji Packs & User Saved Emojis ---

func (s *Store) SaveEmojiPack(pack *EmojiPack, userID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	key := strings.ToLower(pack.Name)
	cp := *pack
	cp.UpdatedAt = time.Now().UTC()
	s.db.EmojiPacks[key] = &cp

	if userID != "" {
		if u, ok := s.db.Users[userID]; ok {
			exists := false
			for _, p := range u.SavedPacks {
				if strings.EqualFold(p, pack.Name) {
					exists = true
					break
				}
			}
			if !exists {
				u.SavedPacks = append(u.SavedPacks, pack.Name)
			}
		}
	}
	return s.saveLocked()
}

func (s *Store) GetEmojiPack(name string) (*EmojiPack, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	p, ok := s.db.EmojiPacks[strings.ToLower(name)]
	if !ok {
		return nil, false
	}
	cp := *p
	emojis := make([]EmojiItem, len(p.Emojis))
	copy(emojis, p.Emojis)
	cp.Emojis = emojis
	return &cp, true
}

func (s *Store) AddUserSavedEmojis(tgID int64, adminTGID int64, items []EmojiItem) (*User, error) {
	u, err := s.UpsertTelegramUser(tgID, "", "", "", adminTGID)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	user := s.db.Users[u.ID]
	existing := make(map[string]bool, len(user.SavedEmojis))
	for _, e := range user.SavedEmojis {
		existing[e.CustomEmojiID] = true
	}
	for _, it := range items {
		if it.CustomEmojiID == "" || existing[it.CustomEmojiID] {
			continue
		}
		existing[it.CustomEmojiID] = true
		user.SavedEmojis = append([]EmojiItem{it}, user.SavedEmojis...)
	}
	if len(user.SavedEmojis) > 200 {
		user.SavedEmojis = user.SavedEmojis[:200]
	}
	user.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *user
	return &cp, nil
}

// --- Mini Apps & Subdomains ---

func (s *Store) IsSubdomainTaken(slug string) bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	slug = strings.ToLower(strings.TrimSpace(slug))
	for _, m := range s.db.MiniApps {
		if strings.ToLower(m.Slug) == slug {
			return true
		}
	}
	return false
}

func (s *Store) SaveMiniApp(m *MiniApp) (*MiniApp, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	if m.ID == "" {
		m.ID = "mapp_" + RandomHex(6)
	}
	m.Slug = strings.ToLower(strings.TrimSpace(m.Slug))
	for _, existing := range s.db.MiniApps {
		if existing.ID != m.ID && strings.EqualFold(existing.Slug, m.Slug) {
			return nil, ErrConflict
		}
	}
	if m.CreatedAt.IsZero() {
		m.CreatedAt = now
	}
	m.UpdatedAt = now
	m.IsCustom = m.IsCustomSubdomain
	m.MiniAppTitle = m.Title
	if m.PreviewURL == "" {
		m.PreviewURL = "/m/" + m.Slug + "/"
	}
	m.LocalURL = m.PreviewURL
	m.CFSynced = m.DNSStatus == "synced" || m.DNSStatus == "wildcard"
	cp := cloneMiniApp(m)
	s.db.MiniApps[cp.ID] = &cp

	if cp.BotID != "" {
		if b, ok := s.db.Bots[cp.BotID]; ok {
			b.MiniAppURL = cp.PublicURL
			b.Settings.MiniAppSlug = cp.Slug
		}
	}
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	out := cloneMiniApp(&cp)
	return &out, nil
}

func (s *Store) GetMiniApp(id string) (*MiniApp, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	m, ok := s.db.MiniApps[id]
	if !ok {
		return nil, false
	}
	cp := cloneMiniApp(m)
	return &cp, true
}

func (s *Store) GetMiniAppBySlug(slug string) (*MiniApp, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	slug = strings.ToLower(strings.TrimSpace(slug))
	for _, m := range s.db.MiniApps {
		if strings.ToLower(m.Slug) == slug {
			cp := cloneMiniApp(m)
			return &cp, true
		}
	}
	return nil, false
}

func (s *Store) IncrementMiniAppVisit(slug string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	slug = strings.ToLower(strings.TrimSpace(slug))
	for _, m := range s.db.MiniApps {
		if strings.ToLower(m.Slug) == slug {
			m.Visits++
			_ = s.saveLocked()
			return
		}
	}
}

func (s *Store) ListMiniAppsForUser(userID string, isAdmin bool) []MiniApp {
	s.mu.RLock()
	defer s.mu.RUnlock()

	var out []MiniApp
	for _, m := range s.db.MiniApps {
		if isAdmin || m.OwnerID == userID {
			out = append(out, cloneMiniApp(m))
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out
}

// --- Ad Campaigns ---

func (s *Store) ListAdCampaigns() []AdCampaign {
	s.mu.RLock()
	defer s.mu.RUnlock()

	out := make([]AdCampaign, 0, len(s.db.AdCampaigns))
	for _, ad := range s.db.AdCampaigns {
		out = append(out, *ad)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out
}

func (s *Store) GetActiveFooterAd() (*AdCampaign, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, ad := range s.db.AdCampaigns {
		if ad.IsActive && (ad.Placement == "footer" || ad.Placement == "both" || ad.Placement == "") {
			cp := *ad
			return &cp, true
		}
	}
	return nil, false
}

func (s *Store) GetActiveOPAd() (*AdCampaign, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, ad := range s.db.AdCampaigns {
		if ad.IsActive && (ad.Placement == "op" || ad.Placement == "both") && strings.TrimSpace(ad.SponsorChannel) != "" {
			cp := *ad
			return &cp, true
		}
	}
	return nil, false
}

func (s *Store) RecordAdImpression(adID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if ad, ok := s.db.AdCampaigns[adID]; ok {
		ad.Impressions++
		_ = s.saveLocked()
	}
}

func (s *Store) RecordAdBroadcast(adID string, sent int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if ad, ok := s.db.AdCampaigns[adID]; ok {
		ad.BroadcastSent += sent
		_ = s.saveLocked()
	}
}

func (s *Store) CreateAdCampaign(ad *AdCampaign) (*AdCampaign, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if ad.ID == "" {
		ad.ID = "ad_" + RandomHex(5)
	}
	if ad.Placement == "" {
		ad.Placement = "footer"
	}
	ad.CreatedAt = time.Now().UTC()
	cp := *ad
	s.db.AdCampaigns[cp.ID] = &cp
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	out := cp
	return &out, nil
}

func (s *Store) GetAdCampaign(id string) (*AdCampaign, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	ad, ok := s.db.AdCampaigns[id]
	if !ok {
		return nil, false
	}
	cp := *ad
	return &cp, true
}

func (s *Store) DeleteAdCampaign(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.db.AdCampaigns[id]; !ok {
		return ErrNotFound
	}
	delete(s.db.AdCampaigns, id)
	return s.saveLocked()
}

// --- Platform Payment Gateways ---

type PlatformPaymentUpdate struct {
	CryptoBotToken     *string
	CryptoBotTestnet   *bool
	XRocketAPIKey      *string
	SBPPayURL          *string
	DefaultCryptoAsset *string
	ClearCryptoBot     bool
	ClearXRocket       bool
	ClearSBP           bool
}

func (s *Store) InitPlatformPaymentConfigFromEnv(cbToken string, cbTestnet bool, xrKey, sbpURL string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	// Only initialize from .env if Admin hasn't explicitly configured/saved gateways yet.
	if !s.db.PlatformPayments.UpdatedAt.IsZero() {
		return nil
	}
	changed := false
	if s.db.PlatformPayments.CryptoBotToken == "" && strings.TrimSpace(cbToken) != "" {
		s.db.PlatformPayments.CryptoBotToken = strings.TrimSpace(cbToken)
		s.db.PlatformPayments.CryptoBotTestnet = cbTestnet
		changed = true
	}
	if s.db.PlatformPayments.XRocketAPIKey == "" && strings.TrimSpace(xrKey) != "" {
		s.db.PlatformPayments.XRocketAPIKey = strings.TrimSpace(xrKey)
		changed = true
	}
	if s.db.PlatformPayments.SBPPayURL == "" && strings.TrimSpace(sbpURL) != "" {
		s.db.PlatformPayments.SBPPayURL = strings.TrimSpace(sbpURL)
		changed = true
	}
	if strings.TrimSpace(s.db.PlatformPayments.DefaultCryptoAsset) == "" {
		s.db.PlatformPayments.DefaultCryptoAsset = "USDT"
	}
	if changed {
		return s.saveLocked()
	}
	return nil
}

func (s *Store) GetPlatformPaymentConfig() PlatformPaymentConfig {
	s.mu.RLock()
	defer s.mu.RUnlock()
	cp := s.db.PlatformPayments
	if strings.TrimSpace(cp.DefaultCryptoAsset) == "" {
		cp.DefaultCryptoAsset = "USDT"
	}
	return cp
}

func (s *Store) SetPlatformPaymentConfig(cfg PlatformPaymentConfig) (PlatformPaymentConfig, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	cfg.CryptoBotToken = strings.TrimSpace(cfg.CryptoBotToken)
	cfg.XRocketAPIKey = strings.TrimSpace(cfg.XRocketAPIKey)
	cfg.SBPPayURL = strings.TrimSpace(cfg.SBPPayURL)
	cfg.DefaultCryptoAsset = strings.ToUpper(strings.TrimSpace(cfg.DefaultCryptoAsset))
	if cfg.DefaultCryptoAsset == "" {
		cfg.DefaultCryptoAsset = "USDT"
	}
	cfg.UpdatedAt = time.Now().UTC()
	s.db.PlatformPayments = cfg
	if err := s.saveLocked(); err != nil {
		return PlatformPaymentConfig{}, err
	}
	return cfg, nil
}

func (s *Store) UpdatePlatformPaymentConfig(upd PlatformPaymentUpdate) (PlatformPaymentConfig, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	cur := s.db.PlatformPayments
	if upd.ClearCryptoBot {
		cur.CryptoBotToken = ""
	} else if upd.CryptoBotToken != nil && strings.TrimSpace(*upd.CryptoBotToken) != "" {
		cur.CryptoBotToken = strings.TrimSpace(*upd.CryptoBotToken)
	}
	if upd.CryptoBotTestnet != nil {
		cur.CryptoBotTestnet = *upd.CryptoBotTestnet
	}
	if upd.ClearXRocket {
		cur.XRocketAPIKey = ""
	} else if upd.XRocketAPIKey != nil && strings.TrimSpace(*upd.XRocketAPIKey) != "" {
		cur.XRocketAPIKey = strings.TrimSpace(*upd.XRocketAPIKey)
	}
	if upd.ClearSBP {
		cur.SBPPayURL = ""
	} else if upd.SBPPayURL != nil && strings.TrimSpace(*upd.SBPPayURL) != "" {
		cur.SBPPayURL = strings.TrimSpace(*upd.SBPPayURL)
	}
	if upd.DefaultCryptoAsset != nil && strings.TrimSpace(*upd.DefaultCryptoAsset) != "" {
		cur.DefaultCryptoAsset = strings.ToUpper(strings.TrimSpace(*upd.DefaultCryptoAsset))
	}
	if strings.TrimSpace(cur.DefaultCryptoAsset) == "" {
		cur.DefaultCryptoAsset = "USDT"
	}
	cur.UpdatedAt = time.Now().UTC()
	s.db.PlatformPayments = cur
	if err := s.saveLocked(); err != nil {
		return PlatformPaymentConfig{}, err
	}
	return cur, nil
}

// --- Billing & Orders ---

func (s *Store) CreateOrder(ord *PaymentOrder) (*PaymentOrder, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if ord.ID == "" {
		ord.ID = "ord_" + RandomHex(6)
	}
	if ord.Status == "" {
		ord.Status = "pending"
	}
	ord.CreatedAt = time.Now().UTC()
	cp := *ord
	s.db.Orders[cp.ID] = &cp
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	out := cp
	return &out, nil
}

func (s *Store) GetOrder(id string) (*PaymentOrder, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	o, ok := s.db.Orders[id]
	if !ok {
		return nil, false
	}
	cp := *o
	return &cp, true
}

func (s *Store) UpdateOrderInvoice(id, externalInvoiceID, payURL string) (*PaymentOrder, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	o, ok := s.db.Orders[id]
	if !ok {
		return nil, ErrNotFound
	}
	if strings.TrimSpace(externalInvoiceID) != "" {
		o.ExternalInvoiceID = strings.TrimSpace(externalInvoiceID)
	}
	if strings.TrimSpace(payURL) != "" {
		o.PayURL = strings.TrimSpace(payURL)
		o.InvoiceURL = o.PayURL
	}
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *o
	return &cp, nil
}

func (s *Store) MarkOrderPaid(id string) (*PaymentOrder, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	o, ok := s.db.Orders[id]
	if !ok {
		return nil, ErrNotFound
	}
	o.Status = "paid"
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *o
	return &cp, nil
}

func (s *Store) MarkOrderExpired(id string) (*PaymentOrder, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	o, ok := s.db.Orders[id]
	if !ok {
		return nil, ErrNotFound
	}
	if o.Status != "paid" {
		o.Status = "expired"
		if err := s.saveLocked(); err != nil {
			return nil, err
		}
	}
	cp := *o
	return &cp, nil
}

func (s *Store) FulfillPlanUpgrade(userID, botID, plan string, months int, deductBalance bool, rubCost float64, starsCost int, method string) (*User, *Bot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	u, ok := s.db.Users[userID]
	if !ok {
		return nil, nil, ErrNotFound
	}
	if months <= 0 {
		months = 1
	}

	if deductBalance {
		if method == "stars" && u.BalanceStars >= starsCost {
			u.BalanceStars -= starsCost
			s.db.RevenueStars += starsCost
		} else if u.BalanceRub >= rubCost {
			u.BalanceRub -= rubCost
			s.db.RevenueRub += rubCost
		} else if !u.IsAdmin {
			return nil, nil, fmt.Errorf("недостаточно средств на балансе (нужно %.0f ₽ или %d ⭐)", rubCost, starsCost)
		}
	} else {
		if method == "stars" {
			s.db.RevenueStars += starsCost
		} else {
			s.db.RevenueRub += rubCost
		}
	}

	exp := time.Now().UTC().AddDate(0, months, 0).Format(time.RFC3339)
	if planRank(plan) >= planRank(u.Plan) {
		u.Plan = plan
	}
	u.PlanExpiresAt = exp
	if plan == "pro" {
		u.AICredits += 300 * months
	} else if plan == "miniapp_pro" {
		u.AICredits += 500 * months
	} else if plan == "max" {
		u.AICredits += 2000 * months
	}
	u.UpdatedAt = time.Now().UTC()

	var updatedBot *Bot
	if botID != "" {
		if b, ok := s.db.Bots[botID]; ok {
			b.Plan = plan
			b.PlanExpiresAt = exp
			b.AdsEnabled = false
			b.Settings.AdsEnabled = false
			b.AICredits += 300 * months
			b.UpdatedAt = time.Now().UTC()
			cpBot := cloneBot(b)
			updatedBot = &cpBot
		}
	} else {
		// Upgrade all user's bots if no specific botID provided
		for _, b := range s.db.Bots {
			if b.OwnerID == u.ID {
				b.Plan = plan
				b.PlanExpiresAt = exp
				b.AdsEnabled = false
				b.Settings.AdsEnabled = false
				b.UpdatedAt = time.Now().UTC()
			}
		}
	}

	if err := s.saveLocked(); err != nil {
		return nil, nil, err
	}
	cpUser := *u
	return &cpUser, updatedBot, nil
}

func (s *Store) FulfillOrder(orderID string) (*PaymentOrder, *User, *Bot, error) {
	s.mu.Lock()
	ord, ok := s.db.Orders[orderID]
	if !ok {
		s.mu.Unlock()
		return nil, nil, nil, ErrNotFound
	}
	if ord.Status == "paid" {
		cp := *ord
		u := s.db.Users[ord.UserID]
		var cpU *User
		if u != nil {
			tmp := *u
			cpU = &tmp
		}
		s.mu.Unlock()
		return &cp, cpU, nil, nil
	}
	ord.Status = "paid"
	_ = s.saveLocked()
	cpOrd := *ord
	s.mu.Unlock()

	switch cpOrd.Kind {
	case "plan_upgrade":
		u, b, err := s.FulfillPlanUpgrade(cpOrd.UserID, cpOrd.BotID, cpOrd.Plan, cpOrd.Months, false, cpOrd.AmountRub, cpOrd.AmountStars, cpOrd.Method)
		return &cpOrd, u, b, err
	case "topup_ai":
		u, err := s.AddUserAICredits(cpOrd.UserID, cpOrd.BotID, 1000, false, cpOrd.AmountRub, cpOrd.AmountStars)
		return &cpOrd, u, nil, err
	case "ai_architect":
		u, err := s.DemoTopupBalance(cpOrd.UserID, cpOrd.AmountStars, 0)
		return &cpOrd, u, nil, err
	default:
		u, _ := s.GetUserByID(cpOrd.UserID)
		return &cpOrd, u, nil, nil
	}
}

// ChargeAIArchitect strictly deducts 99 Stars or 199 RUB from user's wallet (including Admin wallet for visible accounting) and records revenue.
func (s *Store) ChargeAIArchitect(userID, method string, starsPrice int, rubPrice float64) (*User, int, float64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	u, ok := s.db.Users[userID]
	if !ok {
		return nil, 0, 0, ErrNotFound
	}

	if method == "balance_rub" {
		if u.BalanceRub < rubPrice {
			return nil, 0, 0, ErrInsufficientBalance
		}
		u.BalanceRub -= rubPrice
		s.db.RevenueRub += rubPrice
		u.UpdatedAt = time.Now().UTC()
		if err := s.saveLocked(); err != nil {
			return nil, 0, 0, err
		}
		cp := *u
		return &cp, 0, rubPrice, nil
	}

	// Default: balance_stars
	if u.BalanceStars < starsPrice {
		return nil, 0, 0, ErrInsufficientBalance
	}
	u.BalanceStars -= starsPrice
	s.db.RevenueStars += starsPrice
	u.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, 0, 0, err
	}
	cp := *u
	return &cp, starsPrice, 0, nil
}

func (s *Store) DemoTopupBalance(userID string, starsDelta int, rubDelta float64) (*User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	u, ok := s.db.Users[userID]
	if !ok {
		return nil, ErrNotFound
	}
	u.BalanceStars += starsDelta
	u.BalanceRub += rubDelta
	u.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *u
	return &cp, nil
}

func (s *Store) AddUserAICredits(userID, botID string, credits int, deductBalance bool, rubCost float64, starsCost int) (*User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	u, ok := s.db.Users[userID]
	if !ok {
		return nil, ErrNotFound
	}
	if deductBalance {
		if u.BalanceRub >= rubCost {
			u.BalanceRub -= rubCost
			s.db.RevenueRub += rubCost
		} else if u.BalanceStars >= starsCost {
			u.BalanceStars -= starsCost
			s.db.RevenueStars += starsCost
		} else if !u.IsAdmin {
			return nil, fmt.Errorf("недостаточно средств на балансе")
		}
	} else {
		s.db.RevenueStars += starsCost
	}

	u.AICredits += credits
	if botID != "" {
		if b, ok := s.db.Bots[botID]; ok {
			b.AICredits += credits
		}
	}
	u.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	cp := *u
	return &cp, nil
}

// --- Admin Overview ---

type AdminOverview struct {
	TotalUsers    int          `json:"total_users"`
	TotalBots     int          `json:"total_bots"`
	TotalEndUsers int          `json:"total_end_users"`
	ActiveAds     int          `json:"active_ads"`
	RevenueRub    float64      `json:"revenue_rub"`
	RevenueStars  int          `json:"revenue_stars"`
	Bots          []BotView    `json:"bots"`
	Campaigns     []AdCampaign `json:"campaigns"`
	Subdomains    []MiniApp    `json:"subdomains"`
}

func (s *Store) GetAdminOverview() AdminOverview {
	s.mu.RLock()
	defer s.mu.RUnlock()

	var bots []BotView
	for _, b := range s.db.Bots {
		eu := s.countBotEndUsersLocked(b.ID)
		an := s.countBotAnonMessagesLocked(b.ID)
		bots = append(bots, b.ToView(eu, an))
	}
	sort.Slice(bots, func(i, j int) bool {
		return bots[i].CreatedAt.After(bots[j].CreatedAt)
	})

	activeAds := 0
	var campaigns []AdCampaign
	for _, ad := range s.db.AdCampaigns {
		if ad.IsActive {
			activeAds++
		}
		campaigns = append(campaigns, *ad)
	}
	sort.Slice(campaigns, func(i, j int) bool {
		return campaigns[i].CreatedAt.After(campaigns[j].CreatedAt)
	})

	var subs []MiniApp
	for _, m := range s.db.MiniApps {
		subs = append(subs, cloneMiniApp(m))
	}
	sort.Slice(subs, func(i, j int) bool {
		return subs[i].CreatedAt.After(subs[j].CreatedAt)
	})

	return AdminOverview{
		TotalUsers:    len(s.db.Users),
		TotalBots:     len(s.db.Bots),
		TotalEndUsers: len(s.db.BotEndUsers),
		ActiveAds:     activeAds,
		RevenueRub:    s.db.RevenueRub,
		RevenueStars:  s.db.RevenueStars,
		Bots:          bots,
		Campaigns:     campaigns,
		Subdomains:    subs,
	}
}

// --- Deep Clone Helpers ---

func planRank(p string) int {
	switch p {
	case "max":
		return 4
	case "miniapp_pro":
		return 3
	case "pro":
		return 2
	default:
		return 1
	}
}

func cloneFlow(f FlowGraph) FlowGraph {
	nodes := make([]FlowNode, len(f.Nodes))
	for i, n := range f.Nodes {
		cp := n
		if len(n.Data.Buttons) > 0 {
			btns := make([]FlowButton, len(n.Data.Buttons))
			copy(btns, n.Data.Buttons)
			cp.Data.Buttons = btns
		}
		if len(n.Data.StockItems) > 0 {
			stock := make([]string, len(n.Data.StockItems))
			copy(stock, n.Data.StockItems)
			cp.Data.StockItems = stock
		}
		if len(n.Data.PayProviders) > 0 {
			provs := make([]string, len(n.Data.PayProviders))
			copy(provs, n.Data.PayProviders)
			cp.Data.PayProviders = provs
		}
		nodes[i] = cp
	}
	edges := make([]FlowEdge, len(f.Edges))
	copy(edges, f.Edges)
	return FlowGraph{Nodes: nodes, Edges: edges}
}

func cloneBot(b *Bot) Bot {
	cp := *b
	cp.Flow = cloneFlow(b.Flow)
	if len(b.Triggers) > 0 {
		trs := make([]KeywordTrigger, len(b.Triggers))
		copy(trs, b.Triggers)
		cp.Triggers = trs
	} else {
		cp.Triggers = []KeywordTrigger{}
	}
	return cp
}

func cloneState(st EndUserSessionState) EndUserSessionState {
	cp := st
	cp.Variables = make(map[string]string, len(st.Variables))
	for k, v := range st.Variables {
		cp.Variables[k] = v
	}
	if len(st.AIHistory) > 0 {
		hist := make([]AIChatTurn, len(st.AIHistory))
		copy(hist, st.AIHistory)
		cp.AIHistory = hist
	}
	return cp
}

func cloneEndUser(eu *BotEndUser) BotEndUser {
	cp := *eu
	cp.State = cloneState(eu.State)
	if len(eu.Tags) > 0 {
		tags := make([]string, len(eu.Tags))
		copy(tags, eu.Tags)
		cp.Tags = tags
	} else {
		cp.Tags = []string{}
	}
	vars := make(map[string]string)
	for k, v := range eu.Variables {
		vars[k] = v
	}
	for k, v := range eu.State.Variables {
		vars[k] = v
	}
	cp.Variables = vars
	return cp
}

func cloneMiniApp(m *MiniApp) MiniApp {
	cp := *m
	if m.Config != nil {
		raw, _ := json.Marshal(m.Config)
		var cfg map[string]any
		_ = json.Unmarshal(raw, &cfg)
		cp.Config = cfg
	}
	return cp
}
