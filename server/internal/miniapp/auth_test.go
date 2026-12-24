package miniapp

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/url"
	"strconv"
	"testing"
	"time"
)

func signTestInitData(botToken string, authDate int64, userJSON string) string {
	vals := url.Values{}
	vals.Set("auth_date", strconv.FormatInt(authDate, 10))
	vals.Set("query_id", "AAHdF6IQAAAAAN0XohDhrOrc")
	vals.Set("user", userJSON)

	dcs := fmt.Sprintf("auth_date=%d\nquery_id=%s\nuser=%s", authDate, vals.Get("query_id"), userJSON)
	sm := hmac.New(sha256.New, []byte("WebAppData"))
	sm.Write([]byte(botToken))
	cm := hmac.New(sha256.New, sm.Sum(nil))
	cm.Write([]byte(dcs))
	vals.Set("hash", hex.EncodeToString(cm.Sum(nil)))
	return vals.Encode()
}

func TestVerifyTelegramInitData(t *testing.T) {
	token := "9104442925:TEST_SECRET_TOKEN"
	now := time.Now().UTC().Unix()
	valid := signTestInitData(token, now, `{"id":6252527489,"first_name":"Owner","username":"owner","is_premium":true}`)

	got, err := VerifyTelegramInitData(valid, token, 24*time.Hour)
	if err != nil {
		t.Fatalf("expected valid initData, got err: %v", err)
	}
	if got.User == nil || got.User.ID != 6252527489 || !got.User.IsPremium {
		t.Fatalf("unexpected parsed user: %+v", got.User)
	}

	// Wrong bot token must fail
	if _, err := VerifyTelegramInitData(valid, "999999:OTHER_TOKEN", 24*time.Hour); err != ErrInvalidHash {
		t.Fatalf("expected ErrInvalidHash for wrong token, got %v", err)
	}

	// Expired initData must fail (replay protection)
	expired := signTestInitData(token, now-90000, `{"id":123,"first_name":"Old"}`)
	if _, err := VerifyTelegramInitData(expired, token, 24*time.Hour); err != ErrExpiredInitData {
		t.Fatalf("expected ErrExpiredInitData, got %v", err)
	}
}
