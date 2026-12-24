package tg

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"path"
	"strings"
	"time"
)

const DefaultAPIBase = "https://api.telegram.org"

type Client struct {
	Token      string
	BaseURL    string
	HTTPClient *http.Client
}

var sharedHTTPTransport = &http.Transport{
	MaxIdleConns:          256,
	MaxIdleConnsPerHost:   128,
	MaxConnsPerHost:       256,
	IdleConnTimeout:       90 * time.Second,
	TLSHandshakeTimeout:   10 * time.Second,
	ExpectContinueTimeout: 1 * time.Second,
	ForceAttemptHTTP2:     true,
}

func NewClient(token string) *Client {
	return &Client{
		Token:   strings.TrimSpace(token),
		BaseURL: DefaultAPIBase,
		HTTPClient: &http.Client{
			Timeout:   30 * time.Second,
			Transport: sharedHTTPTransport,
		},
	}
}

func (c *Client) apiURL(method string) string {
	base := strings.TrimRight(c.BaseURL, "/")
	if base == "" {
		base = DefaultAPIBase
	}
	return fmt.Sprintf("%s/bot%s/%s", base, c.Token, method)
}

func (c *Client) fileURL(filePath string) string {
	base := strings.TrimRight(c.BaseURL, "/")
	if base == "" {
		base = DefaultAPIBase
	}
	return fmt.Sprintf("%s/file/bot%s/%s", base, c.Token, strings.TrimLeft(filePath, "/"))
}

func callJSON[T any](ctx context.Context, c *Client, method string, payload any) (T, error) {
	var zero T
	var bodyReader io.Reader
	if payload != nil {
		raw, err := json.Marshal(payload)
		if err != nil {
			return zero, fmt.Errorf("marshal %s: %w", method, err)
		}
		bodyReader = bytes.NewReader(raw)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.apiURL(method), bodyReader)
	if err != nil {
		return zero, err
	}
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	hc := c.HTTPClient
	if hc == nil {
		hc = http.DefaultClient
	}
	resp, err := hc.Do(req)
	if err != nil {
		return zero, err
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return zero, err
	}

	var env APIResponse[T]
	if err := json.Unmarshal(respBytes, &env); err != nil {
		return zero, fmt.Errorf("telegram %s http %d decode: %w", method, resp.StatusCode, err)
	}
	if !env.OK {
		code := env.ErrorCode
		if code == 0 {
			code = resp.StatusCode
		}
		return zero, &APIError{Code: code, Description: env.Description}
	}
	return env.Result, nil
}

