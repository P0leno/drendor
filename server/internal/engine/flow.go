package engine

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"math"
	"math/big"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"drendor/server/internal/config"
	"drendor/server/internal/store"
	"drendor/server/internal/tg"
)

type OutgoingButton struct {
	ID                string `json:"id"`
	Text              string `json:"text"`
	Kind              string `json:"kind"` // "next" | "url" | "webapp" | "pay_stars" | "callback" | "ad"
	URL               string `json:"url,omitempty"`
	CallbackData      string `json:"callback_data,omitempty"`
	StarsPrice        int    `json:"stars_price,omitempty"`
	StarsAmount       int    `json:"stars_amount,omitempty"`
	Style             string `json:"style,omitempty"`                // "" | "primary" | "success" | "danger"
	IconCustomEmojiID string `json:"icon_custom_emoji_id,omitempty"` // Telegram Bot API 9.4 custom emoji on button
	IconEmoji         string `json:"icon_emoji,omitempty"`           // Fallback Unicode glyph for Studio simulator
}

type OutgoingMessage struct {
	Text             string           `json:"text"`
	TextPlain        string           `json:"text_plain"`
	PhotoURL         string           `json:"photo_url,omitempty"`
	MediaURL         string           `json:"media_url,omitempty"`
	MediaKind        string           `json:"media_kind,omitempty"`
	ProtectContent   bool             `json:"protect_content,omitempty"`
	RequestContact   bool             `json:"request_contact,omitempty"`
	EffectID         string           `json:"effect_id,omitempty"`
	Buttons          []OutgoingButton `json:"buttons"`
	IsAdInjected     bool             `json:"is_ad_injected"`
	AdFooter         string           `json:"ad_footer,omitempty"`
	MandatoryChannel string           `json:"mandatory_channel,omitempty"`
	NodeID           string           `json:"node_id,omitempty"`
}

type SimulateRequest struct {
	SessionID    string                     `json:"session_id,omitempty"`
	Text         string                     `json:"text,omitempty"`
	CallbackData string                     `json:"callback_data,omitempty"`
	FromName     string                     `json:"from_name,omitempty"`
	FromUsername string                     `json:"from_username,omitempty"`
	State        *store.EndUserSessionState `json:"state,omitempty"`
}

type SimulateResponse struct {
	Messages  []OutgoingMessage         `json:"messages"`
	NextState store.EndUserSessionState `json:"next_state"`
}

type execInput struct {
	UserTGID     int64
	FirstName    string
	Username     string
	Text         string
	ContactPhone string
	PhotoFileID  string
	CallbackData string
	IsDryRun     bool
	TGClient     *tg.Client
}

