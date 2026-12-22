package payments

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func TestCryptoBotClientFullLifecycle(t *testing.T) {
	// Verify default mainnet vs testnet URLs
	mainCli := NewCryptoBotClient("tok_main", false)
	if mainCli.BaseURL != CryptoBotMainnetURL {
		t.Fatalf("expected mainnet URL %s, got %s", CryptoBotMainnetURL, mainCli.BaseURL)
	}
	testCli := NewCryptoBotClient("tok_test", true)
	if testCli.BaseURL != CryptoBotTestnetURL {
		t.Fatalf("expected testnet URL %s, got %s", CryptoBotTestnetURL, testCli.BaseURL)
	}

	var mu sync.Mutex
	invoiceStatus := "active"
	var lastCreateBody map[string]any

	mockServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Header.Get("Crypto-Pay-API-Token") != "valid-cb-token" {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"ok":false,"error":{"code":401,"name":"UNAUTHORIZED"}}`))
			return
		}

		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/getMe":
			_, _ = w.Write([]byte(`{"ok":true,"result":{"app_id":4242,"name":"Drendor Pay","payment_processing_bot_username":"CryptoBot"}}`))
		case r.Method == http.MethodPost && r.URL.Path == "/createInvoice":
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			mu.Lock()
			lastCreateBody = body
			mu.Unlock()
			if body["asset"] == "TON" {
				// Test fallback to mini_app_invoice_url when bot_invoice_url is absent
				_, _ = w.Write([]byte(`{"ok":true,"result":{"invoice_id":7788,"asset":"TON","amount":"3.5","mini_app_invoice_url":"https://t.me/CryptoBot/app?startapp=inv7788","status":"active"}}`))
				return
			}
			_, _ = w.Write([]byte(`{"ok":true,"result":{"invoice_id":123456,"asset":"USDT","amount":"2.50","bot_invoice_url":"https://t.me/CryptoBot?start=IV123456","status":"active"}}`))
		case r.Method == http.MethodGet && r.URL.Path == "/getInvoices":
			invID := r.URL.Query().Get("invoice_ids")
			mu.Lock()
			st := invoiceStatus
			mu.Unlock()
			if invID == "999999" {
				_, _ = w.Write([]byte(`{"ok":true,"result":{"items":[]}}`))
				return
			}
			_, _ = w.Write([]byte(`{"ok":true,"result":{"items":[{"invoice_id":123456,"status":"` + st + `"}]}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"ok":false,"error":{"code":404,"name":"NOT_FOUND"}}`))
		}
	}))
	defer mockServer.Close()

	cli := NewCryptoBotClient("valid-cb-token", false)
	cli.BaseURL = mockServer.URL

	// 1. GetMe
	info, err := cli.GetMe(context.Background())
	if err != nil {
		t.Fatalf("GetMe failed: %v", err)
	}
	if info.AppID != 4242 || info.Name != "Drendor Pay" || info.PaymentProcessingBotUsername != "CryptoBot" {
		t.Fatalf("unexpected GetMe result: %+v", info)
	}

	// 2. CreateInvoice (USDT -> bot_invoice_url)
	inv, err := cli.CreateInvoice(context.Background(), "usdt", "2.50", "VIP Access", "order:ord_1")
	if err != nil {
		t.Fatalf("CreateInvoice failed: %v", err)
	}
	if inv.InvoiceID != "123456" || inv.PayURL != "https://t.me/CryptoBot?start=IV123456" {
		t.Fatalf("unexpected invoice result: %+v", inv)
	}
	mu.Lock()
	if lastCreateBody["currency_type"] != "crypto" || lastCreateBody["expires_in"] != float64(3600) {
		mu.Unlock()
		t.Fatalf("unexpected createInvoice request payload: %+v", lastCreateBody)
	}
	mu.Unlock()

	// CreateInvoice fallback to mini_app_invoice_url
	invTon, err := cli.CreateInvoice(context.Background(), "TON", "3.5", "TON Pass", "p2")
	if err != nil || invTon.InvoiceID != "7788" || !strings.Contains(invTon.PayURL, "startapp=inv7788") {
		t.Fatalf("expected mini_app_invoice_url fallback, got inv=%+v err=%v", invTon, err)
	}

	// 3. CheckInvoicePaid: active -> paid -> expired
	st, paid, err := cli.CheckInvoicePaid(context.Background(), "123456")
	if err != nil || st != "active" || paid {
		t.Fatalf("expected active/unpaid, got status=%q paid=%v err=%v", st, paid, err)
	}

	mu.Lock()
	invoiceStatus = "paid"
	mu.Unlock()
	st, paid, err = cli.CheckInvoicePaid(context.Background(), "123456")
	if err != nil || st != "paid" || !paid {
		t.Fatalf("expected paid=true, got status=%q paid=%v err=%v", st, paid, err)
	}

	// Not found invoice
	if _, _, err := cli.CheckInvoicePaid(context.Background(), "999999"); err == nil {
		t.Fatalf("expected error for missing invoice")
	}

	// 4. Unauthorized error
	badCli := NewCryptoBotClient("wrong-token", false)
	badCli.BaseURL = mockServer.URL
	if _, err := badCli.GetMe(context.Background()); err == nil || !strings.Contains(err.Error(), "UNAUTHORIZED") {
		t.Fatalf("expected UNAUTHORIZED error, got %v", err)
	}
}

func TestXRocketClientFullLifecycle(t *testing.T) {
	defCli := NewXRocketClient("xr_key")
	if defCli.BaseURL != XRocketBaseURL {
		t.Fatalf("expected default baseURL %s, got %s", XRocketBaseURL, defCli.BaseURL)
	}

	var mu sync.Mutex
	invoiceStatus := "active"
	var lastCreateBody map[string]any

	mockServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Header.Get("Rocket-Pay-Key") != "valid-xr-key" {
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"success":false,"message":"Invalid Rocket-Pay-Key"}`))
			return
		}

		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/app/info":
			_, _ = w.Write([]byte(`{"success":true,"data":{"name":"Drendor Rocket","feePercents":1.5,"balances":[{"currency":"USDT","balance":45.25},{"currency":"TON","balance":10}]}}`))
		case r.Method == http.MethodPost && r.URL.Path == "/tg-invoices":
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			mu.Lock()
			lastCreateBody = body
			mu.Unlock()
			_, _ = w.Write([]byte(`{"success":true,"data":{"id":98765,"amount":3.25,"currency":"USDT","link":"https://t.me/xrocket?start=inv_98765","status":"active"}}`))
		case r.Method == http.MethodGet && r.URL.Path == "/tg-invoices/98765":
			mu.Lock()
			st := invoiceStatus
			mu.Unlock()
			_, _ = w.Write([]byte(`{"success":true,"data":{"id":98765,"status":"` + st + `","link":"https://t.me/xrocket?start=inv_98765"}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"success":false,"message":"Invoice not found"}`))
		}
	}))
	defer mockServer.Close()

	cli := NewXRocketClient("valid-xr-key")
	cli.BaseURL = mockServer.URL

	// 1. GetAppInfo
	info, err := cli.GetAppInfo(context.Background())
	if err != nil {
		t.Fatalf("GetAppInfo failed: %v", err)
	}
	if info.Name != "Drendor Rocket" || len(info.Balances) != 2 || info.Balances[0].Currency != "USDT" {
		t.Fatalf("unexpected GetAppInfo: %+v", info)
	}

	// 2. CreateInvoice
	inv, err := cli.CreateInvoice(context.Background(), "usdt", 3.25, "Pro Plan", "order:ord_2")
	if err != nil {
		t.Fatalf("CreateInvoice failed: %v", err)
	}
	if inv.InvoiceID != "98765" || inv.PayURL != "https://t.me/xrocket?start=inv_98765" {
		t.Fatalf("unexpected xRocket invoice: %+v", inv)
	}
	mu.Lock()
	if lastCreateBody["numPayments"] != float64(1) || lastCreateBody["expiredIn"] != float64(3600) || lastCreateBody["currency"] != "USDT" {
		mu.Unlock()
		t.Fatalf("unexpected xRocket create payload: %+v", lastCreateBody)
	}
	mu.Unlock()

	// 3. CheckInvoicePaid: active -> paid
	st, paid, err := cli.CheckInvoicePaid(context.Background(), "98765")
	if err != nil || st != "active" || paid {
		t.Fatalf("expected active/unpaid, got status=%q paid=%v err=%v", st, paid, err)
	}

	mu.Lock()
	invoiceStatus = "paid"
	mu.Unlock()
	st, paid, err = cli.CheckInvoicePaid(context.Background(), "98765")
	if err != nil || st != "paid" || !paid {
		t.Fatalf("expected paid=true, got status=%q paid=%v err=%v", st, paid, err)
	}

	// 4. Auth error
	badCli := NewXRocketClient("bad-key")
	badCli.BaseURL = mockServer.URL
	if _, err := badCli.GetAppInfo(context.Background()); err == nil || !strings.Contains(err.Error(), "Invalid Rocket-Pay-Key") {
		t.Fatalf("expected Invalid Rocket-Pay-Key error, got %v", err)
	}
}
