package tg

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestNormalizeAndStripCustomEmojis(t *testing.T) {
	in := `{{emoji:5368324170671202286:🔥}} <b>Привет</b> <tg-emoji emoji-id="5438496463044752972">⭐</tg-emoji>!`
	norm := NormalizeRichHTML(in)
	wantNorm := `<tg-emoji emoji-id="5368324170671202286">🔥</tg-emoji> <b>Привет</b> <tg-emoji emoji-id="5438496463044752972">⭐</tg-emoji>!`
	if norm != wantNorm {
		t.Fatalf("NormalizeRichHTML mismatch:\ngot:  %s\nwant: %s", norm, wantNorm)
	}

	stripped := StripCustomEmojis(norm)
	wantStripped := `🔥 <b>Привет</b> ⭐!`
	if stripped != wantStripped {
		t.Fatalf("StripCustomEmojis mismatch:\ngot:  %s\nwant: %s", stripped, wantStripped)
	}
}

func TestUTF16CustomEmojiExtraction(t *testing.T) {
	// "Привет 🔥 мир ⭐"
	// "Привет " = 7 BMP chars = 7 UTF-16 units
	// "🔥" = surrogate pair = 2 UTF-16 units (offset 7, length 2)
	// " мир " = 5 BMP chars = 5 UTF-16 units (7+2+5 = 14)
	// "⭐" = 1 BMP char (U+2B50) = 1 UTF-16 unit (offset 14, length 1)
	msg := &Message{
		Text: "Привет 🔥 мир ⭐",
		Entities: []MessageEntity{
			{Type: "custom_emoji", Offset: 7, Length: 2, CustomEmojiID: "111"},
			{Type: "custom_emoji", Offset: 14, Length: 1, CustomEmojiID: "222"},
		},
	}

	got := ExtractCustomEmojisFromMessage(msg)
	if len(got) != 2 {
		t.Fatalf("expected 2 extracted emojis, got %d", len(got))
	}
	if got[0].CustomEmojiID != "111" || got[0].Emoji != "🔥" {
		t.Fatalf("unexpected first emoji: %+v", got[0])
	}
	if got[1].CustomEmojiID != "222" || got[1].Emoji != "⭐" {
		t.Fatalf("unexpected second emoji: %+v", got[1])
	}

	plain, built := BuildUTF16CustomEmojiEntities("Привет {{emoji:111:🔥}} мир <tg-emoji emoji-id=\"222\">⭐</tg-emoji>")
	if plain != "Привет 🔥 мир ⭐" {
		t.Fatalf("unexpected plain text: %q", plain)
	}
	if len(built) != 2 || built[0].Offset != 7 || built[0].Length != 2 || built[1].Offset != 14 || built[1].Length != 1 {
		t.Fatalf("unexpected built entities: %+v", built)
	}
}

func TestExtractPackShortName(t *testing.T) {
	cases := map[string]string{
		"https://t.me/addemoji/RestrictedEmoji?start=1": "RestrictedEmoji",
		"t.me/addemoji/DrendorFire_2026":                "DrendorFire_2026",
		"tg://addemoji?set=MyCustomPack":                "MyCustomPack",
		"PlainPack_Name":                                "PlainPack_Name",
	}
	for input, want := range cases {
		if got := ExtractPackShortName(input); got != want {
			t.Errorf("ExtractPackShortName(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestSendMessageCustomEmojiGracefulFallback(t *testing.T) {
	var calls int32
	var secondAttemptText string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := atomic.AddInt32(&calls, 1)
		var payload map[string]any
		_ = json.NewDecoder(r.Body).Decode(&payload)

		w.Header().Set("Content-Type", "application/json")
		if n == 1 {
			// Simulate Telegram rejecting <tg-emoji> with 400 DOCUMENT_INVALID
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"ok":false,"error_code":400,"description":"Bad Request: DOCUMENT_INVALID"}`))
			return
		}
		secondAttemptText, _ = payload["text"].(string)
		_, _ = w.Write([]byte(`{"ok":true,"result":{"message_id":42,"chat":{"id":100,"type":"private"},"text":"ok"}}`))
	}))
	defer srv.Close()

	client := NewClient("123456:TEST_TOKEN")
	client.BaseURL = srv.URL

	msg, err := client.SendMessage(context.Background(), SendMessageParams{
		ChatID: 100,
		Text:   `{{emoji:5368324170671202286:🔥}} <b>Важное уведомление!</b>`,
	})
	if err != nil {
		t.Fatalf("expected graceful fallback success, got error: %v", err)
	}
	if msg.MessageID != 42 {
		t.Fatalf("expected message_id 42, got %d", msg.MessageID)
	}
	if atomic.LoadInt32(&calls) != 2 {
		t.Fatalf("expected 2 API calls (initial + fallback), got %d", calls)
	}
	if secondAttemptText != `🔥 <b>Важное уведомление!</b>` {
		t.Fatalf("expected stripped fallback HTML, got: %q", secondAttemptText)
	}
}