func (m *Manager) executeFlowStep(ctx context.Context, bot *store.Bot, state store.EndUserSessionState, in execInput) ([]OutgoingMessage, store.EndUserSessionState) {
	if state.Variables == nil {
		state.Variables = make(map[string]string)
	}
	if in.FirstName == "" {
		in.FirstName = "Гость"
	}
	if in.Username == "" {
		in.Username = "guest"
	}

	var outMsgs []OutgoingMessage

	// 1. Mandatory Sponsor Channel (OP) gate on free_ads bots
	if bot.ShouldShowAds() {
		if opAd, ok := m.store.GetActiveOPAd(); ok {
			if in.CallbackData == "check_op" {
				if in.IsDryRun {
					state.Variables["op_verified"] = "1"
					in.Text = "/start"
					in.CallbackData = ""
				} else if in.TGClient != nil {
					sub, _ := in.TGClient.IsSubscribed(ctx, opAd.SponsorChannel, in.UserTGID)
					if sub {
						state.Variables["op_verified"] = "1"
						in.Text = "/start"
						in.CallbackData = ""
					}
				}
			}
			verified := state.Variables["op_verified"] == "1"
			if !verified && !in.IsDryRun && in.TGClient != nil {
				sub, _ := in.TGClient.IsSubscribed(ctx, opAd.SponsorChannel, in.UserTGID)
				verified = sub
			}
			if !verified {
				chClean := strings.TrimPrefix(strings.TrimSpace(opAd.SponsorChannel), "@")
				if !in.IsDryRun {
					m.store.RecordAdImpression(opAd.ID)
				}
				msg := OutgoingMessage{
					Text: fmt.Sprintf("🔒 <b>Для продолжения работы подпишитесь на спонсора:</b>\n\n%s", opAd.TextHTML),
					Buttons: []OutgoingButton{
						{ID: "op_sub", Text: "📢 Подписаться", Kind: "url", URL: "https://t.me/" + chClean},
						{ID: "op_chk", Text: "✅ Я подписался", Kind: "callback", CallbackData: "check_op"},
					},
					IsAdInjected:     true,
					MandatoryChannel: "@" + chClean,
				}
				msg.TextPlain = tg.StripAllHTML(msg.Text)
				return []OutgoingMessage{msg}, state
			}
		}
	}

	// 2. Global navigation & payment simulation shortcuts
	trimmedText := strings.TrimSpace(in.Text)
	if in.CallbackData == "flow_home" {
		state.WaitingInputNodeID = ""
		state.ReplyToAnonID = ""
		state.ReplyToTicketID = ""
		in.Text = "/start"
		in.CallbackData = ""
		trimmedText = "/start"
	}

	// Dry-run preview when clicking payment provider buttons inside Studio Simulator
	if in.IsDryRun && (strings.HasPrefix(in.CallbackData, "pay_node_stars:") ||
		strings.HasPrefix(in.CallbackData, "pay_node_cb:") ||
		strings.HasPrefix(in.CallbackData, "pay_node_xr:") ||
		strings.HasPrefix(in.CallbackData, "pay_node_sbp:")) {
		parts := strings.SplitN(in.CallbackData, ":", 2)
		prefix := parts[0]
		nodeID := ""
		if len(parts) == 2 {
			nodeID = parts[1]
		}
		node := findNodeByID(bot.Flow, nodeID)
		var nodeData *store.FlowNodeData
		if node != nil {
			nodeData = &node.Data
		}
		creds := m.resolvePaymentCredentials(bot, nodeData)
		meta := resolvePaymentNodeMeta(node, creds)

		var previewText string
		switch prefix {
		case "pay_node_stars":
			previewText = fmt.Sprintf(
				"⭐ <b>Счёт Telegram Stars (XTR)</b>\nТовар: <b>%s</b>\nК оплате: <b>%d ⭐</b>\n\n<i>В реальном Telegram открывается нативное окно оплаты Stars.</i>",
				tg.EscapeHTML(meta.Title),
				meta.Stars,
			)
		case "pay_node_cb":
			statusNote := "<i>Токен CryptoBot подключён — в живом боте создаётся реальный счёт @CryptoBot.</i>"
			if creds.CryptoBotToken == "" {
				statusNote = "<i>⚠️ Токен CryptoBot пока не указан — добавьте его в настройках кубика «Оплата» или бота.</i>"
			}
			previewText = fmt.Sprintf(
				"💎 <b>Счёт CryptoBot (%s)</b>\nТовар: <b>%s</b>\nК оплате: <b>%s %s</b>\n\n%s",
				tg.EscapeHTML(meta.Asset),
				tg.EscapeHTML(meta.Title),
				tg.EscapeHTML(meta.CryptoAmountStr),
				tg.EscapeHTML(meta.Asset),
				statusNote,
			)
		case "pay_node_xr":
			statusNote := "<i>API-ключ xRocket подключён — в живом боте создаётся реальный счёт @xrocket.</i>"
			if creds.XRocketAPIKey == "" {
				statusNote = "<i>⚠️ API-ключ xRocket пока не указан — добавьте его в настройках кубика «Оплата» или бота.</i>"
			}
			previewText = fmt.Sprintf(
				"🚀 <b>Счёт xRocket (%s)</b>\nТовар: <b>%s</b>\nК оплате: <b>%s %s</b>\n\n%s",
				tg.EscapeHTML(meta.Asset),
				tg.EscapeHTML(meta.Title),
				tg.EscapeHTML(meta.CryptoAmountStr),
				tg.EscapeHTML(meta.Asset),
				statusNote,
			)
		default: // pay_node_sbp
			rubStr := "по ссылке"
			if meta.Rub > 0 {
				rubStr = fmt.Sprintf("%d ₽", meta.Rub)
			}
			statusNote := "<i>Ссылка СБП подключена.</i>"
			if creds.SBPPayURL == "" {
				statusNote = "<i>⚠️ Ссылка СБП пока не указана в настройках кубика «Оплата».</i>"
			}
			previewText = fmt.Sprintf(
				"🏦 <b>Оплата через СБП</b>\nТовар: <b>%s</b>\nК оплате: <b>%s</b>\n\n%s",
				tg.EscapeHTML(meta.Title),
				rubStr,
				statusNote,
			)
		}

		msg := OutgoingMessage{
			Text:   previewText,
			NodeID: nodeID,
			Buttons: []OutgoingButton{
				{ID: "sim_paid", Text: "✅ Симулировать успешную оплату", Kind: "callback", CallbackData: "sim_paid:" + nodeID, StarsPrice: meta.Stars, StarsAmount: meta.Stars},
				{ID: "sim_cancel", Text: "❌ Отмена", Kind: "callback", CallbackData: "sim_cancel:" + nodeID},
			},
		}
		msg.TextPlain = tg.StripAllHTML(msg.Text)
		return []OutgoingMessage{msg}, state
	}

	if strings.HasPrefix(in.CallbackData, "sim_paid:") {
		nodeID := strings.TrimPrefix(in.CallbackData, "sim_paid:")
		state.WaitingInputNodeID = ""
		addSimulatedTag(&state, "покупатель")
		nextID := findTargetNode(bot.Flow, nodeID, "paid")
		if nextID == "" {
			nextID = findTargetNode(bot.Flow, nodeID, "out")
		}
		if nextID != "" {
			return m.traverseFromNode(ctx, bot, nextID, state, in, 0)
		}
		msg := m.decorateWithAd(bot, OutgoingMessage{
			Text:   "🎉 <b>Оплата успешно подтверждена!</b> Спасибо за покупку.",
			NodeID: nodeID,
			Buttons: []OutgoingButton{
				{ID: "home", Text: "⬅️ В меню", Kind: "callback", CallbackData: "flow_home"},
			},
		}, in.IsDryRun)
		return []OutgoingMessage{msg}, state
	}

	if strings.HasPrefix(in.CallbackData, "sim_cancel:") || strings.HasPrefix(in.CallbackData, "flow_pay_cancel:") {
		nodeID := strings.TrimPrefix(strings.TrimPrefix(in.CallbackData, "sim_cancel:"), "flow_pay_cancel:")
		state.WaitingInputNodeID = ""
		nextID := findTargetNode(bot.Flow, nodeID, "cancel")
		if nextID != "" {
			return m.traverseFromNode(ctx, bot, nextID, state, in, 0)
		}
		msg := m.decorateWithAd(bot, OutgoingMessage{
			Text:   "❌ <b>Оплата отменена.</b> Вы можете вернуться к выбору в любой момент.",
			NodeID: nodeID,
			Buttons: []OutgoingButton{
				{ID: "home", Text: "⬅️ В главное меню", Kind: "callback", CallbackData: "flow_home"},
			},
		}, in.IsDryRun)
		return []OutgoingMessage{msg}, state
	}

	if in.CallbackData == "anon_my_link" || trimmedText == "/my_link" {
		anonLink := fmt.Sprintf("https://t.me/%s?start=u_%d", bot.Username, in.UserTGID)
		msg := m.decorateWithAd(bot, OutgoingMessage{
			Text: fmt.Sprintf("🔗 <b>Ваша личная ссылка для анонимных вопросов:</b>\n\n<code>%s</code>\n\nРазместите её в описании профиля, канале или Telegram Stories — все сообщения придут вам сюда!", anonLink),
			Buttons: []OutgoingButton{
				{ID: "home", Text: "⬅️ В главное меню", Kind: "callback", CallbackData: "flow_home"},
			},
		}, in.IsDryRun)
		return []OutgoingMessage{msg}, state
	}

	if trimmedText == "/ref" || in.CallbackData == "my_ref_link" {
		refLink := fmt.Sprintf("https://t.me/%s?start=ref_%d", bot.Username, in.UserTGID)
		pts, refs := m.lookupUserCRMStats(bot.ID, in.UserTGID, state, in.IsDryRun)
		msg := m.decorateWithAd(bot, OutgoingMessage{
			Text: fmt.Sprintf("🤝 <b>Ваша реферальная программа</b>\n\n🔗 Личная ссылка:\n<code>%s</code>\n\n👥 Приглашено друзей: <b>%d</b>\n⭐ Бонусных баллов: <b>%d</b>", refLink, refs, pts),
			Buttons: []OutgoingButton{
				{ID: "home", Text: "⬅️ В главное меню", Kind: "callback", CallbackData: "flow_home"},
			},
		}, in.IsDryRun)
		return []OutgoingMessage{msg}, state
	}

	if strings.HasPrefix(in.CallbackData, "anon_again:") {
		targetStr := strings.TrimPrefix(in.CallbackData, "anon_again:")
		targetID, _ := strconv.ParseInt(targetStr, 10, 64)
		if targetID == 0 {
			targetID = bot.OwnerTGID
		}
		anonNode := findFirstNodeByType(bot.Flow, "anon_hub")
		if anonNode != nil {
			state.WaitingInputNodeID = anonNode.ID
		} else {
			state.WaitingInputNodeID = "__builtin_anon__"
		}
		state.AnonTargetTGID = targetID
		msg := m.decorateWithAd(bot, OutgoingMessage{
			Text: "🕵️ Напишите ещё одно анонимное сообщение:",
			Buttons: []OutgoingButton{
				{ID: "home", Text: "⬅️ В меню", Kind: "callback", CallbackData: "flow_home"},
			},
		}, in.IsDryRun)
		return []OutgoingMessage{msg}, state
	}

	// 3. Check deep-links `/start u_<tg_id>`, `/start ref_<inviter_tg_id>`, and `/start suggest`
	if strings.HasPrefix(trimmedText, "/start ") {
		arg := strings.TrimSpace(strings.TrimPrefix(trimmedText, "/start "))
		if arg == "suggest" {
			if suggestInput := findSuggestInputNode(bot.Flow); suggestInput != nil {
				state.WaitingInputNodeID = ""
				return m.traverseFromNode(ctx, bot, suggestInput.ID, state, in, 0)
			}
		}
		if strings.HasPrefix(arg, "u_") {
			targetID, err := strconv.ParseInt(strings.TrimPrefix(arg, "u_"), 10, 64)
			if err == nil && targetID != 0 {
				anonNode := findFirstNodeByType(bot.Flow, "anon_hub")
				if anonNode != nil {
					state.WaitingInputNodeID = anonNode.ID
				} else {
					state.WaitingInputNodeID = "__builtin_anon__"
				}
				state.AnonTargetTGID = targetID
				msg := m.decorateWithAd(bot, OutgoingMessage{
					Text: "🕵️ <b>Анонимный вопрос</b>\n\nНапишите сообщение — получатель увидит только ваш текст, но не узнает, кто вы!",
					Buttons: []OutgoingButton{
						{ID: "mylink", Text: "🔗 Получить свою ссылку", Kind: "callback", CallbackData: "anon_my_link"},
						{ID: "home", Text: "⬅️ В меню", Kind: "callback", CallbackData: "flow_home"},
					},
				}, in.IsDryRun)
				return []OutgoingMessage{msg}, state
			}
		}

		if strings.HasPrefix(arg, "ref_") {
			inviterID, err := strconv.ParseInt(strings.TrimPrefix(arg, "ref_"), 10, 64)
			if err == nil && inviterID != 0 && inviterID != in.UserTGID {
				if in.IsDryRun {
					state.Variables["referred_by"] = strconv.FormatInt(inviterID, 10)
					addSimulatedTag(&state, "реферал")
				} else {
					attributed, inviter := m.store.ApplyReferralAttribution(bot.ID, in.UserTGID, inviterID)
					if attributed && inviter != nil && in.TGClient != nil {
						alert := fmt.Sprintf(
							"🎉 <b>По вашей ссылке пришёл новый друг (%s)!</b>\nВам начислено <b>+10 баллов</b> (всего приглашено: <b>%d</b>, баланс: <b>%d баллов</b>).",
							tg.EscapeHTML(in.FirstName),
							inviter.ReferralsCount,
							inviter.Points,
						)
						_, _ = in.TGClient.SendMessage(ctx, tg.SendMessageParams{
							ChatID: inviterID,
							Text:   alert,
						})
					}
				}
			}
		}
	}

	// 4. Handle "/start" trigger -> start node
	if trimmedText == "/start" || strings.HasPrefix(trimmedText, "/start ") {
		state.WaitingInputNodeID = ""
		state.ReplyToAnonID = ""
		state.ReplyToTicketID = ""
		startNode := findStartNode(bot.Flow)
		if startNode == nil {
			if len(bot.Flow.Nodes) == 0 {
				msg := m.decorateWithAd(bot, OutgoingMessage{
					Text: fmt.Sprintf("👋 Привет, <b>%s</b>! Бот работает на платформе <b>Drendor</b>.", tg.EscapeHTML(in.FirstName)),
				}, in.IsDryRun)
				return []OutgoingMessage{msg}, state
			}
			startNode = &bot.Flow.Nodes[0]
		}
		if startNode.Type == "start" {
			nextID := findTargetNode(bot.Flow, startNode.ID, "out")
			if nextID != "" {
				return m.traverseFromNode(ctx, bot, nextID, state, in, 0)
			}
		}
		return m.traverseFromNode(ctx, bot, startNode.ID, state, in, 0)
	}

	// 5. Handle Flow Button Callbacks (`flow_btn:<node_id>:<btn_id>`, `btn:<btn_id>`, or `<btn_id>`)
	if in.CallbackData != "" {
		if strings.HasPrefix(in.CallbackData, "pay_stars:") {
			parts := strings.Split(in.CallbackData, ":")
			price := 99
			title := "Цифровой товар"
			if len(parts) >= 3 {
				if n := findNodeByID(bot.Flow, parts[1]); n != nil {
					if n.Data.ProductTitle != "" {
						title = n.Data.ProductTitle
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
						}
					}
				}
			}
			if in.IsDryRun {
				msg := OutgoingMessage{
					Text: fmt.Sprintf("⭐ <b>Счёт Telegram Stars (XTR)</b>\nТовар: <b>%s</b>\nК оплате: <b>%d ⭐</b>\n\n<i>В реальном Telegram открывается нативное окно оплаты Stars.</i>", tg.EscapeHTML(title), price),
					Buttons: []OutgoingButton{
						{ID: "home", Text: "⬅️ Назад", Kind: "callback", CallbackData: "flow_home"},
					},
				}
				msg.TextPlain = tg.StripAllHTML(msg.Text)
				return []OutgoingMessage{msg}, state
			}
		}

		srcNodeID, btnID := resolveFlowButtonCallback(bot.Flow, state.CurrentNodeID, in.CallbackData)
		if srcNodeID != "" && btnID != "" {
			state.WaitingInputNodeID = ""
			if in.IsDryRun && (strings.Contains(strings.ToLower(btnID), "recheck") || strings.Contains(strings.ToLower(btnID), "check")) {
				state.Variables["sim_subscribed"] = "true"
			}
			targetID := findTargetNodeForButton(bot.Flow, srcNodeID, btnID)
			if targetID != "" {
				return m.traverseFromNode(ctx, bot, targetID, state, in, 0)
			}
		}
	}

	// 6. Check WaitingInputNodeID for strict form/anon capture BEFORE keyword triggers
	hasUserPayload := trimmedText != "" || in.ContactPhone != "" || in.PhotoFileID != ""
	if hasUserPayload && state.WaitingInputNodeID != "" {
		waitID := state.WaitingInputNodeID
		if waitID == "__builtin_anon__" && trimmedText != "" {
			return m.handleAnonSubmission(ctx, bot, nil, state, in)
		}
		waitNode := findNodeByID(bot.Flow, waitID)
		if waitNode != nil {
			switch waitNode.Type {
			case "anon_hub":
				if trimmedText != "" {
					return m.handleAnonSubmission(ctx, bot, waitNode, state, in)
				}
			case "input":
				return m.handleInputSubmission(ctx, bot, waitNode, state, in)
			}
		}
	}

	// 7. Check Keyword Triggers (`bot.Triggers`) before AI / default fallback!
	if trimmedText != "" && len(bot.Triggers) > 0 {
		if tr := matchKeywordTrigger(bot.Triggers, trimmedText); tr != nil {
			state.WaitingInputNodeID = ""
			var trigMsgs []OutgoingMessage
			if strings.TrimSpace(tr.ReplyText) != "" {
				trigMsgs = append(trigMsgs, m.decorateWithAd(bot, OutgoingMessage{
					Text: m.interpolateVars(bot, tr.ReplyText, state, in),
					Buttons: []OutgoingButton{
						{ID: "home", Text: "⬅️ В меню", Kind: "callback", CallbackData: "flow_home"},
					},
				}, in.IsDryRun))
			}
			if strings.TrimSpace(tr.TargetNodeID) != "" {
				more, nextState := m.traverseFromNode(ctx, bot, tr.TargetNodeID, state, in, 0)
				trigMsgs = append(trigMsgs, more...)
				return trigMsgs, nextState
			}
			if len(trigMsgs) > 0 {
				return trigMsgs, state
			}
		}
	}

	// 8. Check active AI conversational session if WaitingInputNodeID points to an `ai` node
	if trimmedText != "" && state.WaitingInputNodeID != "" {
		if waitNode := findNodeByID(bot.Flow, state.WaitingInputNodeID); waitNode != nil && waitNode.Type == "ai" {
			return m.handleAISubmission(ctx, bot, waitNode, state, in)
		}
	}

	// 9. Free text fallback: AI agent, AnonHub, or restart from Start
	if trimmedText != "" {
		if aiNode := findFirstNodeByType(bot.Flow, "ai"); aiNode != nil && bot.PresetID == "ai_agent" {
			return m.handleAISubmission(ctx, bot, aiNode, state, in)
		}
		if anonNode := findFirstNodeByType(bot.Flow, "anon_hub"); anonNode != nil && bot.PresetID == "anon_questions" {
			return m.handleAnonSubmission(ctx, bot, anonNode, state, in)
		}
		startNode := findStartNode(bot.Flow)
		if startNode != nil {
			nextID := findTargetNode(bot.Flow, startNode.ID, "out")
			if nextID != "" {
				return m.traverseFromNode(ctx, bot, nextID, state, in, 0)
			}
		}
	}

	return outMsgs, state
}

