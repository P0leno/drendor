package payments

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const XRocketBaseURL = "https://pay.xrocket.tg"

// XRocketBalance represents one currency balance inside xRocket GET /app/info.
type XRocketBalance struct {
	Currency string  `json:"currency"`
	Balance  float64 `json:"balance"`
}

// XRocketAppInfo holds the response data of xRocket GET /app/info.
type XRocketAppInfo struct {
	Name        string           `json:"name"`
	FeePercents float64          `json:"feePercents,omitempty"`
	Balances    []XRocketBalance `json:"balances"`
}

// XRocketClient is a pure net/http client for the xRocket Pay API (@xrocket).
type XRocketClient struct {
	APIKey     string
	BaseURL    string
	HTTPClient *http.Client
}

func NewXRocketClient(apiKey string) *XRocketClient {
	return &XRocketClient{
		APIKey:  strings.TrimSpace(apiKey),
		BaseURL: XRocketBaseURL,
		HTTPClient: &http.Client{
			Timeout: 15 * time.Second,
		},
	}
}

func (c *XRocketClient) effectiveBaseURL() string {
	b := strings.TrimRight(strings.TrimSpace(c.BaseURL), "/")
	if b != "" {
		return b
	}
	return XRocketBaseURL
}

func (c *XRocketClient) httpClient() *http.Client {
	if c.HTTPClient != nil {
		return c.HTTPClient
	}
	return &http.Client{Timeout: 15 * time.Second}
}

type xRocketValidationErr struct {
	Property string `json:"property"`
	Error    string `json:"error"`
}

type xRocketEnvelope struct {
	Success bool                   `json:"success"`
	Data    json.RawMessage        `json:"data"`
	Message string                 `json:"message,omitempty"`
	Errors  []xRocketValidationErr `json:"errors,omitempty"`
}

type xRocketInvoiceData struct {
	ID          flexID  `json:"id"`
	Amount      float64 `json:"amount"`
	Currency    string  `json:"currency"`
	Description string  `json:"description,omitempty"`
	Payload     string  `json:"payload,omitempty"`
	Link        string  `json:"link"`
	Status      string  `json:"status,omitempty"`
}

func (c *XRocketClient) doRequest(ctx context.Context, method, path string, body any) (json.RawMessage, error) {
	key := strings.TrimSpace(c.APIKey)
	if key == "" {
		return nil, fmt.Errorf("xrocket api key is empty")
	}

	var bodyReader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return nil, fmt.Errorf("marshal xrocket request: %w", err)
		}
		bodyReader = bytes.NewReader(raw)
	}

	fullURL := c.effectiveBaseURL() + path
	req, err := http.NewRequestWithContext(ctx, method, fullURL, bodyReader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Rocket-Pay-Key", key)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, err := c.httpClient().Do(req)
	if err != nil {
		return nil, fmt.Errorf("xrocket request failed: %w", err)
	}
	defer resp.Body.Close()

	rawResp, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, fmt.Errorf("read xrocket response: %w", err)
	}

	var env xRocketEnvelope
	if uErr := json.Unmarshal(rawResp, &env); uErr != nil {
		if resp.StatusCode >= 400 {
			return nil, fmt.Errorf("xrocket HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(rawResp)))
		}
		return nil, fmt.Errorf("decode xrocket response (HTTP %d): %w", resp.StatusCode, uErr)
	}

	if !env.Success || resp.StatusCode >= 400 {
		msg := strings.TrimSpace(env.Message)
		if len(env.Errors) > 0 {
			var parts []string
			for _, ve := range env.Errors {
				if ve.Property != "" && ve.Error != "" {
					parts = append(parts, ve.Property+": "+ve.Error)
				} else if ve.Error != "" {
					parts = append(parts, ve.Error)
				}
			}
			if len(parts) > 0 {
				if msg != "" {
					msg += " (" + strings.Join(parts, "; ") + ")"
				} else {
					msg = strings.Join(parts, "; ")
				}
			}
		}
		if msg == "" {
			msg = fmt.Sprintf("HTTP %d", resp.StatusCode)
		}
		return nil, fmt.Errorf("xrocket error: %s", msg)
	}

	return env.Data, nil
}

// GetAppInfo calls GET /app/info and returns app name and balances.
func (c *XRocketClient) GetAppInfo(ctx context.Context) (*XRocketAppInfo, error) {
	raw, err := c.doRequest(ctx, http.MethodGet, "/app/info", nil)
	if err != nil {
		return nil, err
	}
	var info XRocketAppInfo
	if err := json.Unmarshal(raw, &info); err != nil {
		return nil, fmt.Errorf("decode xrocket app info: %w", err)
	}
	if info.Balances == nil {
		info.Balances = []XRocketBalance{}
	}
	return &info, nil
}

// CreateInvoice calls POST /tg-invoices and returns InvoiceID and PayURL (data.link).
func (c *XRocketClient) CreateInvoice(ctx context.Context, currency string, amountFloat float64, description, payload string) (*InvoiceResult, error) {
	cleanCurrency := strings.ToUpper(strings.TrimSpace(currency))
	if cleanCurrency == "" {
		cleanCurrency = "USDT"
	}
	if amountFloat <= 0 {
		amountFloat = 1.0
	}

	reqBody := map[string]any{
		"amount":      amountFloat,
		"numPayments": 1,
		"currency":    cleanCurrency,
		"expiredIn":   3600,
	}
	if desc := strings.TrimSpace(description); desc != "" {
		reqBody["description"] = truncateText(desc, 1000)
	}
	if pl := strings.TrimSpace(payload); pl != "" {
		reqBody["payload"] = truncateText(pl, 4000)
	}

	raw, err := c.doRequest(ctx, http.MethodPost, "/tg-invoices", reqBody)
	if err != nil {
		return nil, err
	}

	var data xRocketInvoiceData
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, fmt.Errorf("decode xrocket invoice: %w", err)
	}
	if string(data.ID) == "" || strings.TrimSpace(data.Link) == "" {
		return nil, fmt.Errorf("xrocket returned incomplete invoice (id=%q, link=%q)", string(data.ID), data.Link)
	}

	return &InvoiceResult{
		InvoiceID: string(data.ID),
		PayURL:    strings.TrimSpace(data.Link),
		Asset:     cleanCurrency,
		Amount:    strconv.FormatFloat(amountFloat, 'f', -1, 64),
		Status:    strings.ToLower(strings.TrimSpace(data.Status)),
	}, nil
}

// CheckInvoicePaid calls GET /tg-invoices/<id> and returns status and whether it is paid.
func (c *XRocketClient) CheckInvoicePaid(ctx context.Context, invoiceID string) (string, bool, error) {
	cleanID := strings.TrimSpace(invoiceID)
	if cleanID == "" {
		return "", false, fmt.Errorf("xrocket invoice_id is empty")
	}

	raw, err := c.doRequest(ctx, http.MethodGet, "/tg-invoices/"+url.PathEscape(cleanID), nil)
	if err != nil {
		return "", false, err
	}

	var data xRocketInvoiceData
	if err := json.Unmarshal(raw, &data); err != nil {
		return "", false, fmt.Errorf("decode xrocket invoice status: %w", err)
	}
	status := strings.ToLower(strings.TrimSpace(data.Status))
	return status, status == "paid", nil
}
