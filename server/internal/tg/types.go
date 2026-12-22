package tg

import "encoding/json"

type APIResponse[T any] struct {
	OK          bool   `json:"ok"`
	Result      T      `json:"result"`
	ErrorCode   int    `json:"error_code,omitempty"`
	Description string `json:"description,omitempty"`
}

type APIError struct {
	Code        int
	Description string
}

func (e *APIError) Error() string {
	return e.Description
}

type User struct {
	ID        int64  `json:"id"`
	IsBot     bool   `json:"is_bot"`
	FirstName string `json:"first_name"`
	LastName  string `json:"last_name,omitempty"`
	Username  string `json:"username,omitempty"`
	IsPremium bool   `json:"is_premium,omitempty"`
}

type Chat struct {
	ID       int64  `json:"id"`
	Type     string `json:"type"`
	Title    string `json:"title,omitempty"`
	Username string `json:"username,omitempty"`
}

type MessageEntity struct {
	Type          string `json:"type"`
	Offset        int    `json:"offset"`
	Length        int    `json:"length"`
	URL           string `json:"url,omitempty"`
	CustomEmojiID string `json:"custom_emoji_id,omitempty"`
}

type SuccessfulPayment struct {
	Currency                string `json:"currency"`
	TotalAmount             int    `json:"total_amount"`
	InvoicePayload          string `json:"invoice_payload"`
	TelegramPaymentChargeID string `json:"telegram_payment_charge_id"`
}

type Contact struct {
	PhoneNumber string `json:"phone_number"`
	FirstName   string `json:"first_name"`
	LastName    string `json:"last_name,omitempty"`
	UserID      int64  `json:"user_id,omitempty"`
}

type Message struct {
	MessageID         int                   `json:"message_id"`
	From              *User                 `json:"from,omitempty"`
	Chat              Chat                  `json:"chat"`
	Date              int64                 `json:"date"`
	Text              string                `json:"text,omitempty"`
	Caption           string                `json:"caption,omitempty"`
	Contact           *Contact              `json:"contact,omitempty"`
	Photo             []PhotoSize           `json:"photo,omitempty"`
	Entities          []MessageEntity       `json:"entities,omitempty"`
	CaptionEntities   []MessageEntity       `json:"caption_entities,omitempty"`
	SuccessfulPayment *SuccessfulPayment    `json:"successful_payment,omitempty"`
	ReplyMarkup       *InlineKeyboardMarkup `json:"reply_markup,omitempty"`
}

type CallbackQuery struct {
	ID      string   `json:"id"`
	From    User     `json:"from"`
	Message *Message `json:"message,omitempty"`
	Data    string   `json:"data,omitempty"`
}

type PreCheckoutQuery struct {
	ID             string `json:"id"`
	From           User   `json:"from"`
	Currency       string `json:"currency"`
	TotalAmount    int    `json:"total_amount"`
	InvoicePayload string `json:"invoice_payload"`
}

type Update struct {
	UpdateID         int64             `json:"update_id"`
	Message          *Message          `json:"message,omitempty"`
	EditedMessage    *Message          `json:"edited_message,omitempty"`
	CallbackQuery    *CallbackQuery    `json:"callback_query,omitempty"`
	PreCheckoutQuery *PreCheckoutQuery `json:"pre_checkout_query,omitempty"`
}

type WebAppInfo struct {
	URL string `json:"url"`
}

type InlineKeyboardButton struct {
	Text              string      `json:"text"`
	URL               string      `json:"url,omitempty"`
	CallbackData      string      `json:"callback_data,omitempty"`
	WebApp            *WebAppInfo `json:"web_app,omitempty"`
	Pay               bool        `json:"pay,omitempty"`
	Style             string      `json:"style,omitempty"`                 // Bot API 9.4: "primary" | "success" | "danger"
	IconCustomEmojiID string      `json:"icon_custom_emoji_id,omitempty"` // Bot API 9.4: Telegram custom/premium emoji ID before button text
}

type BotCommand struct {
	Command     string `json:"command"`
	Description string `json:"description"`
}

type InlineKeyboardMarkup struct {
	InlineKeyboard [][]InlineKeyboardButton `json:"inline_keyboard"`
}

type LabeledPrice struct {
	Label  string `json:"label"`
	Amount int    `json:"amount"`
}

type ChatMember struct {
	Status   string `json:"status"` // "creator", "administrator", "member", "restricted", "left", "kicked"
	User     User   `json:"user"`
	IsMember bool   `json:"is_member,omitempty"`
}

func (cm *ChatMember) IsActiveMember() bool {
	if cm == nil {
		return false
	}
	switch cm.Status {
	case "creator", "administrator", "member":
		return true
	case "restricted":
		return cm.IsMember
	default:
		return false
	}
}

type PhotoSize struct {
	FileID       string `json:"file_id"`
	FileUniqueID string `json:"file_unique_id"`
	Width        int    `json:"width"`
	Height       int    `json:"height"`
}