func (m *Manager) traverseFromNode(ctx context.Context, bot *store.Bot, nodeID string, state store.EndUserSessionState, in execInput, depth int) ([]OutgoingMessage, store.EndUserSessionState) {
	if depth > 12 {
		return nil, state
	}
	node := findNodeByID(bot.Flow, nodeID)
	if node == nil {
		return nil, state
	}

	state.CurrentNodeID = node.ID

	switch node.Type {
	case "start":
		nextID := findTargetNode(bot.Flow, node.ID, "out")
		if nextID != "" {
			return m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
		}
		return nil, state

	case "message":
		rendered := m.renderMessageNode(bot, node, state, in)
		msgs := []OutgoingMessage{rendered}
		hasInteractiveNext := false
		for _, b := range node.Data.Buttons {
			if b.Kind == "next" || b.Kind == "" || b.Kind == "pay_stars" {
				hasInteractiveNext = true
				break
			}
		}
		if !hasInteractiveNext {
			if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
				more, nextState := m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
				msgs = append(msgs, more...)
				return msgs, nextState
			}
		}
		return msgs, state

	case "input":
		state.WaitingInputNodeID = node.ID
		prompt := node.Data.PromptText
		if strings.TrimSpace(prompt) == "" {
			prompt = node.Data.Text
		}
		if strings.TrimSpace(prompt) == "" {
			switch node.Data.InputKind {
			case "contact":
				prompt = "📱 Пожалуйста, отправьте ваш номер телефона или поделитесь контактом:"
			case "photo":
				prompt = "🖼 Отправьте фото или скриншот ответным сообщением:"
			default:
				prompt = "✍️ Введите ваше сообщение:"
			}
		}
		msg := m.decorateWithAd(bot, OutgoingMessage{
			Text:           m.interpolateVars(bot, prompt, state, in),
			RequestContact: node.Data.InputKind == "contact",
			NodeID:         node.ID,
			Buttons: []OutgoingButton{
				{ID: "home", Text: "⬅️ В меню", Kind: "callback", CallbackData: "flow_home"},
			},
		}, in.IsDryRun)
		return []OutgoingMessage{msg}, state

	case "condition":
		passed := m.evalCondition(ctx, bot, node, state, in)
		handle := "no"
		if passed {
			handle = "yes"
		}
		nextID := findTargetNode(bot.Flow, node.ID, handle)
		if nextID == "" {
			return nil, state
		}
		return m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)

	case "delay":
		sec := node.Data.DelaySeconds
		if sec <= 0 {
			sec = 2
		}
		if sec > 86400 {
			sec = 86400
		}
		nextID := findTargetNode(bot.Flow, node.ID, "out")

		if in.IsDryRun {
			typingInfo := ""
			if node.Data.ShowTyping {
				typingInfo = " (печатает…)"
			}
			pauseMsg := OutgoingMessage{
				Text:      fmt.Sprintf("⏱ <i>Пауза %d сек.%s</i>", sec, typingInfo),
				TextPlain: fmt.Sprintf("⏱ Пауза %d сек.%s", sec, typingInfo),
				NodeID:    node.ID,
			}
			msgs := []OutgoingMessage{pauseMsg}
			if nextID != "" {
				more, nextState := m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
				msgs = append(msgs, more...)
				return msgs, nextState
			}
			return msgs, state
		}

		// Live Telegram execution: send typing action and schedule non-blocking continuation (capped at 10s for interactive UX)
		if node.Data.ShowTyping && in.TGClient != nil && in.UserTGID != 0 {
			_ = in.TGClient.SendChatAction(ctx, in.UserTGID, "typing")
		}
		if nextID != "" && in.TGClient != nil && in.UserTGID != 0 {
			waitDur := time.Duration(minDelaySec(sec, 10)) * time.Second
			botIDCopy := bot.ID
			stateSnapshot := state
			inCopy := in
			showTyping := node.Data.ShowTyping
			go func() {
				bgCtx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
				defer cancel()
				if showTyping && waitDur >= 4*time.Second {
					time.Sleep(waitDur / 2)
					_ = inCopy.TGClient.SendChatAction(bgCtx, inCopy.UserTGID, "typing")
					time.Sleep(waitDur - waitDur/2)
				} else {
					time.Sleep(waitDur)
				}
				freshBot, ok := m.store.GetBot(botIDCopy)
				if !ok || !freshBot.IsActive {
					return
				}
				curState := stateSnapshot
				if eu, exists := m.store.GetBotEndUser(botIDCopy, inCopy.UserTGID); exists {
					curState = eu.State
				}
				afterMsgs, afterState := m.traverseFromNode(bgCtx, freshBot, nextID, curState, inCopy, 0)
				_ = m.store.UpdateEndUserState(botIDCopy, inCopy.UserTGID, afterState)
				m.deliverOutgoingMessages(bgCtx, inCopy.TGClient, inCopy.UserTGID, afterMsgs)
			}()
		}
		return nil, state

	case "payment":
		creds := m.resolvePaymentCredentials(bot, &node.Data)
		meta := resolvePaymentNodeMeta(node, creds)
		providers := resolvePayProviders(node.Data.PayProviders)

		var priceLines []string
		hasStars, hasCrypto, hasSBP := false, false, false
		for _, p := range providers {
			switch p {
			case "stars":
				hasStars = true
			case "cryptobot", "xrocket":
				hasCrypto = true
			case "sbp":
				hasSBP = true
			}
		}
		if hasStars {
			priceLines = append(priceLines, fmt.Sprintf("⭐ Telegram Stars: <b>%d ⭐</b>", meta.Stars))
		}
		if hasCrypto {
			priceLines = append(priceLines, fmt.Sprintf("💎 Крипта (CryptoBot / xRocket): <b>%s %s</b>", tg.EscapeHTML(meta.CryptoAmountStr), tg.EscapeHTML(meta.Asset)))
		}
		if hasSBP || meta.Rub > 0 {
			if meta.Rub > 0 {
				priceLines = append(priceLines, fmt.Sprintf("🏦 СБП / Карта РФ: <b>%d ₽</b>", meta.Rub))
			} else if hasSBP {
				priceLines = append(priceLines, "🏦 СБП / Карта РФ: <b>онлайн-оплата</b>")
			}
		}

		cardText := fmt.Sprintf(
			"💳 <b>Счёт на оплату: %s</b>\n%s\n\n%s\n\nВыберите удобный способ оплаты:",
			tg.EscapeHTML(meta.Title),
			tg.EscapeHTML(meta.Desc),
			strings.Join(priceLines, "\n"),
		)

		var buttons []OutgoingButton
		for _, p := range providers {
			switch p {
			case "stars":
				buttons = append(buttons, OutgoingButton{
					ID:           "pay_stars",
					Text:         fmt.Sprintf("⭐ Telegram Stars (%d ⭐)", meta.Stars),
					Kind:         "callback",
					CallbackData: "pay_node_stars:" + node.ID,
					StarsPrice:   meta.Stars,
					StarsAmount:  meta.Stars,
				})
			case "cryptobot":
				buttons = append(buttons, OutgoingButton{
					ID:           "pay_cb",
					Text:         fmt.Sprintf("💎 CryptoBot (%s %s)", meta.CryptoAmountStr, meta.Asset),
					Kind:         "callback",
					CallbackData: "pay_node_cb:" + node.ID,
				})
			case "xrocket":
				buttons = append(buttons, OutgoingButton{
					ID:           "pay_xr",
					Text:         fmt.Sprintf("🚀 xRocket (%s %s)", meta.CryptoAmountStr, meta.Asset),
					Kind:         "callback",
					CallbackData: "pay_node_xr:" + node.ID,
				})
			case "sbp":
				sbpLabel := "🏦 СБП"
				if meta.Rub > 0 {
					sbpLabel = fmt.Sprintf("🏦 СБП (%d ₽)", meta.Rub)
				}
				if !in.IsDryRun && creds.SBPPayURL != "" {
					buttons = append(buttons, OutgoingButton{
						ID:   "pay_sbp",
						Text: sbpLabel,
						Kind: "url",
						URL:  buildSBPCheckoutURL(creds.SBPPayURL, bot.ID, node.ID, in.UserTGID, meta.Rub),
					})
				} else {
					buttons = append(buttons, OutgoingButton{
						ID:           "pay_sbp",
						Text:         sbpLabel,
						Kind:         "callback",
						CallbackData: "pay_node_sbp:" + node.ID,
					})
				}
			}
		}

		if in.IsDryRun {
			buttons = append(buttons,
				OutgoingButton{
					ID:           "sim_paid",
					Text:         "✅ Симулировать успешную оплату",
					Kind:         "callback",
					CallbackData: "sim_paid:" + node.ID,
					StarsPrice:   meta.Stars,
					StarsAmount:  meta.Stars,
				},
				OutgoingButton{
					ID:           "sim_cancel",
					Text:         "❌ Отмена",
					Kind:         "callback",
					CallbackData: "sim_cancel:" + node.ID,
				},
			)
			card := OutgoingMessage{
				Text:    cardText,
				NodeID:  node.ID,
				Buttons: buttons,
			}
			card.TextPlain = tg.StripAllHTML(card.Text)
			return []OutgoingMessage{card}, state
		}

		buttons = append(buttons, OutgoingButton{
			ID:           "cancel_pay",
			Text:         "❌ Отмена",
			Kind:         "callback",
			CallbackData: "flow_pay_cancel:" + node.ID,
		})
		payCard := m.decorateWithAd(bot, OutgoingMessage{
			Text:    cardText,
			NodeID:  node.ID,
			Buttons: buttons,
		}, false)
		return []OutgoingMessage{payCard}, state

	case "delivery":
		mode := strings.TrimSpace(node.Data.DeliveryMode)
		if mode == "" {
			if len(node.Data.StockItems) > 0 {
				mode = "stock_list"
			} else {
				mode = "reusable"
			}
		}
		tpl := strings.TrimSpace(node.Data.DeliveryText)
		if tpl == "" {
			tpl = "🎁 <b>Ваш заказ готов!</b>\n\nВаш персональный ключ / доступ:\n<code>{item}</code>"
		}

		if mode == "reusable" {
			item := "VIP-ACCESS-2026"
			for _, candidate := range node.Data.StockItems {
				if trimmed := strings.TrimSpace(candidate); trimmed != "" {
					item = trimmed
					break
				}
			}
			state.Variables["delivered_item"] = item
			body := strings.ReplaceAll(m.interpolateVars(bot, tpl, state, in), "{item}", tg.EscapeHTML(item))
			msg := m.decorateWithAd(bot, OutgoingMessage{
				Text:           body,
				ProtectContent: true,
				EffectID:       "5046509860389126442",
				NodeID:         node.ID,
			}, in.IsDryRun)
			msgs := []OutgoingMessage{msg}
			if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
				more, nextState := m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
				msgs = append(msgs, more...)
				return msgs, nextState
			}
			return msgs, state
		}

		// Mode == "stock_list": pop 1 unique item per buyer!
		if in.IsDryRun {
			var nonEmpty []string
			for _, s := range node.Data.StockItems {
				if t := strings.TrimSpace(s); t != "" {
					nonEmpty = append(nonEmpty, t)
				}
			}
			if len(nonEmpty) == 0 {
				if emptyTarget := findTargetNode(bot.Flow, node.ID, "empty"); emptyTarget != "" {
					return m.traverseFromNode(ctx, bot, emptyTarget, state, in, depth+1)
				}
				emptyMsg := m.decorateWithAd(bot, OutgoingMessage{
					Text:   "⚠️ <b>Товар временно закончился на складе (остаток: 0 шт.).</b>\nВладелец бота уже получил уведомление о пополнении.",
					NodeID: node.ID,
				}, true)
				return []OutgoingMessage{emptyMsg}, state
			}
			item := nonEmpty[0]
			state.Variables["delivered_item"] = item
			body := strings.ReplaceAll(m.interpolateVars(bot, tpl, state, in), "{item}", tg.EscapeHTML(item))
			body += fmt.Sprintf("\n\n<i>[Склад автовыдачи: в наличии %d шт.]</i>", len(nonEmpty))
			msg := m.decorateWithAd(bot, OutgoingMessage{
				Text:           body,
				ProtectContent: true,
				EffectID:       "5046509860389126442",
				NodeID:         node.ID,
			}, true)
			msgs := []OutgoingMessage{msg}
			if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
				more, nextState := m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
				msgs = append(msgs, more...)
				return msgs, nextState
			}
			return msgs, state
		}

		poppedItem, remaining, ok := m.store.PopNodeStockItem(bot.ID, node.ID)
		if !ok {
			if in.TGClient != nil && bot.OwnerTGID != 0 {
				_, _ = in.TGClient.SendMessage(ctx, tg.SendMessageParams{
					ChatID: bot.OwnerTGID,
					Text:   fmt.Sprintf("⚠️ <b>Склад пуст!</b> В блоке «%s» бота @%s закончились коды для автовыдачи (остаток: 0).", tg.EscapeHTML(node.Data.Label), tg.EscapeHTML(bot.Username)),
				})
			}
			if emptyTarget := findTargetNode(bot.Flow, node.ID, "empty"); emptyTarget != "" {
				return m.traverseFromNode(ctx, bot, emptyTarget, state, in, depth+1)
			}
			emptyMsg := m.decorateWithAd(bot, OutgoingMessage{
				Text:   "⚠️ <b>Извините, этот товар только что раскупили!</b>\nАдминистратор уже получил уведомление и свяжется с вами.",
				NodeID: node.ID,
			}, false)
			return []OutgoingMessage{emptyMsg}, state
		}

		// Refresh local bot flow snapshot so subsequent nodes see updated stock
		if refreshed, exists := m.store.GetBot(bot.ID); exists {
			bot = refreshed
		}
		if remaining == 0 && in.TGClient != nil && bot.OwnerTGID != 0 {
			_, _ = in.TGClient.SendMessage(ctx, tg.SendMessageParams{
				ChatID: bot.OwnerTGID,
				Text:   fmt.Sprintf("ℹ️ Выдан последний код из блока «%s» бота @%s. Пополните список товаров в Studio!", tg.EscapeHTML(node.Data.Label), tg.EscapeHTML(bot.Username)),
			})
		}

		state.Variables["delivered_item"] = poppedItem
		body := strings.ReplaceAll(m.interpolateVars(bot, tpl, state, in), "{item}", tg.EscapeHTML(poppedItem))
		msg := m.decorateWithAd(bot, OutgoingMessage{
			Text:           body,
			ProtectContent: true,
			EffectID:       "5046509860389126442",
			NodeID:         node.ID,
		}, false)
		msgs := []OutgoingMessage{msg}
		if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
			more, nextState := m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
			msgs = append(msgs, more...)
			return msgs, nextState
		}
		return msgs, state

	case "tag_crm":
		var pts, refs int
		if in.IsDryRun {
			if node.Data.AddTag != "" {
				addSimulatedTag(&state, node.Data.AddTag)
			}
			if node.Data.RemoveTag != "" {
				removeSimulatedTag(&state, node.Data.RemoveTag)
			}
			curPts, _ := strconv.Atoi(state.Variables["points"])
			curPts += node.Data.PointsDelta
			if curPts < 0 {
				curPts = 0
			}
			state.Variables["points"] = strconv.Itoa(curPts)
			pts = curPts
			refs, _ = strconv.Atoi(state.Variables["referrals"])
		} else {
			updatedEU, err := m.store.MutateEndUserCRM(bot.ID, in.UserTGID, node.Data.AddTag, node.Data.RemoveTag, node.Data.PointsDelta, nil)
			if err == nil && updatedEU != nil {
				pts = updatedEU.Points
				refs = updatedEU.ReferralsCount
			}
		}

		var msgs []OutgoingMessage
		if node.Data.SendReferralCard {
			refLink := fmt.Sprintf("https://t.me/%s?start=ref_%d", bot.Username, in.UserTGID)
			card := m.decorateWithAd(bot, OutgoingMessage{
				Text: fmt.Sprintf(
					"🎁 <b>Ваша реферальная карта</b>\n\nПриглашайте друзей по личной ссылке и получайте <b>+10 баллов</b> за каждого друга:\n<code>%s</code>\n\n👥 Приглашено: <b>%d</b> • ⭐ Баллы: <b>%d</b>",
					refLink,
					refs,
					pts,
				),
				NodeID: node.ID,
			}, in.IsDryRun)
			msgs = append(msgs, card)
		}
		if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
			more, nextState := m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
			msgs = append(msgs, more...)
			return msgs, nextState
		}
		return msgs, state

	case "random":
		chance := node.Data.ChancePercent
		if chance <= 0 {
			chance = 50
		}
		if chance > 99 {
			chance = 99
		}
		handle := "lose"
		if randomPercentRoll() < chance {
			handle = "win"
		}
		nextID := findTargetNode(bot.Flow, node.ID, handle)
		if nextID == "" {
			return nil, state
		}
		return m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)

	case "webhook":
		noteTpl := strings.TrimSpace(node.Data.NoteTemplate)
		if noteTpl == "" {
			noteTpl = "🔔 <b>Новая заявка из бота @{bot_username}</b>\nКлиент: <b>{first_name}</b> (@{username}, ID: <code>{tg_id}</code>)"
		}
		renderedNote := m.interpolateVars(bot, noteTpl, state, in)

		if node.Data.NotifyOwner && !in.IsDryRun && in.TGClient != nil {
			target := bot.Settings.SupportChatID
			if target == 0 {
				target = bot.OwnerTGID
			}
			if target != 0 {
				_, _ = in.TGClient.SendMessage(ctx, tg.SendMessageParams{
					ChatID: target,
					Text:   renderedNote,
				})
			}
		}

		handle := "out"
		if whURL := strings.TrimSpace(node.Data.WebhookURL); whURL != "" && !in.IsDryRun {
			if err := m.fireExternalWebhook(ctx, bot, node.Data.WebhookMethod, whURL, renderedNote, state, in); err != nil {
				if findTargetNode(bot.Flow, node.ID, "err") != "" {
					handle = "err"
				}
			}
		}

		nextID := findTargetNode(bot.Flow, node.ID, handle)
		if nextID != "" {
			return m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
		}
		if in.IsDryRun && node.Data.NotifyOwner {
			previewMsg := OutgoingMessage{
				Text:      "📨 <i>[Уведомление владельцу отправлено]:</i>\n" + renderedNote,
				TextPlain: tg.StripAllHTML(renderedNote),
				NodeID:    node.ID,
			}
			return []OutgoingMessage{previewMsg}, state
		}
		return nil, state

	case "anon_hub":
		state.WaitingInputNodeID = node.ID
		if state.AnonTargetTGID == 0 {
			state.AnonTargetTGID = bot.OwnerTGID
		}
		welcome := node.Data.WelcomeAnonText
		if strings.TrimSpace(welcome) == "" {
			welcome = node.Data.IntroText
		}
		if strings.TrimSpace(welcome) == "" {
			welcome = node.Data.Text
		}
		if strings.TrimSpace(welcome) == "" {
			welcome = "🕵️ <b>Анонимный вопрос</b>\n\nНапишите ваше сообщение прямо сейчас — получатель не увидит ваше имя!\n\n🔗 Ваша личная ссылка:\n<code>{anon_link}</code>"
		}
		msg := m.decorateWithAd(bot, OutgoingMessage{
			Text:   m.interpolateVars(bot, welcome, state, in),
			NodeID: node.ID,
			Buttons: []OutgoingButton{
				{ID: "mylink", Text: "🔗 Моя ссылка для историй", Kind: "callback", CallbackData: "anon_my_link"},
				{ID: "home", Text: "⬅️ В меню", Kind: "callback", CallbackData: "flow_home"},
			},
		}, in.IsDryRun)
		return []OutgoingMessage{msg}, state

	case "ai":
		state.WaitingInputNodeID = node.ID
		intro := node.Data.Text
		if strings.TrimSpace(intro) == "" {
			intro = "🤖 <b>ИИ-Консультант на связи!</b>\nЗадайте ваш вопрос одним сообщением — я отвечу мгновенно:"
		}
		msg := m.decorateWithAd(bot, OutgoingMessage{
			Text:   m.interpolateVars(bot, intro, state, in),
			NodeID: node.ID,
			Buttons: []OutgoingButton{
				{ID: "home", Text: "⬅️ В меню", Kind: "callback", CallbackData: "flow_home"},
			},
		}, in.IsDryRun)
		return []OutgoingMessage{msg}, state

	case "db_action":
		table := strings.TrimSpace(node.Data.DBTable)
		if table == "" {
			table = "records"
		}
		op := strings.ToLower(strings.TrimSpace(node.Data.DBOp))
		if op == "" {
			op = "insert"
		}
		resVar := strings.TrimSpace(node.Data.ResultVar)
		if resVar == "" {
			resVar = "db_result"
		}

		userAnswer := state.Variables["user_answer"]
		if userAnswer == "" && !strings.HasPrefix(strings.TrimSpace(in.Text), "/") {
			userAnswer = strings.TrimSpace(in.Text)
		}
		userDisplay := in.FirstName
		if in.Username != "" {
			userDisplay = fmt.Sprintf("%s (@%s)", in.FirstName, strings.TrimPrefix(in.Username, "@"))
		}

		switch op {
		case "insert":
			fieldKey := strings.TrimSpace(node.Data.DBFieldKey)
			if fieldKey == "" {
				fieldKey = "text"
			}
			rawVal := strings.TrimSpace(node.Data.DBFieldValue)
			if rawVal == "" {
				rawVal = "{user_answer}"
			}
			interpVal := m.interpolatePlainVars(bot, rawVal, userAnswer, state, in)

			unameLabel := in.FirstName
			if in.Username != "" {
				unameLabel = "@" + strings.TrimPrefix(in.Username, "@")
			}
			rowData := map[string]string{
				fieldKey: interpVal,
				"user":   unameLabel,
			}
			if userAnswer != "" && fieldKey != "answer" {
				rowData["answer"] = userAnswer
			}

			if in.IsDryRun {
				state.Variables["db_row_id"] = "row_sim_1"
				state.Variables[resVar] = interpVal
			} else {
				inserted, err := m.store.InsertBotDBRow(bot.ID, table, in.UserTGID, userDisplay, rowData)
				if err == nil && inserted != nil {
					state.Variables["db_row_id"] = inserted.ID
				}
				state.Variables[resVar] = interpVal
			}

			if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
				return m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
			}
			return nil, state

		case "find_latest":
			var filterUser int64
			if node.Data.OnlyMyRows {
				filterUser = in.UserTGID
			}
			rows, _ := m.store.QueryBotDBRows(bot.ID, table, filterUser, 5)
			if len(rows) == 0 {
				state.Variables[resVar] = "Записей пока нет"
				if emptyID := findTargetNode(bot.Flow, node.ID, "empty"); emptyID != "" {
					return m.traverseFromNode(ctx, bot, emptyID, state, in, depth+1)
				}
				if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
					return m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
				}
				return nil, state
			}

			var lines []string
			for idx, r := range rows {
				var kv []string
				for k, v := range r.Data {
					if v != "" {
						kv = append(kv, fmt.Sprintf("%s: %s", k, v))
					}
				}
				lines = append(lines, fmt.Sprintf("%d) %s", idx+1, strings.Join(kv, " • ")))
			}
			state.Variables[resVar] = strings.Join(lines, "\n")
			if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
				return m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
			}
			return nil, state

		case "count":
			var filterUser int64
			if node.Data.OnlyMyRows {
				filterUser = in.UserTGID
			}
			_, total := m.store.QueryBotDBRows(bot.ID, table, filterUser, 1)
			state.Variables[resVar] = strconv.Itoa(total)
			if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
				return m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
			}
			return nil, state
		}

		if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
			return m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
		}
		return nil, state

	case "channel_post":
		chTarget := resolveBotChannelTarget(bot, node.Data.ChannelTarget)
		postMode := strings.ToLower(strings.TrimSpace(node.Data.PostMode))
		if postMode == "" {
			postMode = "moderation"
		}
		userAnswer := state.Variables["user_answer"]
		if userAnswer == "" && !strings.HasPrefix(strings.TrimSpace(in.Text), "/") {
			userAnswer = strings.TrimSpace(in.Text)
		}
		if userAnswer == "" {
			userAnswer = "Новость от подписчика"
		}

		postTpl := strings.TrimSpace(node.Data.PostTemplate)
		if postTpl == "" {
			postTpl = "📢 <b>Новое сообщение от подписчика:</b>\n\n{user_answer}\n\n👤 Автор: {first_name} (@{username})"
		}
		anonTpl := strings.TrimSpace(node.Data.AnonTemplate)
		if anonTpl == "" {
			anonTpl = "📢 <b>Анонимный пост от подписчика:</b>\n\n{user_answer}"
		}
		btnText := strings.TrimSpace(node.Data.ChannelButtonText)
		btnURL := fmt.Sprintf("https://t.me/%s?start=suggest", bot.Username)

		photoURL := state.Variables["photo_id"]
		if photoURL == "" {
			photoURL = in.PhotoFileID
		}

		// Auto-record submission into bot's custom "submissions" DB table when live
		if !in.IsDryRun {
			uname := in.FirstName
			if in.Username != "" {
				uname = "@" + strings.TrimPrefix(in.Username, "@")
			}
			stLabel := "pending"
			if postMode == "direct" {
				stLabel = "published"
			}
			_, _ = m.store.InsertBotDBRow(bot.ID, "submissions", in.UserTGID, fmt.Sprintf("%s (%s)", in.FirstName, uname), map[string]string{
				"author":  uname,
				"text":    userAnswer,
				"status":  stLabel,
				"channel": chTarget,
			})
		}

		if postMode == "direct" {
			renderedHTML := strings.ReplaceAll(m.interpolateVars(bot, postTpl, state, in), "{user_answer}", tg.EscapeHTML(userAnswer))
			if in.IsDryRun {
				preview := OutgoingMessage{
					Text:   fmt.Sprintf("📢 <i>[Пост опубликован напрямую в %s]:</i>\n\n%s", tg.EscapeHTML(chTarget), renderedHTML),
					NodeID: node.ID,
				}
				preview.TextPlain = tg.StripAllHTML(preview.Text)
				msgs := []OutgoingMessage{preview}
				if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
					more, nextState := m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
					msgs = append(msgs, more...)
					return msgs, nextState
				}
				return msgs, state
			}

			_, pubLive, _, pubErr := m.PublishDirectChannelPost(ctx, bot.ID, chTarget, renderedHTML, photoURL, btnText, btnURL, in.UserTGID, in.FirstName, in.Username)
			handle := "out"
			if (pubErr != nil || !pubLive) && findTargetNode(bot.Flow, node.ID, "err") != "" {
				handle = "err"
			}
			if nextID := findTargetNode(bot.Flow, node.ID, handle); nextID != "" {
				return m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
			}
			return nil, state
		}

		// Default: postMode == "moderation"
		if in.IsDryRun {
			preview := OutgoingMessage{
				Text: fmt.Sprintf(
					"📥 <i>[Предложка %s — карточка отправлена владельцу]:</i>\n<blockquote>%s</blockquote>\n<i>Кнопки модерации: [✅ В канал с автором] • [🕵️ Анонимно] • [❌ Отклонить]</i>",
					tg.EscapeHTML(chTarget),
					tg.EscapeHTML(truncateRunes(userAnswer, 140)),
				),
				NodeID: node.ID,
			}
			preview.TextPlain = tg.StripAllHTML(preview.Text)
			msgs := []OutgoingMessage{preview}
			if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
				more, nextState := m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
				msgs = append(msgs, more...)
				return msgs, nextState
			}
			return msgs, state
		}

		createdPost, _ := m.store.CreateChannelPost(&store.ChannelPost{
			BotID:          bot.ID,
			Channel:        chTarget,
			AuthorTGID:     in.UserTGID,
			AuthorName:     in.FirstName,
			AuthorUsername: strings.TrimPrefix(in.Username, "@"),
			Text:           userAnswer,
			PostTemplate:   postTpl,
			AnonTemplate:   anonTpl,
			PhotoURL:       photoURL,
			ButtonText:     btnText,
			ButtonURL:      btnURL,
			Status:         "pending",
		})

		modChat := bot.Settings.SupportChatID
		if modChat == 0 {
			modChat = bot.OwnerTGID
		}
		if createdPost != nil && in.TGClient != nil && modChat != 0 {
			uname := "без username"
			if in.Username != "" {
				uname = "@" + strings.TrimPrefix(in.Username, "@")
			}
			modCard := fmt.Sprintf(
				"📥 <b>Новый пост в предложку (%s)</b>\n👤 Автор: <b>%s</b> (%s, ID: <code>%d</code>)\n\n<blockquote>%s</blockquote>",
				tg.EscapeHTML(chTarget),
				tg.EscapeHTML(in.FirstName),
				tg.EscapeHTML(uname),
				in.UserTGID,
				tg.EscapeHTML(userAnswer),
			)
			modMarkup := &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{{Text: "✅ В канал с автором", CallbackData: "chan_pub:" + createdPost.ID}},
					{{Text: "🕵️ В канал анонимно", CallbackData: "chan_anon:" + createdPost.ID}},
					{{Text: "❌ Отклонить", CallbackData: "chan_rej:" + createdPost.ID}},
				},
			}
			_, _ = in.TGClient.SendMessage(ctx, tg.SendMessageParams{
				ChatID:      modChat,
				Text:        modCard,
				ReplyMarkup: modMarkup,
			})
		}

		if nextID := findTargetNode(bot.Flow, node.ID, "out"); nextID != "" {
			return m.traverseFromNode(ctx, bot, nextID, state, in, depth+1)
		}
		return nil, state
	}

	return nil, state
}

