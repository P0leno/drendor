package mainbot

import (
	"context"
	"crypto/rand"
	"fmt"
	"log"
	"math/big"
	"regexp"
	"strconv"
	"strings"
	"time"

	"drendor/server/internal/config"
	"drendor/server/internal/engine"
	"drendor/server/internal/presets"
	"drendor/server/internal/store"
	"drendor/server/internal/tg"
)

var reBotToken = regexp.MustCompile(`^[0-9]{7,12}:[A-Za-z0-9_-]{30,60}$`)

type Runner struct {
	cfg           *config.Config
	store         *store.Store
	engine        *engine.Manager
	client        *tg.Client
	clientFactory func(token string) *tg.Client
	webhookSecret string
	cancel        context.CancelFunc
	done          chan struct{}
}

func New(cfg *config.Config, st *store.Store, eng *engine.Manager, factory func(token string) *tg.Client) *Runner {
	if factory == nil {
		factory = tg.NewClient
	}
	return &Runner{
		cfg:           cfg,
		store:         st,
		engine:        eng,
		client:        factory(cfg.MainBotToken),
		clientFactory: factory,
		webhookSecret: "mainwh_" + store.RandomHex(10),
		done:          make(chan struct{}),
	}
}

func (r *Runner) Client() *tg.Client {
	return r.client
}

func (r *Runner) Start(ctx context.Context) {
	bctx, cancel := context.WithCancel(ctx)
	r.cancel = cancel

	if r.cfg.MainBotToken == "" || r.cfg.DisableTelegramNetwork {
		close(r.done)
		return
	}

	// Refresh MainBotUsername via getMe if reachable
	meCtx, meCancel := context.WithTimeout(bctx, 8*time.Second)
	if me, err := r.client.GetMe(meCtx); err == nil && me.Username != "" {
		r.cfg.MainBotUsername = me.Username
		log.Printf("[mainbot] verified @%s (id=%d)", me.Username, me.ID)
	} else if err != nil {
		log.Printf("[mainbot] getMe warn (using fallback @%s): %v", r.cfg.MainBotUsername, err)
	}
	meCancel()

	if r.cfg.IsWebhookMode() {
		go func() {
			defer close(r.done)
			whURL := fmt.Sprintf("%s/api/v1/webhooks/main", r.cfg.WebhookBaseURL)
			cctx, ccancel := context.WithTimeout(bctx, 10*time.Second)
			defer ccancel()
			if err := r.client.SetWebhook(cctx, whURL, r.webhookSecret); err != nil {
				log.Printf("[mainbot] setWebhook error: %v", err)
			} else {
				log.Printf("[mainbot] webhook registered -> %s", whURL)
			}
			<-bctx.Done()
		}()
	} else {
		go r.pollLoop(bctx)
	}
}

func (r *Runner) Stop() {
	if r.cancel != nil {
		r.cancel()
	}
	select {
	case <-r.done:
	case <-time.After(1500 * time.Millisecond):
	}
}