func (c *Client) GetMe(ctx context.Context) (*User, error) {
	u, err := callJSON[User](ctx, c, "getMe", nil)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func (c *Client) SetWebhook(ctx context.Context, webhookURL, secretToken string) error {
	payload := map[string]any{
		"url":             webhookURL,
		"allowed_updates": []string{"message", "callback_query", "pre_checkout_query"},
	}
	if secretToken != "" {
		payload["secret_token"] = secretToken
	}
	_, err := callJSON[bool](ctx, c, "setWebhook", payload)
	return err
}

func (c *Client) DeleteWebhook(ctx context.Context, dropPending bool) error {
	payload := map[string]any{
		"drop_pending_updates": dropPending,
	}
	_, err := callJSON[bool](ctx, c, "deleteWebhook", payload)
	return err
}

func (c *Client) GetUpdates(ctx context.Context, offset int64, timeoutSec int) ([]Update, error) {
	if timeoutSec <= 0 {
		timeoutSec = 20
	}
	payload := map[string]any{
		"offset":          offset,
		"timeout":         timeoutSec,
		"allowed_updates": []string{"message", "callback_query", "pre_checkout_query"},
	}
	return callJSON[[]Update](ctx, c, "getUpdates", payload)
}

// SanitizeMarkup ensures inline keyboard URLs, WebApp links, and Bot API 9.4 styles/icons are valid for Telegram Bot API.
func SanitizeMarkup(m *InlineKeyboardMarkup, fallbackDomain string) *InlineKeyboardMarkup {
	if m == nil || len(m.InlineKeyboard) == 0 {
		return nil
	}
	if fallbackDomain == "" {
		fallbackDomain = "drendor.com"
	}
	var rows [][]InlineKeyboardButton
	for _, r := range m.InlineKeyboard {
		var cleanRow []InlineKeyboardButton
		for _, btn := range r {
			cp := btn
			switch strings.ToLower(strings.TrimSpace(cp.Style)) {
			case "primary", "success", "danger":
				cp.Style = strings.ToLower(strings.TrimSpace(cp.Style))
			default:
				cp.Style = ""
			}
			cp.IconCustomEmojiID = strings.TrimSpace(cp.IconCustomEmojiID)
			if cp.WebApp != nil {
				u := strings.TrimSpace(cp.WebApp.URL)
				if !strings.HasPrefix(strings.ToLower(u), "https://") {
					// Convert local http Mini App URL into valid https URL button so Telegram never rejects the message
					cp.WebApp = nil
					cp.URL = "https://" + fallbackDomain
				}
			}
			if cp.URL != "" {
				u := strings.TrimSpace(cp.URL)
				lower := strings.ToLower(u)
				if strings.Contains(lower, "localhost") || strings.Contains(lower, "127.0.0.1") || (!strings.HasPrefix(lower, "https://") && !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "tg://")) {
					cp.URL = "https://" + fallbackDomain
				}
			}
			cleanRow = append(cleanRow, cp)
		}
		if len(cleanRow) > 0 {
			rows = append(rows, cleanRow)
		}
	}
	if len(rows) == 0 {
		return nil
	}
	return &InlineKeyboardMarkup{InlineKeyboard: rows}
}

// StripMarkupPremiumProps removes icon_custom_emoji_id (and optionally style) for graceful fallback if the bot owner lacks Premium or an API error occurs.
func StripMarkupPremiumProps(m *InlineKeyboardMarkup, stripStyle bool) *InlineKeyboardMarkup {
	if m == nil || len(m.InlineKeyboard) == 0 {
		return m
	}
	rows := make([][]InlineKeyboardButton, 0, len(m.InlineKeyboard))
	for _, r := range m.InlineKeyboard {
		nr := make([]InlineKeyboardButton, 0, len(r))
		for _, btn := range r {
			cp := btn
			cp.IconCustomEmojiID = ""
			if stripStyle {
				cp.Style = ""
			}
			nr = append(nr, cp)
		}
		rows = append(rows, nr)
	}
	return &InlineKeyboardMarkup{InlineKeyboard: rows}
}

func (c *Client) SendMessage(ctx context.Context, p SendMessageParams) (*Message, error) {
	p.Text = NormalizeRichHTML(p.Text)
	if p.ParseMode == "" && len(p.Entities) == 0 {
		p.ParseMode = "HTML"
	}
	if ikm, ok := p.ReplyMarkup.(*InlineKeyboardMarkup); ok {
		if ikm == nil {
			p.ReplyMarkup = nil
		} else {
			san := SanitizeMarkup(ikm, "drendor.com")
			if san == nil {
				p.ReplyMarkup = nil
			} else {
				p.ReplyMarkup = san
			}
		}
	}

	msg, err := callJSON[Message](ctx, c, "sendMessage", p)
	if err == nil {
		return &msg, nil
	}

	if ShouldFallbackCustomEmojiError(err) {
		retry := p
		retry.Text = StripCustomEmojis(p.Text)
		retry.Entities = nil
		upperErr := strings.ToUpper(err.Error())
		if strings.Contains(upperErr, "EFFECT") {
			retry.MessageEffectID = ""
		}
		if ikm, ok := retry.ReplyMarkup.(*InlineKeyboardMarkup); ok && ikm != nil {
			retry.ReplyMarkup = StripMarkupPremiumProps(ikm, strings.Contains(upperErr, "STYLE"))
		}
		msg2, err2 := callJSON[Message](ctx, c, "sendMessage", retry)
		if err2 == nil {
			return &msg2, nil
		}
		err = err2
	}

	if ShouldFallbackPlainTextError(err) {
		plain := SendMessageParams{
			ChatID:                p.ChatID,
			Text:                  StripAllHTML(p.Text),
			DisableWebPagePreview: p.DisableWebPagePreview,
			ReplyMarkup:           p.ReplyMarkup,
		}
		msg3, err3 := callJSON[Message](ctx, c, "sendMessage", plain)
		if err3 == nil {
			return &msg3, nil
		}
	}

	return nil, err
}