func (m *Manager) fireExternalWebhook(ctx context.Context, bot *store.Bot, method, rawURL, renderedNote string, state store.EndUserSessionState, in execInput) error {
	parsed, err := url.Parse(rawURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return fmt.Errorf("invalid webhook scheme")
	}

	cctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	upperMethod := strings.ToUpper(strings.TrimSpace(method))
	if upperMethod != http.MethodGet {
		upperMethod = http.MethodPost
	}

	var req *http.Request
	if upperMethod == http.MethodGet {
		q := parsed.Query()
		q.Set("bot_id", bot.ID)
		q.Set("tg_id", strconv.FormatInt(in.UserTGID, 10))
		q.Set("username", in.Username)
		q.Set("first_name", in.FirstName)
		parsed.RawQuery = q.Encode()
		req, err = http.NewRequestWithContext(cctx, http.MethodGet, parsed.String(), nil)
	} else {
		payload, _ := json.Marshal(map[string]any{
			"bot_id":       bot.ID,
			"bot_username": bot.Username,
			"user_tg_id":   in.UserTGID,
			"username":     in.Username,
			"first_name":   in.FirstName,
			"note":         tg.StripAllHTML(renderedNote),
			"variables":    state.Variables,
			"timestamp":    time.Now().UTC().Format(time.RFC3339),
		})
		req, err = http.NewRequestWithContext(cctx, http.MethodPost, parsed.String(), bytes.NewReader(payload))
		if req != nil {
			req.Header.Set("Content-Type", "application/json")
		}
	}
	if err != nil {
		return err
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	resp.Body.Close()
	if resp.StatusCode >= 400 {
		return fmt.Errorf("webhook status %d", resp.StatusCode)
	}
	return nil
}

func (m *Manager) handleAnonSubmission(ctx context.Context, bot *store.Bot, node *store.FlowNode, state store.EndUserSessionState, in execInput) ([]OutgoingMessage, store.EndUserSessionState) {
	targetTGID := state.AnonTargetTGID
	if targetTGID == 0 {
		targetTGID = bot.OwnerTGID
	}
	price := bot.Settings.AnonRevealStars
	if node != nil && node.Data.RevealPriceStars > 0 {
		price = node.Data.RevealPriceStars
	}
	if price <= 0 {
		price = 49
	}

	state.WaitingInputNodeID = ""

	if !in.IsDryRun {
		anonMsg, err := m.store.CreateAnonMessage(bot.ID, targetTGID, in.UserTGID, in.Username, in.FirstName, in.Text, price)
		if err == nil && in.TGClient != nil && targetTGID != 0 {
			card := fmt.Sprintf(
				"💌 <b>Новое анонимное сообщение!</b>\n\n<blockquote>%s</blockquote>",
				tg.EscapeHTML(in.Text),
			)
			markup := &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{
						{Text: "↩️ Ответить", CallbackData: "anon_reply:" + anonMsg.ID},
						{Text: fmt.Sprintf("🕵️ Кто отправил? (%d ⭐)", price), CallbackData: "anon_who:" + anonMsg.ID},
					},
				},
			}
			_, _ = in.TGClient.SendMessage(ctx, tg.SendMessageParams{
				ChatID:      targetTGID,
				Text:        card,
				ReplyMarkup: markup,
			})
		}
	}

	confirmText := "✅ <b>Ваше анонимное сообщение доставлено!</b>\nПолучатель увидит только текст сообщения."
	if in.IsDryRun {
		confirmText += fmt.Sprintf("\n\n<i>[Превью получателя]: карточка с кнопками «↩️ Ответить» и «🕵️ Кто отправил? (%d ⭐)»</i>", price)
	}
	msg := m.decorateWithAd(bot, OutgoingMessage{
		Text: confirmText,
		Buttons: []OutgoingButton{
			{ID: "again", Text: "✍️ Написать ещё", Kind: "callback", CallbackData: fmt.Sprintf("anon_again:%d", targetTGID)},
			{ID: "mylink", Text: "🔗 Моя анонимная ссылка", Kind: "callback", CallbackData: "anon_my_link"},
			{ID: "home", Text: "⬅️ В меню", Kind: "callback", CallbackData: "flow_home"},
		},
	}, in.IsDryRun)
	return []OutgoingMessage{msg}, state
}

