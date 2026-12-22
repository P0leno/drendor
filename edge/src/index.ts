export interface Env {
  ASSETS: Fetcher;
  ORIGIN?: Fetcher;
  DRENDOR_KV?: KVNamespace;
  EDGE_SECRET?: string;
  BASE_DOMAIN?: string;
}

const DEFAULT_DEMO_HTML = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <title>Drendor Mini App</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <style>
    :root { --accent: #E11D48; --bg: #0D090B; --card: #1A1215; --text: #FFFFFF; --muted: #A6959B; }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Inter", sans-serif; }
    body { background: var(--bg); color: var(--text); padding: 20px; min-height: 100vh; }
    .hero { background: linear-gradient(145deg, #590616, #B91332, #E11D48); border-radius: 22px; padding: 24px; margin-bottom: 16px; box-shadow: 0 14px 34px rgba(225,29,72,0.28); }
    .badge { display: inline-block; padding: 5px 11px; border-radius: 999px; background: rgba(255,255,255,0.18); font-size: 12px; font-weight: 700; margin-bottom: 10px; }
    h1 { font-size: 24px; font-weight: 800; letter-spacing: -0.03em; margin-bottom: 6px; }
    p { font-size: 14px; line-height: 1.45; opacity: 0.9; }
    .grid { display: grid; gap: 12px; margin-top: 16px; }
    .item { background: var(--card); border: 1px solid rgba(255,255,255,0.08); border-radius: 18px; padding: 16px; display: flex; justify-content: space-between; align-items: center; }
    .price { background: rgba(225,29,72,0.16); color: #FF6B81; font-weight: 700; padding: 6px 12px; border-radius: 999px; font-size: 13px; border: 0; cursor: pointer; }
  </style>
</head>
<body>
  <div class="hero">
    <span class="badge">✦ drendor.com Mini App</span>
    <h1>Витрина в Telegram</h1>
    <p>Мини-приложение развернуто на автоматическом поддомене drendor.com с мгновенной загрузкой на Cloudflare Edge.</p>
  </div>
  <div class="grid">
    <div class="item"><div><b>Pro Подписка</b><div style="font-size:12px;color:var(--muted)">Без рекламы + аналитика</div></div><button class="price" onclick="buy('Pro Подписка · 150 ⭐')">150 ⭐</button></div>
    <div class="item"><div><b>Кастомный поддомен</b><div style="font-size:12px;color:var(--muted)">brand.drendor.com</div></div><button class="price" onclick="buy('Поддомен · 250 ⭐')">250 ⭐</button></div>
    <div class="item"><div><b>Пакет 1 000 ИИ-ответов</b><div style="font-size:12px;color:var(--muted)">Умный консультант 24/7</div></div><button class="price" onclick="buy('1000 ИИ-ответов · 99 ⭐')">99 ⭐</button></div>
  </div>
  <script>
    const tg = window.Telegram && window.Telegram.WebApp;
    if (tg) { tg.ready(); tg.expand(); }
    function buy(item) {
      if (tg && tg.showAlert) tg.showAlert('Выбрано: ' + item);
      else alert('Выбрано: ' + item);
    }
  </script>
</body>
</html>`;

function extractSubdomain(hostname: string, baseDomain: string): string | null {
  const host = hostname.toLowerCase().split(":")[0];
  if (host === baseDomain || host === `www.${baseDomain}` || host === `api.${baseDomain}`) {
    return null;
  }
  if (host.endsWith(`.${baseDomain}`)) {
    const sub = host.slice(0, -(baseDomain.length + 1));
    if (sub && !sub.includes(".")) return sub;
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const baseDomain = env.BASE_DOMAIN || "drendor.com";
    const sub = extractSubdomain(url.hostname, baseDomain);

    // Edge sync endpoint for Go server to push Mini App HTML bundles into KV
    if (url.pathname.startsWith("/_edge/miniapp/") && request.method === "PUT") {
      const secret = request.headers.get("X-Edge-Secret") || "";
      if (!env.EDGE_SECRET || secret !== env.EDGE_SECRET) {
        return new Response(JSON.stringify({ ok: false, error: "unauthorized" }), { status: 401 });
      }
      const slug = url.pathname.replace("/_edge/miniapp/", "").trim().toLowerCase();
      const html = await request.text();
      if (env.DRENDOR_KV && slug) {
        await env.DRENDOR_KV.put(`miniapp:${slug}`, html);
      }
      return new Response(JSON.stringify({ ok: true, slug }), {
        headers: { "content-type": "application/json" },
      });
    }

    // Helper to forward to Docker Origin via Workers VPC Tunnel
    const tryOrigin = async (overridePath?: string): Promise<Response | null> => {
      if (!env.ORIGIN) return null;
      try {
        const targetUrl = new URL(overridePath || url.pathname + url.search, "http://drendor-origin");
        const headers = new Headers(request.headers);
        headers.set("X-Forwarded-Host", url.hostname);
        headers.set("X-Forwarded-Proto", "https");
        const init: RequestInit = {
          method: request.method,
          headers,
          redirect: "manual",
        };
        if (request.method !== "GET" && request.method !== "HEAD") {
          init.body = request.body;
        }
        const ctrl = new AbortController();
        const reqPath = overridePath || url.pathname;
        const timeoutMs = reqPath.startsWith("/api/v1/ai/")
          ? 55000
          : reqPath.startsWith("/api/")
          ? 20000
          : 5000;
        const timer = setTimeout(() => ctrl.abort(), timeoutMs);
        init.signal = ctrl.signal;
        const resp = await env.ORIGIN.fetch(new Request(targetUrl.toString(), init));
        clearTimeout(timer);
        if (resp.status < 520) return resp;
      } catch {
        return null;
      }
      return null;
    };

    // 1. Subdomain Mini App routing (<slug>.drendor.com)
    if (sub) {
      const originResp = await tryOrigin();
      if (originResp && originResp.status !== 404 && originResp.status < 500) {
        return originResp;
      }
      if (env.DRENDOR_KV) {
        const cached = await env.DRENDOR_KV.get(`miniapp:${sub}`);
        if (cached) {
          return new Response(cached, {
            headers: {
              "content-type": "text/html; charset=utf-8",
              "cache-control": "public, max-age=30",
            },
          });
        }
      }
      if (sub === "demo" || sub.startsWith("app-")) {
        return new Response(DEFAULT_DEMO_HTML, {
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      return new Response(DEFAULT_DEMO_HTML.replace("Витрина в Telegram", `${sub}.${baseDomain}`), {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }

    // 2. Path-based Mini App (/m/<slug>/*) or Backend API (/api/*)
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/m/")) {
      const originResp = await tryOrigin();
      if (originResp) return originResp;

      if (url.pathname.startsWith("/m/")) {
        const parts = url.pathname.split("/").filter(Boolean);
        const slug = (parts[1] || "demo").toLowerCase();
        if (env.DRENDOR_KV) {
          const cached = await env.DRENDOR_KV.get(`miniapp:${slug}`);
          if (cached) {
            return new Response(cached, { headers: { "content-type": "text/html; charset=utf-8" } });
          }
        }
        return new Response(DEFAULT_DEMO_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
      }

      return new Response(
        JSON.stringify({ ok: false, detail: "Origin tunnel reconnecting" }),
        { status: 503, headers: { "content-type": "application/json" } }
      );
    }

    // 3. Main SPA static assets on drendor.com
    return env.ASSETS.fetch(request);
  },
};
