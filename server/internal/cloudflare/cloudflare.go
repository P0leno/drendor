package cloudflare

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

	"drendor/server/internal/config"
)

const DefaultAPIBase = "https://api.cloudflare.com/client/v4"

type Provisioner struct {
	cfg        *config.Config
	BaseURL    string
	HTTPClient *http.Client
}

type SyncRecordResult struct {
	Name     string `json:"name"`
	Type     string `json:"type"`
	Target   string `json:"target"`
	Status   string `json:"status"`
	RecordID string `json:"record_id,omitempty"`
	Error    string `json:"error,omitempty"`
}

type SyncReport struct {
	OK          bool               `json:"ok"`
	Configured  bool               `json:"configured"`
	Status      string             `json:"status"` // "synced" | "wildcard" | "local_ready"
	ZoneID      string             `json:"zone_id,omitempty"`
	BaseDomain  string             `json:"base_domain"`
	Target      string             `json:"target,omitempty"`
	SyncedCount int                `json:"synced_count"`
	Message     string             `json:"message"`
	Records     []SyncRecordResult `json:"records"`
}

func NewProvisioner(cfg *config.Config) *Provisioner {
	return &Provisioner{
		cfg:     cfg,
		BaseURL: DefaultAPIBase,
		HTTPClient: &http.Client{
			Timeout: 12 * time.Second,
		},
	}
}

func (p *Provisioner) IsConfigured() bool {
	return p.cfg != nil && p.cfg.CFAPIToken != "" && p.cfg.CFZoneID != ""
}

func (p *Provisioner) recordTarget() (recType string, content string) {
	if p.cfg.CFTunnelCNAME != "" {
		return "CNAME", p.cfg.CFTunnelCNAME
	}
	if p.cfg.CFTargetIP != "" {
		return "A", p.cfg.CFTargetIP
	}
	return "", ""
}

// EnsureSubdomain upserts a proxied DNS record on Cloudflare if credentials are present, gracefully degrading to "wildcard" or "local_ready" if offline/unconfigured.
func (p *Provisioner) EnsureSubdomain(ctx context.Context, slug string) (recordID string, status string, err error) {
	if !p.IsConfigured() {
		return "", "local_ready", nil
	}

	recType, target := p.recordTarget()
	if recType == "" || target == "" {
		// Workers Custom Domains mode: attaches <slug>.drendor.com to CFWorkerService (creates managed DNS + SSL automatically)
		if p.cfg.CFAccountID != "" && p.cfg.CFWorkerService != "" {
			fullName := p.fullRecordName(slug)
			id, domErr := p.attachWorkerCustomDomain(ctx, fullName)
			if domErr != nil {
				return "", "local_ready", domErr
			}
			return id, "synced", nil
		}
		// Token & ZoneID present, assuming wildcard *.drendor.com handles routing
		return "", "wildcard", nil
	}

	fullName := p.fullRecordName(slug)
	id, upsertErr := p.upsertDNSRecord(ctx, fullName, recType, target, true)
	if upsertErr != nil {
		return "", "local_ready", upsertErr
	}
	return id, "synced", nil
}