func (m *Manager) handleInputSubmission(ctx context.Context, bot *store.Bot, node *store.FlowNode, state store.EndUserSessionState, in execInput) ([]OutgoingMessage, store.EndUserSessionState) {
	varKey := strings.TrimSpace(node.Data.Variable)
	if varKey == "" {
		switch node.Data.InputKind {
		case "contact":
			varKey = "phone"
		case "photo":
			varKey = "photo_id"
		default:
			varKey = "last_input"
		}
	}

	captured := strings.TrimSpace(in.Text)
	if in.ContactPhone != "" {
		captured = in.ContactPhone
	} else if node.Data.InputKind == "photo" && in.PhotoFileID != "" {
		captured = in.PhotoFileID
	}

	state.Variables[varKey] = captured
	state.Variables["user_answer"] = captured
	state.WaitingInputNodeID = ""

	if !in.IsDryRun && (node.Data.ForwardToOwner || node.Data.AsTicket) {
		tkt, err := m.store.CreateSupportTicket(bot.ID, in.UserTGID, in.Username, in.FirstName, captured)
		targetChat := bot.Settings.SupportChatID
		if targetChat == 0 {
			targetChat = bot.OwnerTGID
		}
		if err == nil && in.TGClient != nil && targetChat != 0 {
			uname := "без username"
			if in.Username != "" {
				uname = "@" + strings.TrimPrefix(in.Username, "@")
			}
			ownerCard := fmt.Sprintf(
				"📩 <b>Обращение #%d</b>\n👤 От: <b>%s</b> (%s, ID: <code>%d</code>)\n\n💬 %s",
				tkt.Number,
				tg.EscapeHTML(in.FirstName),
				tg.EscapeHTML(uname),
				in.UserTGID,
				tg.EscapeHTML(captured),
			)
			markup := &tg.InlineKeyboardMarkup{
				InlineKeyboard: [][]tg.InlineKeyboardButton{
					{
						{Text: "✉️ Ответить пользователю", CallbackData: "tkt_reply:" + tkt.ID},
						{Text: "🚫 Бан", CallbackData: fmt.Sprintf("tkt_ban:%d", in.UserTGID)},
					},
				},
			}
			_, _ = in.TGClient.SendMessage(ctx, tg.SendMessageParams{
				ChatID:      targetChat,
				Text:        ownerCard,
				ReplyMarkup: markup,
			})
		}
	}

	nextID := findTargetNode(bot.Flow, node.ID, "out")
	if nextID != "" {
		return m.traverseFromNode(ctx, bot, nextID, state, in, 1)
	}

	msg := m.decorateWithAd(bot, OutgoingMessage{
		Text: "✅ <b>Данные сохранены!</b> Спасибо за ваш ответ.",
		Buttons: []OutgoingButton{
			{ID: "home", Text: "⬅️ В меню", Kind: "callback", CallbackData: "flow_home"},
		},
	}, in.IsDryRun)
	return []OutgoingMessage{msg}, state
}

