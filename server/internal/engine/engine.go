package engine

import (
	"context"
	"fmt"
	"log"
	"strconv"
	"strings"
	"sync"
	"time"

	"drendor/server/internal/config"
	"drendor/server/internal/payments"
	"drendor/server/internal/store"
	"drendor/server/internal/tg"
)

type botRunner struct {
	botID  string
	token  string
	cancel context.CancelFunc
	done   chan struct{}
}

type simStateEntry struct {
	state     store.EndUserSessionState
	updatedAt time.Time
}

type userLockEntry struct {
	mu   sync.Mutex
	refs int
}

type Manager struct {
	cfg           *config.Config
	store         *store.Store
	clientFactory func(token string) *tg.Client
	mainBotClient *tg.Client

	CryptoBotClientFactory func(token string, testnet bool) *payments.CryptoBotClient
	XRocketClientFactory   func(apiKey string) *payments.XRocketClient

	payCheckMu sync.Mutex
	mu         sync.RWMutex
	runners    map[string]*botRunner
	simStates  map[string]simStateEntry
	updateSem  chan struct{}
	userLocksM sync.Mutex
	userLocks  map[string]*userLockEntry
	clientsMu  sync.RWMutex
	clients    map[string]*tg.Client
	rootCtx    context.Context
	stopRoot   context.CancelFunc
}

func NewManager(cfg *config.Config, st *store.Store, factory func(token string) *tg.Client) *Manager {
	if factory == nil {
		factory = tg.NewClient
	}
	var mainClient *tg.Client
	if cfg.MainBotToken != "" {
		mainClient = factory(cfg.MainBotToken)
	}
	return &Manager{
		cfg:           cfg,
		store:         st,
		clientFactory: factory,
		mainBotClient: mainClient,
		runners:       make(map[string]*botRunner),
		simStates:     make(map[string]simStateEntry),
		updateSem:     make(chan struct{}, 64),
		userLocks:     make(map[string]*userLockEntry),
		clients:       make(map[string]*tg.Client),
	}
}

func (m *Manager) getClient(token string) *tg.Client {
	token = strings.TrimSpace(token)
	m.clientsMu.RLock()
	c, ok := m.clients[token]
	m.clientsMu.RUnlock()
	if ok && c != nil {
		return c
	}
	m.clientsMu.Lock()
	defer m.clientsMu.Unlock()
	if c, ok = m.clients[token]; ok && c != nil {
		return c
	}
	c = m.clientFactory(token)
	m.clients[token] = c
	return c
}

func (m *Manager) acquireUserLock(key string) *userLockEntry {
	m.userLocksM.Lock()
	entry, ok := m.userLocks[key]
	if !ok {
		entry = &userLockEntry{}
		m.userLocks[key] = entry
	}
	entry.refs++
	m.userLocksM.Unlock()
	entry.mu.Lock()
	return entry
}

func (m *Manager) releaseUserLock(key string, entry *userLockEntry) {
	entry.mu.Unlock()
	m.userLocksM.Lock()
	entry.refs--
	if entry.refs <= 0 {
		delete(m.userLocks, key)
	}
	m.userLocksM.Unlock()
}

func updateUserKey(botID string, upd *tg.Update) string {
	var uid int64
	switch {
	case upd.PreCheckoutQuery != nil:
		uid = upd.PreCheckoutQuery.From.ID
	case upd.CallbackQuery != nil:
		uid = upd.CallbackQuery.From.ID
	case upd.Message != nil && upd.Message.From != nil:
		uid = upd.Message.From.ID
	}
	return fmt.Sprintf("%s:%d", botID, uid)
}

func (m *Manager) dispatchUpdateAsync(ctx context.Context, botID string, client *tg.Client, upd tg.Update) {
	select {
	case m.updateSem <- struct{}{}:
	case <-ctx.Done():
		return
	}
	go func() {
		defer func() { <-m.updateSem }()
		uKey := updateUserKey(botID, &upd)
		lock := m.acquireUserLock(uKey)
		defer m.releaseUserLock(uKey, lock)
		m.processTelegramUpdate(ctx, botID, client, &upd)
	}()
}

func (m *Manager) newCryptoBotClient(token string, testnet bool) *payments.CryptoBotClient {
	if m.CryptoBotClientFactory != nil {
		return m.CryptoBotClientFactory(token, testnet)
	}
	return payments.NewCryptoBotClient(token, testnet)
}

func (m *Manager) newXRocketClient(apiKey string) *payments.XRocketClient {
	if m.XRocketClientFactory != nil {
		return m.XRocketClientFactory(apiKey)
	}
	return payments.NewXRocketClient(apiKey)
}

func (m *Manager) Start(ctx context.Context) {
	rctx, cancel := context.WithCancel(ctx)
	m.mu.Lock()
	m.rootCtx = rctx
	m.stopRoot = cancel
	m.mu.Unlock()

	bots := m.store.ListAllBots()
	for _, b := range bots {
		if b.IsActive && b.Token != "" {
			if err := m.StartBot(b.ID); err != nil {
				log.Printf("[engine] warn starting bot %s (@%s): %v", b.ID, b.Username, err)
			}
		}
	}

	go m.trialWorkerLoop(rctx)
}

func (m *Manager) Stop() {
	m.mu.Lock()
	if m.stopRoot != nil {
		m.stopRoot()
	}
	runners := make([]*botRunner, 0, len(m.runners))
	for _, r := range m.runners {
		r.cancel()
		runners = append(runners, r)
	}
	m.runners = make(map[string]*botRunner)
	m.mu.Unlock()

	for _, r := range runners {
		select {
		case <-r.done:
		case <-time.After(2 * time.Second):
		}
	}
}

func (m *Manager) ActiveCount() int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return len(m.runners)
}

func (m *Manager) StartBot(botID string) error {
	bot, ok := m.store.GetBot(botID)
	if !ok {
		return store.ErrNotFound
	}
	if bot.Token == "" {
		return fmt.Errorf("empty bot token")
	}

	m.StopBot(botID)

	m.mu.Lock()
	parentCtx := m.rootCtx
	if parentCtx == nil {
		parentCtx = context.Background()
	}
	bctx, cancel := context.WithCancel(parentCtx)
	runner := &botRunner{
		botID:  bot.ID,
		token:  bot.Token,
		cancel: cancel,
		done:   make(chan struct{}),
	}
	m.runners[bot.ID] = runner
	m.mu.Unlock()

	mode := m.cfg.ModeName()
	_, _ = m.store.MutateBot(bot.ID, func(b *store.Bot) error {
		b.IsActive = true
		b.Status = "running"
		b.Mode = mode
		return nil
	})

	if m.cfg.DisableTelegramNetwork {
		close(runner.done)
		return nil
	}

	client := m.clientFactory(bot.Token)
	if m.cfg.IsWebhookMode() {
		go func() {
			defer close(runner.done)
			whURL := fmt.Sprintf("%s/api/v1/webhooks/bot/%s", m.cfg.WebhookBaseURL, bot.ID)
			cctx, ccancel := context.WithTimeout(bctx, 10*time.Second)
			defer ccancel()
			if err := client.SetWebhook(cctx, whURL, bot.WebhookSecret); err != nil {
				log.Printf("[engine] setWebhook failed for @%s: %v", bot.Username, err)
			} else {
				log.Printf("[engine] webhook active for @%s -> %s", bot.Username, whURL)
			}
			<-bctx.Done()
		}()
	} else {
		go m.pollLoop(bctx, runner, client, bot.Username)
	}
	return nil
}

func (m *Manager) StopBot(botID string) {
	m.mu.Lock()
	r, exists := m.runners[botID]
	if exists {
		delete(m.runners, botID)
	}
	m.mu.Unlock()

	if exists {
		r.cancel()
		select {
		case <-r.done:
		case <-time.After(1500 * time.Millisecond):
		}
	}
}