func (r *Runner) pollLoop(ctx context.Context) {
	defer close(r.done)

	delCtx, delCancel := context.WithTimeout(ctx, 8*time.Second)
	if err := r.client.DeleteWebhook(delCtx, false); err != nil {
		log.Printf("[mainbot] deleteWebhook warn: %v", err)
	}
	delCancel()

	log.Printf("[mainbot] long-polling active for @%s", r.cfg.MainBotUsername)
	var offset int64
	backoff := time.Second

	for {
		select {
		case <-ctx.Done():
			return
		default:
		}

		reqCtx, reqCancel := context.WithTimeout(ctx, 26*time.Second)
		updates, err := r.client.GetUpdates(reqCtx, offset, 20)
		reqCancel()

		if err != nil {
			if ctx.Err() != nil {
				return
			}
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
		for _, u := range updates {
			if u.UpdateID >= offset {
				offset = u.UpdateID + 1
			}
			r.ProcessUpdate(ctx, &u)
		}
	}
}

func (r *Runner) HandleWebhook(ctx context.Context, secretHeader string, upd *tg.Update) error {
	if r.webhookSecret != "" && secretHeader != "" && secretHeader != r.webhookSecret {
		return store.ErrUnauthorized
	}
	r.ProcessUpdate(ctx, upd)
	return nil
}

func (r *Runner) ProcessUpdate(ctx context.Context, upd *tg.Update) {
	if upd.PreCheckoutQuery != nil {
		_ = r.client.AnswerPreCheckoutQuery(ctx, upd.PreCheckoutQuery.ID, true, "")
		return
	}

	if upd.Message != nil && upd.Message.SuccessfulPayment != nil {
		r.handleSuccessfulPayment(ctx, upd.Message)
		return
	}

	if upd.CallbackQuery != nil {
		r.handleCallback(ctx, upd.CallbackQuery)
		return
	}

	if upd.Message != nil && upd.Message.From != nil {
		r.handleMessage(ctx, upd.Message)
	}
}

func (r *Runner) handleMessage(ctx context.Context, msg *tg.Message) {
	from := msg.From
	chatID := msg.Chat.ID
	user, _ := r.store.UpsertTelegramUser(from.ID, from.Username, from.FirstName, from.LastName, r.cfg.AdminTGID)

	// 1. Check if message contains custom_emoji entities (Emoji Extractor!)
	extracted := tg.ExtractCustomEmojisFromMessage(msg)
	if len(extracted) > 0 {
		r.handleExtractedCustomEmojis(ctx, chatID, from.ID, extracted)
		return
	}

	text := strings.TrimSpace(msg.Text)
	if text == "" {
		return
	}

	// 2. /start login_<challenge_id>
	if strings.HasPrefix(text, "/start ") {
		arg := strings.TrimSpace(strings.TrimPrefix(text, "/start "))
		if strings.HasPrefix(arg, "login_") {
			challengeID := strings.TrimPrefix(arg, "login_")
			r.sendLoginConfirmationPrompt(ctx, chatID, from, challengeID)
			return
		}
	}

	// 3. Normal /start
	if text == "/start" || strings.HasPrefix(text, "/start") {
		r.store.SetMainBotState(from.ID, store.MainBotChatState{})
		r.sendWelcomeMenu(ctx, chatID, user)
		return
	}

	// 4. Emoji pack URL pasted directly into Main Bot
	if strings.Contains(strings.ToLower(text), "t.me/addemoji/") || strings.HasPrefix(strings.ToLower(text), "tg://addemoji") {
		r.handleEmojiPackLinkInChat(ctx, chatID, user, text)
		return
	}

	// 5. BotFather Token pasted directly (either in await_token step OR spontaneously!)
	chatState := r.store.GetMainBotState(from.ID)
	if chatState.Step == "await_token" || reBotToken.MatchString(text) {
		r.handleBotTokenSubmission(ctx, chatID, from.ID, text)
		return
	}

	r.sendWelcomeMenu(ctx, chatID, user)
}

func generateThreeLoginCodes(realCode string) []string {
	seen := map[string]bool{realCode: true}
	codes := []string{realCode}
	for len(codes) < 3 {
		cand := store.RandomTwoDigitCode()
		if !seen[cand] {
			seen[cand] = true
			codes = append(codes, cand)
		}
	}
	// Cryptographic Fisher-Yates shuffle so the real number position is unpredictable
	for i := len(codes) - 1; i > 0; i-- {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(i+1)))
		if err == nil {
			j := int(n.Int64())
			codes[i], codes[j] = codes[j], codes[i]
		}
	}
	return codes
}

func (r *Runner) sendLoginConfirmationPrompt(ctx context.Context, chatID int64, from *tg.User, challengeID string) {
	ch, ok := r.store.GetLoginChallenge(challengeID)
	if !ok || ch.Status != "pending" {
		_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text:   "⚠️ <b>Сессия входа устарела или не найдена.</b>\nОткройте страницу входа на <b>drendor.com</b> и попробуйте ещё раз.",
		})
		return
	}

	uname := from.FirstName
	if from.Username != "" {
		uname = "@" + from.Username
	}
	options := generateThreeLoginCodes(ch.Code)
	numberRow := make([]tg.InlineKeyboardButton, 0, 3)
	for _, opt := range options {
		numberRow = append(numberRow, tg.InlineKeyboardButton{
			Text:         opt,
			CallbackData: fmt.Sprintf("login_pick:%s:%s", ch.ID, opt),
			Style:        "danger", // Drendor signature Signal Crimson system color (Bot API 9.4)
		})
	}

	prompt := fmt.Sprintf(
		"🔐 <b>Подтверждение входа в %s</b>\n\nВыберите число, которое отображается сейчас на экране сайта:\n\nАккаунт: <b>%s</b> (ID: <code>%d</code>)",
		r.cfg.BaseDomain,
		tg.EscapeHTML(uname),
		from.ID,
	)
	markup := &tg.InlineKeyboardMarkup{
		InlineKeyboard: [][]tg.InlineKeyboardButton{
			numberRow,
			{{Text: "Отмена", CallbackData: "cancel_login:" + ch.ID}},
		},
	}
	_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
		ChatID:      chatID,
		Text:        prompt,
		ReplyMarkup: markup,
	})
}