func (c *Client) EditMessageText(ctx context.Context, p EditMessageTextParams) (*Message, error) {
	p.Text = NormalizeRichHTML(p.Text)
	if p.ParseMode == "" {
		p.ParseMode = "HTML"
	}
	p.ReplyMarkup = SanitizeMarkup(p.ReplyMarkup, "drendor.com")

	msg, err := callJSON[Message](ctx, c, "editMessageText", p)
	if err == nil {
		return &msg, nil
	}

	if ShouldFallbackCustomEmojiError(err) {
		retry := p
		retry.Text = StripCustomEmojis(p.Text)
		if retry.ReplyMarkup != nil {
			retry.ReplyMarkup = StripMarkupPremiumProps(retry.ReplyMarkup, strings.Contains(strings.ToUpper(err.Error()), "STYLE"))
		}
		msg2, err2 := callJSON[Message](ctx, c, "editMessageText", retry)
		if err2 == nil {
			return &msg2, nil
		}
		err = err2
	}

	if ShouldFallbackPlainTextError(err) {
		plain := p
		plain.ParseMode = ""
		plain.Text = StripAllHTML(p.Text)
		msg3, err3 := callJSON[Message](ctx, c, "editMessageText", plain)
		if err3 == nil {
			return &msg3, nil
		}
	}

	return nil, err
}

func (c *Client) SendPhoto(ctx context.Context, p SendPhotoParams) (*Message, error) {
	p.Caption = NormalizeRichHTML(p.Caption)
	if p.ParseMode == "" && p.Caption != "" {
		p.ParseMode = "HTML"
	}
	p.ReplyMarkup = SanitizeMarkup(p.ReplyMarkup, "drendor.com")

	msg, err := callJSON[Message](ctx, c, "sendPhoto", p)
	if err == nil {
		return &msg, nil
	}

	if ShouldFallbackCustomEmojiError(err) {
		retry := p
		retry.Caption = StripCustomEmojis(p.Caption)
		retry.MessageEffectID = ""
		if retry.ReplyMarkup != nil {
			retry.ReplyMarkup = StripMarkupPremiumProps(retry.ReplyMarkup, strings.Contains(strings.ToUpper(err.Error()), "STYLE"))
		}
		msg2, err2 := callJSON[Message](ctx, c, "sendPhoto", retry)
		if err2 == nil {
			return &msg2, nil
		}
	}

	// Graceful fallback to text message if photo URL is unreachable
	if p.Caption != "" {
		return c.SendMessage(ctx, SendMessageParams{
			ChatID:          p.ChatID,
			Text:            p.Caption,
			MessageEffectID: p.MessageEffectID,
			ReplyMarkup:     p.ReplyMarkup,
		})
	}
	return nil, err
}

func (c *Client) SendChatAction(ctx context.Context, chatID any, action string) error {
	if action == "" {
		action = "typing"
	}
	payload := map[string]any{
		"chat_id": chatID,
		"action":  action,
	}
	_, err := callJSON[bool](ctx, c, "sendChatAction", payload)
	return err
}

