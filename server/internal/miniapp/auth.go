package miniapp

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

var (
	ErrMissingInitData = errors.New("missing telegram initData")
	ErrInvalidHash     = errors.New("invalid telegram initData signature")
	ErrExpiredInitData = errors.New("telegram initData expired")
)

type TGWebAppUser struct {
	ID           int64  `json:"id"`
	FirstName    string `json:"first_name"`
	LastName     string `json:"last_name,omitempty"`
	Username     string `json:"username,omitempty"`
	LanguageCode string `json:"language_code,omitempty"`
	IsPremium    bool   `json:"is_premium,omitempty"`
}

type VerifiedInitData struct {
	User     *TGWebAppUser `json:"user,omitempty"`
	AuthDate time.Time     `json:"auth_date"`
	QueryID  string        `json:"query_id,omitempty"`
	StartPar string        `json:"start_param,omitempty"`
}

// VerifyTelegramInitData validates Telegram WebApp initData using official HMAC-SHA256:
// secret_key = HMAC_SHA256("WebAppData", bot_token)
// hash       = hex(HMAC_SHA256(secret_key, sorted_data_check_string))
// Uses constant-time hmac.Equal and enforces replay window maxAge.
func VerifyTelegramInitData(initData, botToken string, maxAge time.Duration) (*VerifiedInitData, error) {
	initData = strings.TrimSpace(initData)
	botToken = strings.TrimSpace(botToken)
	if initData == "" || botToken == "" {
		return nil, ErrMissingInitData
	}

	vals, err := url.ParseQuery(initData)
	if err != nil {
		return nil, ErrInvalidHash
	}

	receivedHash := strings.TrimSpace(vals.Get("hash"))
	if len(receivedHash) != 64 {
		return nil, ErrInvalidHash
	}

	authDateStr := strings.TrimSpace(vals.Get("auth_date"))
	authUnix, err := strconv.ParseInt(authDateStr, 10, 64)
	if err != nil || authUnix <= 0 {
		return nil, ErrInvalidHash
	}
	authTime := time.Unix(authUnix, 0).UTC()
	now := time.Now().UTC()
	if maxAge > 0 && now.Sub(authTime) > maxAge {
		return nil, ErrExpiredInitData
	}
	if authTime.Sub(now) > 2*time.Minute {
		return nil, ErrInvalidHash
	}

	keys := make([]string, 0, len(vals))
	for k := range vals {
		if k == "hash" {
			continue
		}
		keys = append(keys, k)
	}
	sort.Strings(keys)

	lines := make([]string, 0, len(keys))
	for _, k := range keys {
		lines = append(lines, fmt.Sprintf("%s=%s", k, vals.Get(k)))
	}
	dataCheckString := strings.Join(lines, "\n")

	// secret_key = HMAC-SHA256("WebAppData", botToken)
	secretMAC := hmac.New(sha256.New, []byte("WebAppData"))
	secretMAC.Write([]byte(botToken))
	secretKey := secretMAC.Sum(nil)

	// expected = HMAC-SHA256(secretKey, dataCheckString)
	checkMAC := hmac.New(sha256.New, secretKey)
	checkMAC.Write([]byte(dataCheckString))
	expectedHex := hex.EncodeToString(checkMAC.Sum(nil))

	if !hmac.Equal([]byte(strings.ToLower(receivedHash)), []byte(expectedHex)) {
		return nil, ErrInvalidHash
	}

	out := &VerifiedInitData{
		AuthDate: authTime,
		QueryID:  vals.Get("query_id"),
		StartPar: vals.Get("start_param"),
	}
	if rawUser := vals.Get("user"); rawUser != "" {
		var u TGWebAppUser
		if err := json.Unmarshal([]byte(rawUser), &u); err == nil && u.ID != 0 {
			out.User = &u
		}
	}
	return out, nil
}