// ReloadBot hot-reloads bot state immediately (<1ms if already running with unchanged token, since updates read fresh snapshot from store).
func (m *Manager) ReloadBot(botID string) error {
	bot, ok := m.store.GetBot(botID)
	if !ok {
		m.StopBot(botID)
		return store.ErrNotFound
	}
	if !bot.IsActive {
		m.StopBot(botID)
		return nil
	}
	m.mu.RLock()
	r, running := m.runners[botID]
	sameToken := running && r.token == bot.Token
	m.mu.RUnlock()

	if sameToken {
		return nil
	}
	return m.StartBot(botID)
}

func (m *Manager) pollLoop(ctx context.Context, runner *botRunner, client *tg.Client, username string) {
	defer close(runner.done)

	delCtx, delCancel := context.WithTimeout(ctx, 8*time.Second)
	if err := client.DeleteWebhook(delCtx, false); err != nil {
		log.Printf("[engine] deleteWebhook warn for @%s: %v", username, err)
	}
	delCancel()

	log.Printf("[engine] polling started for bot %s (@%s)", runner.botID, username)
	var offset int64
	backoff := time.Second

	for {
		select {
		case <-ctx.Done():
			return
		default:
		}

		reqCtx, reqCancel := context.WithTimeout(ctx, 26*time.Second)
		updates, err := client.GetUpdates(reqCtx, offset, 20)
		reqCancel()

		if err != nil {
			if ctx.Err() != nil {
				return
			}
			// Handle 409 Conflict gracefully if another instance briefly polled
			select {
			case <-ctx.Done():
				return
			case <-time.After(backoff):
			}
			if backoff < 10*time.Second {
				backoff *= 2
			}
			continue
		}

		backoff = time.Second
		for _, upd := range updates {
			if upd.UpdateID >= offset {
				offset = upd.UpdateID + 1
			}
			m.dispatchUpdateAsync(ctx, runner.botID, client, upd)
		}
	}
}

func (m *Manager) HandleWebhookUpdate(ctx context.Context, botID, secretHeader string, upd *tg.Update) error {
	bot, ok := m.store.GetBot(botID)
	if !ok {
		return store.ErrNotFound
	}
	if bot.WebhookSecret != "" && secretHeader != "" && secretHeader != bot.WebhookSecret {
		return store.ErrUnauthorized
	}
	client := m.getClient(bot.Token)
	m.processTelegramUpdate(ctx, botID, client, upd)
	return nil
}

func (m *Manager) processTelegramUpdate(ctx context.Context, botID string, client *tg.Client, upd *tg.Update) {
	bot, ok := m.store.GetBot(botID)
	if !ok || !bot.IsActive {
		return
	}

	// 1. PreCheckoutQuery (Stars XTR payments inside tenant bots: Anon Reveal & Mini Shop)
	if upd.PreCheckoutQuery != nil {
		_ = client.AnswerPreCheckoutQuery(ctx, upd.PreCheckoutQuery.ID, true, "")
		return
	}

	// 2. SuccessfulPayment
	if upd.Message != nil && upd.Message.SuccessfulPayment != nil {
		m.handleTenantSuccessfulPayment(ctx, bot, client, upd.Message)
		return
	}

	// 3. CallbackQuery
	if upd.CallbackQuery != nil {
		m.handleTenantCallback(ctx, bot, client, upd.CallbackQuery)
		return
	}

	// 4. Text Message
	if upd.Message != nil && upd.Message.From != nil {
		m.handleTenantMessage(ctx, bot, client, upd.Message)
	}
}

func (m *Manager) handleTenantSuccessfulPayment(ctx context.Context, bot *store.Bot, client *tg.Client, msg *tg.Message) {
	sp := msg.SuccessfulPayment
	chatID := msg.Chat.ID
	payerID := chatID
	if msg.From != nil {
		payerID = msg.From.ID
	}

	if strings.HasPrefix(sp.InvoicePayload, "anon_reveal:") {
		parts := strings.Split(sp.InvoicePayload, ":")
		if len(parts) >= 3 {
			anonID := parts[2]
			anonMsg, err := m.store.RevealAnonMessage(anonID, payerID, true)
			if err == nil {
				m.sendRevealedAnonCard(ctx, client, chatID, anonMsg)
				return
			}
		}
	}

	if strings.HasPrefix(sp.InvoicePayload, "flow_pay:") {
		parts := strings.Split(sp.InvoicePayload, ":")
		if len(parts) >= 3 {
			nodeID := parts[2]
			_, _ = m.store.MutateEndUserCRM(bot.ID, payerID, "покупатель", "", 25, nil)
			_, _ = m.store.MutateBot(bot.ID, func(b *store.Bot) error {
				b.Stats.StarsEarned += sp.TotalAmount
				return nil
			})
			var curState store.EndUserSessionState
			firstName := "Покупатель"
			username := ""
			if msg.From != nil {
				firstName = msg.From.FirstName
				username = msg.From.Username
			}
			if eu, ok := m.store.GetBotEndUser(bot.ID, payerID); ok {
				curState = eu.State
			}
			nextID := findTargetNode(bot.Flow, nodeID, "paid")
			if nextID == "" {
				nextID = findTargetNode(bot.Flow, nodeID, "out")
			}
			if nextID != "" {
				afterMsgs, afterState := m.traverseFromNode(ctx, bot, nextID, curState, execInput{
					UserTGID:  payerID,
					FirstName: firstName,
					Username:  username,
					IsDryRun:  false,
					TGClient:  client,
				}, 0)
				_ = m.store.UpdateEndUserState(bot.ID, payerID, afterState)
				m.deliverOutgoingMessages(ctx, client, chatID, afterMsgs)
				return
			}
		}
	}

	_, _ = client.SendMessage(ctx, tg.SendMessageParams{
		ChatID:          chatID,
		Text:            fmt.Sprintf("🎉 <b>Оплата %d ⭐ успешно принята!</b>\nСпасибо за покупку. Ваш доступ активирован!", sp.TotalAmount),
		MessageEffectID: "5046509860389126442",
	})
}

