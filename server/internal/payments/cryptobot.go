package payments

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	CryptoBotMainnetURL = "https://pay.crypt.bot/api"
	CryptoBotTestnetURL = "https://testnet-pay.crypt.bot/api"
)

// InvoiceResult represents a created invoice from CryptoBot or xRocket.
type InvoiceResult struct {
	InvoiceID string `json:"invoice_id"`
	PayURL    string `json:"pay_url"`
	Asset     string `json:"asset,omitempty"`
	Amount    string `json:"amount,omitempty"`
	Status    string `json:"status,omitempty"`
}

// CryptoBotAppInfo holds the response of CryptoBot GET /getMe.
type CryptoBotAppInfo struct {
	AppID                        int64  `json:"app_id"`
	Name                         string `json:"name"`
	PaymentProcessingBotUsername string `json:"payment_processing_bot_username"`
}

// CryptoBotClient is a pure net/http client for the Crypto Pay API (@CryptoBot / @CryptoTestnetBot).
type CryptoBotClient struct {
	Token      string
	BaseURL    string
	Testnet    bool
	HTTPClient *http.Client
}

func NewCryptoBotClient(token string, testnet bool) *CryptoBotClient {
	base := CryptoBotMainnetURL
	if testnet {
		base = CryptoBotTestnetURL
	}
	return &CryptoBotClient{
		Token:   strings.TrimSpace(token),
		BaseURL: base,
		Testnet: testnet,
		HTTPClient: &http.Client{
			Timeout: 15 * time.Second,
		},
	}
}

func (c *CryptoBotClient) effectiveBaseURL() string {
	b := strings.TrimRight(strings.TrimSpace(c.BaseURL), "/")
	if b != "" {
		return b
	}
	if c.Testnet {
		return CryptoBotTestnetURL
	}
	return CryptoBotMainnetURL
}

func (c *CryptoBotClient) httpClient() *http.Client {
	if c.HTTPClient != nil {
		return c.HTTPClient
	}
	return &http.Client{Timeout: 15 * time.Second}
}

type cryptoBotAPIError struct {
	Code    int    `json:"code"`
	Name    string `json:"name"`
	Message string `json:"message,omitempty"`
}

type cryptoBotEnvelope struct {
	OK     bool               `json:"ok"`
	Result json.RawMessage    `json:"result"`
	Error  *cryptoBotAPIError `json:"error,omitempty"`
}

// flexID unmarshals either a JSON number or a JSON string into a string ID.
type flexID string

func (f *flexID) UnmarshalJSON(b []byte) error {
	trimmed := strings.TrimSpace(string(b))
	if trimmed == "" || trimmed == "null" {
		*f = ""
		return nil
	}
	var s string
	if err := json.Unmarshal(b, &s); err == nil {
		*f = flexID(strings.TrimSpace(s))
		return nil
	}
	var num json.Number
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.UseNumber()
	if err := dec.Decode(&num); err == nil {
		*f = flexID(num.String())
		return nil
	}
	return fmt.Errorf("cannot decode invoice id %s", trimmed)
}

type cryptoBotInvoicePayload struct {
	InvoiceID         flexID `json:"invoice_id"`
	Hash              string `json:"hash,omitempty"`
	CurrencyType      string `json:"currency_type,omitempty"`
	Asset             string `json:"asset,omitempty"`
	Amount            string `json:"amount,omitempty"`
	PayURL            string `json:"pay_url,omitempty"`
	BotInvoiceURL     string `json:"bot_invoice_url,omitempty"`
	MiniAppInvoiceURL string `json:"mini_app_invoice_url,omitempty"`
	WebAppInvoiceURL  string `json:"web_app_invoice_url,omitempty"`
	Description       string `json:"description,omitempty"`
	Status            string `json:"status,omitempty"`
	Payload           string `json:"payload,omitempty"`
}

func (inv *cryptoBotInvoicePayload) resolvedPayURL() string {
	for _, candidate := range []string{
		inv.BotInvoiceURL,
		inv.MiniAppInvoiceURL,
		inv.WebAppInvoiceURL,
		inv.PayURL,
	} {
		if u := strings.TrimSpace(candidate); u != "" {
			return u
		}
	}
	return ""
}