func (r *Runner) sendWelcomeMenu(ctx context.Context, chatID int64, user *store.User) {
	name := "друг"
	isAdmin := chatID == r.cfg.AdminTGID
	plan := "free"
	if user != nil {
		if user.FirstName != "" {
			name = user.FirstName
		}
		isAdmin = isAdmin || user.IsAdmin
		plan = user.Plan
	}

	welcome := fmt.Sprintf(
		"<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Добро пожаловать в Drendor, %s!</b>\n\n"+
			"Конструктор Telegram-ботов по блокам, платных деанон-вопросов, ИИ-агентов и Mini Apps на поддоменах <code>*.%s</code>.\n\n"+
			"🎁 <b>7 дней бесплатно</b> и без рекламы для каждого нового бота!\n"+
			"💎 Ваш тариф: <b>%s</b>",
		tg.EscapeHTML(name),
		r.cfg.BaseDomain,
		strings.ToUpper(plan),
	)

	rows := [][]tg.InlineKeyboardButton{
		{{Text: "🌐 Открыть конструктор", URL: r.cfg.SafeTelegramSiteURL()}},
		{
			{Text: "🤖 Мои боты", CallbackData: "my_bots"},
			{Text: "➕ Добавить бота по токену", CallbackData: "add_bot_prompt"},
		},
		{
			{Text: "✨ Парсер Прем-Эмодзи", CallbackData: "emoji_help"},
			{Text: "💎 Тарифы / Убрать рекламу", CallbackData: "plans_menu"},
		},
	}
	if isAdmin {
		rows = append(rows, []tg.InlineKeyboardButton{
			{Text: "👑 Админ-панель владельца", CallbackData: "admin_menu"},
		})
	}

	_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
		ChatID:      chatID,
		Text:        welcome,
		ReplyMarkup: &tg.InlineKeyboardMarkup{InlineKeyboard: rows},
	})
}

func (r *Runner) handleExtractedCustomEmojis(ctx context.Context, chatID int64, userTGID int64, extracted []tg.ExtractedCustomEmoji) {
	ids := make([]string, 0, len(extracted))
	for _, e := range extracted {
		ids = append(ids, e.CustomEmojiID)
	}

	stickerMap := make(map[string]tg.Sticker)
	if !r.cfg.DisableTelegramNetwork {
		cctx, cancel := context.WithTimeout(ctx, 6*time.Second)
		if stickers, err := r.client.GetCustomEmojiStickers(cctx, ids); err == nil {
			for _, st := range stickers {
				if st.CustomEmojiID != "" {
					stickerMap[st.CustomEmojiID] = st
				}
			}
		}
		cancel()
	}

	var saveItems []store.EmojiItem
	var sb strings.Builder
	sb.WriteString(fmt.Sprintf("✨ <b>Извлечено кастомных эмодзи: %d</b>\nОни сохранены в ваш профиль Drendor Studio!\n\n<b>Готовый HTML-код для вставки в блоки бота:</b>\n\n", len(extracted)))

	for i, e := range extracted {
		fileID := "builtin_sparkles"
		isAnim := true
		isVid := false
		if st, ok := stickerMap[e.CustomEmojiID]; ok {
			fileID = st.BestPreviewFileID()
			isAnim = st.IsAnimated
			isVid = st.IsVideo
		}
		saveItems = append(saveItems, store.EmojiItem{
			CustomEmojiID: e.CustomEmojiID,
			Emoji:         e.Emoji,
			FileID:        fileID,
			ThumbURL:      "/api/v1/emoji/file/" + fileID,
			IsAnimated:    isAnim,
			IsVideo:       isVid,
			PackName:      "saved_from_chat",
		})
		if i < 12 {
			sb.WriteString(fmt.Sprintf(
				"%s ID: <code>%s</code>\n<code>&lt;tg-emoji emoji-id=\"%s\"&gt;%s&lt;/tg-emoji&gt;</code>\n\n",
				e.Emoji, e.CustomEmojiID, e.CustomEmojiID, tg.EscapeHTML(e.Emoji),
			))
		}
	}

	_, _ = r.store.AddUserSavedEmojis(userTGID, r.cfg.AdminTGID, saveItems)
	_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
		ChatID: chatID,
		Text:   sb.String(),
		ReplyMarkup: &tg.InlineKeyboardMarkup{
			InlineKeyboard: [][]tg.InlineKeyboardButton{
				{{Text: "🌐 Открыть Studio", URL: r.cfg.SafeTelegramSiteURL()}},
				{{Text: "⬅️ В меню", CallbackData: "main_menu"}},
			},
		},
	})
}