func (p *Provisioner) SyncAll(ctx context.Context, slugs []string) SyncReport {
	recType, target := p.recordTarget()
	rep := SyncReport{
		OK:         true,
		Configured: p.IsConfigured(),
		BaseDomain: p.cfg.BaseDomain,
		ZoneID:     p.cfg.CFZoneID,
		Target:     target,
		Records:    []SyncRecordResult{},
	}

	if !p.IsConfigured() {
		rep.Status = "local_ready"
		rep.Message = "Cloudflare токен/Zone ID не заданы — активен локальный Host-роутинг и /m/{slug}/ (готов к подключению CF_API_TOKEN + CF_ZONE_ID)."
		for _, s := range slugs {
			rep.Records = append(rep.Records, SyncRecordResult{
				Name:   p.fullRecordName(s),
				Type:   "LOCAL",
				Status: "local_ready",
			})
		}
		return rep
	}

	if recType == "" || target == "" {
		if p.cfg.CFAccountID != "" && p.cfg.CFWorkerService != "" {
			rep.Target = "worker:" + p.cfg.CFWorkerService
			allNames := append([]string{"@", "www"}, slugs...)
			seen := make(map[string]bool)
			for _, s := range allNames {
				full := p.fullRecordName(s)
				if seen[full] || strings.HasPrefix(full, "*.") {
					continue
				}
				seen[full] = true
				id, err := p.attachWorkerCustomDomain(ctx, full)
				if err != nil {
					rep.Records = append(rep.Records, SyncRecordResult{
						Name:   full,
						Type:   "WORKER_DOMAIN",
						Target: p.cfg.CFWorkerService,
						Status: "error",
						Error:  err.Error(),
					})
				} else {
					rep.SyncedCount++
					rep.Records = append(rep.Records, SyncRecordResult{
						Name:     full,
						Type:     "WORKER_DOMAIN",
						Target:   p.cfg.CFWorkerService,
						Status:   "synced",
						RecordID: id,
					})
				}
			}
			if rep.SyncedCount > 0 {
				rep.Status = "synced"
				rep.Message = fmt.Sprintf("Синхронизировано поддоменов Cloudflare Workers (%s): %d", p.cfg.CFWorkerService, rep.SyncedCount)
			} else {
				rep.Status = "local_ready"
				rep.Message = "Не удалось привязать домены через Cloudflare Workers API, активен локальный режим."
			}
			return rep
		}
		rep.Status = "wildcard"
		rep.Message = "Cloudflare Zone подключена (режим wildcard *.drendor.com; задайте CF_TUNNEL_CNAME или CF_TARGET_IP для точечных записей)."
		return rep
	}

	allNames := append([]string{"@", "*"}, slugs...)
	seen := make(map[string]bool)
	for _, s := range allNames {
		full := p.fullRecordName(s)
		if seen[full] {
			continue
		}
		seen[full] = true
		id, err := p.upsertDNSRecord(ctx, full, recType, target, true)
		if err != nil {
			rep.Records = append(rep.Records, SyncRecordResult{
				Name:   full,
				Type:   recType,
				Target: target,
				Status: "error",
				Error:  err.Error(),
			})
		} else {
			rep.SyncedCount++
			rep.Records = append(rep.Records, SyncRecordResult{
				Name:     full,
				Type:     recType,
				Target:   target,
				Status:   "synced",
				RecordID: id,
			})
		}
	}

	if rep.SyncedCount > 0 {
		rep.Status = "synced"
		rep.Message = fmt.Sprintf("Синхронизировано DNS-записей Cloudflare: %d", rep.SyncedCount)
	} else {
		rep.Status = "local_ready"
		rep.Message = "Не удалось связаться с API Cloudflare, используется локальный режим."
	}
	return rep
}

func (p *Provisioner) fullRecordName(slug string) string {
	s := strings.ToLower(strings.TrimSpace(slug))
	switch s {
	case "", "@":
		return p.cfg.BaseDomain
	case "*":
		return "*." + p.cfg.BaseDomain
	default:
		if strings.HasSuffix(s, "."+strings.ToLower(p.cfg.BaseDomain)) {
			return s
		}
		return s + "." + p.cfg.BaseDomain
	}
}

type cfListResp struct {
	Success bool `json:"success"`
	Result  []struct {
		ID string `json:"id"`
	} `json:"result"`
	Errors []struct {
		Message string `json:"message"`
	} `json:"errors"`
}

type cfSingleResp struct {
	Success bool `json:"success"`
	Result  struct {
		ID string `json:"id"`
	} `json:"result"`
	Errors []struct {
		Message string `json:"message"`
	} `json:"errors"`
}