func (m *Manager) handleAISubmission(ctx context.Context, bot *store.Bot, node *store.FlowNode, state store.EndUserSessionState, in execInput) ([]OutgoingMessage, store.EndUserSessionState) {
	var ownerCfg *store.AIConfig
	if owner, ok := m.store.GetUserByID(bot.OwnerID); ok {
		cfgCopy := owner.AIConfig
		ownerCfg = &cfgCopy
	} else if bot.OwnerTGID != 0 {
		if owner, ok := m.store.GetUserByTGID(bot.OwnerTGID); ok {
			cfgCopy := owner.AIConfig
			ownerCfg = &cfgCopy
		}
	}

	creds := ResolveNodeAICredentials(&node.Data, ownerCfg, m.cfg)
	isBYOK := creds.Source == "node" || creds.Source == "user"

	if !in.IsDryRun {
		if isBYOK {
			m.store.RecordBYOKAIReply(bot.ID)
		} else {
			ok, _ := m.store.ConsumeAICredit(bot.ID)
			if !ok {
				msg := m.decorateWithAd(bot, OutgoingMessage{
					Text: "⚠️ <b>Лимит бесплатных ИИ-ответов исчерпан.</b>\nВладелец бота может пополнить ИИ-пакет или подключить свой API-ключ в панели <a href=\"https://drendor.com\">drendor.com</a>.",
					Buttons: []OutgoingButton{
						{ID: "home", Text: "⬅️ В меню", Kind: "callback", CallbackData: "flow_home"},
					},
				}, in.IsDryRun)
				return []OutgoingMessage{msg}, state
			}
		}
	}

	sysPrompt := node.Data.SystemPrompt
	if strings.TrimSpace(sysPrompt) == "" {
		sysPrompt = bot.Settings.AISystemPrompt
	}
	kb := node.Data.KnowledgeBase
	if strings.TrimSpace(kb) == "" {
		kb = bot.Settings.AIKnowledgeBase
	}

	maxHistory := node.Data.AIMaxHistory
	if maxHistory <= 0 {
		maxHistory = 8
	}
	if maxHistory > 20 {
		maxHistory = 20
	}

	historySlice := state.AIHistory
	if len(historySlice) > maxHistory {
		historySlice = historySlice[len(historySlice)-maxHistory:]
	}

	replyHTML, replyPlain, _ := GenerateAIReplyWithOptions(ctx, AIReplyOptions{
		Config:        m.cfg,
		NodeData:      &node.Data,
		OwnerAIConfig: ownerCfg,
		SystemPrompt:  sysPrompt,
		KnowledgeBase: kb,
		History:       historySlice,
		UserText:      in.Text,
		FirstName:     in.FirstName,
	})

	trimmedUser := strings.TrimSpace(in.Text)
	if trimmedUser != "" {
		nextHist := make([]store.AIChatTurn, len(state.AIHistory), len(state.AIHistory)+2)
		copy(nextHist, state.AIHistory)
		nextHist = append(nextHist,
			store.AIChatTurn{Role: "user", Content: trimmedUser},
			store.AIChatTurn{Role: "assistant", Content: strings.TrimSpace(replyPlain)},
		)
		if len(nextHist) > maxHistory {
			nextHist = nextHist[len(nextHist)-maxHistory:]
		}
		state.AIHistory = nextHist
	}
	state.WaitingInputNodeID = node.ID

	msg := m.decorateWithAd(bot, OutgoingMessage{
		Text:   replyHTML,
		NodeID: node.ID,
		Buttons: []OutgoingButton{
			{ID: "home", Text: "⬅️ В меню", Kind: "callback", CallbackData: "flow_home"},
		},
	}, in.IsDryRun)
	return []OutgoingMessage{msg}, state
}

func (m *Manager) evalCondition(ctx context.Context, bot *store.Bot, node *store.FlowNode, state store.EndUserSessionState, in execInput) bool {
	switch node.Data.Check {
	case "sub_channel":
		ch := strings.TrimSpace(node.Data.ChannelUsername)
		if ch == "" {
			ch = strings.TrimSpace(bot.Settings.MandatoryChannel)
		}
		if ch == "" {
			return true
		}
		if in.IsDryRun {
			return state.Variables["sim_subscribed"] == "true"
		}
		if in.TGClient == nil {
			return false
		}
		sub, err := in.TGClient.IsSubscribed(ctx, ch, in.UserTGID)
		return err == nil && sub

	case "has_tag":
		want := strings.ToLower(strings.TrimSpace(node.Data.TagName))
		if want == "" {
			want = strings.ToLower(strings.TrimSpace(node.Data.Value))
		}
		if want == "" {
			return true
		}
		if in.IsDryRun {
			for _, t := range strings.Split(state.Variables["tags"], ",") {
				if strings.EqualFold(strings.TrimSpace(t), want) {
					return true
				}
			}
			return false
		}
		if eu, ok := m.store.GetBotEndUser(bot.ID, in.UserTGID); ok {
			for _, t := range eu.Tags {
				if strings.EqualFold(strings.TrimSpace(t), want) {
					return true
				}
			}
		}
		return false

	case "min_referrals":
		minRef := node.Data.MinReferrals
		if minRef <= 0 {
			if parsed, err := strconv.Atoi(strings.TrimSpace(node.Data.Value)); err == nil && parsed > 0 {
				minRef = parsed
			} else {
				minRef = 1
			}
		}
		_, refs := m.lookupUserCRMStats(bot.ID, in.UserTGID, state, in.IsDryRun)
		return refs >= minRef

	case "is_pro":
		return bot.IsPaidPlan() || in.UserTGID == m.cfg.AdminTGID

	case "text_contains":
		needle := strings.ToLower(strings.TrimSpace(node.Data.Value))
		if needle == "" {
			return true
		}
		return strings.Contains(strings.ToLower(in.Text), needle)

	case "var_equals":
		varName := strings.TrimSpace(node.Data.Variable)
		want := strings.TrimSpace(node.Data.Value)
		actual := strings.TrimSpace(state.Variables[varName])
		if actual == "" && !in.IsDryRun {
			if eu, ok := m.store.GetBotEndUser(bot.ID, in.UserTGID); ok {
				actual = strings.TrimSpace(eu.Variables[varName])
			}
		}
		return strings.EqualFold(actual, want)

	default:
		return true
	}
}