func (c *Client) SendMedia(ctx context.Context, p SendMediaParams) (*Message, error) {
	kind := strings.ToLower(strings.TrimSpace(p.MediaKind))
	if kind == "" || kind == "photo" {
		return c.SendPhoto(ctx, SendPhotoParams{
			ChatID:          p.ChatID,
			Photo:           p.MediaURL,
			Caption:         p.Caption,
			ParseMode:       p.ParseMode,
			ProtectContent:  p.ProtectContent,
			MessageEffectID: p.MessageEffectID,
			ReplyMarkup:     p.ReplyMarkup,
		})
	}

	method := "sendDocument"
	field := "document"
	if kind == "video" {
		method = "sendVideo"
		field = "video"
	}
	caption := NormalizeRichHTML(p.Caption)
	markup := SanitizeMarkup(p.ReplyMarkup, "drendor.com")
	payload := map[string]any{
		"chat_id":         p.ChatID,
		field:             p.MediaURL,
		"caption":         caption,
		"parse_mode":      "HTML",
		"protect_content": p.ProtectContent,
	}
	if p.MessageEffectID != "" {
		payload["message_effect_id"] = p.MessageEffectID
	}
	if markup != nil {
		payload["reply_markup"] = markup
	}

	msg, err := callJSON[Message](ctx, c, method, payload)
	if err == nil {
		return &msg, nil
	}
	if ShouldFallbackCustomEmojiError(err) {
		payload["caption"] = StripCustomEmojis(caption)
		delete(payload, "message_effect_id")
		if markup != nil {
			payload["reply_markup"] = StripMarkupPremiumProps(markup, strings.Contains(strings.ToUpper(err.Error()), "STYLE"))
		}
		if msg2, err2 := callJSON[Message](ctx, c, method, payload); err2 == nil {
			return &msg2, nil
		}
	}
	// Fallback to text message with media link if remote file fails
	fallbackText := caption
	if p.MediaURL != "" {
		fallbackText = fmt.Sprintf("%s\n\n📎 <a href=\"%s\">Открыть медиафайл</a>", caption, p.MediaURL)
	}
	return c.SendMessage(ctx, SendMessageParams{
		ChatID:         p.ChatID,
		Text:           fallbackText,
		ProtectContent: p.ProtectContent,
		ReplyMarkup:    markup,
	})
}

func (c *Client) AnswerCallbackQuery(ctx context.Context, callbackQueryID, text string, showAlert bool) error {
	payload := map[string]any{
		"callback_query_id": callbackQueryID,
	}
	if text != "" {
		payload["text"] = text
	}
	if showAlert {
		payload["show_alert"] = true
	}
	_, err := callJSON[bool](ctx, c, "answerCallbackQuery", payload)
	return err
}

func (c *Client) GetChatMember(ctx context.Context, chatID any, userID int64) (*ChatMember, error) {
	payload := map[string]any{
		"chat_id": chatID,
		"user_id": userID,
	}
	cm, err := callJSON[ChatMember](ctx, c, "getChatMember", payload)
	if err != nil {
		return nil, err
	}
	return &cm, nil
}

func (c *Client) IsSubscribed(ctx context.Context, channel string, userID int64) (bool, error) {
	ch := strings.TrimSpace(channel)
	if ch == "" {
		return true, nil
	}
	if !strings.HasPrefix(ch, "@") && !strings.HasPrefix(ch, "-") {
		ch = "@" + ch
	}
	cm, err := c.GetChatMember(ctx, ch, userID)
	if err != nil {
		return false, err
	}
	return cm.IsActiveMember(), nil
}

func (c *Client) GetStickerSet(ctx context.Context, name string) (*StickerSet, error) {
	payload := map[string]any{"name": name}
	ss, err := callJSON[StickerSet](ctx, c, "getStickerSet", payload)
	if err != nil {
		return nil, err
	}
	return &ss, nil
}