func (m *Manager) handleTenantCallback(ctx context.Context, bot *store.Bot, client *tg.Client, cq *tg.CallbackQuery) {
	chatID := cq.From.ID
	if cq.Message != nil {
		chatID = cq.Message.Chat.ID
	}
	eu, err := m.store.TouchBotEndUser(bot.ID, cq.From.ID, cq.From.Username, cq.From.FirstName, cq.From.LastName, false)
	if err == nil && eu.IsBanned && cq.From.ID != bot.OwnerTGID {
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "🚫 Доступ к боту ограничен.", true)
		return
	}

	data := cq.Data

	// --- Special Anon Reveal & Reply Callbacks ---
	if strings.HasPrefix(data, "anon_who:") {
		anonID := strings.TrimPrefix(data, "anon_who:")
		anonMsg, exists := m.store.GetAnonMessage(anonID)
		if !exists {
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "Сообщение не найдено", true)
			return
		}
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "", false)

		// Immediate reveal if already revealed, Admin, or Max plan
		isPrivileged := cq.From.ID == m.cfg.AdminTGID || (cq.From.ID == bot.OwnerTGID && bot.Plan == "max")
		if u, ok := m.store.GetUserByTGID(cq.From.ID); ok && (u.IsAdmin || u.Plan == "max") {
			isPrivileged = true
		}
		if anonMsg.IsRevealed || isPrivileged {
			revealed, err := m.store.RevealAnonMessage(anonID, cq.From.ID, true)
			if err == nil {
				m.sendRevealedAnonCard(ctx, client, chatID, revealed)
			}
			return
		}

		price := anonMsg.RevealPriceStars
		if price <= 0 {
			price = 49
		}
		// Send real Telegram Stars XTR invoice
		_, invErr := client.SendInvoice(ctx, tg.SendInvoiceParams{
			ChatID:      chatID,
			Title:       "🕵️ Раскрыть отправителя",
			Description: fmt.Sprintf("Узнайте имя, @username и Telegram ID автора анонимного сообщения «%s»", truncateRunes(anonMsg.Text, 60)),
			Payload:     fmt.Sprintf("anon_reveal:%s:%s", bot.ID, anonMsg.ID),
			Currency:    "XTR",
			Prices: []tg.LabeledPrice{
				{Label: "Раскрытие автора", Amount: price},
			},
		})
		// Also offer instant balance/test unlock button right below
		extra := "Оплатите счёт выше через <b>Telegram Stars</b> или используйте баланс аккаунта:"
		if invErr != nil {
			extra = fmt.Sprintf("Стоимость раскрытия отправителя: <b>%d ⭐</b>.", price)
		}
		_, _ = client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text:   "🔐 " + extra,
			ReplyMarkup: &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: fmt.Sprintf("🔓 Открыть с баланса / Тест (%d ⭐)", price), CallbackData: "anon_balance_reveal:" + anonMsg.ID}},
				},
			},
		})
		return
	}

	if strings.HasPrefix(data, "anon_balance_reveal:") {
		anonID := strings.TrimPrefix(data, "anon_balance_reveal:")
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "🔓 Отправитель раскрыт!", false)
		revealed, err := m.store.RevealAnonMessage(anonID, cq.From.ID, true)
		if err == nil {
			m.sendRevealedAnonCard(ctx, client, chatID, revealed)
		}
		return
	}

	if strings.HasPrefix(data, "anon_reply:") {
		anonID := strings.TrimPrefix(data, "anon_reply:")
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		st := eu.State
		st.ReplyToAnonID = anonID
		st.WaitingInputNodeID = ""
		_ = m.store.UpdateEndUserState(bot.ID, cq.From.ID, st)
		_, _ = client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text:   "↩️ <b>Напишите ваш ответ:</b>\nОн будет отправлен автору анонимного сообщения прямо в боте.",
			ReplyMarkup: &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: "❌ Отмена", CallbackData: "flow_home"}},
				},
			},
		})
		return
	}

	// --- Support Ticket Owner Reply & Ban Callbacks ---
	if strings.HasPrefix(data, "tkt_reply:") {
		tktID := strings.TrimPrefix(data, "tkt_reply:")
		tkt, exists := m.store.GetSupportTicket(tktID)
		if !exists {
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "Тикет не найден", true)
			return
		}
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		st := eu.State
		st.ReplyToTicketID = tkt.ID
		st.WaitingInputNodeID = ""
		_ = m.store.UpdateEndUserState(bot.ID, cq.From.ID, st)
		_, _ = client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text:   fmt.Sprintf("✍️ <b>Введите ответ по тикету #%d</b> для пользователя <b>%s</b>:", tkt.Number, tg.EscapeHTML(tkt.FirstName)),
			ReplyMarkup: &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: "❌ Отмена", CallbackData: "flow_home"}},
				},
			},
		})
		return
	}

	if strings.HasPrefix(data, "tkt_ban:") {
		targetStr := strings.TrimPrefix(data, "tkt_ban:")
		targetID, _ := strconv.ParseInt(targetStr, 10, 64)
		if targetID != 0 && (cq.From.ID == bot.OwnerTGID || cq.From.ID == bot.Settings.SupportChatID || cq.From.ID == m.cfg.AdminTGID) {
			_ = m.store.SetEndUserBanned(bot.ID, targetID, true)
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "🚫 Пользователь заблокирован", true)
			_, _ = client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: chatID,
				Text:   fmt.Sprintf("🚫 Пользователь <code>%d</code> заблокирован в боте.", targetID),
			})
		}
		return
	}

	// --- Channel Moderation Callbacks (chan_pub:<id>, chan_anon:<id>, chan_rej:<id>) ---
	if strings.HasPrefix(data, "chan_pub:") || strings.HasPrefix(data, "chan_anon:") || strings.HasPrefix(data, "chan_rej:") {
		isOwner := cq.From.ID == bot.OwnerTGID || cq.From.ID == bot.Settings.SupportChatID || cq.From.ID == m.cfg.AdminTGID
		if !isOwner {
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "Нет прав модератора", true)
			return
		}
		var action, postID string
		switch {
		case strings.HasPrefix(data, "chan_pub:"):
			action = "approve"
			postID = strings.TrimPrefix(data, "chan_pub:")
		case strings.HasPrefix(data, "chan_anon:"):
			action = "approve_anon"
			postID = strings.TrimPrefix(data, "chan_anon:")
		default:
			action = "reject"
			postID = strings.TrimPrefix(data, "chan_rej:")
		}

		updatedPost, pubLive, note, modErr := m.ModerateChannelPost(ctx, bot.ID, postID, action, "")
		if modErr != nil {
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "Пост не найден", true)
			return
		}
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "✅ Статус обновлён!", false)

		statusMsg := ""
		switch action {
		case "reject":
			statusMsg = fmt.Sprintf("❌ Пост отклонён (канал %s). Автор получил уведомление.", tg.EscapeHTML(updatedPost.Channel))
		case "approve_anon":
			if pubLive {
				statusMsg = fmt.Sprintf("✅ Пост опубликован <b>анонимно</b> в канале <b>%s</b>!", tg.EscapeHTML(updatedPost.Channel))
			} else {
				statusMsg = fmt.Sprintf("ℹ️ Пост одобрен анонимно. %s", tg.EscapeHTML(note))
			}
		default:
			if pubLive {
				statusMsg = fmt.Sprintf("✅ Пост опубликован с подписью автора в канале <b>%s</b>!", tg.EscapeHTML(updatedPost.Channel))
			} else {
				statusMsg = fmt.Sprintf("ℹ️ Пост одобрен. %s", tg.EscapeHTML(note))
			}
		}

		if cq.Message != nil && cq.Message.MessageID != 0 {
			_, _ = client.EditMessageText(ctx, tg.EditMessageTextParams{
				ChatID:    chatID,
				MessageID: cq.Message.MessageID,
				Text:      statusMsg + "\n\n<blockquote>" + tg.EscapeHTML(truncateRunes(updatedPost.Text, 250)) + "</blockquote>",
			})
		} else {
			_, _ = client.SendMessage(ctx, tg.SendMessageParams{ChatID: chatID, Text: statusMsg})
		}
		return
	}

	// --- v4 Payment Block Provider & Verification Callbacks ---
	if strings.HasPrefix(data, "pay_node_stars:") {
		nodeID := strings.TrimPrefix(data, "pay_node_stars:")
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		node := findNodeByID(bot.Flow, nodeID)
		if node == nil {
			_, _ = client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: chatID,
				Text:   "⚠️ Блок оплаты не найден в текущем сценарии.",
			})
			return
		}
		creds := m.resolvePaymentCredentials(bot, &node.Data)
		meta := resolvePaymentNodeMeta(node, creds)
		_, _ = client.SendInvoice(ctx, tg.SendInvoiceParams{
			ChatID:      chatID,
			Title:       meta.Title,
			Description: meta.Desc,
			Payload:     fmt.Sprintf("flow_pay:%s:%s", bot.ID, node.ID),
			Currency:    "XTR",
			Prices:      []tg.LabeledPrice{{Label: meta.Title, Amount: meta.Stars}},
		})
		return
	}

	if strings.HasPrefix(data, "pay_node_cb:") {
		nodeID := strings.TrimPrefix(data, "pay_node_cb:")
		node := findNodeByID(bot.Flow, nodeID)
		if node == nil {
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "Блок оплаты не найден", true)
			return
		}
		creds := m.resolvePaymentCredentials(bot, &node.Data)
		if creds.CryptoBotToken == "" {
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "", false)
			_, _ = client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: chatID,
				Text:   "⚠️ Владелец бота ещё не указал токен CryptoBot/xRocket в настройках кубика «Оплата».",
				ReplyMarkup: &tg.InlineKeyboardMarkup{
					InlineKeyboard: [][]tg.InlineKeyboardButton{
						{{Text: "❌ Отмена", CallbackData: "flow_pay_cancel:" + node.ID}},
					},
				},
			})
			return
		}
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "Создаём счёт в CryptoBot...", false)
		meta := resolvePaymentNodeMeta(node, creds)
		invCtx, invCancel := context.WithTimeout(ctx, 12*time.Second)
		inv, invErr := m.newCryptoBotClient(creds.CryptoBotToken, creds.CryptoBotTestnet).CreateInvoice(
			invCtx,
			meta.Asset,
			meta.CryptoAmountStr,
			meta.Title,
			fmt.Sprintf("flow_cb:%s:%s:%d", bot.ID, node.ID, cq.From.ID),
		)
		invCancel()
		if invErr != nil {
			_, _ = client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: chatID,
				Text:   fmt.Sprintf("⚠️ Не удалось создать счёт в CryptoBot: %s", tg.EscapeHTML(invErr.Error())),
				ReplyMarkup: &tg.InlineKeyboardMarkup{
					InlineKeyboard: [][]tg.InlineKeyboardButton{
						{{Text: "❌ Отмена", CallbackData: "flow_pay_cancel:" + node.ID}},
					},
				},
			})
			return
		}
		_, _ = client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text: fmt.Sprintf(
				"💎 <b>Счёт CryptoBot создан!</b>\n\n📦 Товар: <b>%s</b>\n💰 Сумма: <b>%s %s</b>\n🧾 Номер счёта: <code>%s</code>\n\nНажмите <b>«Оплатить в CryptoBot»</b>, завершите оплату и нажмите <b>«Проверить оплату»</b>:",
				tg.EscapeHTML(meta.Title),
				tg.EscapeHTML(meta.CryptoAmountStr),
				tg.EscapeHTML(meta.Asset),
				tg.EscapeHTML(inv.InvoiceID),
			),
			ReplyMarkup: &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: "💎 Оплатить в CryptoBot", URL: inv.PayURL}},
					{{Text: "🔄 Проверить оплату", CallbackData: fmt.Sprintf("chk_pay_cb:%s:%s", node.ID, inv.InvoiceID)}},
					{{Text: "❌ Отмена", CallbackData: "flow_pay_cancel:" + node.ID}},
				},
			},
		})
		return
	}

	if strings.HasPrefix(data, "pay_node_xr:") {
		nodeID := strings.TrimPrefix(data, "pay_node_xr:")
		node := findNodeByID(bot.Flow, nodeID)
		if node == nil {
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "Блок оплаты не найден", true)
			return
		}
		creds := m.resolvePaymentCredentials(bot, &node.Data)
		if creds.XRocketAPIKey == "" {
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "", false)
			_, _ = client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: chatID,
				Text:   "⚠️ Владелец бота ещё не указал токен CryptoBot/xRocket в настройках кубика «Оплата».",
				ReplyMarkup: &tg.InlineKeyboardMarkup{
					InlineKeyboard: [][]tg.InlineKeyboardButton{
						{{Text: "❌ Отмена", CallbackData: "flow_pay_cancel:" + node.ID}},
					},
				},
			})
			return
		}
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "Создаём счёт в xRocket...", false)
		meta := resolvePaymentNodeMeta(node, creds)
		invCtx, invCancel := context.WithTimeout(ctx, 12*time.Second)
		inv, invErr := m.newXRocketClient(creds.XRocketAPIKey).CreateInvoice(
			invCtx,
			meta.Asset,
			meta.CryptoAmountFloat,
			meta.Title,
			fmt.Sprintf("flow_xr:%s:%s:%d", bot.ID, node.ID, cq.From.ID),
		)
		invCancel()
		if invErr != nil {
			_, _ = client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: chatID,
				Text:   fmt.Sprintf("⚠️ Не удалось создать счёт в xRocket: %s", tg.EscapeHTML(invErr.Error())),
				ReplyMarkup: &tg.InlineKeyboardMarkup{
					InlineKeyboard: [][]tg.InlineKeyboardButton{
						{{Text: "❌ Отмена", CallbackData: "flow_pay_cancel:" + node.ID}},
					},
				},
			})
			return
		}
		_, _ = client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text: fmt.Sprintf(
				"🚀 <b>Счёт xRocket создан!</b>\n\n📦 Товар: <b>%s</b>\n💰 Сумма: <b>%s %s</b>\n🧾 Номер счёта: <code>%s</code>\n\nНажмите <b>«Оплатить в xRocket»</b>, завершите оплату и нажмите <b>«Проверить оплату»</b>:",
				tg.EscapeHTML(meta.Title),
				tg.EscapeHTML(meta.CryptoAmountStr),
				tg.EscapeHTML(meta.Asset),
				tg.EscapeHTML(inv.InvoiceID),
			),
			ReplyMarkup: &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: "🚀 Оплатить в xRocket", URL: inv.PayURL}},
					{{Text: "🔄 Проверить оплату", CallbackData: fmt.Sprintf("chk_pay_xr:%s:%s", node.ID, inv.InvoiceID)}},
					{{Text: "❌ Отмена", CallbackData: "flow_pay_cancel:" + node.ID}},
				},
			},
		})
		return
	}

	if strings.HasPrefix(data, "pay_node_sbp:") {
		nodeID := strings.TrimPrefix(data, "pay_node_sbp:")
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		node := findNodeByID(bot.Flow, nodeID)
		var nodeData *store.FlowNodeData
		if node != nil {
			nodeData = &node.Data
		}
		creds := m.resolvePaymentCredentials(bot, nodeData)
		if creds.SBPPayURL != "" {
			rub := 0
			title := "Заказ"
			if node != nil {
				meta := resolvePaymentNodeMeta(node, creds)
				rub = meta.Rub
				title = meta.Title
			}
			checkoutURL := buildSBPCheckoutURL(creds.SBPPayURL, bot.ID, nodeID, cq.From.ID, rub)
			_, _ = client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: chatID,
				Text:   fmt.Sprintf("🏦 <b>Оплата через СБП — %s</b>\nПерейдите по ссылке ниже для завершения оплаты:", tg.EscapeHTML(title)),
				ReplyMarkup: &tg.InlineKeyboardMarkup{
					InlineKeyboard: [][]tg.InlineKeyboardButton{
						{{Text: "🏦 Перейти к оплате СБП", URL: checkoutURL}},
						{{Text: "❌ Отмена", CallbackData: "flow_pay_cancel:" + nodeID}},
					},
				},
			})
			return
		}
		_, _ = client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text:   "⚠️ Владелец бота ещё не указал ссылку СБП в настройках кубика «Оплата».",
			ReplyMarkup: &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: "❌ Отмена", CallbackData: "flow_pay_cancel:" + nodeID}},
				},
			},
		})
		return
	}

	if strings.HasPrefix(data, "chk_pay_cb:") || strings.HasPrefix(data, "chk_pay_xr:") {
		parts := strings.SplitN(data, ":", 3)
		if len(parts) < 3 || strings.TrimSpace(parts[2]) == "" {
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "Некорректный идентификатор счёта", true)
			return
		}
		isCB := parts[0] == "chk_pay_cb"
		nodeID := parts[1]
		invoiceID := strings.TrimSpace(parts[2])
		paidKey := "paid_inv_" + invoiceID

		if eu != nil && eu.State.Variables != nil && eu.State.Variables[paidKey] == "1" {
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "✅ Этот счёт уже был оплачен и заказ выдан!", true)
			return
		}

		var nodeData *store.FlowNodeData
		if node := findNodeByID(bot.Flow, nodeID); node != nil {
			nodeData = &node.Data
		}
		creds := m.resolvePaymentCredentials(bot, nodeData)

		chkCtx, chkCancel := context.WithTimeout(ctx, 12*time.Second)
		var (
			invStatus string
			paid      bool
			chkErr    error
			provName  string
		)
		if isCB {
			provName = "cryptobot"
			if creds.CryptoBotToken == "" {
				chkCancel()
				_ = client.AnswerCallbackQuery(ctx, cq.ID, "Владелец бота ещё не указал токен CryptoBot/xRocket в настройках кубика «Оплата»", true)
				return
			}
			invStatus, paid, chkErr = m.newCryptoBotClient(creds.CryptoBotToken, creds.CryptoBotTestnet).CheckInvoicePaid(chkCtx, invoiceID)
		} else {
			provName = "xrocket"
			if creds.XRocketAPIKey == "" {
				chkCancel()
				_ = client.AnswerCallbackQuery(ctx, cq.ID, "Владелец бота ещё не указал токен CryptoBot/xRocket в настройках кубика «Оплата»", true)
				return
			}
			invStatus, paid, chkErr = m.newXRocketClient(creds.XRocketAPIKey).CheckInvoicePaid(chkCtx, invoiceID)
		}
		chkCancel()

		if chkErr != nil {
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "Не удалось проверить оплату: "+truncateRunes(chkErr.Error(), 120), true)
			return
		}
		if !paid {
			if strings.EqualFold(invStatus, "expired") {
				_ = client.AnswerCallbackQuery(ctx, cq.ID, "⏰ Срок действия счёта истёк — создайте новый счёт.", true)
				return
			}
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "Оплата ещё не поступила — оплатите счёт и нажмите Проверить снова", true)
			return
		}

		// Atomically guard against double-fulfillment via state.Variables["paid_inv_"+invoiceID]
		m.payCheckMu.Lock()
		var curState store.EndUserSessionState
		if freshEU, exists := m.store.GetBotEndUser(bot.ID, cq.From.ID); exists {
			curState = freshEU.State
		} else if eu != nil {
			curState = eu.State
		}
		if curState.Variables == nil {
			curState.Variables = make(map[string]string)
		}
		if curState.Variables[paidKey] == "1" {
			m.payCheckMu.Unlock()
			_ = client.AnswerCallbackQuery(ctx, cq.ID, "✅ Этот счёт уже был оплачен и заказ выдан!", true)
			return
		}
		curState.Variables[paidKey] = "1"
		curState.Variables["last_payment_provider"] = provName
		curState.Variables["last_invoice_id"] = invoiceID
		curState.WaitingInputNodeID = ""
		_ = m.store.UpdateEndUserState(bot.ID, cq.From.ID, curState)
		m.payCheckMu.Unlock()

		_, _ = m.store.MutateEndUserCRM(bot.ID, cq.From.ID, "покупатель", "", 25, nil)
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "✅ Оплата подтверждена!", false)

		nextID := findTargetNode(bot.Flow, nodeID, "paid")
		if nextID == "" {
			nextID = findTargetNode(bot.Flow, nodeID, "out")
		}
		if nextID != "" {
			afterMsgs, afterState := m.traverseFromNode(ctx, bot, nextID, curState, execInput{
				UserTGID:  cq.From.ID,
				FirstName: cq.From.FirstName,
				Username:  cq.From.Username,
				IsDryRun:  false,
				TGClient:  client,
			}, 0)
			if afterState.Variables == nil {
				afterState.Variables = make(map[string]string)
			}
			afterState.Variables[paidKey] = "1"
			_ = m.store.UpdateEndUserState(bot.ID, cq.From.ID, afterState)
			m.deliverOutgoingMessages(ctx, client, chatID, afterMsgs)
			return
		}

		_, _ = client.SendMessage(ctx, tg.SendMessageParams{
			ChatID:          chatID,
			Text:            "🎉 <b>Оплата успешно подтверждена!</b>\nСпасибо за покупку. Ваш доступ активирован!",
			MessageEffectID: "5046509860389126442",
		})
		return
	}

	// --- Pay Stars Shop Button ---
	if strings.HasPrefix(data, "pay_stars:") {
		_ = client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		parts := strings.Split(data, ":")
		price := 99
		title := "VIP-доступ / Цифровой товар"
		desc := "Мгновенная автоматическая выдача сразу после оплаты"
		if len(parts) >= 3 {
			if n := findNodeByID(bot.Flow, parts[1]); n != nil {
				if n.Data.ProductTitle != "" {
					title = n.Data.ProductTitle
				}
				if n.Data.ProductDesc != "" {
					desc = n.Data.ProductDesc
				}
				if n.Data.StarsAmount > 0 {
					price = n.Data.StarsAmount
				}
					for _, b := range n.Data.Buttons {
						if b.ID == parts[2] {
							if b.StarsPrice > 0 {
								price = b.StarsPrice
							} else if b.StarsAmount > 0 {
								price = b.StarsAmount
							}
							if n.Data.ProductTitle == "" && b.Text != "" {
								title = b.Text
							}
						}
					}
			}
		}
		_, _ = client.SendInvoice(ctx, tg.SendInvoiceParams{
			ChatID:      chatID,
			Title:       title,
			Description: desc,
			Payload:     fmt.Sprintf("shop:%s:%d", bot.ID, price),
			Currency:    "XTR",
			Prices:      []tg.LabeledPrice{{Label: title, Amount: price}},
		})
		return
	}

	_ = client.AnswerCallbackQuery(ctx, cq.ID, "", false)

	msgs, nextState := m.executeFlowStep(ctx, bot, eu.State, execInput{
		UserTGID:     cq.From.ID,
		FirstName:    cq.From.FirstName,
		Username:     cq.From.Username,
		CallbackData: data,
		IsDryRun:     false,
		TGClient:     client,
	})
	_ = m.store.UpdateEndUserState(bot.ID, cq.From.ID, nextState)
	m.deliverOutgoingMessages(ctx, client, chatID, msgs)
}