func (m *Manager) renderMessageNode(bot *store.Bot, node *store.FlowNode, state store.EndUserSessionState, in execInput) OutgoingMessage {
	text := m.interpolateVars(bot, node.Data.Text, state, in)
	effectID := node.Data.EffectID
	if effectID == "" {
		effectID = bot.Settings.WelcomeEffectID
	}

	mediaURL := strings.TrimSpace(node.Data.MediaURL)
	mediaKind := strings.TrimSpace(node.Data.MediaKind)
	photoURL := strings.TrimSpace(node.Data.PhotoURL)
	if mediaURL == "" && photoURL != "" {
		mediaURL = photoURL
		mediaKind = "photo"
	} else if photoURL == "" && mediaURL != "" && (mediaKind == "" || mediaKind == "photo") {
		photoURL = mediaURL
		mediaKind = "photo"
	}

	var buttons []OutgoingButton
	for _, b := range node.Data.Buttons {
		kind := b.Kind
		if kind == "" {
			kind = "next"
		}
		starsVal := b.StarsPrice
		if starsVal <= 0 {
			starsVal = b.StarsAmount
		}
		ob := OutgoingButton{
			ID:                b.ID,
			Text:              b.Text,
			Kind:              kind,
			URL:               b.URL,
			StarsPrice:        starsVal,
			StarsAmount:       starsVal,
			Style:             b.Style,
			IconCustomEmojiID: strings.TrimSpace(b.IconCustomEmojiID),
			IconEmoji:         strings.TrimSpace(b.IconEmoji),
		}
		switch kind {
		case "next":
			ob.CallbackData = fmt.Sprintf("flow_btn:%s:%s", node.ID, b.ID)
		case "webapp":
			if strings.TrimSpace(ob.URL) == "" {
				if bot.MiniAppURL != "" {
					ob.URL = bot.MiniAppURL
				} else {
					ob.URL = m.cfg.MiniAppPublicURL("demo")
				}
			}
		case "pay_stars":
			if ob.StarsPrice <= 0 {
				ob.StarsPrice = node.Data.StarsAmount
				if ob.StarsPrice <= 0 {
					ob.StarsPrice = 99
				}
				ob.StarsAmount = ob.StarsPrice
			}
			ob.CallbackData = fmt.Sprintf("pay_stars:%s:%s", node.ID, b.ID)
		}
		buttons = append(buttons, ob)
	}

	return m.decorateWithAd(bot, OutgoingMessage{
		Text:           text,
		PhotoURL:       photoURL,
		MediaURL:       mediaURL,
		MediaKind:      mediaKind,
		ProtectContent: node.Data.ProtectContent,
		RequestContact: node.Data.RequestContact,
		EffectID:       effectID,
		Buttons:        buttons,
		NodeID:         node.ID,
	}, in.IsDryRun)
}

func (m *Manager) decorateWithAd(bot *store.Bot, msg OutgoingMessage, isDryRun bool) OutgoingMessage {
	msg.Text = tg.NormalizeRichHTML(msg.Text)
	if bot.ShouldShowAds() {
		if ad, ok := m.store.GetActiveFooterAd(); ok {
			if !isDryRun {
				m.store.RecordAdImpression(ad.ID)
			}
			footerHTML := tg.NormalizeRichHTML(ad.TextHTML)
			msg.Text = fmt.Sprintf(
				"%s\n\n━━━━━━━━━━━━━━\n%s\n<i>Создано на <a href=\"https://%s\">%s</a></i>",
				msg.Text,
				footerHTML,
				m.cfg.BaseDomain,
				m.cfg.BaseDomain,
			)
			msg.AdFooter = tg.StripAllHTML(footerHTML)
			if ad.ButtonText != "" && ad.ButtonURL != "" {
				msg.Buttons = append(msg.Buttons, OutgoingButton{
					ID:   "ad_btn",
					Text: ad.ButtonText,
					Kind: "url",
					URL:  ad.ButtonURL,
				})
			}
			msg.IsAdInjected = true
		}
	}
	msg.TextPlain = tg.StripAllHTML(msg.Text)
	return msg
}

func (m *Manager) lookupUserCRMStats(botID string, tgID int64, state store.EndUserSessionState, isDryRun bool) (points int, referrals int) {
	if isDryRun {
		pts, _ := strconv.Atoi(state.Variables["points"])
		refs, _ := strconv.Atoi(state.Variables["referrals"])
		return pts, refs
	}
	if eu, ok := m.store.GetBotEndUser(botID, tgID); ok {
		return eu.Points, eu.ReferralsCount
	}
	return 0, 0
}

func (m *Manager) interpolateVars(bot *store.Bot, raw string, state store.EndUserSessionState, in execInput) string {
	anonLink := fmt.Sprintf("https://t.me/%s?start=u_%d", bot.Username, in.UserTGID)
	refLink := fmt.Sprintf("https://t.me/%s?start=ref_%d", bot.Username, in.UserTGID)
	pts, refs := m.lookupUserCRMStats(bot.ID, in.UserTGID, state, in.IsDryRun)
	userAnswer := state.Variables["user_answer"]
	if userAnswer == "" && !strings.HasPrefix(strings.TrimSpace(in.Text), "/") {
		userAnswer = strings.TrimSpace(in.Text)
	}

	r := strings.NewReplacer(
		"{first_name}", tg.EscapeHTML(in.FirstName),
		"{username}", tg.EscapeHTML(in.Username),
		"{tg_id}", strconv.FormatInt(in.UserTGID, 10),
		"{bot_username}", tg.EscapeHTML(bot.Username),
		"{anon_link}", anonLink,
		"{ref_link}", refLink,
		"{points}", strconv.Itoa(pts),
		"{referrals}", strconv.Itoa(refs),
		"{user_answer}", tg.EscapeHTML(userAnswer),
	)
	res := r.Replace(raw)

	if !in.IsDryRun {
		if eu, ok := m.store.GetBotEndUser(bot.ID, in.UserTGID); ok {
			for k, v := range eu.Variables {
				res = strings.ReplaceAll(res, "{"+k+"}", tg.EscapeHTML(v))
			}
		}
	}
	for k, v := range state.Variables {
		res = strings.ReplaceAll(res, "{"+k+"}", tg.EscapeHTML(v))
	}
	return res
}

func (m *Manager) interpolatePlainVars(bot *store.Bot, raw, userAnswer string, state store.EndUserSessionState, in execInput) string {
	pts, refs := m.lookupUserCRMStats(bot.ID, in.UserTGID, state, in.IsDryRun)
	r := strings.NewReplacer(
		"{first_name}", in.FirstName,
		"{username}", in.Username,
		"{tg_id}", strconv.FormatInt(in.UserTGID, 10),
		"{bot_username}", bot.Username,
		"{points}", strconv.Itoa(pts),
		"{referrals}", strconv.Itoa(refs),
		"{user_answer}", userAnswer,
	)
	res := r.Replace(raw)
	if !in.IsDryRun {
		if eu, ok := m.store.GetBotEndUser(bot.ID, in.UserTGID); ok {
			for k, v := range eu.Variables {
				res = strings.ReplaceAll(res, "{"+k+"}", v)
			}
		}
	}
	for k, v := range state.Variables {
		res = strings.ReplaceAll(res, "{"+k+"}", v)
	}
	return res
}

func resolveBotChannelTarget(bot *store.Bot, explicit string) string {
	ch := strings.TrimSpace(explicit)
	if ch == "" && bot != nil {
		ch = strings.TrimSpace(bot.Settings.TargetChannel)
	}
	if ch == "" && bot != nil {
		ch = strings.TrimSpace(bot.Settings.MandatoryChannel)
	}
	if ch == "" {
		ch = "@drendor_news"
	}
	if !strings.HasPrefix(ch, "@") && !strings.HasPrefix(ch, "-") {
		ch = "@" + ch
	}
	return ch
}

func findSuggestInputNode(fg store.FlowGraph) *store.FlowNode {
	// Find an input node that connects (directly or via db_action) to a channel_post node
	var chanNodeIDs = make(map[string]bool)
	for _, n := range fg.Nodes {
		if n.Type == "channel_post" {
			chanNodeIDs[n.ID] = true
		}
	}
	if len(chanNodeIDs) > 0 {
		for i := range fg.Nodes {
			if fg.Nodes[i].Type == "input" {
				t1 := findTargetNode(fg, fg.Nodes[i].ID, "out")
				if chanNodeIDs[t1] {
					return &fg.Nodes[i]
				}
				if t1 != "" {
					t2 := findTargetNode(fg, t1, "out")
					if chanNodeIDs[t2] {
						return &fg.Nodes[i]
					}
				}
			}
		}
	}
	return nil
}

// --- Payment Gateway Resolution Helpers ---

type PaymentCredentials struct {
	CryptoBotToken     string
	CryptoBotTestnet   bool
	XRocketAPIKey      string
	SBPPayURL          string
	DefaultCryptoAsset string
}

type paymentNodeMeta struct {
	Title             string
	Desc              string
	Stars             int
	Rub               int
	Asset             string
	CryptoAmountStr   string
	CryptoAmountFloat float64
}

// ResolvePaymentCredentials resolves gateway keys in strict priority order:
// node's own token -> bot.Settings.Payments -> platform PlatformPaymentConfig -> .env cfg.
func ResolvePaymentCredentials(nodeData *store.FlowNodeData, bot *store.Bot, platform store.PlatformPaymentConfig, cfg *config.Config) PaymentCredentials {
	var out PaymentCredentials

	var botPay store.BotPaymentConfig
	if bot != nil {
		botPay = bot.Settings.Payments
	}

	// CryptoBot token & testnet
	switch {
	case nodeData != nil && strings.TrimSpace(nodeData.CryptoBotToken) != "":
		out.CryptoBotToken = strings.TrimSpace(nodeData.CryptoBotToken)
		out.CryptoBotTestnet = botPay.CryptoBotTestnet
	case strings.TrimSpace(botPay.CryptoBotToken) != "":
		out.CryptoBotToken = strings.TrimSpace(botPay.CryptoBotToken)
		out.CryptoBotTestnet = botPay.CryptoBotTestnet
	case strings.TrimSpace(platform.CryptoBotToken) != "":
		out.CryptoBotToken = strings.TrimSpace(platform.CryptoBotToken)
		out.CryptoBotTestnet = platform.CryptoBotTestnet
	case cfg != nil && strings.TrimSpace(cfg.CryptoBotAPIToken) != "":
		out.CryptoBotToken = strings.TrimSpace(cfg.CryptoBotAPIToken)
		out.CryptoBotTestnet = cfg.CryptoBotTestnet
	}

	// xRocket API key
	switch {
	case nodeData != nil && strings.TrimSpace(nodeData.XRocketAPIKey) != "":
		out.XRocketAPIKey = strings.TrimSpace(nodeData.XRocketAPIKey)
	case strings.TrimSpace(botPay.XRocketAPIKey) != "":
		out.XRocketAPIKey = strings.TrimSpace(botPay.XRocketAPIKey)
	case strings.TrimSpace(platform.XRocketAPIKey) != "":
		out.XRocketAPIKey = strings.TrimSpace(platform.XRocketAPIKey)
	case cfg != nil && strings.TrimSpace(cfg.XRocketAPIKey) != "":
		out.XRocketAPIKey = strings.TrimSpace(cfg.XRocketAPIKey)
	}

	// SBP checkout URL
	switch {
	case nodeData != nil && strings.TrimSpace(nodeData.SBPPayURL) != "":
		out.SBPPayURL = strings.TrimSpace(nodeData.SBPPayURL)
	case strings.TrimSpace(botPay.SBPPayURL) != "":
		out.SBPPayURL = strings.TrimSpace(botPay.SBPPayURL)
	case strings.TrimSpace(platform.SBPPayURL) != "":
		out.SBPPayURL = strings.TrimSpace(platform.SBPPayURL)
	case cfg != nil && strings.TrimSpace(cfg.SBPPayURL) != "":
		out.SBPPayURL = strings.TrimSpace(cfg.SBPPayURL)
	}

	// Default crypto asset
	switch {
	case nodeData != nil && strings.TrimSpace(nodeData.CryptoAsset) != "":
		out.DefaultCryptoAsset = strings.ToUpper(strings.TrimSpace(nodeData.CryptoAsset))
	case strings.TrimSpace(botPay.DefaultCryptoAsset) != "":
		out.DefaultCryptoAsset = strings.ToUpper(strings.TrimSpace(botPay.DefaultCryptoAsset))
	case strings.TrimSpace(platform.DefaultCryptoAsset) != "":
		out.DefaultCryptoAsset = strings.ToUpper(strings.TrimSpace(platform.DefaultCryptoAsset))
	default:
		out.DefaultCryptoAsset = "USDT"
	}

	return out
}