func (c *Client) GetCustomEmojiStickers(ctx context.Context, customEmojiIDs []string) ([]Sticker, error) {
	if len(customEmojiIDs) == 0 {
		return nil, nil
	}
	if len(customEmojiIDs) > 200 {
		customEmojiIDs = customEmojiIDs[:200]
	}
	payload := map[string]any{"custom_emoji_ids": customEmojiIDs}
	return callJSON[[]Sticker](ctx, c, "getCustomEmojiStickers", payload)
}

func (c *Client) GetFile(ctx context.Context, fileID string) (*File, error) {
	payload := map[string]any{"file_id": fileID}
	f, err := callJSON[File](ctx, c, "getFile", payload)
	if err != nil {
		return nil, err
	}
	return &f, nil
}

func (c *Client) DownloadFile(ctx context.Context, filePath string) ([]byte, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.fileURL(filePath), nil)
	if err != nil {
		return nil, "", err
	}
	hc := c.HTTPClient
	if hc == nil {
		hc = http.DefaultClient
	}
	resp, err := hc.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, "", fmt.Errorf("download file http %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 15<<20))
	if err != nil {
		return nil, "", err
	}

	ct := detectStickerContentType(filePath, resp.Header.Get("Content-Type"))
	return data, ct, nil
}

func detectStickerContentType(filePath, headerCT string) string {
	ext := strings.ToLower(path.Ext(filePath))
	switch ext {
	case ".webp":
		return "image/webp"
	case ".webm":
		return "video/webm"
	case ".tgs":
		return "application/x-tgsticker"
	case ".png":
		return "image/png"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".svg":
		return "image/svg+xml"
	}
	if headerCT != "" && headerCT != "application/octet-stream" {
		return headerCT
	}
	if m := mime.TypeByExtension(ext); m != "" {
		return m
	}
	return "image/webp"
}

func (c *Client) SendInvoice(ctx context.Context, p SendInvoiceParams) (*Message, error) {
	if p.Currency == "" {
		p.Currency = "XTR"
	}
	if p.Currency == "XTR" {
		p.ProviderToken = ""
	}
	msg, err := callJSON[Message](ctx, c, "sendInvoice", p)
	if err != nil {
		return nil, err
	}
	return &msg, nil
}

func (c *Client) CreateInvoiceLink(ctx context.Context, p CreateInvoiceLinkParams) (string, error) {
	if p.Currency == "" {
		p.Currency = "XTR"
	}
	if p.Currency == "XTR" {
		p.ProviderToken = ""
	}
	return callJSON[string](ctx, c, "createInvoiceLink", p)
}

func (c *Client) AnswerPreCheckoutQuery(ctx context.Context, preCheckoutQueryID string, ok bool, errorMessage string) error {
	payload := map[string]any{
		"pre_checkout_query_id": preCheckoutQueryID,
		"ok":                    ok,
	}
	if !ok && errorMessage != "" {
		payload["error_message"] = errorMessage
	}
	_, err := callJSON[bool](ctx, c, "answerPreCheckoutQuery", payload)
	return err
}

// SetMyCommands syncs the bot's native Telegram "/" menu commands directly via Bot API without opening @BotFather.
func (c *Client) SetMyCommands(ctx context.Context, cmds []BotCommand) error {
	clean := make([]BotCommand, 0, len(cmds))
	for _, cmd := range cmds {
		name := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(cmd.Command), "/"))
		desc := strings.TrimSpace(cmd.Description)
		if name == "" || desc == "" {
			continue
		}
		if len(name) > 32 {
			name = name[:32]
		}
		if len([]rune(desc)) > 256 {
			desc = string([]rune(desc)[:256])
		}
		clean = append(clean, BotCommand{Command: name, Description: desc})
	}
	payload := map[string]any{
		"commands": clean,
	}
	_, err := callJSON[bool](ctx, c, "setMyCommands", payload)
	return err
}