func (m *Manager) handleTenantMessage(ctx context.Context, bot *store.Bot, client *tg.Client, msg *tg.Message) {
	from := msg.From
	chatID := msg.Chat.ID
	text := strings.TrimSpace(msg.Text)
	if text == "" {
		text = strings.TrimSpace(msg.Caption)
	}
	contactPhone := ""
	if msg.Contact != nil {
		contactPhone = strings.TrimSpace(msg.Contact.PhoneNumber)
	}
	photoFileID := ""
	if len(msg.Photo) > 0 {
		photoFileID = msg.Photo[len(msg.Photo)-1].FileID
	}
	if text == "" && contactPhone == "" && photoFileID == "" {
		return
	}

	eu, err := m.store.TouchBotEndUser(bot.ID, from.ID, from.Username, from.FirstName, from.LastName, true)
	if err == nil && eu.IsBanned && from.ID != bot.OwnerTGID {
		_, _ = client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text:   "🚫 Доступ к этому боту ограничен администратором.",
		})
		return
	}

	st := eu.State

	// If user is replying to an anonymous question (`ReplyToAnonID` set) and didn't send a slash command
	if st.ReplyToAnonID != "" && !strings.HasPrefix(text, "/") {
		anonID := st.ReplyToAnonID
		st.ReplyToAnonID = ""
		_ = m.store.UpdateEndUserState(bot.ID, from.ID, st)
		anonMsg, saveErr := m.store.SaveAnonReply(anonID, text)
		if saveErr == nil && anonMsg.SenderTGID != 0 {
			replyCard := fmt.Sprintf(
				"💌 <b>Вам пришёл ответ на анонимный вопрос!</b>\n\n<i>Ваш вопрос: %s</i>\n\n💬 <b>Ответ:</b>\n%s",
				tg.EscapeHTML(truncateRunes(anonMsg.Text, 120)),
				tg.EscapeHTML(text),
			)
			_, _ = client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: replyCardTarget(anonMsg.SenderTGID),
				Text:   replyCard,
			})
		}
		_, _ = client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text:   "✅ <b>Ваш ответ доставлен автору вопроса!</b>",
		})
		return
	}

	// If bot owner/operator is replying to a support ticket (`ReplyToTicketID` set)
	if st.ReplyToTicketID != "" && !strings.HasPrefix(text, "/") {
		tktID := st.ReplyToTicketID
		st.ReplyToTicketID = ""
		_ = m.store.UpdateEndUserState(bot.ID, from.ID, st)
		tkt, ansErr := m.store.AnswerSupportTicket(tktID, text)
		if ansErr == nil && tkt.UserTGID != 0 {
			_, _ = client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: tkt.UserTGID,
				Text:   fmt.Sprintf("💬 <b>Ответ службы поддержки (тикет #%d):</b>\n\n%s", tkt.Number, tg.EscapeHTML(text)),
			})
		}
		_, _ = client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text:   fmt.Sprintf("✅ Ответ по тикету #%d отправлен пользователю!", tkt.Number),
		})
		return
	}

	msgs, nextState := m.executeFlowStep(ctx, bot, st, execInput{
		UserTGID:     from.ID,
		FirstName:    from.FirstName,
		Username:     from.Username,
		Text:         text,
		ContactPhone: contactPhone,
		PhotoFileID:  photoFileID,
		IsDryRun:     false,
		TGClient:     client,
	})
	_ = m.store.UpdateEndUserState(bot.ID, from.ID, nextState)
	m.deliverOutgoingMessages(ctx, client, chatID, msgs)
}