func (m *Manager) resolvePaymentCredentials(bot *store.Bot, nodeData *store.FlowNodeData) PaymentCredentials {
	var plat store.PlatformPaymentConfig
	if m.store != nil {
		plat = m.store.GetPlatformPaymentConfig()
	}
	return ResolvePaymentCredentials(nodeData, bot, plat, m.cfg)
}

func resolvePayProviders(raw []string) []string {
	if len(raw) == 0 {
		return []string{"stars", "cryptobot", "xrocket"}
	}
	seen := make(map[string]bool, len(raw))
	var out []string
	for _, p := range raw {
		k := strings.ToLower(strings.TrimSpace(p))
		switch k {
		case "stars", "cryptobot", "xrocket", "sbp":
			if !seen[k] {
				seen[k] = true
				out = append(out, k)
			}
		}
	}
	if len(out) == 0 {
		return []string{"stars", "cryptobot", "xrocket"}
	}
	return out
}

func resolvePaymentNodeMeta(node *store.FlowNode, creds PaymentCredentials) paymentNodeMeta {
	title := ""
	desc := ""
	stars := 99
	rub := 0
	rawCryptoAmt := ""
	if node != nil {
		title = strings.TrimSpace(node.Data.ProductTitle)
		if title == "" {
			title = strings.TrimSpace(node.Data.Label)
		}
		desc = strings.TrimSpace(node.Data.ProductDesc)
		if node.Data.StarsAmount > 0 {
			stars = node.Data.StarsAmount
		}
		rub = node.Data.RubAmount
		rawCryptoAmt = strings.TrimSpace(strings.ReplaceAll(node.Data.CryptoAmount, ",", "."))
	}
	if title == "" {
		title = "Цифровой товар"
	}
	if desc == "" {
		desc = "Мгновенная автоматическая выдача сразу после подтверждения оплаты"
	}

	asset := strings.ToUpper(strings.TrimSpace(creds.DefaultCryptoAsset))
	if asset == "" {
		asset = "USDT"
	}

	var amtFloat float64
	var amtStr string
	if rawCryptoAmt != "" {
		if parsed, err := strconv.ParseFloat(rawCryptoAmt, 64); err == nil && parsed > 0 {
			amtFloat = parsed
			amtStr = rawCryptoAmt
		}
	}
	if amtFloat <= 0 {
		if rub > 0 {
			amtFloat = float64(rub) / 92.0
		} else {
			amtFloat = float64(stars) * 0.02
		}
		if amtFloat < 0.50 {
			amtFloat = 0.50
		}
		amtFloat = math.Round(amtFloat*100) / 100
		amtStr = fmt.Sprintf("%.2f", amtFloat)
	}

	return paymentNodeMeta{
		Title:             title,
		Desc:              desc,
		Stars:             stars,
		Rub:               rub,
		Asset:             asset,
		CryptoAmountStr:   amtStr,
		CryptoAmountFloat: amtFloat,
	}
}

func buildSBPCheckoutURL(baseURL, botID, nodeID string, userTGID int64, rub int) string {
	clean := strings.TrimSpace(baseURL)
	if clean == "" {
		return ""
	}
	parsed, err := url.Parse(clean)
	if err != nil {
		return clean
	}
	q := parsed.Query()
	if botID != "" {
		q.Set("bot_id", botID)
	}
	if nodeID != "" {
		q.Set("node_id", nodeID)
	}
	if userTGID != 0 {
		q.Set("user_id", strconv.FormatInt(userTGID, 10))
	}
	if rub > 0 {
		q.Set("amount", strconv.Itoa(rub))
	}
	parsed.RawQuery = q.Encode()
	return parsed.String()
}

// --- Keyword Triggers & Simulation Helpers ---

func matchKeywordTrigger(triggers []store.KeywordTrigger, text string) *store.KeywordTrigger {
	lowerText := strings.ToLower(strings.TrimSpace(text))
	if lowerText == "" {
		return nil
	}
	for i := range triggers {
		kw := strings.ToLower(strings.TrimSpace(triggers[i].Keyword))
		if kw == "" {
			continue
		}
		switch triggers[i].MatchMode {
		case "exact":
			if lowerText == kw {
				return &triggers[i]
			}
		case "starts_with":
			if strings.HasPrefix(lowerText, kw) {
				return &triggers[i]
			}
		default: // "contains"
			if strings.Contains(lowerText, kw) {
				return &triggers[i]
			}
		}
	}
	return nil
}

func addSimulatedTag(state *store.EndUserSessionState, tag string) {
	tag = strings.TrimSpace(tag)
	if tag == "" {
		return
	}
	if state.Variables == nil {
		state.Variables = make(map[string]string)
	}
	var cur []string
	if raw := state.Variables["tags"]; raw != "" {
		for _, p := range strings.Split(raw, ",") {
			p = strings.TrimSpace(p)
			if p != "" && !strings.EqualFold(p, tag) {
				cur = append(cur, p)
			}
		}
	}
	cur = append(cur, tag)
	state.Variables["tags"] = strings.Join(cur, ",")
}

func removeSimulatedTag(state *store.EndUserSessionState, tag string) {
	tag = strings.TrimSpace(tag)
	if tag == "" || state.Variables == nil {
		return
	}
	var cur []string
	for _, p := range strings.Split(state.Variables["tags"], ",") {
		p = strings.TrimSpace(p)
		if p != "" && !strings.EqualFold(p, tag) {
			cur = append(cur, p)
		}
	}
	state.Variables["tags"] = strings.Join(cur, ",")
}

func randomPercentRoll() int {
	n, err := rand.Int(rand.Reader, big.NewInt(100))
	if err != nil {
		return int(time.Now().UnixNano() % 100)
	}
	return int(n.Int64())
}

func minDelaySec(a, b int) int {
	if a < b {
		return a
	}
	return b
}

// --- Graph Lookup Helpers ---

func findStartNode(fg store.FlowGraph) *store.FlowNode {
	for i := range fg.Nodes {
		if fg.Nodes[i].Type == "start" {
			return &fg.Nodes[i]
		}
	}
	return nil
}

func findFirstNodeByType(fg store.FlowGraph, typ string) *store.FlowNode {
	for i := range fg.Nodes {
		if fg.Nodes[i].Type == typ {
			return &fg.Nodes[i]
		}
	}
	return nil
}

func findNodeByID(fg store.FlowGraph, id string) *store.FlowNode {
	for i := range fg.Nodes {
		if fg.Nodes[i].ID == id {
			return &fg.Nodes[i]
		}
	}
	return nil
}

func findTargetNode(fg store.FlowGraph, sourceID, handle string) string {
	for _, e := range fg.Edges {
		if e.Source != sourceID {
			continue
		}
		if e.SourceHandle == handle || (handle == "out" && e.SourceHandle == "") {
			return e.Target
		}
	}
	return ""
}

func findTargetNodeForButton(fg store.FlowGraph, sourceID, btnID string) string {
	for _, e := range fg.Edges {
		if e.Source != sourceID {
			continue
		}
		if e.SourceHandle == "btn:"+btnID || e.SourceHandle == btnID {
			return e.Target
		}
	}
	return ""
}

func resolveFlowButtonCallback(fg store.FlowGraph, currentNodeID, cb string) (string, string) {
	if strings.HasPrefix(cb, "flow_btn:") {
		parts := strings.SplitN(cb, ":", 3)
		if len(parts) == 3 {
			return parts[1], parts[2]
		}
	}
	cleanBtn := strings.TrimPrefix(cb, "btn:")
	if currentNodeID != "" {
		if n := findNodeByID(fg, currentNodeID); n != nil {
			for _, b := range n.Data.Buttons {
				if b.ID == cleanBtn {
					return n.ID, b.ID
				}
			}
		}
	}
	for _, n := range fg.Nodes {
		for _, b := range n.Data.Buttons {
			if b.ID == cleanBtn {
				return n.ID, b.ID
			}
		}
	}
	return "", ""
}

func buildTelegramInlineMarkup(buttons []OutgoingButton, cfg *config.Config) *tg.InlineKeyboardMarkup {
	if len(buttons) == 0 {
		return nil
	}
	var rows [][]tg.InlineKeyboardButton
	for _, b := range buttons {
		var tb tg.InlineKeyboardButton
		tb.Text = b.Text
		switch strings.ToLower(strings.TrimSpace(b.Style)) {
		case "primary", "success", "danger":
			tb.Style = strings.ToLower(strings.TrimSpace(b.Style))
		}
		if ceID := strings.TrimSpace(b.IconCustomEmojiID); ceID != "" {
			tb.IconCustomEmojiID = ceID
		}
		switch b.Kind {
		case "url":
			tb.URL = b.URL
		case "webapp":
			u := strings.TrimSpace(b.URL)
			if strings.HasPrefix(strings.ToLower(u), "https://") {
				tb.WebApp = &tg.WebAppInfo{URL: u}
			} else {
				tb.URL = "https://" + cfg.BaseDomain
			}
		default:
			cb := b.CallbackData
			if cb == "" {
				cb = "btn:" + b.ID
			}
			tb.CallbackData = cb
		}
		rows = append(rows, []tg.InlineKeyboardButton{tb})
	}
	return &tg.InlineKeyboardMarkup{InlineKeyboard: rows}
}
