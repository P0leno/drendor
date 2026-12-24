package miniapp

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"

	"drendor/server/internal/config"
	"drendor/server/internal/store"
)

var (
	reValidSlug = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$`)
	reservedSlugs = map[string]bool{
		"www": true, "api": true, "admin": true, "panel": true,
		"studio": true, "mail": true, "smtp": true, "imap": true,
		"cdn": true, "static": true, "assets": true, "ns1": true,
		"ns2": true, "ftp": true, "ssh": true, "webhooks": true,
		"webhook": true, "auth": true, "login": true, "billing": true,
	}
)

type Service struct {
	cfg   *config.Config
	store *store.Store
}

func NewService(cfg *config.Config, st *store.Store) *Service {
	return &Service{cfg: cfg, store: st}
}

func ValidateSubdomainSlug(slug string) (string, string) {
	s := strings.ToLower(strings.TrimSpace(slug))
	if s == "" {
		return "", "Введите имя поддомена"
	}
	if len(s) < 3 {
		return s, "Минимум 3 символа (a-z, 0-9, дефис)"
	}
	if len(s) > 32 {
		return s, "Максимум 32 символа"
	}
	if !reValidSlug.MatchString(s) || strings.Contains(s, "--") {
		return s, "Допустимы только латинские буквы a-z, цифры 0-9 и одиночный дефис"
	}
	if reservedSlugs[s] {
		return s, "Этот системный поддомен зарезервирован платформой"
	}
	return s, ""
}

func (s *Service) AppDir(slug string) string {
	return filepath.Join(s.store.DataDir(), "miniapps", slug)
}

func (s *Service) RenderToDisk(app *store.MiniApp) error {
	dir := s.AppDir(app.Slug)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	html := RenderTemplateHTML(app)
	return os.WriteFile(filepath.Join(dir, "index.html"), []byte(html), 0o644)
}

const (
	maxUploadBytes       = 25 << 20 // 25 MB
	maxExtractedZipFiles = 200
)

func (s *Service) ExtractUpload(slug, filename string, data []byte) (int, error) {
	if len(data) == 0 {
		return 0, fmt.Errorf("пустой файл")
	}
	if len(data) > maxUploadBytes {
		return 0, fmt.Errorf("файл превышает лимит 25 МБ")
	}

	dir := s.AppDir(slug)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return 0, err
	}

	lowerName := strings.ToLower(strings.TrimSpace(filename))
	if strings.HasSuffix(lowerName, ".html") || strings.HasSuffix(lowerName, ".htm") || (!strings.HasSuffix(lowerName, ".zip") && bytes.Contains(data[:minInt(len(data), 512)], []byte("<html"))) {
		if err := os.WriteFile(filepath.Join(dir, "index.html"), data, 0o644); err != nil {
			return 0, err
		}
		return 1, nil
	}

	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return 0, fmt.Errorf("некорректный архив .zip или .html файл: %w", err)
	}
	if len(zr.File) > maxExtractedZipFiles {
		return 0, fmt.Errorf("слишком много файлов в архиве (макс. %d)", maxExtractedZipFiles)
	}

	// Clean existing directory cleanly via staging directory
	stageDir := dir + ".stage_" + store.RandomHex(4)
	if err := os.MkdirAll(stageDir, 0o755); err != nil {
		return 0, err
	}
	defer func() { _ = os.RemoveAll(stageDir) }()

	// Detect optional single top-level wrapper folder (e.g. dist/index.html)
	prefixToStrip := detectSingleRootFolder(zr.File)

	var totalWritten int64
	filesCount := 0

	for _, zf := range zr.File {
		relName := strings.TrimLeft(filepath.ToSlash(zf.Name), "/")
		if prefixToStrip != "" && strings.HasPrefix(relName, prefixToStrip) {
			relName = strings.TrimPrefix(relName, prefixToStrip)
		}
		if relName == "" || strings.HasPrefix(relName, "__MACOSX") || strings.HasSuffix(relName, ".DS_Store") {
			continue
		}

		cleanRel := filepath.Clean(filepath.FromSlash(relName))
		if cleanRel == "." || strings.HasPrefix(cleanRel, "..") || filepath.IsAbs(cleanRel) {
			return 0, fmt.Errorf("небезопасный путь в архиве: %s", zf.Name)
		}

		destPath := filepath.Join(stageDir, cleanRel)
		if !strings.HasPrefix(destPath, filepath.Clean(stageDir)+string(os.PathSeparator)) {
			return 0, fmt.Errorf("попытка выхода за пределы директории: %s", zf.Name)
		}

		if zf.FileInfo().IsDir() {
			if err := os.MkdirAll(destPath, 0o755); err != nil {
				return 0, err
			}
			continue
		}

		if err := os.MkdirAll(filepath.Dir(destPath), 0o755); err != nil {
			return 0, err
		}

		rc, err := zf.Open()
		if err != nil {
			return 0, err
		}
		limited := io.LimitReader(rc, maxUploadBytes-totalWritten+1)
		content, readErr := io.ReadAll(limited)
		rc.Close()
		if readErr != nil {
			return 0, readErr
		}
		totalWritten += int64(len(content))
		if totalWritten > maxUploadBytes {
			return 0, fmt.Errorf("распакованный размер превышает 25 МБ")
		}
		if err := os.WriteFile(destPath, content, 0o644); err != nil {
			return 0, err
		}
		filesCount++
	}

	if _, err := os.Stat(filepath.Join(stageDir, "index.html")); err != nil {
		return 0, fmt.Errorf("в архиве должен присутствовать файл index.html")
	}

	_ = os.RemoveAll(dir)
	if err := os.Rename(stageDir, dir); err != nil {
		return 0, err
	}
	return filesCount, nil
}

func detectSingleRootFolder(files []*zip.File) string {
	// If root already has index.html, don't strip anything.
	for _, f := range files {
		p := strings.TrimLeft(filepath.ToSlash(f.Name), "/")
		if p == "index.html" {
			return ""
		}
	}
	rootDir := ""
	for _, f := range files {
		p := strings.TrimLeft(filepath.ToSlash(f.Name), "/")
		if p == "" || strings.HasPrefix(p, "__MACOSX") {
			continue
		}
		idx := strings.IndexByte(p, '/')
		if idx <= 0 {
			return ""
		}
		first := p[:idx+1]
		if rootDir == "" {
			rootDir = first
		} else if rootDir != first {
			return ""
		}
	}
	return rootDir
}

func (s *Service) ServeStatic(w http.ResponseWriter, r *http.Request, slug, subPath string) {
	slug = strings.ToLower(strings.TrimSpace(slug))
	app, exists := s.store.GetMiniAppBySlug(slug)
	dir := s.AppDir(slug)

	if _, err := os.Stat(filepath.Join(dir, "index.html")); os.IsNotExist(err) {
		if exists {
			_ = s.RenderToDisk(app)
		} else {
			http.Error(w, "Mini App not found", http.StatusNotFound)
			return
		}
	}

	cleanSub := strings.TrimLeft(path.Clean("/"+subPath), "/")
	if cleanSub == "" || cleanSub == "." {
		cleanSub = "index.html"
		s.store.IncrementMiniAppVisit(slug)
	}

	fullPath := filepath.Join(dir, filepath.FromSlash(cleanSub))
	if !strings.HasPrefix(fullPath, filepath.Clean(dir)+string(os.PathSeparator)) {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}

	info, err := os.Stat(fullPath)
	if err != nil || info.IsDir() {
		// SPA fallback to index.html for extensionless routes
		if path.Ext(cleanSub) == "" {
			fullPath = filepath.Join(dir, "index.html")
		} else {
			http.Error(w, "File not found", http.StatusNotFound)
			return
		}
	}

	ext := strings.ToLower(filepath.Ext(fullPath))
	if ct := mime.TypeByExtension(ext); ct != "" {
		w.Header().Set("Content-Type", ct)
	} else if ext == ".html" {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
	}

	// Security headers: block MIME sniffing, unauthorized framing & hardware APIs
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
	w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
	w.Header().Set("Content-Security-Policy", "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org https://drendor.com https://*.drendor.com;")

	// For bot-bound HTML MiniApps, inject cryptographic Telegram initData gate unless preview=1
	if ext == ".html" && exists && app != nil && strings.TrimSpace(app.BotID) != "" && r.URL.Query().Get("preview") != "1" {
		if raw, rErr := os.ReadFile(fullPath); rErr == nil {
			botUsername := ""
			if b, bOk := s.store.GetBot(app.BotID); bOk {
				botUsername = b.Username
			}
			htmlStr := string(raw)
			if !strings.Contains(strings.ToLower(htmlStr), "telegram-web-app.js") {
				tgScript := `<script src="https://telegram.org/js/telegram-web-app.js"></script>`
				if hIdx := strings.Index(strings.ToLower(htmlStr), "</head>"); hIdx >= 0 {
					htmlStr = htmlStr[:hIdx] + tgScript + htmlStr[hIdx:]
				} else {
					htmlStr = tgScript + htmlStr
				}
			}
			gate := buildTelegramInitDataGateScript(slug, botUsername)
			if idx := strings.LastIndex(strings.ToLower(htmlStr), "</body>"); idx >= 0 {
				htmlStr = htmlStr[:idx] + gate + htmlStr[idx:]
			} else {
				htmlStr += gate
			}
			w.Header().Set("Cache-Control", "no-store")
			_, _ = w.Write([]byte(htmlStr))
			return
		}
	}

	http.ServeFile(w, r, fullPath)
}

func buildTelegramInitDataGateScript(slug, botUsername string) string {
	openLink := "https://t.me/"
	if botUsername != "" {
		openLink = fmt.Sprintf("https://t.me/%s?startapp=%s", botUsername, slug)
	}
	return fmt.Sprintf(`<script>(function(){
  var overlay = document.createElement('div');
  overlay.id = 'dr-tg-gate';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#080708;color:#f5f2ef;display:flex;align-items:center;justify-content:center;padding:24px;font-family:-apple-system,BlinkMacSystemFont,Inter,sans-serif;text-align:center;';
  overlay.innerHTML = '<div style="max-width:340px;padding:28px 22px;border-radius:20px;background:#131113;border:1px solid rgba(255,255,255,0.10);"><div id="dr-tg-gate-title" style="font-size:17px;font-weight:700;margin-bottom:8px;">Проверка Telegram...</div><p id="dr-tg-gate-msg" style="margin:0 0 18px;font-size:13.5px;line-height:1.5;color:#9b9498;">Подтверждаем криптографическую подпись Telegram initData.</p><a id="dr-tg-gate-btn" href="%s" style="display:none;align-items:center;justify-content:center;padding:11px 20px;border-radius:999px;background:#e11d48;color:#fff;font-size:13.5px;font-weight:600;text-decoration:none;">Открыть в Telegram</a></div>';
  document.body.appendChild(overlay);

  function showBlocked(title, msg) {
    var t = document.getElementById('dr-tg-gate-title');
    var m = document.getElementById('dr-tg-gate-msg');
    var b = document.getElementById('dr-tg-gate-btn');
    if (t) t.textContent = title;
    if (m) m.textContent = msg;
    if (b) b.style.display = 'inline-flex';
  }

  function extractInitData() {
    try {
      var tg = window.Telegram && window.Telegram.WebApp;
      if (tg && typeof tg.initData === 'string' && tg.initData.trim()) {
        return tg.initData.trim();
      }
    } catch (_) {}
    try {
      var hash = (window.location.hash || '').replace(/^#/, '');
      if (hash) {
        var hp = new URLSearchParams(hash);
        var fromHash = hp.get('tgWebAppData');
        if (fromHash && fromHash.trim()) return fromHash.trim();
      }
    } catch (_) {}
    try {
      var sp = new URLSearchParams(window.location.search || '');
      var fromSearch = sp.get('tgWebAppData');
      if (fromSearch && fromSearch.trim()) return fromSearch.trim();
    } catch (_) {}
    try {
      var raw = sessionStorage.getItem('__telegram__initParams');
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed.tgWebAppData === 'string' && parsed.tgWebAppData.trim()) {
          return parsed.tgWebAppData.trim();
        }
      }
    } catch (_) {}
    return '';
  }

  var verified = false;
  function attempt(tryNum) {
    if (verified) return;
    var initData = extractInitData();
    if (!initData) {
      if (tryNum < 4) {
        setTimeout(function(){ attempt(tryNum + 1); }, tryNum === 0 ? 120 : 350);
        return;
      }
      showBlocked(
        'Доступ только через Telegram',
        'Откройте Mini App через кнопку Web App внутри бота — обычная ссылка в браузере не передаёт Telegram initData.'
      );
      return;
    }
    try {
      if (window.Telegram && window.Telegram.WebApp) {
        window.Telegram.WebApp.ready();
        window.Telegram.WebApp.expand();
      }
    } catch (_) {}
    fetch('/api/v1/miniapps/%s/verify-init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ init_data: initData })
    }).then(function(r){
      return r.json().then(function(j){ return { ok: r.ok, body: j }; });
    }).then(function(res){
      if (res.ok && res.body && res.body.ok) {
        verified = true;
        window.__DRENDOR_TG_USER__ = res.body.user || null;
        overlay.remove();
      } else {
        var detail = (res.body && (res.body.detail || res.body.error)) || 'Недействительная подпись Telegram initData.';
        showBlocked('Подпись Telegram не прошла проверку', detail);
      }
    }).catch(function(){
      showBlocked('Ошибка проверки Telegram', 'Не удалось связаться с сервером проверки. Попробуйте открыть приложение заново.');
    });
  }
  attempt(0);
})();</script>`, openLink, slug)
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
