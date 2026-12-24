package tg

import (
	"fmt"
	"net/url"
	"strings"
	"time"

	"drendor/server/internal/store"
)

type MessageEffectPreset struct {
	ID    string `json:"id"`
	Emoji string `json:"emoji"`
	Label string `json:"label"`
}

func PopularMessageEffects() []MessageEffectPreset {
	return []MessageEffectPreset{
		{ID: "5104841245755180586", Emoji: "🔥", Label: "Огонь"},
		{ID: "5046509860389126442", Emoji: "🎉", Label: "Конфетти"},
		{ID: "5159385139981059251", Emoji: "❤️", Label: "Сердца"},
		{ID: "5107584321108051014", Emoji: "👍", Label: "Лайк"},
		{ID: "5104858069142078462", Emoji: "👎", Label: "Дизлайк"},
		{ID: "5046589136895476101", Emoji: "💩", Label: "Какашка"},
	}
}

// ExtractPackShortName extracts a Telegram sticker/emoji set short name from a link or plain name.
func ExtractPackShortName(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	lower := strings.ToLower(s)
	if strings.HasPrefix(lower, "tg://addemoji") || strings.HasPrefix(lower, "tg://addstickers") {
		if u, err := url.Parse(s); err == nil {
			if set := u.Query().Get("set"); set != "" {
				return sanitizePackName(set)
			}
		}
	}
	for _, prefix := range []string{
		"https://t.me/addemoji/",
		"http://t.me/addemoji/",
		"t.me/addemoji/",
		"https://telegram.me/addemoji/",
		"https://t.me/addstickers/",
		"http://t.me/addstickers/",
		"t.me/addstickers/",
	} {
		if len(s) >= len(prefix) && strings.EqualFold(s[:len(prefix)], prefix) {
			rest := s[len(prefix):]
			if idx := strings.IndexAny(rest, "?#/"); idx >= 0 {
				rest = rest[:idx]
			}
			return sanitizePackName(rest)
		}
	}
	s = strings.TrimPrefix(s, "@")
	if idx := strings.IndexAny(s, "?#/"); idx >= 0 {
		s = s[:idx]
	}
	return sanitizePackName(s)
}

func sanitizePackName(s string) string {
	var b strings.Builder
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// StarterEmojiPack returns a built-in pack of popular Telegram Custom Emojis so the Studio picker works immediately with zero latency.
func StarterEmojiPack() *store.EmojiPack {
	items := []struct {
		id    string
		emoji string
		key   string
	}{
		{"5368324170671202286", "🔥", "builtin_fire"},
		{"5359785904535774578", "✨", "builtin_sparkles"},
		{"5445284980978621387", "🚀", "builtin_rocket"},
		{"5271604874419647061", "👑", "builtin_crown"},
		{"5206607081334906820", "✅", "builtin_check"},
		{"5334882760735598374", "💎", "builtin_diamond"},
		{"5438496463044752972", "⭐", "builtin_star"},
		{"5456140674028019486", "⚡", "builtin_zap"},
		{"5312441427764989435", "❤️", "builtin_heart"},
		{"5469913852462332973", "🎉", "builtin_party"},
		{"5373098009640836781", "💰", "builtin_money"},
		{"5424972470023104089", "🎁", "builtin_gift"},
		{"5379748062124056162", "🛡️", "builtin_shield"},
		{"5386367538735104399", "🤖", "builtin_robot"},
		{"5397782960512444700", "🕵️", "builtin_anon"},
		{"5409048419211682843", "📱", "builtin_phone"},
	}

	emojis := make([]store.EmojiItem, 0, len(items))
	for _, it := range items {
		emojis = append(emojis, store.EmojiItem{
			CustomEmojiID: it.id,
			Emoji:         it.emoji,
			FileID:        it.key,
			ThumbURL:      "/api/v1/emoji/file/" + it.key,
			IsAnimated:    true,
			IsVideo:       false,
			PackName:      "drendor_starter",
		})
	}
	return &store.EmojiPack{
		Name:      "drendor_starter",
		Title:     "🔥 Drendor Starter Premium Emojis",
		Emojis:    emojis,
		UpdatedAt: time.Now().UTC(),
	}
}

// BuiltinEmojiSVG renders a clean SVG badge for built-in starter emoji file IDs so <img> tags never 404.
func BuiltinEmojiSVG(fileID string) ([]byte, bool) {
	pack := StarterEmojiPack()
	for _, it := range pack.Emojis {
		if it.FileID == fileID {
			svg := fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72">
<defs>
  <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%%" stop-color="#ff4d4f" stop-opacity="0.18"/>
    <stop offset="100%%" stop-color="#ff7a45" stop-opacity="0.08"/>
  </linearGradient>
</defs>
<rect width="72" height="72" rx="18" fill="url(#g)"/>
<text x="36" y="48" font-size="38" text-anchor="middle" font-family="Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif">%s</text>
</svg>`, it.Emoji)
			return []byte(svg), true
		}
	}
	return nil, false
}

// ConvertStickerSetToPack converts a Telegram StickerSet (up to 80 items) into a store.EmojiPack.
func ConvertStickerSetToPack(ss *StickerSet) *store.EmojiPack {
	limit := len(ss.Stickers)
	if limit > 250 {
		limit = 250
	}
	emojis := make([]store.EmojiItem, 0, limit)
	for i := 0; i < limit; i++ {
		st := ss.Stickers[i]
		ceID := st.CustomEmojiID
		if ceID == "" {
			ceID = st.FileUniqueID
		}
		hasStaticThumb := (st.Thumbnail != nil && st.Thumbnail.FileID != "") || (st.Thumb != nil && st.Thumb.FileID != "")
		previewFileID := st.BestPreviewFileID()
		em := st.Emoji
		if em == "" {
			em = "✨"
		}
		// Static thumbnails from Telegram are always .webp/.jpg images, even on animated/video stickers.
		// If an animated (.tgs) sticker has no static thumbnail, omit ThumbURL so UI renders the clean glyph fallback.
		thumbURL := ""
		previewIsVideo := false
		if hasStaticThumb {
			thumbURL = "/api/v1/emoji/file/" + previewFileID
		} else if st.IsVideo {
			thumbURL = "/api/v1/emoji/file/" + previewFileID
			previewIsVideo = true
		} else if !st.IsAnimated && previewFileID != "" {
			thumbURL = "/api/v1/emoji/file/" + previewFileID
		}
		emojis = append(emojis, store.EmojiItem{
			CustomEmojiID: ceID,
			Emoji:         em,
			FileID:        previewFileID,
			ThumbURL:      thumbURL,
			IsAnimated:    st.IsAnimated,
			IsVideo:       previewIsVideo,
			PackName:      ss.Name,
		})
	}
	return &store.EmojiPack{
		Name:      ss.Name,
		Title:     ss.Title,
		Emojis:    emojis,
		UpdatedAt: time.Now().UTC(),
	}
}