func (r *Runner) handleEmojiPackLinkInChat(ctx context.Context, chatID int64, user *store.User, raw string) {
	shortName := tg.ExtractPackShortName(raw)
	if shortName == "" {
		_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text:   "⚠️ Не удалось распознать ссылку на пак. Пример: <code>https://t.me/addemoji/RestrictedEmoji</code>",
		})
		return
	}

	ss, err := r.client.GetStickerSet(ctx, shortName)
	if err != nil {
		_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text:   fmt.Sprintf("⚠️ Не удалось загрузить набор <code>%s</code>: %s", tg.EscapeHTML(shortName), tg.EscapeHTML(err.Error())),
		})
		return
	}

	pack := tg.ConvertStickerSetToPack(ss)
	uid := ""
	if user != nil {
		uid = user.ID
	}
	_ = r.store.SaveEmojiPack(pack, uid)

	var sb strings.Builder
	sb.WriteString(fmt.Sprintf("🎨 <b>Пак «%s» успешно добавлен!</b>\nЭмодзи в наборе: <b>%d</b> (уже доступны в визуальном конструкторе Studio).\n\n<b>Примеры кодов:</b>\n", tg.EscapeHTML(pack.Title), len(pack.Emojis)))
	limit := len(pack.Emojis)
	if limit > 6 {
		limit = 6
	}
	for i := 0; i < limit; i++ {
		em := pack.Emojis[i]
		sb.WriteString(fmt.Sprintf("• <code>{{emoji:%s:%s}}</code>\n", em.CustomEmojiID, tg.EscapeHTML(em.Emoji)))
	}

	_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
		ChatID: chatID,
		Text:   sb.String(),
		ReplyMarkup: &tg.InlineKeyboardMarkup{
			InlineKeyboard: [][]tg.InlineKeyboardButton{
				{{Text: "🌐 Открыть в конструкторе", URL: r.cfg.SafeTelegramSiteURL()}},
				{{Text: "⬅️ В меню", CallbackData: "main_menu"}},
			},
		},
	})
}

func (r *Runner) handleBotTokenSubmission(ctx context.Context, chatID int64, userTGID int64, token string) {
	token = strings.TrimSpace(token)
	if !reBotToken.MatchString(token) {
		_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text:   "⚠️ Это не похоже на токен от @BotFather.\nФормат токена: <code>1234567890:AAH...</code>\n\nОтправьте корректный токен или нажмите «Отмена».",
			ReplyMarkup: &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: "❌ Отмена", CallbackData: "main_menu"}},
				},
			},
		})
		return
	}

	var tgID int64
	botUsername := "new_drendor_bot"
	botName := "My Drendor Bot"

	if !r.cfg.DisableTelegramNetwork {
		testClient := r.clientFactory(token)
		cctx, cancel := context.WithTimeout(ctx, 8*time.Second)
		me, err := testClient.GetMe(cctx)
		cancel()
		if err != nil {
			_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: chatID,
				Text:   fmt.Sprintf("❌ Токен отклонён Telegram API: <code>%s</code>\nПроверьте токен в @BotFather и отправьте снова.", tg.EscapeHTML(err.Error())),
			})
			return
		}
		tgID = me.ID
		botUsername = me.Username
		if me.FirstName != "" {
			botName = me.FirstName
		}
	}

	r.store.SetMainBotState(userTGID, store.MainBotChatState{
		Step:               "await_preset",
		PendingToken:       token,
		PendingBotUsername: botUsername,
		PendingBotName:     botName,
		PendingBotTGID:     tgID,
	})

	allPresets := presets.All(r.cfg.MiniAppPublicURL("demo"))
	var rows [][]tg.InlineKeyboardButton
	for _, p := range allPresets {
		rows = append(rows, []tg.InlineKeyboardButton{
			{Text: p.Name, CallbackData: "pick_preset:" + p.ID},
		})
	}
	rows = append(rows, []tg.InlineKeyboardButton{{Text: "❌ Отмена", CallbackData: "main_menu"}})

	_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
		ChatID: chatID,
		Text: fmt.Sprintf(
			"✅ <b>Токен проверен: @%s (%s)</b>!\n\nВыберите готовый шаблон — бот запустится за 1 секунду:",
			tg.EscapeHTML(botUsername),
			tg.EscapeHTML(botName),
		),
		ReplyMarkup: &tg.InlineKeyboardMarkup{InlineKeyboard: rows},
	})
}