func replyCardTarget(id int64) int64 { return id }

func (m *Manager) sendRevealedAnonCard(ctx context.Context, client *tg.Client, chatID int64, anonMsg *store.AnonMessage) {
	uname := "скрыт / нет"
	if anonMsg.SenderUsername != "" {
		uname = "@" + strings.TrimPrefix(anonMsg.SenderUsername, "@")
	}
	card := fmt.Sprintf(
		"🔓 <b>Отправитель анонимного сообщения раскрыт!</b>\n\n👤 Имя: <b>%s</b>\n🔗 Username: %s\n🆔 Telegram ID: <code>%d</code>\n\n💬 Сообщение:\n<blockquote>%s</blockquote>",
		tg.EscapeHTML(anonMsg.SenderFirstName),
		tg.EscapeHTML(uname),
		anonMsg.SenderTGID,
		tg.EscapeHTML(anonMsg.Text),
	)
	_, _ = client.SendMessage(ctx, tg.SendMessageParams{
		ChatID:          chatID,
		Text:            card,
		MessageEffectID: "5104841245755180586",
	})
}

func (m *Manager) deliverOutgoingMessages(ctx context.Context, client *tg.Client, chatID int64, msgs []OutgoingMessage) {
	for _, om := range msgs {
		markup := buildTelegramInlineMarkup(om.Buttons, m.cfg)
		var replyMarkup any = markup
		if om.RequestContact && markup == nil {
			replyMarkup = &tg.ReplyKeyboardMarkup{
				Keyboard: [][]tg.KeyboardButton{
					{{Text: "📱 Поделиться контактом", RequestContact: true}},
				},
				ResizeKeyboard:  true,
				OneTimeKeyboard: true,
			}
		}

		mediaURL := om.MediaURL
		if mediaURL == "" {
			mediaURL = om.PhotoURL
		}
		if mediaURL != "" {
			_, _ = client.SendMedia(ctx, tg.SendMediaParams{
				ChatID:          chatID,
				MediaKind:       om.MediaKind,
				MediaURL:        mediaURL,
				Caption:         om.Text,
				ProtectContent:  om.ProtectContent,
				MessageEffectID: om.EffectID,
				ReplyMarkup:     markup,
			})
		} else {
			_, _ = client.SendMessage(ctx, tg.SendMessageParams{
				ChatID:          chatID,
				Text:            om.Text,
				ProtectContent:  om.ProtectContent,
				MessageEffectID: om.EffectID,
				ReplyMarkup:     replyMarkup,
			})
		}
	}
}