func (c *CryptoBotClient) doRequest(ctx context.Context, method, path string, body any) (json.RawMessage, error) {
	tok := strings.TrimSpace(c.Token)
	if tok == "" {
		return nil, fmt.Errorf("cryptobot api token is empty")
	}

	var bodyReader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return nil, fmt.Errorf("marshal cryptobot request: %w", err)
		}
		bodyReader = bytes.NewReader(raw)
	}

	fullURL := c.effectiveBaseURL() + path
	req, err := http.NewRequestWithContext(ctx, method, fullURL, bodyReader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Crypto-Pay-API-Token", tok)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, err := c.httpClient().Do(req)
	if err != nil {
		return nil, fmt.Errorf("cryptobot request failed: %w", err)
	}
	defer resp.Body.Close()

	rawResp, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, fmt.Errorf("read cryptobot response: %w", err)
	}

	var env cryptoBotEnvelope
	if uErr := json.Unmarshal(rawResp, &env); uErr != nil {
		if resp.StatusCode >= 400 {
			return nil, fmt.Errorf("cryptobot HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(rawResp)))
		}
		return nil, fmt.Errorf("decode cryptobot response (HTTP %d): %w", resp.StatusCode, uErr)
	}

	if !env.OK || resp.StatusCode >= 400 {
		if env.Error != nil {
			msg := strings.TrimSpace(env.Error.Name)
			if env.Error.Message != "" {
				if msg != "" {
					msg += ": " + strings.TrimSpace(env.Error.Message)
				} else {
					msg = strings.TrimSpace(env.Error.Message)
				}
			}
			code := env.Error.Code
			if code == 0 {
				code = resp.StatusCode
			}
			return nil, fmt.Errorf("cryptobot error %d: %s", code, msg)
		}
		return nil, fmt.Errorf("cryptobot HTTP %d error", resp.StatusCode)
	}

	return env.Result, nil
}

// GetMe calls GET /getMe and returns CryptoBot application metadata.
func (c *CryptoBotClient) GetMe(ctx context.Context) (*CryptoBotAppInfo, error) {
	raw, err := c.doRequest(ctx, http.MethodGet, "/getMe", nil)
	if err != nil {
		return nil, err
	}
	var info CryptoBotAppInfo
	if err := json.Unmarshal(raw, &info); err != nil {
		return nil, fmt.Errorf("decode cryptobot getMe: %w", err)
	}
	return &info, nil
}

// CreateInvoice calls POST /createInvoice and returns the created InvoiceID and PayURL.
func (c *CryptoBotClient) CreateInvoice(ctx context.Context, asset, amount, description, payload string) (*InvoiceResult, error) {
	cleanAsset := strings.ToUpper(strings.TrimSpace(asset))
	if cleanAsset == "" {
		cleanAsset = "USDT"
	}
	cleanAmount := strings.TrimSpace(strings.ReplaceAll(amount, ",", "."))
	if cleanAmount == "" {
		cleanAmount = "1.00"
	}

	reqPayload := map[string]any{
		"currency_type": "crypto",
		"asset":         cleanAsset,
		"amount":        cleanAmount,
		"expires_in":    3600,
	}
	if desc := strings.TrimSpace(description); desc != "" {
		reqPayload["description"] = truncateText(desc, 1000)
	}
	if pl := strings.TrimSpace(payload); pl != "" {
		reqPayload["payload"] = truncateText(pl, 4000)
	}

	raw, err := c.doRequest(ctx, http.MethodPost, "/createInvoice", reqPayload)
	if err != nil {
		return nil, err
	}

	var inv cryptoBotInvoicePayload
	if err := json.Unmarshal(raw, &inv); err != nil {
		return nil, fmt.Errorf("decode cryptobot invoice: %w", err)
	}
	payURL := inv.resolvedPayURL()
	if string(inv.InvoiceID) == "" || payURL == "" {
		return nil, fmt.Errorf("cryptobot returned incomplete invoice (id=%q, url=%q)", string(inv.InvoiceID), payURL)
	}

	return &InvoiceResult{
		InvoiceID: string(inv.InvoiceID),
		PayURL:    payURL,
		Asset:     cleanAsset,
		Amount:    cleanAmount,
		Status:    strings.ToLower(strings.TrimSpace(inv.Status)),
	}, nil
}

// CheckInvoicePaid calls GET /getInvoices?invoice_ids=<id> and reports status and whether it is paid.
func (c *CryptoBotClient) CheckInvoicePaid(ctx context.Context, invoiceID string) (string, bool, error) {
	cleanID := strings.TrimSpace(invoiceID)
	if cleanID == "" {
		return "", false, fmt.Errorf("cryptobot invoice_id is empty")
	}

	raw, err := c.doRequest(ctx, http.MethodGet, "/getInvoices?invoice_ids="+url.QueryEscape(cleanID), nil)
	if err != nil {
		return "", false, err
	}

	var wrapped struct {
		Items []cryptoBotInvoicePayload `json:"items"`
	}
	var items []cryptoBotInvoicePayload
	if err := json.Unmarshal(raw, &wrapped); err == nil && wrapped.Items != nil {
		items = wrapped.Items
	} else {
		if err2 := json.Unmarshal(raw, &items); err2 != nil {
			return "", false, fmt.Errorf("decode cryptobot getInvoices: %w", err)
		}
	}

	if len(items) == 0 {
		return "", false, fmt.Errorf("cryptobot invoice %s not found", cleanID)
	}

	chosen := items[0]
	for _, it := range items {
		if string(it.InvoiceID) == cleanID {
			chosen = it
			break
		}
	}

	status := strings.ToLower(strings.TrimSpace(chosen.Status))
	return status, status == "paid", nil
}

func truncateText(s string, maxRunes int) string {
	r := []rune(s)
	if len(r) <= maxRunes {
		return s
	}
	return string(r[:maxRunes])
}