func (r *Runner) handleCallback(ctx context.Context, cq *tg.CallbackQuery) {
	chatID := cq.From.ID
	msgID := 0
	if cq.Message != nil {
		chatID = cq.Message.Chat.ID
		msgID = cq.Message.MessageID
	}
	user, _ := r.store.UpsertTelegramUser(cq.From.ID, cq.From.Username, cq.From.FirstName, cq.From.LastName, r.cfg.AdminTGID)
	data := cq.Data

	// 1. Google-Style 3-Number Web Login Picker (2 random decoys + 1 real code)
	if strings.HasPrefix(data, "login_pick:") {
		rest := strings.TrimPrefix(data, "login_pick:")
		parts := strings.SplitN(rest, ":", 2)
		if len(parts) != 2 {
			_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "Некорректный запрос", true)
			return
		}
		chID, pickedCode := parts[0], parts[1]
		ch, ok := r.store.GetLoginChallenge(chID)
		if !ok || ch.Status != "pending" {
			_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "Сессия устарела — обновите страницу входа", true)
			return
		}
		if pickedCode != ch.Code {
			r.store.ExpireLoginChallenge(chID)
			_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "❌ Неверное число — на сайте появился новый код", true)
			if msgID != 0 {
				_, _ = r.client.EditMessageText(ctx, tg.EditMessageTextParams{
					ChatID:    chatID,
					MessageID: msgID,
					Text:      fmt.Sprintf("❌ <b>Выбрано неверное число (%s).</b>\n\nЗапрос входа отменён в целях безопасности. Вернитесь на <b>%s</b> — код уже обновился.", tg.EscapeHTML(pickedCode), r.cfg.BaseDomain),
				})
			}
			return
		}
		_, _, err := r.store.ConfirmLoginChallenge(chID, cq.From.ID, cq.From.Username, cq.From.FirstName, r.cfg.AdminTGID)
		if err != nil {
			_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "Ссылка устарела, обновите страницу входа", true)
			return
		}
		_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "✅ Вход подтверждён!", false)
		doneText := fmt.Sprintf("✅ <b>Вход в %s подтверждён!</b>\n\nВернитесь в браузер — личный кабинет уже открыт.", r.cfg.BaseDomain)
		if msgID != 0 {
			_, _ = r.client.EditMessageText(ctx, tg.EditMessageTextParams{
				ChatID:    chatID,
				MessageID: msgID,
				Text:      doneText,
				ReplyMarkup: &tg.InlineKeyboardMarkup{
					InlineKeyboard: [][]tg.InlineKeyboardButton{
						{{Text: "Открыть кабинет", URL: r.cfg.SafeTelegramSiteURL(), Style: "danger"}},
					},
				},
			})
		} else {
			_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{ChatID: chatID, Text: doneText})
		}
		return
	}

	// Legacy direct confirm callback (kept for backwards compatibility)
	if strings.HasPrefix(data, "confirm_login:") {
		chID := strings.TrimPrefix(data, "confirm_login:")
		_, _, err := r.store.ConfirmLoginChallenge(chID, cq.From.ID, cq.From.Username, cq.From.FirstName, r.cfg.AdminTGID)
		if err != nil {
			_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "Ссылка устарела, обновите страницу входа", true)
			return
		}
		_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "✅ Вход подтверждён!", false)
		doneText := fmt.Sprintf("✅ Вы успешно вошли в панель <b>%s</b>!\n\nВернитесь в браузер — панель управления уже открыта.", r.cfg.BaseDomain)
		if msgID != 0 {
			_, _ = r.client.EditMessageText(ctx, tg.EditMessageTextParams{
				ChatID:    chatID,
				MessageID: msgID,
				Text:      doneText,
				ReplyMarkup: &tg.InlineKeyboardMarkup{
					InlineKeyboard: [][]tg.InlineKeyboardButton{
						{{Text: "Открыть кабинет", URL: r.cfg.SafeTelegramSiteURL(), Style: "danger"}},
					},
				},
			})
		} else {
			_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{ChatID: chatID, Text: doneText})
		}
		return
	}

	if strings.HasPrefix(data, "cancel_login:") {
		chID := strings.TrimPrefix(data, "cancel_login:")
		r.store.ExpireLoginChallenge(chID)
		_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "Вход отменён", false)
		if msgID != 0 {
			_, _ = r.client.EditMessageText(ctx, tg.EditMessageTextParams{
				ChatID:    chatID,
				MessageID: msgID,
				Text:      "❌ Запрос на вход отклонён.",
			})
		}
		return
	}

	if data == "main_menu" {
		_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		r.store.SetMainBotState(cq.From.ID, store.MainBotChatState{})
		r.sendWelcomeMenu(ctx, chatID, user)
		return
	}

	if data == "my_bots" {
		_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		bots := r.store.ListBotsByOwnerTGID(cq.From.ID)
		if len(bots) == 0 {
			_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: chatID,
				Text:   "🤖 У вас пока нет подключённых ботов.\nНажмите кнопку ниже и отправьте токен от @BotFather!",
				ReplyMarkup: &tg.InlineKeyboardMarkup{
					InlineKeyboard: [][]tg.InlineKeyboardButton{
						{{Text: "➕ Добавить бота по токену", CallbackData: "add_bot_prompt"}},
						{{Text: "⬅️ В меню", CallbackData: "main_menu"}},
					},
				},
			})
			return
		}
		var sb strings.Builder
		sb.WriteString(fmt.Sprintf("🤖 <b>Ваши боты (%d):</b>\n\n", len(bots)))
		var rows [][]tg.InlineKeyboardButton
		for _, b := range bots {
			euCount, _ := r.store.GetBotCounts(b.ID)
			sb.WriteString(fmt.Sprintf("• <b>@%s</b> — статус: <code>%s</code>, тариф: <b>%s</b>, юзеров: <b>%d</b>\n", tg.EscapeHTML(b.Username), b.Status, b.Plan, euCount))
			rows = append(rows, []tg.InlineKeyboardButton{
				{Text: "🔗 @" + b.Username, URL: "https://t.me/" + b.Username},
				{Text: "💎 Убрать рекламу", CallbackData: fmt.Sprintf("buy_plan:pro:1:%s", b.ID)},
			})
		}
		rows = append(rows, []tg.InlineKeyboardButton{{Text: "➕ Добавить ещё бота", CallbackData: "add_bot_prompt"}})
		rows = append(rows, []tg.InlineKeyboardButton{{Text: "⬅️ В меню", CallbackData: "main_menu"}})
		_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
			ChatID:      chatID,
			Text:        sb.String(),
			ReplyMarkup: &tg.InlineKeyboardMarkup{InlineKeyboard: rows},
		})
		return
	}

	if data == "add_bot_prompt" {
		_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		r.store.SetMainBotState(cq.From.ID, store.MainBotChatState{Step: "await_token"})
		_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text: "➕ <b>Подключение нового бота</b>\n\n" +
				"1. Откройте @BotFather и создайте бота командой <code>/newbot</code>\n" +
				"2. Скопируйте выданный HTTP API токен (вида <code>123456:AAH...</code>)\n" +
				"3. Пришлите токен прямо сюда ответным сообщением!",
			ReplyMarkup: &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: "❌ Отмена", CallbackData: "main_menu"}},
				},
			},
		})
		return
	}

	if strings.HasPrefix(data, "pick_preset:") {
		presetID := strings.TrimPrefix(data, "pick_preset:")
		st := r.store.GetMainBotState(cq.From.ID)
		if st.PendingToken == "" {
			_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "Сначала отправьте токен бота", true)
			return
		}
		_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "🚀 Запускаем бота...", false)
		r.store.SetMainBotState(cq.From.ID, store.MainBotChatState{})

		preset, _ := presets.Get(presetID, r.cfg.MiniAppPublicURL("demo"))
		existing, found := r.store.FindBotByToken(st.PendingToken)
		id := ""
		if found {
			id = existing.ID
		}
		now := time.Now().UTC()
		botObj := &store.Bot{
			ID:          id,
			OwnerID:     user.ID,
			OwnerTGID:   user.TGID,
			Token:       st.PendingToken,
			TGBotID:     st.PendingBotTGID,
			Username:    st.PendingBotUsername,
			Name:        st.PendingBotName,
			PresetID:    preset.ID,
			Status:      "running",
			IsActive:    true,
			Mode:        r.cfg.ModeName(),
			Plan:        "trial",
			TrialEndsAt: now.Add(7 * 24 * time.Hour),
			AICredits:   50,
			MiniAppURL:  r.cfg.MiniAppPublicURL("demo"),
			Flow:        preset.DefaultFlow,
			Settings: store.BotSettings{
				SupportChatID:   user.TGID,
				AnonRevealStars: 49,
			},
		}
		saved, err := r.store.CreateOrUpdateBot(botObj)
		if err != nil {
			_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{ChatID: chatID, Text: "❌ Ошибка сохранения бота."})
			return
		}
		_ = r.engine.StartBot(saved.ID)

		_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
			ChatID:          chatID,
			MessageEffectID: "5046509860389126442",
			Text: fmt.Sprintf(
				"🎉 <b>Бот @%s запущен и уже отвечает!</b>\n\n"+
					"📦 Шаблон: <b>%s</b>\n"+
					"🎁 Тариф: <b>7 дней бесплатно без рекламы</b>\n\n"+
					"Нажмите кнопку ниже, чтобы протестировать вашего бота прямо сейчас, или настройте блоки в веб-студии:",
				tg.EscapeHTML(saved.Username),
				tg.EscapeHTML(preset.Name),
			),
			ReplyMarkup: &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: "🚀 Открыть @" + saved.Username, URL: "https://t.me/" + saved.Username}},
					{{Text: "🎨 Редактировать блоки в Studio", URL: r.cfg.SafeTelegramSiteURL()}},
					{{Text: "⬅️ В меню", CallbackData: "main_menu"}},
				},
			},
		})
		return
	}

	if data == "emoji_help" {
		_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		savedCount := 0
		if user != nil {
			savedCount = len(user.SavedEmojis)
		}
		_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text: fmt.Sprintf(
				"✨ <b>Парсер Telegram Premium Эмодзи</b>\n\n"+
					"Отправьте или перешлите мне:\n"+
					"1️⃣ <b>Любое сообщение с кастомными эмодзи</b> — я мгновенно вытащу все <code>custom_emoji_id</code>, сохраню их в ваш аккаунт Studio и пришлю готовый HTML-код!\n"+
					"2️⃣ <b>Ссылку на набор</b> вида <code>https://t.me/addemoji/PackName</code> — я импортирую весь пак с превью!\n\n"+
					"📦 Сохранено личных эмодзи: <b>%d</b>",
				savedCount,
			),
			ReplyMarkup: &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: "⬅️ В меню", CallbackData: "main_menu"}},
				},
			},
		})
		return
	}

	if data == "plans_menu" {
		_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
			ChatID: chatID,
			Text: "💎 <b>Тарифы Drendor (без рекламы и водяного знака)</b>\n\n" +
				"• <b>Pro (150 ⭐ / 299 ₽ в мес)</b> — 0% рекламы, 50% доход со Stars деанона, +300 ИИ-ответов\n" +
				"• <b>MiniApp Pro (250 ⭐ / 490 ₽ в мес)</b> — всё из Pro + хостинг Mini Apps на поддоменах <code>*.drendor.com</code>\n" +
				"• <b>Max (390 ⭐ / 790 ₽ в мес)</b> — безлимит ботов, кастомные поддомены, бесплатный деанон всех вопросов и +2000 ИИ-ответов!",
			ReplyMarkup: &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: "⭐ Купить Pro — 150 Stars", CallbackData: "buy_plan:pro:1:"}},
					{{Text: "⭐ Купить MiniApp Pro — 250 Stars", CallbackData: "buy_plan:miniapp_pro:1:"}},
					{{Text: "👑 Купить Max — 390 Stars", CallbackData: "buy_plan:max:1:"}},
					{{Text: "🤖 +1000 ответов ИИ — 100 Stars", CallbackData: "buy_ai:100"}},
					{{Text: "⬅️ В меню", CallbackData: "main_menu"}},
				},
			},
		})
		return
	}

	if strings.HasPrefix(data, "buy_plan:") {
		_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		parts := strings.Split(data, ":")
		plan := "pro"
		months := 1
		botID := ""
		if len(parts) >= 2 && parts[1] != "" {
			plan = parts[1]
		}
		if len(parts) >= 3 {
			if m, err := strconv.Atoi(parts[2]); err == nil && m > 0 {
				months = m
			}
		}
		if len(parts) >= 4 {
			botID = parts[3]
		}

		stars, rub, label := PlanPricing(plan, months)
		ord, _ := r.store.CreateOrder(&store.PaymentOrder{
			UserID:      user.ID,
			UserTGID:    user.TGID,
			BotID:       botID,
			Kind:        "plan_upgrade",
			Plan:        plan,
			Months:      months,
			Method:      "stars",
			AmountRub:   rub,
			AmountStars: stars,
		})

		_, _ = r.client.SendInvoice(ctx, tg.SendInvoiceParams{
			ChatID:      chatID,
			Title:       "Тариф " + label,
			Description: "Отключение рекламы и водяных знаков + расширенные возможности конструктора Drendor",
			Payload:     "order:" + ord.ID,
			Currency:    "XTR",
			Prices:      []tg.LabeledPrice{{Label: label, Amount: stars}},
		})
		return
	}

	if strings.HasPrefix(data, "buy_ai:") {
		_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "", false)
		ord, _ := r.store.CreateOrder(&store.PaymentOrder{
			UserID:      user.ID,
			UserTGID:    user.TGID,
			Kind:        "topup_ai",
			Method:      "stars",
			AmountRub:   199,
			AmountStars: 100,
		})
		_, _ = r.client.SendInvoice(ctx, tg.SendInvoiceParams{
			ChatID:      chatID,
			Title:       "Пакет +1000 ответов ИИ",
			Description: "Пополнение баланса умного ИИ-консультанта для всех ваших ботов на Drendor",
			Payload:     "order:" + ord.ID,
			Currency:    "XTR",
			Prices:      []tg.LabeledPrice{{Label: "+1000 ИИ-ответов", Amount: 100}},
		})
		return
	}

	// --- Owner Admin Panel (only for ADMIN_TG_ID = 6252527489) ---
	if cq.From.ID == r.cfg.AdminTGID || (user != nil && user.IsAdmin) {
		if data == "admin_menu" {
			_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "", false)
			ov := r.store.GetAdminOverview()
			text := fmt.Sprintf(
				"👑 <b>Админ-панель Drendor (%s)</b>\n\n"+
					"👥 Пользователей платформы: <b>%d</b>\n"+
					"🤖 Всего клиентских ботов: <b>%d</b> (активных: <b>%d</b>)\n"+
					"💬 End-юзеров во всех ботах: <b>%d</b>\n"+
					"📢 Активных рекламных кампаний: <b>%d</b>\n"+
					"💰 Выручка: <b>%.0f ₽</b> + <b>%d ⭐</b>",
				r.cfg.BaseDomain,
				ov.TotalUsers,
				ov.TotalBots,
				r.engine.ActiveCount(),
				ov.TotalEndUsers,
				ov.ActiveAds,
				ov.RevenueRub,
				ov.RevenueStars,
			)
			var rows [][]tg.InlineKeyboardButton
			rows = append(rows, []tg.InlineKeyboardButton{{Text: "🤖 Список всех ботов / Тест триала", CallbackData: "admin_bots"}})
			if len(ov.Campaigns) > 0 {
				rows = append(rows, []tg.InlineKeyboardButton{
					{Text: "📢 Запустить рекламную рассылку", CallbackData: "admin_broadcast:" + ov.Campaigns[0].ID},
				})
			}
			rows = append(rows, []tg.InlineKeyboardButton{{Text: "🌐 Веб Админ-центр", URL: r.cfg.SafeTelegramSiteURL()}})
			rows = append(rows, []tg.InlineKeyboardButton{{Text: "⬅️ В меню", CallbackData: "main_menu"}})

			_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
				ChatID:      chatID,
				Text:        text,
				ReplyMarkup: &tg.InlineKeyboardMarkup{InlineKeyboard: rows},
			})
			return
		}

		if data == "admin_bots" {
			_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "", false)
			bots := r.store.ListAllBots()
			var sb strings.Builder
			sb.WriteString("👑 <b>Все клиентские боты:</b>\n\n")
			var rows [][]tg.InlineKeyboardButton
			for i, b := range bots {
				if i >= 10 {
					break
				}
				eu, _ := r.store.GetBotCounts(b.ID)
				sb.WriteString(fmt.Sprintf("• <b>@%s</b> — план: <code>%s</code>, юзеров: <b>%d</b>\n", tg.EscapeHTML(b.Username), b.Plan, eu))
				rows = append(rows, []tg.InlineKeyboardButton{
					{Text: "⏳ Завершить 7д триал @" + b.Username, CallbackData: "admin_expire:" + b.ID},
				})
			}
			rows = append(rows, []tg.InlineKeyboardButton{{Text: "⬅️ Назад в админку", CallbackData: "admin_menu"}})
			_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
				ChatID:      chatID,
				Text:        sb.String(),
				ReplyMarkup: &tg.InlineKeyboardMarkup{InlineKeyboard: rows},
			})
			return
		}

		if strings.HasPrefix(data, "admin_expire:") {
			botID := strings.TrimPrefix(data, "admin_expire:")
			_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "⏳ Триал завершён, отправляем уведомление!", false)
			updated, notified, err := r.engine.ExpireBotTrial(ctx, botID)
			if err == nil {
				_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
					ChatID: chatID,
					Text:   fmt.Sprintf("✅ Триал бота <b>@%s</b> переведён в <code>free_ads</code> (уведомление владельцу: <code>%v</code>).", tg.EscapeHTML(updated.Username), notified),
				})
			}
			return
		}

		if strings.HasPrefix(data, "admin_broadcast:") {
			adID := strings.TrimPrefix(data, "admin_broadcast:")
			_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "📢 Рассылка запущена...", false)
			sent, failed, err := r.engine.BroadcastAdCampaign(ctx, adID)
			if err != nil {
				_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{ChatID: chatID, Text: "❌ Ошибка рассылки: " + tg.EscapeHTML(err.Error())})
				return
			}
			_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
				ChatID: chatID,
				Text:   fmt.Sprintf("📢 <b>Рекламная рассылка завершена!</b>\n✅ Доставлено: <b>%d</b>\n⚠️ Ошибок: <b>%d</b>", sent, failed),
			})
			return
		}
	}

	_ = r.client.AnswerCallbackQuery(ctx, cq.ID, "", false)
}

