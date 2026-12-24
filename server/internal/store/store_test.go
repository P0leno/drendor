package store

import (
	"testing"
	"time"
)

func TestAtomicStorePersistenceAndAnonRevShare(t *testing.T) {
	dir := t.TempDir()
	st, err := Open(dir)
	if err != nil {
		t.Fatalf("open: %v", err)
	}

	_, err = st.EnsureAdminAndDefaultAd(6252527489)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}

	// Create a regular Pro bot owner and a regular end-user recipient
	proOwner, err := st.UpsertTelegramUser(111000, "pro_creator", "ProCreator", "", 6252527489)
	if err != nil {
		t.Fatalf("upsert owner: %v", err)
	}
	recipient, err := st.UpsertTelegramUser(222000, "reader", "Reader", "", 6252527489)
	if err != nil {
		t.Fatalf("upsert recipient: %v", err)
	}
	// Top up recipient Stars balance
	_, _ = st.AddUserAICredits(recipient.ID, "", 10, false, 0, 0)
	st.mu.Lock()
	st.db.Users[recipient.ID].BalanceStars = 100
	_ = st.saveLocked()
	st.mu.Unlock()

	bot, err := st.CreateOrUpdateBot(&Bot{
		ID:          "bot_pro_anon",
		OwnerID:     proOwner.ID,
		OwnerTGID:   proOwner.TGID,
		Token:       "111:TOKEN",
		Username:    "pro_anon_bot",
		Name:        "Pro Anon Bot",
		PresetID:    "anon_questions",
		Status:      "running",
		IsActive:    true,
		Plan:        "pro",
		TrialEndsAt: time.Now().UTC().Add(7 * 24 * time.Hour),
	})
	if err != nil {
		t.Fatalf("create bot: %v", err)
	}

	anon, err := st.CreateAnonMessage(bot.ID, recipient.TGID, 333000, "secret_sender", "SecretName", "Кто тебе нравится?", 50)
	if err != nil {
		t.Fatalf("create anon: %v", err)
	}

	// Before reveal, ListAnonMessagesForBot for non-Max owner hides sender
	hiddenList := st.ListAnonMessagesForBot(bot.ID, false)
	if len(hiddenList) != 1 || hiddenList[0].SenderUsername != "" || hiddenList[0].IsRevealed {
		t.Fatalf("expected sender redacted before reveal, got: %+v", hiddenList)
	}

	// Reveal via balance: 50 Stars -> 25 Stars to Pro bot owner, 25 Stars to platform!
	revealed, err := st.RevealAnonMessage(anon.ID, recipient.TGID, false)
	if err != nil {
		t.Fatalf("reveal anon: %v", err)
	}
	if !revealed.IsRevealed || revealed.SenderUsername != "secret_sender" {
		t.Fatalf("expected full sender revealed, got: %+v", revealed)
	}

	// Flush pending async writes and re-open store from disk to verify atomic persistence
	if err := st.Flush(); err != nil {
		t.Fatalf("flush: %v", err)
	}
	defer st.Close()
	st2, err := Open(dir)
	if err != nil {
		t.Fatalf("reopen store: %v", err)
	}
	defer st2.Close()
	ownerReloaded, ok := st2.GetUserByID(proOwner.ID)
	if !ok {
		t.Fatalf("owner missing after reopen")
	}
	if ownerReloaded.EarnedStars != 25 || ownerReloaded.BalanceStars != 25 {
		t.Fatalf("expected 50%% revshare (25 Stars) credited to Pro owner, got earned=%d balance=%d", ownerReloaded.EarnedStars, ownerReloaded.BalanceStars)
	}
	ov := st2.GetAdminOverview()
	if ov.RevenueStars != 25 {
		t.Fatalf("expected 25 Stars platform revenue share, got %d", ov.RevenueStars)
	}
}

func TestPlatformPaymentsAndOrderMarkPaid(t *testing.T) {
	dir := t.TempDir()
	st, err := Open(dir)
	if err != nil {
		t.Fatalf("open: %v", err)
	}

	// Init from env
	if err := st.InitPlatformPaymentConfigFromEnv("cb_env_token_123456", true, "xr_env_key_987654", "https://sbp.example.com/pay"); err != nil {
		t.Fatalf("init env payments: %v", err)
	}
	got := st.GetPlatformPaymentConfig()
	if got.CryptoBotToken != "cb_env_token_123456" || !got.CryptoBotTestnet || got.XRocketAPIKey != "xr_env_key_987654" || got.SBPPayURL != "https://sbp.example.com/pay" {
		t.Fatalf("unexpected env init config: %+v", got)
	}
	mv := got.MaskedView()
	if !mv.HasCryptoBotToken || !mv.HasXRocketAPIKey || !mv.HasSBPPayURL || mv.CryptoBotTokenMasked == got.CryptoBotToken {
		t.Fatalf("expected masked view hiding raw token, got: %+v", mv)
	}

	// Partial update preserves existing keys
	newAsset := "TON"
	updated, err := st.UpdatePlatformPaymentConfig(PlatformPaymentUpdate{DefaultCryptoAsset: &newAsset})
	if err != nil {
		t.Fatalf("partial update: %v", err)
	}
	if updated.CryptoBotToken != "cb_env_token_123456" || updated.XRocketAPIKey != "xr_env_key_987654" || updated.DefaultCryptoAsset != "TON" {
		t.Fatalf("expected existing keys preserved on partial update, got: %+v", updated)
	}

	// Clear CryptoBot token
	cleared, err := st.UpdatePlatformPaymentConfig(PlatformPaymentUpdate{ClearCryptoBot: true})
	if err != nil {
		t.Fatalf("clear cryptobot: %v", err)
	}
	if cleared.CryptoBotToken != "" || cleared.XRocketAPIKey != "xr_env_key_987654" {
		t.Fatalf("expected only cryptobot cleared, got: %+v", cleared)
	}

	// Order create -> UpdateOrderInvoice -> GetOrder -> MarkOrderPaid
	ord, err := st.CreateOrder(&PaymentOrder{
		UserID:      "usr_1",
		UserTGID:    12345,
		Kind:        "plan_upgrade",
		Plan:        "pro",
		Months:      1,
		Method:      "cryptobot",
		AmountRub:   299,
		AmountStars: 150,
	})
	if err != nil {
		t.Fatalf("create order: %v", err)
	}
	if _, err := st.UpdateOrderInvoice(ord.ID, "ext_inv_77", "https://t.me/CryptoBot?start=IV77"); err != nil {
		t.Fatalf("update invoice: %v", err)
	}
	loaded, ok := st.GetOrder(ord.ID)
	if !ok || loaded.ExternalInvoiceID != "ext_inv_77" || loaded.PayURL != "https://t.me/CryptoBot?start=IV77" || loaded.Status != "pending" {
		t.Fatalf("unexpected loaded order: %+v", loaded)
	}
	paidOrd, err := st.MarkOrderPaid(ord.ID)
	if err != nil || paidOrd.Status != "paid" {
		t.Fatalf("MarkOrderPaid failed: ord=%+v err=%v", paidOrd, err)
	}
}
