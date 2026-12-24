package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"drendor/server/internal/api"
	"drendor/server/internal/cloudflare"
	"drendor/server/internal/config"
	"drendor/server/internal/engine"
	"drendor/server/internal/mainbot"
	"drendor/server/internal/miniapp"
	"drendor/server/internal/store"
	"drendor/server/internal/tg"
)

func main() {
	log.SetFlags(log.LstdFlags | log.Lmicroseconds)

	cfg := config.Load()

	st, err := store.Open(cfg.DataDir)
	if err != nil {
		log.Fatalf("[drendor] failed to open store at %s: %v", cfg.DataDir, err)
	}

	mappSvc := miniapp.NewService(cfg, st)
	cfProv := cloudflare.NewProvisioner(cfg)

	rootCtx, cancelRoot := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancelRoot()

	if err := api.SeedInitialData(rootCtx, cfg, st, mappSvc, tg.NewClient); err != nil {
		log.Fatalf("[drendor] failed to seed initial data: %v", err)
	}

	eng := engine.NewManager(cfg, st, tg.NewClient)
	mb := mainbot.New(cfg, st, eng, tg.NewClient)

	mb.Start(rootCtx)
	eng.Start(rootCtx)

	srvHandler := api.NewServer(cfg, st, eng, mb, mappSvc, cfProv, tg.NewClient)
	addr := ":" + cfg.Port
	httpSrv := &http.Server{
		Addr:              addr,
		Handler:           srvHandler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      45 * time.Second,
		IdleTimeout:       90 * time.Second,
	}

	go func() {
		log.Printf("[drendor] API + Multi-Bot Engine listening on http://127.0.0.1%s (mode=%s, domain=%s, main_bot=@%s)",
			addr, cfg.ModeName(), cfg.BaseDomain, cfg.MainBotUsername)
		if err := httpSrv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("[drendor] http server error: %v", err)
		}
	}()

	<-rootCtx.Done()
	log.Printf("[drendor] shutting down gracefully...")

	shutCtx, shutCancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer shutCancel()
	_ = httpSrv.Shutdown(shutCtx)

	mb.Stop()
	eng.Stop()
	if err := st.Close(); err != nil {
		log.Printf("[drendor] warn flushing store on shutdown: %v", err)
	}
	log.Printf("[drendor] stopped cleanly.")
}