func (r *Runner) handleSuccessfulPayment(ctx context.Context, msg *tg.Message) {
	sp := msg.SuccessfulPayment
	chatID := msg.Chat.ID
	payload := sp.InvoicePayload

	if strings.HasPrefix(payload, "order:") {
		ordID := strings.TrimPrefix(payload, "order:")
		ord, _, bot, err := r.store.FulfillOrder(ordID)
		if err == nil {
			extra := ""
			if bot != nil {
				extra = fmt.Sprintf("\nБот <b>@%s</b> переведён на тариф <b>%s</b>, реклама отключена!", tg.EscapeHTML(bot.Username), strings.ToUpper(ord.Plan))
			}
			_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
				ChatID:          chatID,
				MessageEffectID: "5046509860389126442",
				Text:            fmt.Sprintf("🎉 <b>Оплата %d ⭐ успешно проведена!</b>%s", sp.TotalAmount, extra),
			})
			return
		}
	}

	_, _ = r.client.SendMessage(ctx, tg.SendMessageParams{
		ChatID:          chatID,
		MessageEffectID: "5046509860389126442",
		Text:            fmt.Sprintf("🎉 <b>Оплата %d ⭐ получена!</b> Спасибо, ваш тариф активирован.", sp.TotalAmount),
	})
}

func PlanPricing(plan string, months int) (stars int, rub float64, label string) {
	if months <= 0 {
		months = 1
	}
	baseStars := 150
	baseRub := 299.0
	name := "Pro"

	switch plan {
	case "miniapp_pro":
		baseStars = 250
		baseRub = 490.0
		name = "MiniApp Pro"
	case "max":
		baseStars = 390
		baseRub = 790.0
		name = "Max"
	default:
		plan = "pro"
	}

	discount := 1.0
	switch months {
	case 3:
		discount = 0.90
	case 6:
		discount = 0.80
	case 12:
		discount = 0.70
	}

	totalRub := float64(int(baseRub*float64(months)*discount + 0.5))
	totalStars := int(float64(baseStars*months)*discount + 0.5)
	if totalStars < 1 {
		totalStars = 1
	}
	return totalStars, totalRub, fmt.Sprintf("%s (%d мес.)", name, months)
}
