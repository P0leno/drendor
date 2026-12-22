package config

import (
	"bufio"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type Config struct {
	Port                  string
	DataDir               string
	BaseDomain            string
	PublicBaseURL         string
	WebhookBaseURL        string
	AdminTGID             int64
	AdminSecret           string
	MainBotToken          string
	MainBotUsername       string
	SeedClientBotToken    string
	SeedClientBotUsername string

	CFAPIToken      string
	CFAccountID     string
	CFZoneID        string
	CFWorkerService string
	CFTunnelCNAME   string
	CFTargetIP      string
	EdgeSecret      string

	OpenAIAPIURL string
	OpenAIAPIKey string
	OpenAIModel  string

	CryptoBotAPIToken string
	CryptoBotTestnet  bool
	XRocketAPIKey     string
	SBPPayURL         string

	DisableTelegramNetwork bool
}

func Load() *Config {
	// Load .env from current or parent directory without overwriting existing env vars.
	loadDotEnv(".env")
	loadDotEnv(filepath.Join("..", ".env"))

	adminTGID, err := strconv.ParseInt(envOr("ADMIN_TG_ID", "6252527489"), 10, 64)
	if err != nil || adminTGID == 0 {
		adminTGID = 6252527489
	}

	cfToken := strings.TrimSpace(os.Getenv("CF_API_TOKEN"))
	if cfToken == "" {
		cfToken = strings.TrimSpace(os.Getenv("CF_OAUTH_TOKEN"))
	}

	baseDomain := strings.TrimSpace(envOr("BASE_DOMAIN", "drendor.com"))
	publicBase := strings.TrimRight(strings.TrimSpace(envOr("PUBLIC_BASE_URL", "http://localhost:8095")), "/")
	webhookBase := strings.TrimRight(strings.TrimSpace(os.Getenv("WEBHOOK_BASE_URL")), "/")

	return &Config{
		Port:                   envOr("PORT", "18095"),
		DataDir:                envOr("DATA_DIR", "./data"),
		BaseDomain:             baseDomain,
		PublicBaseURL:          publicBase,
		WebhookBaseURL:         webhookBase,
		AdminTGID:              adminTGID,
		AdminSecret:            envOr("ADMIN_SECRET", "drendor-dev-admin"),
		MainBotToken:           strings.TrimSpace(os.Getenv("MAIN_BOT_TOKEN")),
		MainBotUsername:        strings.TrimPrefix(strings.TrimSpace(envOr("MAIN_BOT_USERNAME", "maintestksdcjsdbjbot")), "@"),
		SeedClientBotToken:     strings.TrimSpace(os.Getenv("SEED_CLIENT_BOT_TOKEN")),
		SeedClientBotUsername:  strings.TrimPrefix(strings.TrimSpace(envOr("SEED_CLIENT_BOT_USERNAME", "testclienthdbfvjhbdbot")), "@"),
		CFAPIToken:             cfToken,
		CFAccountID:            strings.TrimSpace(os.Getenv("CF_ACCOUNT_ID")),
		CFZoneID:               strings.TrimSpace(os.Getenv("CF_ZONE_ID")),
		CFWorkerService:        strings.TrimSpace(envOr("CF_WORKER_SERVICE", "drendor-edge")),
		CFTunnelCNAME:          strings.TrimSpace(os.Getenv("CF_TUNNEL_CNAME")),
		CFTargetIP:             strings.TrimSpace(os.Getenv("CF_TARGET_IP")),
		EdgeSecret:             strings.TrimSpace(os.Getenv("EDGE_SECRET")),
		OpenAIAPIURL:           strings.TrimSpace(envOr("OPENAI_API_URL", "https://api.openai.com/v1/chat/completions")),
		OpenAIAPIKey:           strings.TrimSpace(os.Getenv("OPENAI_API_KEY")),
		OpenAIModel:            strings.TrimSpace(envOr("OPENAI_MODEL", "gpt-4o-mini")),
		CryptoBotAPIToken:      strings.TrimSpace(os.Getenv("CRYPTOBOT_API_TOKEN")),
		CryptoBotTestnet:       os.Getenv("CRYPTOBOT_TESTNET") == "1" || strings.EqualFold(strings.TrimSpace(os.Getenv("CRYPTOBOT_TESTNET")), "true"),
		XRocketAPIKey:          strings.TrimSpace(os.Getenv("XROCKET_API_KEY")),
		SBPPayURL:              strings.TrimSpace(os.Getenv("SBP_PAY_URL")),
		DisableTelegramNetwork: os.Getenv("DISABLE_TELEGRAM_NETWORK") == "1" || strings.EqualFold(os.Getenv("DISABLE_TELEGRAM_NETWORK"), "true"),
	}
}

func (c *Config) IsWebhookMode() bool {
	return strings.HasPrefix(strings.ToLower(c.WebhookBaseURL), "https://")
}

func (c *Config) ModeName() string {
	if c.IsWebhookMode() {
		return "webhook"
	}
	return "polling"
}

func (c *Config) SafeTelegramSiteURL() string {
	if strings.HasPrefix(strings.ToLower(c.PublicBaseURL), "https://") {
		return c.PublicBaseURL
	}
	return "https://" + c.BaseDomain
}

func (c *Config) MiniAppPublicURL(slug string) string {
	if strings.HasPrefix(strings.ToLower(c.PublicBaseURL), "https://") && strings.Contains(strings.ToLower(c.PublicBaseURL), strings.ToLower(c.BaseDomain)) {
		return "https://" + slug + "." + c.BaseDomain
	}
	return c.PublicBaseURL + "/m/" + slug + "/"
}

func (c *Config) MiniAppSubdomainURL(slug string) string {
	return "https://" + slug + "." + c.BaseDomain
}

func envOr(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return fallback
}

func loadDotEnv(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		line = strings.TrimPrefix(line, "export ")
		idx := strings.IndexByte(line, '=')
		if idx <= 0 {
			continue
		}
		k := strings.TrimSpace(line[:idx])
		v := strings.TrimSpace(line[idx+1:])
		if len(v) >= 2 && ((v[0] == '"' && v[len(v)-1] == '"') || (v[0] == '\'' && v[len(v)-1] == '\'')) {
			v = v[1 : len(v)-1]
		}
		if _, exists := os.LookupEnv(k); !exists {
			_ = os.Setenv(k, v)
		}
	}
}