type Sticker struct {
	FileID        string     `json:"file_id"`
	FileUniqueID  string     `json:"file_unique_id"`
	Type          string     `json:"type"`
	Width         int        `json:"width"`
	Height        int        `json:"height"`
	IsAnimated    bool       `json:"is_animated"`
	IsVideo       bool       `json:"is_video"`
	Emoji         string     `json:"emoji,omitempty"`
	CustomEmojiID string     `json:"custom_emoji_id,omitempty"`
	Thumbnail     *PhotoSize `json:"thumbnail,omitempty"`
	Thumb         *PhotoSize `json:"thumb,omitempty"`
}

func (st Sticker) BestPreviewFileID() string {
	if st.Thumbnail != nil && st.Thumbnail.FileID != "" {
		return st.Thumbnail.FileID
	}
	if st.Thumb != nil && st.Thumb.FileID != "" {
		return st.Thumb.FileID
	}
	return st.FileID
}

type StickerSet struct {
	Name        string    `json:"name"`
	Title       string    `json:"title"`
	StickerType string    `json:"sticker_type"`
	Stickers    []Sticker `json:"stickers"`
}

type File struct {
	FileID   string `json:"file_id"`
	FileSize int64  `json:"file_size,omitempty"`
	FilePath string `json:"file_path,omitempty"`
}

type SendMessageParams struct {
	ChatID                any                   `json:"chat_id"`
	Text                  string                `json:"text"`
	ParseMode             string                `json:"parse_mode,omitempty"`
	Entities              []MessageEntity       `json:"entities,omitempty"`
	DisableWebPagePreview bool                  `json:"disable_web_page_preview,omitempty"`
	ProtectContent        bool                  `json:"protect_content,omitempty"`
	MessageEffectID       string                `json:"message_effect_id,omitempty"`
	ReplyMarkup           any                   `json:"reply_markup,omitempty"`
}

type EditMessageTextParams struct {
	ChatID                any                   `json:"chat_id"`
	MessageID             int                   `json:"message_id"`
	Text                  string                `json:"text"`
	ParseMode             string                `json:"parse_mode,omitempty"`
	DisableWebPagePreview bool                  `json:"disable_web_page_preview,omitempty"`
	ReplyMarkup           *InlineKeyboardMarkup `json:"reply_markup,omitempty"`
}

type SendPhotoParams struct {
	ChatID          any                   `json:"chat_id"`
	Photo           string                `json:"photo"`
	Caption         string                `json:"caption,omitempty"`
	ParseMode       string                `json:"parse_mode,omitempty"`
	ProtectContent  bool                  `json:"protect_content,omitempty"`
	MessageEffectID string                `json:"message_effect_id,omitempty"`
	ReplyMarkup     *InlineKeyboardMarkup `json:"reply_markup,omitempty"`
}

type SendMediaParams struct {
	ChatID          any                   `json:"chat_id"`
	MediaKind       string                `json:"-"` // "photo" | "video" | "document"
	MediaURL        string                `json:"-"`
	Caption         string                `json:"caption,omitempty"`
	ParseMode       string                `json:"parse_mode,omitempty"`
	ProtectContent  bool                  `json:"protect_content,omitempty"`
	MessageEffectID string                `json:"message_effect_id,omitempty"`
	ReplyMarkup     *InlineKeyboardMarkup `json:"reply_markup,omitempty"`
}

type KeyboardButton struct {
	Text              string `json:"text"`
	RequestContact    bool   `json:"request_contact,omitempty"`
	Style             string `json:"style,omitempty"`
	IconCustomEmojiID string `json:"icon_custom_emoji_id,omitempty"`
}

type ReplyKeyboardMarkup struct {
	Keyboard        [][]KeyboardButton `json:"keyboard"`
	ResizeKeyboard  bool               `json:"resize_keyboard,omitempty"`
	OneTimeKeyboard bool               `json:"one_time_keyboard,omitempty"`
}

type SendInvoiceParams struct {
	ChatID        any                   `json:"chat_id"`
	Title         string                `json:"title"`
	Description   string                `json:"description"`
	Payload       string                `json:"payload"`
	ProviderToken string                `json:"provider_token"` // Must be "" for XTR Stars
	Currency      string                `json:"currency"`       // "XTR"
	Prices        []LabeledPrice        `json:"prices"`
	ReplyMarkup   *InlineKeyboardMarkup `json:"reply_markup,omitempty"`
}

type CreateInvoiceLinkParams struct {
	Title         string         `json:"title"`
	Description   string         `json:"description"`
	Payload       string         `json:"payload"`
	ProviderToken string         `json:"provider_token"` // "" for XTR
	Currency      string         `json:"currency"`       // "XTR"
	Prices        []LabeledPrice `json:"prices"`
}

// RawUpdateHelper allows inspecting raw JSON if needed.
func DecodeUpdate(body []byte) (*Update, error) {
	var u Update
	if err := json.Unmarshal(body, &u); err != nil {
		return nil, err
	}
	return &u, nil
}
