package tg

import (
	"fmt"
	"html"
	"regexp"
	"strings"
	"unicode/utf16"
)

var (
	// Matches {{emoji:5368324170671202286:🔥}} or {{emoji:5368324170671202286}}
	reShorthandEmoji = regexp.MustCompile(`\{\{emoji:([0-9]+)(?::([^}]+))?\}\}`)
	// Matches <tg-emoji emoji-id="5368324170671202286">🔥</tg-emoji> (single or double quotes)
	reTGEmojiTag = regexp.MustCompile(`(?is)<tg-emoji\s+emoji-id=["']([0-9]+)["']\s*>(.*?)</tg-emoji>`)
	// Matches any HTML tag
	reAnyHTMLTag = regexp.MustCompile(`<[^>]+>`)
)

// NormalizeRichHTML converts {{emoji:ID:FALLBACK}} shorthand into Telegram HTML <tg-emoji emoji-id="ID">FALLBACK</tg-emoji>.
func NormalizeRichHTML(input string) string {
	if input == "" {
		return ""
	}
	return reShorthandEmoji.ReplaceAllStringFunc(input, func(m string) string {
		sub := reShorthandEmoji.FindStringSubmatch(m)
		if len(sub) < 2 {
			return m
		}
		id := sub[1]
		fallback := "✨"
		if len(sub) >= 3 && strings.TrimSpace(sub[2]) != "" {
			fallback = sub[2]
		}
		return fmt.Sprintf(`<tg-emoji emoji-id="%s">%s</tg-emoji>`, id, fallback)
	})
}

// StripCustomEmojis replaces <tg-emoji emoji-id="ID">FALLBACK</tg-emoji> and {{emoji:ID:FALLBACK}} with FALLBACK.
func StripCustomEmojis(input string) string {
	if input == "" {
		return ""
	}
	norm := NormalizeRichHTML(input)
	return reTGEmojiTag.ReplaceAllStringFunc(norm, func(m string) string {
		sub := reTGEmojiTag.FindStringSubmatch(m)
		if len(sub) >= 3 && sub[2] != "" {
			return sub[2]
		}
		return "✨"
	})
}

// StripAllHTML removes custom emoji tags (preserving fallback emoji) and strips all HTML markup for ultimate fallback delivery.
func StripAllHTML(input string) string {
	noCustom := StripCustomEmojis(input)
	plain := reAnyHTMLTag.ReplaceAllString(noCustom, "")
	return html.UnescapeString(plain)
}

// EscapeHTML safely escapes user-supplied plain strings before embedding inside HTML messages.
func EscapeHTML(s string) string {
	return html.EscapeString(s)
}

// UTF16Length returns the length of a string in UTF-16 code units (as required by Telegram Bot API MessageEntity offsets).
func UTF16Length(s string) int {
	return len(utf16.Encode([]rune(s)))
}

// SliceUTF16 extracts a substring using Telegram UTF-16 code unit offset and length.
func SliceUTF16(s string, offset, length int) string {
	u16 := utf16.Encode([]rune(s))
	if offset < 0 || length <= 0 || offset >= len(u16) {
		return ""
	}
	end := offset + length
	if end > len(u16) {
		end = len(u16)
	}
	return string(utf16.Decode(u16[offset:end]))
}

// BuildUTF16CustomEmojiEntities converts text containing {{emoji:ID:FALLBACK}} or <tg-emoji> into plain text + UTF-16 custom_emoji entities.
func BuildUTF16CustomEmojiEntities(input string) (string, []MessageEntity) {
	norm := NormalizeRichHTML(input)
	var out strings.Builder
	var entities []MessageEntity

	lastIdx := 0
	curUTF16 := 0
	matches := reTGEmojiTag.FindAllStringSubmatchIndex(norm, -1)
	for _, loc := range matches {
		prefix := norm[lastIdx:loc[0]]
		out.WriteString(prefix)
		curUTF16 += UTF16Length(prefix)

		emojiID := norm[loc[2]:loc[3]]
		fallback := norm[loc[4]:loc[5]]
		if fallback == "" {
			fallback = "✨"
		}
		fbLen := UTF16Length(fallback)
		entities = append(entities, MessageEntity{
			Type:          "custom_emoji",
			Offset:        curUTF16,
			Length:        fbLen,
			CustomEmojiID: emojiID,
		})
		out.WriteString(fallback)
		curUTF16 += fbLen
		lastIdx = loc[1]
	}
	out.WriteString(norm[lastIdx:])
	return out.String(), entities
}

type ExtractedCustomEmoji struct {
	CustomEmojiID string
	Emoji         string
}

// ExtractCustomEmojisFromMessage extracts all custom_emoji entities from Message.Entities and Message.CaptionEntities using UTF-16 slicing.
func ExtractCustomEmojisFromMessage(msg *Message) []ExtractedCustomEmoji {
	if msg == nil {
		return nil
	}
	seen := make(map[string]bool)
	var result []ExtractedCustomEmoji

	extract := func(text string, ents []MessageEntity) {
		for _, ent := range ents {
			if ent.Type != "custom_emoji" || ent.CustomEmojiID == "" {
				continue
			}
			if seen[ent.CustomEmojiID] {
				continue
			}
			seen[ent.CustomEmojiID] = true
			ch := SliceUTF16(text, ent.Offset, ent.Length)
			if strings.TrimSpace(ch) == "" {
				ch = "✨"
			}
			result = append(result, ExtractedCustomEmoji{
				CustomEmojiID: ent.CustomEmojiID,
				Emoji:         ch,
			})
		}
	}

	extract(msg.Text, msg.Entities)
	extract(msg.Caption, msg.CaptionEntities)
	return result
}

func ShouldFallbackCustomEmojiError(err error) bool {
	if err == nil {
		return false
	}
	msg := strings.ToUpper(err.Error())
	return strings.Contains(msg, "DOCUMENT_INVALID") ||
		strings.Contains(msg, "CUSTOM_EMOJI") ||
		strings.Contains(msg, "ICON_CUSTOM_EMOJI") ||
		strings.Contains(msg, "BUTTON_ICON") ||
		strings.Contains(msg, "BUTTON_STYLE") ||
		strings.Contains(msg, "STYLE_INVALID") ||
		strings.Contains(msg, "CAN'T PARSE ENTITIES") ||
		strings.Contains(msg, "CANT PARSE ENTITIES") ||
		strings.Contains(msg, "EFFECT_ID_INVALID") ||
		strings.Contains(msg, "MESSAGE_EFFECT")
}

func ShouldFallbackPlainTextError(err error) bool {
	if err == nil {
		return false
	}
	msg := strings.ToUpper(err.Error())
	return strings.Contains(msg, "CAN'T PARSE ENTITIES") ||
		strings.Contains(msg, "CANT PARSE ENTITIES") ||
		strings.Contains(msg, "WRONG HTTP URL") ||
		strings.Contains(msg, "BUTTON_URL_INVALID") ||
		strings.Contains(msg, "ONLY HTTPS LINKS")
}