func (p *Provisioner) upsertDNSRecord(ctx context.Context, fullName, recType, content string, proxied bool) (string, error) {
	base := strings.TrimRight(p.BaseURL, "/")
	if base == "" {
		base = DefaultAPIBase
	}

	listURL := fmt.Sprintf("%s/zones/%s/dns_records?name=%s&type=%s", base, url.PathEscape(p.cfg.CFZoneID), url.QueryEscape(fullName), url.QueryEscape(recType))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, listURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+p.cfg.CFAPIToken)
	req.Header.Set("Content-Type", "application/json")

	hc := p.HTTPClient
	if hc == nil {
		hc = http.DefaultClient
	}
	resp, err := hc.Do(req)
	if err != nil {
		return "", err
	}
	rawList, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	resp.Body.Close()

	var listed cfListResp
	if err := json.Unmarshal(rawList, &listed); err != nil {
		return "", err
	}
	if !listed.Success {
		if len(listed.Errors) > 0 {
			return "", fmt.Errorf("cloudflare: %s", listed.Errors[0].Message)
		}
		return "", fmt.Errorf("cloudflare list http %d", resp.StatusCode)
	}

	payload, _ := json.Marshal(map[string]any{
		"type":    recType,
		"name":    fullName,
		"content": content,
		"proxied": proxied,
		"ttl":     1,
	})

	method := http.MethodPost
	writeURL := fmt.Sprintf("%s/zones/%s/dns_records", base, url.PathEscape(p.cfg.CFZoneID))
	if len(listed.Result) > 0 && listed.Result[0].ID != "" {
		method = http.MethodPut
		writeURL = fmt.Sprintf("%s/zones/%s/dns_records/%s", base, url.PathEscape(p.cfg.CFZoneID), url.PathEscape(listed.Result[0].ID))
	}

	wreq, err := http.NewRequestWithContext(ctx, method, writeURL, bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	wreq.Header.Set("Authorization", "Bearer "+p.cfg.CFAPIToken)
	wreq.Header.Set("Content-Type", "application/json")

	wresp, err := hc.Do(wreq)
	if err != nil {
		return "", err
	}
	rawWrite, _ := io.ReadAll(io.LimitReader(wresp.Body, 1<<20))
	wresp.Body.Close()

	var single cfSingleResp
	if err := json.Unmarshal(rawWrite, &single); err != nil {
		return "", err
	}
	if !single.Success {
		if len(single.Errors) > 0 {
			return "", fmt.Errorf("cloudflare upsert: %s", single.Errors[0].Message)
		}
		return "", fmt.Errorf("cloudflare upsert http %d", wresp.StatusCode)
	}
	return single.Result.ID, nil
}

func (p *Provisioner) attachWorkerCustomDomain(ctx context.Context, hostname string) (string, error) {
	base := strings.TrimRight(p.BaseURL, "/")
	if base == "" {
		base = DefaultAPIBase
	}
	endpoint := fmt.Sprintf("%s/accounts/%s/workers/domains", base, url.PathEscape(p.cfg.CFAccountID))
	payload, _ := json.Marshal(map[string]any{
		"environment": "production",
		"hostname":    hostname,
		"service":     p.cfg.CFWorkerService,
		"zone_id":     p.cfg.CFZoneID,
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, endpoint, bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+p.cfg.CFAPIToken)
	req.Header.Set("Content-Type", "application/json")
	hc := p.HTTPClient
	if hc == nil {
		hc = http.DefaultClient
	}
	resp, err := hc.Do(req)
	if err != nil {
		return "", err
	}
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	resp.Body.Close()
	var single cfSingleResp
	if err := json.Unmarshal(raw, &single); err != nil {
		return "", err
	}
	if !single.Success {
		if len(single.Errors) > 0 {
			msg := single.Errors[0].Message
			// Code 100117 means the hostname already has a proxied Cloudflare DNS record, which *.drendor.com/* and drendor.com/* already route!
			if strings.Contains(msg, "already has externally managed DNS") || strings.Contains(string(raw), "100117") {
				return "existing_dns_route", nil
			}
			return "", fmt.Errorf("workers domain: %s", msg)
		}
		return "", fmt.Errorf("workers domain http %d", resp.StatusCode)
	}
	return single.Result.ID, nil
}

func (p *Provisioner) PushMiniAppHTML(ctx context.Context, slug string, html []byte) {
	if p.cfg == nil || p.cfg.EdgeSecret == "" || len(html) == 0 {
		return
	}
	edgeURL := fmt.Sprintf("https://%s/_edge/miniapp/%s", p.cfg.BaseDomain, url.PathEscape(slug))
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, edgeURL, bytes.NewReader(html))
	if err != nil {
		return
	}
	req.Header.Set("X-Edge-Secret", p.cfg.EdgeSecret)
	req.Header.Set("Content-Type", "text/html; charset=utf-8")
	hc := p.HTTPClient
	if hc == nil {
		hc = http.DefaultClient
	}
	resp, err := hc.Do(req)
	if err == nil && resp != nil {
		resp.Body.Close()
	}
}