// --- Studio Dry-Run Simulator ---

func (m *Manager) Simulate(ctx context.Context, botID string, req SimulateRequest) (*SimulateResponse, error) {
	bot, ok := m.store.GetBot(botID)
	if !ok {
		return nil, store.ErrNotFound
	}

	sessKey := botID + ":" + req.SessionID
	var state store.EndUserSessionState
	if req.State != nil {
		state = *req.State
	} else {
		m.mu.RLock()
		if saved, exists := m.simStates[sessKey]; exists {
			state = saved.state
		}
		m.mu.RUnlock()
	}

	if req.Text == "" && req.CallbackData == "" {
		req.Text = "/start"
	}
	firstName := req.FromName
	if firstName == "" {
		firstName = "Алексей"
	}
	username := req.FromUsername
	if username == "" {
		username = "alex_demo"
	}

	msgs, nextState := m.executeFlowStep(ctx, bot, state, execInput{
		UserTGID:     777000,
		FirstName:    firstName,
		Username:     username,
		Text:         req.Text,
		CallbackData: req.CallbackData,
		IsDryRun:     true,
	})

	m.mu.Lock()
	m.simStates[sessKey] = simStateEntry{state: nextState, updatedAt: time.Now().UTC()}
	m.mu.Unlock()

	if msgs == nil {
		msgs = []OutgoingMessage{}
	}
	return &SimulateResponse{
		Messages:  msgs,
		NextState: nextState,
	}, nil
}

// --- 7-Day Free Trial Worker & Manual Expiration ---

func (m *Manager) trialWorkerLoop(ctx context.Context) {
	ticker := time.NewTicker(20 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			m.CheckExpiredTrials(ctx)
			m.pruneExpiredSimStates()
		}
	}
}

func (m *Manager) pruneExpiredSimStates() {
	cutoff := time.Now().UTC().Add(-30 * time.Minute)
	m.mu.Lock()
	for k, entry := range m.simStates {
		if entry.updatedAt.Before(cutoff) {
			delete(m.simStates, k)
		}
	}
	m.mu.Unlock()
}

func (m *Manager) CheckExpiredTrials(ctx context.Context) int {
	bots := m.store.ListAllBots()
	now := time.Now().UTC()
	expiredCount := 0
	for _, b := range bots {
		if b.Plan == "trial" && !b.TrialEndsAt.IsZero() && now.After(b.TrialEndsAt) {
			if _, _, err := m.ExpireBotTrial(ctx, b.ID); err == nil {
				expiredCount++
			}
		}
	}
	return expiredCount
}

func (m *Manager) ExpireBotTrial(ctx context.Context, botID string) (*store.Bot, bool, error) {
	var ownerTGID int64
	var botUsername string
	updated, err := m.store.MutateBot(botID, func(b *store.Bot) error {
		b.Plan = "free_ads"
		b.AdsEnabled = true
		b.Settings.AdsEnabled = true
		b.TrialEndsAt = time.Now().UTC().Add(-time.Second)
		b.TrialExpiredNotified = true
		ownerTGID = b.OwnerTGID
		botUsername = b.Username
		return nil
	})
	if err != nil {
		return nil, false, err
	}

	notified := false
	if m.mainBotClient != nil && ownerTGID != 0 && !m.cfg.DisableTelegramNetwork {
		alertHTML := fmt.Sprintf(
			"⏳ <b>Ваш 7-дневный бесплатный период для бота @%s закончился!</b>\n\n"+
				"В боте включён рекламный режим (<b>Free</b>): пользователям показывается рекламный блок внизу сообщений.\n\n"+
				"💎 Перейдите на тариф <b>Pro (299 ₽ / 150 ⭐)</b>, чтобы мгновенно убрать всю рекламу, водяной знак и получать 50%% дохода со Stars!",
			tg.EscapeHTML(botUsername),
		)
		markup := &tg.InlineKeyboardMarkup{
			InlineKeyboard: [][]tg.InlineKeyboardButton{
				{{Text: "💎 Отключить рекламу (299 ₽ / 150 ⭐)", CallbackData: fmt.Sprintf("buy_plan:pro:1:%s", updated.ID)}},
				{{Text: "🌐 Открыть панель drendor.com", URL: m.cfg.SafeTelegramSiteURL()}},
			},
		}
		cctx, cancel := context.WithTimeout(ctx, 10*time.Second)
		if _, sendErr := m.mainBotClient.SendMessage(cctx, tg.SendMessageParams{
			ChatID:      ownerTGID,
			Text:        alertHTML,
			ReplyMarkup: markup,
		}); sendErr == nil {
			notified = true
		} else {
			log.Printf("[trial] owner alert warn for @%s -> %d: %v", botUsername, ownerTGID, sendErr)
		}
		cancel()
	}

	return updated, notified, nil
}

// --- Ad Broadcast Across Free-Tier Bots ---

func (m *Manager) BroadcastAdCampaign(ctx context.Context, adID string) (int, int, error) {
	ad, ok := m.store.GetAdCampaign(adID)
	if !ok {
		return 0, 0, store.ErrNotFound
	}

	targets := m.store.ListFreeAdsEndUsers()

	var markup *tg.InlineKeyboardMarkup
	if ad.ButtonText != "" && ad.ButtonURL != "" {
		markup = &tg.InlineKeyboardMarkup{
			InlineKeyboard: [][]tg.InlineKeyboardButton{
				{{Text: ad.ButtonText, URL: ad.ButtonURL}},
			},
		}
	}

	runLoop := func(runCtx context.Context) (int, int, error) {
		sent := 0
		failed := 0
		for _, eu := range targets {
			bot, exists := m.store.GetBot(eu.BotID)
			if !exists || bot.Token == "" {
				failed++
				continue
			}
			if m.cfg.DisableTelegramNetwork {
				sent++
				continue
			}
			client := m.getClient(bot.Token)
			cctx, cancel := context.WithTimeout(runCtx, 8*time.Second)
			_, err := client.SendMessage(cctx, tg.SendMessageParams{
				ChatID:      eu.TGID,
				Text:        ad.TextHTML,
				ReplyMarkup: markup,
			})
			cancel()
			if err != nil {
				failed++
			} else {
				sent++
			}
			// Rate-limit (~28 msg/sec)
			select {
			case <-runCtx.Done():
				m.store.RecordAdBroadcast(ad.ID, sent)
				return sent, failed, runCtx.Err()
			case <-time.After(35 * time.Millisecond):
			}
		}
		m.store.RecordAdBroadcast(ad.ID, sent)
		return sent, failed, nil
	}

	// Large broadcasts run asynchronously so HTTP / Cloudflare Worker timeouts never abort delivery.
	if len(targets) > 50 && !m.cfg.DisableTelegramNetwork {
		bgCtx := m.rootCtx
		if bgCtx == nil {
			bgCtx = context.Background()
		}
		go func() {
			sent, failed, _ := runLoop(bgCtx)
			log.Printf("[engine] async ad broadcast %s done: sent=%d failed=%d", ad.ID, sent, failed)
		}()
		return len(targets), 0, nil
	}

	return runLoop(ctx)
}

// SendDirectMessageToEndUser sends a direct 1-on-1 owner message to a CRM end-user via the bot's token.
func (m *Manager) SendDirectMessageToEndUser(ctx context.Context, botID string, tgID int64, text string) (bool, error) {
	bot, ok := m.store.GetBot(botID)
	if !ok {
		return false, store.ErrNotFound
	}
	if m.cfg.DisableTelegramNetwork || bot.Token == "" {
		return true, nil
	}
	client := m.getClient(bot.Token)
	cctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	_, err := client.SendMessage(cctx, tg.SendMessageParams{
		ChatID: tgID,
		Text:   text,
	})
	if err != nil {
		// Seeded demo CRM users (501882310..503774190) won't have an active Telegram chat with a test bot; report delivered=false cleanly without HTTP 500
		return false, nil
	}
	return true, nil
}

// BroadcastToBotUsers sends an owner broadcast to matching non-banned BotEndUsers (optionally filtered by CRM tag).
func (m *Manager) BroadcastToBotUsers(ctx context.Context, botID, text, photoURL, btnText, btnURL, filterTag string) (sent int, totalMatched int, err error) {
	bot, ok := m.store.GetBot(botID)
	if !ok {
		return 0, 0, store.ErrNotFound
	}

	users := m.store.ListBotEndUsers(botID)
	wantTag := strings.ToLower(strings.TrimSpace(filterTag))

	var markup *tg.InlineKeyboardMarkup
	if strings.TrimSpace(btnText) != "" && strings.TrimSpace(btnURL) != "" {
		markup = &tg.InlineKeyboardMarkup{
			InlineKeyboard: [][]tg.InlineKeyboardButton{
				{{Text: strings.TrimSpace(btnText), URL: strings.TrimSpace(btnURL)}},
			},
		}
	}

	var matched []store.BotEndUser
	for _, eu := range users {
		if eu.IsBanned {
			continue
		}
		if wantTag != "" {
			matchedTag := false
			for _, t := range eu.Tags {
				if strings.EqualFold(strings.TrimSpace(t), wantTag) {
					matchedTag = true
					break
				}
			}
			if !matchedTag {
				continue
			}
		}
		matched = append(matched, eu)
	}
	totalMatched = len(matched)

	client := m.getClient(bot.Token)
	deliver := func(runCtx context.Context) (int, error) {
		delivered := 0
		for _, eu := range matched {
			if m.cfg.DisableTelegramNetwork || bot.Token == "" {
				delivered++
				continue
			}
			cctx, cancel := context.WithTimeout(runCtx, 8*time.Second)
			var sendErr error
			if strings.TrimSpace(photoURL) != "" {
				_, sendErr = client.SendPhoto(cctx, tg.SendPhotoParams{
					ChatID:      eu.TGID,
					Photo:       strings.TrimSpace(photoURL),
					Caption:     text,
					ReplyMarkup: markup,
				})
			} else {
				_, sendErr = client.SendMessage(cctx, tg.SendMessageParams{
					ChatID:      eu.TGID,
					Text:        text,
					ReplyMarkup: markup,
				})
			}
			cancel()
			if sendErr == nil {
				delivered++
			}
			select {
			case <-runCtx.Done():
				return delivered, runCtx.Err()
			case <-time.After(35 * time.Millisecond):
			}
		}
		return delivered, nil
	}

	// Large owner broadcasts run asynchronously in background to avoid HTTP / Cloudflare timeouts.
	if totalMatched > 50 && !m.cfg.DisableTelegramNetwork && bot.Token != "" {
		bgCtx := m.rootCtx
		if bgCtx == nil {
			bgCtx = context.Background()
		}
		go func() {
			delivered, _ := deliver(bgCtx)
			log.Printf("[engine] async bot broadcast %s done: sent=%d/%d", botID, delivered, totalMatched)
		}()
		return totalMatched, totalMatched, nil
	}

	sent, err = deliver(ctx)
	return sent, totalMatched, err

	return sent, totalMatched, nil
}

// --- Channel Posting & Moderation Queue Execution ---

func (m *Manager) PublishDirectChannelPost(
	ctx context.Context,
	botID, channel, textHTML, photoURL, buttonText, buttonURL string,
	authorTGID int64,
	authorName, authorUsername string,
) (*store.ChannelPost, bool, string, error) {
	bot, ok := m.store.GetBot(botID)
	if !ok {
		return nil, false, "", store.ErrNotFound
	}

	chTarget := resolveBotChannelTarget(bot, channel)
	if strings.TrimSpace(buttonText) != "" && strings.TrimSpace(buttonURL) == "" {
		buttonURL = fmt.Sprintf("https://t.me/%s?start=suggest", bot.Username)
	}

	publishedLive, tgMsgID, tgNote, sendErr := m.sendPostToTelegramChannel(ctx, bot, chTarget, textHTML, photoURL, buttonText, buttonURL)

	saved, err := m.store.CreateChannelPost(&store.ChannelPost{
		BotID:          bot.ID,
		Channel:        chTarget,
		AuthorTGID:     authorTGID,
		AuthorName:     authorName,
		AuthorUsername: strings.TrimPrefix(authorUsername, "@"),
		Text:           textHTML,
		PhotoURL:       photoURL,
		ButtonText:     buttonText,
		ButtonURL:      buttonURL,
		Status:         "published",
		IsAnonymous:    authorName == "",
		TGMessageID:    tgMsgID,
		TelegramNote:   tgNote,
	})
	if err != nil {
		return nil, false, "", err
	}
	return saved, publishedLive, tgNote, sendErr
}

func (m *Manager) ModerateChannelPost(ctx context.Context, botID, postID, action, overrideChannel string) (*store.ChannelPost, bool, string, error) {
	bot, ok := m.store.GetBot(botID)
	if !ok {
		return nil, false, "", store.ErrNotFound
	}
	post, exists := m.store.GetChannelPost(postID)
	if !exists || post.BotID != botID {
		return nil, false, "", store.ErrNotFound
	}

	chTarget := post.Channel
	if strings.TrimSpace(overrideChannel) != "" {
		chTarget = resolveBotChannelTarget(bot, overrideChannel)
	} else {
		chTarget = resolveBotChannelTarget(bot, chTarget)
	}

	if action == "reject" {
		updated, err := m.store.MutateChannelPost(postID, func(cp *store.ChannelPost) error {
			cp.Status = "rejected"
			cp.Channel = chTarget
			return nil
		})
		if err != nil {
			return nil, false, "", err
		}
		if post.AuthorTGID != 0 && !m.cfg.DisableTelegramNetwork && bot.Token != "" {
			client := m.clientFactory(bot.Token)
			cctx, cancel := context.WithTimeout(ctx, 8*time.Second)
			_, _ = client.SendMessage(cctx, tg.SendMessageParams{
				ChatID: post.AuthorTGID,
				Text:   fmt.Sprintf("ℹ️ Ваше предложенное сообщение для канала <b>%s</b> было отклонено модератором.", tg.EscapeHTML(chTarget)),
			})
			cancel()
		}
		return updated, false, "", nil
	}

	isAnon := action == "approve_anon"
	finalHTML := formatChannelSubmissionHTML(post, isAnon)
	btnURL := post.ButtonURL
	if strings.TrimSpace(post.ButtonText) != "" && strings.TrimSpace(btnURL) == "" {
		btnURL = fmt.Sprintf("https://t.me/%s?start=suggest", bot.Username)
	}

	publishedLive, tgMsgID, tgNote, _ := m.sendPostToTelegramChannel(ctx, bot, chTarget, finalHTML, post.PhotoURL, post.ButtonText, btnURL)

	updated, err := m.store.MutateChannelPost(postID, func(cp *store.ChannelPost) error {
		cp.Status = "published"
		cp.IsAnonymous = isAnon
		cp.Channel = chTarget
		cp.TGMessageID = tgMsgID
		cp.TelegramNote = tgNote
		return nil
	})
	if err != nil {
		return nil, false, "", err
	}

	// Notify submitting author when approved!
	if post.AuthorTGID != 0 && !m.cfg.DisableTelegramNetwork && bot.Token != "" {
		client := m.clientFactory(bot.Token)
		cctx, cancel := context.WithTimeout(ctx, 8*time.Second)
		_, _ = client.SendMessage(cctx, tg.SendMessageParams{
			ChatID:          post.AuthorTGID,
			MessageEffectID: "5046509860389126442",
			Text:            fmt.Sprintf("🎉 <b>Ваш пост одобрен модератором и опубликован в канале %s!</b>", tg.EscapeHTML(chTarget)),
		})
		cancel()
	}

	return updated, publishedLive, tgNote, nil
}

func formatChannelSubmissionHTML(post *store.ChannelPost, isAnon bool) string {
	uname := post.AuthorUsername
	if uname == "" {
		uname = "подписчик"
	}
	firstName := post.AuthorName
	if firstName == "" {
		firstName = "Подписчик"
	}

	if isAnon {
		tpl := strings.TrimSpace(post.AnonTemplate)
		if tpl == "" {
			tpl = "📢 <b>Анонимный пост от подписчика:</b>\n\n{user_answer}"
		}
		r := strings.NewReplacer(
			"{user_answer}", tg.EscapeHTML(post.Text),
			"{first_name}", "Аноним",
			"{username}", "hidden",
		)
		return r.Replace(tpl)
	}

	tpl := strings.TrimSpace(post.PostTemplate)
	if tpl == "" {
		authorLine := tg.EscapeHTML(firstName)
		if post.AuthorUsername != "" {
			authorLine += " (@" + tg.EscapeHTML(strings.TrimPrefix(post.AuthorUsername, "@")) + ")"
		}
		return fmt.Sprintf("📢 <b>Предложка подписчиков:</b>\n\n%s\n\n👤 Автор: <b>%s</b>", tg.EscapeHTML(post.Text), authorLine)
	}
	r := strings.NewReplacer(
		"{user_answer}", tg.EscapeHTML(post.Text),
		"{first_name}", tg.EscapeHTML(firstName),
		"{username}", tg.EscapeHTML(strings.TrimPrefix(uname, "@")),
	)
	return r.Replace(tpl)
}

func (m *Manager) sendPostToTelegramChannel(ctx context.Context, bot *store.Bot, channel, textHTML, photoURL, btnText, btnURL string) (bool, int, string, error) {
	if m.cfg.DisableTelegramNetwork {
		return true, 101, "", nil
	}
	if bot.Token == "" {
		note := fmt.Sprintf("Добавьте бота @%s администратором в канал %s для публикации постов в реальном времени.", bot.Username, channel)
		return false, 0, note, fmt.Errorf("missing token")
	}

	var markup *tg.InlineKeyboardMarkup
	if strings.TrimSpace(btnText) != "" && strings.TrimSpace(btnURL) != "" {
		markup = &tg.InlineKeyboardMarkup{
			InlineKeyboard: [][]tg.InlineKeyboardButton{
				{{Text: strings.TrimSpace(btnText), URL: strings.TrimSpace(btnURL)}},
			},
		}
	}

	client := m.clientFactory(bot.Token)
	cctx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()

	var sentMsg *tg.Message
	var err error
	if strings.TrimSpace(photoURL) != "" {
		sentMsg, err = client.SendPhoto(cctx, tg.SendPhotoParams{
			ChatID:      channel,
			Photo:       strings.TrimSpace(photoURL),
			Caption:     textHTML,
			ReplyMarkup: markup,
		})
	} else {
		sentMsg, err = client.SendMessage(cctx, tg.SendMessageParams{
			ChatID:      channel,
			Text:        textHTML,
			ReplyMarkup: markup,
		})
	}

	if err != nil {
		note := fmt.Sprintf("Добавьте бота @%s администратором в канал %s с правом публикации сообщений (ответ Telegram: %s).", bot.Username, channel, err.Error())
		return false, 0, note, err
	}
	msgID := 0
	if sentMsg != nil {
		msgID = sentMsg.MessageID
	}
	return true, msgID, "", nil
}
