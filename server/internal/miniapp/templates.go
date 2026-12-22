package miniapp

import (
	"encoding/json"
	"fmt"
	"html"
	"strings"

	"drendor/server/internal/store"
)

// RenderTemplateHTML returns either the user's bespoke AI/custom HTML or one of 12 Apple OLED/Light TMA templates.
func RenderTemplateHTML(app *store.MiniApp) string {
	if strings.TrimSpace(app.HTMLContent) != "" &&
		(app.TemplateID == "custom_html" || app.TemplateID == "ai_custom" || strings.Contains(strings.ToLower(app.HTMLContent), "<html")) {
		return app.HTMLContent
	}

	cfgJSON, _ := json.Marshal(app.Config)
	if len(cfgJSON) == 0 || string(cfgJSON) == "null" {
		cfgJSON = []byte("{}")
	}
	safeTitle := html.EscapeString(app.Title)
	if safeTitle == "" {
		safeTitle = "Drendor Mini App"
	}

	mode := strings.ToLower(strings.TrimSpace(app.TemplateID))
	switch mode {
	case "shop", "vpn", "case", "referral", "food", "booking", "course", "club", "donate", "tickets", "bio", "wheel":
		return renderAppleMinimalTMA(safeTitle, mode, string(cfgJSON))
	default:
		return renderAppleMinimalTMA(safeTitle, "shop", string(cfgJSON))
	}
}

// renderAppleMinimalTMA generates a refractive Liquid Glass Telegram Mini App supporting 12 formats
// (shop, vpn, case, referral, food, booking, course, club, donate, tickets, bio, wheel) with
// aurora/snow/grain FX, physics confetti, 8-step scroll blur, orbiting borderRadial CTAs, and Telegram WebApp SDK.
func renderAppleMinimalTMA(title, mode, configJSON string) string {
	return fmt.Sprintf(`<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"/>
<title>%s</title>
<script async src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
@property --gx{syntax:'<percentage>';initial-value:100%%;inherits:true;}
@property --gy{syntax:'<percentage>';initial-value:50%%;inherits:true;}
@keyframes brOrbit{0%%{--gx:100%%;--gy:50%%}25%%{--gx:100%%;--gy:100%%}50%%{--gx:0%%;--gy:100%%}75%%{--gx:0%%;--gy:0%%}100%%{--gx:100%%;--gy:50%%}}
@keyframes auroraDrift{0%%,100%%{transform:translate3d(0,0,0) scale(1)}50%%{transform:translate3d(-6%%,4%%,0) scale(1.12)}}
@keyframes sheenSweep{0%%{transform:translateX(-140%%) skewX(-18deg)}55%%,100%%{transform:translateX(260%%) skewX(-18deg)}}
@keyframes floatUp{0%%{opacity:1;transform:translate(-50%%,0) scale(1)}100%%{opacity:0;transform:translate(-50%%,-56px) scale(1.25)}}
@keyframes pulseGlow{0%%,100%%{box-shadow:0 0 0 0 rgba(200,14,50,0.45),0 16px 40px rgba(0,0,0,0.45)}50%%{box-shadow:0 0 0 14px rgba(200,14,50,0),0 20px 50px rgba(200,14,50,0.34)}}
@keyframes viewIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
:root{
  --bg:#080c12;--tile:#151d24;--raised:#1d2730;--surface:#26323d;
  --surface-background:#171F26;--surface-background-rgb:23,31,38;
  --shadow-S:0px 1px 2px 0px rgba(13,22,31,0.72);--shadow-M:0px 8px 32px 0px #0D161F;
  --glass-rim:linear-gradient(126deg,#fff 13.07%%,rgba(255,255,255,.2) 25%%,rgba(255,255,255,.2) 75%%,#fff 87.38%%);
  --glass-blend:overlay;
  --ink:rgba(250,252,255,0.93);--muted:rgba(250,252,255,0.66);--faint:#5c6b78;
  --border:rgba(250,252,255,0.1);--border-strong:rgba(250,252,255,0.18);
  --dock-pill:rgba(255,255,255,0.14);
  --cta:#f5f5f7;--cta-ink:#111111;--accent:#c80e32;--green:#30d158;--gold:#f59e0b;--epic:#a855f7;--rare:#008df2;
  --tg-theme-bg-color:var(--bg) !important;
  --tg-theme-secondary-bg-color:var(--bg) !important;
  --tg-theme-text-color:var(--ink) !important;
}
[data-tma-theme="light"]{
  --bg:#edf1f5;--tile:#ffffff;--raised:#e8eef4;--surface:#dce4ed;
  --surface-background:#ffffff;--surface-background-rgb:255,255,255;
  --shadow-S:0px 1px 2px 0px rgba(13,22,31,0.09);--shadow-M:0px 8px 28px 0px rgba(13,22,31,0.09);
  --glass-rim:linear-gradient(126deg,#ffffff 13.07%%,rgba(13,22,31,0.16) 26%%,rgba(13,22,31,0.12) 74%%,#ffffff 87.38%%);
  --glass-blend:normal;
  --ink:#14191f;--muted:rgba(20,25,31,0.66);--faint:#8e99a6;
  --border:rgba(13,22,31,0.09);--border-strong:rgba(13,22,31,0.15);
  --dock-pill:rgba(13,22,31,0.08);
  --cta:#14191f;--cta-ink:#ffffff;--green:#1f7a36;
}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}
html,body{margin:0;padding:0;min-height:100dvh;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","SF Pro Display",system-ui,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden;}
body{padding:0 16px calc(108px + env(safe-area-inset-bottom,0px));position:relative;}
button,input{font-family:inherit;touch-action:manipulation;}
.fx-bg{position:fixed;inset:-18%%;z-index:0;pointer-events:none;transition:opacity .3s ease;}
[data-tma-fx="aurora"] .fx-bg{background:radial-gradient(52%% 44%% at 16%% 12%%,color-mix(in srgb,var(--accent) 34%%,transparent) 0%%,transparent 70%%),radial-gradient(50%% 42%% at 88%% 22%%,rgba(0,141,242,0.22) 0%%,transparent 72%%),radial-gradient(46%% 42%% at 50%% 88%%,color-mix(in srgb,var(--accent) 22%%,transparent) 0%%,transparent 74%%);animation:auroraDrift 16s ease-in-out infinite;}
[data-tma-fx="snow"] .fx-bg{background:radial-gradient(60%% 44%% at 50%% 0%%,rgba(148,197,255,0.20) 0%%,transparent 72%%),radial-gradient(45%% 40%% at 84%% 78%%,color-mix(in srgb,var(--accent) 18%%,transparent) 0%%,transparent 70%%);}
[data-tma-fx="grain"] .fx-bg{background:radial-gradient(58%% 46%% at 82%% 14%%,color-mix(in srgb,var(--accent) 26%%,transparent) 0%%,transparent 68%%),radial-gradient(50%% 46%% at 18%% 82%%,rgba(124,58,237,0.18) 0%%,transparent 72%%);}
[data-tma-fx="grain"] .fx-bg::after{content:"";position:absolute;inset:0;opacity:.08;background-image:radial-gradient(rgba(255,255,255,0.9) 0.7px,transparent 0.7px);background-size:6px 6px;}
[data-tma-fx="clean"] .fx-bg{opacity:0;}
canvas#fxCanvas,canvas#confettiCanvas{position:fixed;inset:0;width:100%%;height:100%%;pointer-events:none;}
canvas#fxCanvas{z-index:1;}
canvas#confettiCanvas{z-index:120;}
.tma-topblur{position:sticky;top:0;z-index:35;margin:0 -16px 10px;padding:12px 16px 10px;transition:background .22s ease,backdrop-filter .22s ease,border-color .22s ease;border-bottom:0.5px solid transparent;}
.tma-topblur.scrolled{background:rgba(var(--surface-background-rgb),0.74);-webkit-backdrop-filter:blur(22px) saturate(180%%);backdrop-filter:blur(22px) saturate(180%%);border-bottom-color:var(--border);}
.head{display:flex;align-items:center;justify-content:space-between;gap:10px;position:relative;z-index:2;}
.brand-btn{border:0;background:transparent;color:var(--ink);padding:0;display:inline-flex;align-items:center;gap:7px;cursor:pointer;min-width:0;}
.brand-dot{width:9px;height:9px;border-radius:50%%;background:var(--accent);box-shadow:0 0 12px var(--accent);flex-shrink:0;}
.brand{font-size:19px;font-weight:750;letter-spacing:-0.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
main{position:relative;z-index:2;}
.glass-box{position:relative;box-shadow:var(--shadow-M),var(--shadow-S);border:0;-webkit-backdrop-filter:blur(22px) saturate(180%%);backdrop-filter:blur(22px) saturate(180%%);background:linear-gradient(90deg,var(--surface-background) 0%%,rgba(var(--surface-background-rgb),.94) 17%%,rgba(var(--surface-background-rgb),.78) 50%%,rgba(var(--surface-background-rgb),.94) 83%%,var(--surface-background) 100%%);}
.glass-box::before{content:"";position:absolute;inset:0;width:100%%;height:100%%;border:1px solid transparent;border-radius:inherit;pointer-events:none;background:var(--glass-rim) border-box;mix-blend-mode:var(--glass-blend);-webkit-mask:linear-gradient(#fff 0,#fff 0) padding-box,linear-gradient(#fff 0,#fff 0);mask:linear-gradient(#fff 0,#fff 0) padding-box exclude,linear-gradient(#fff 0,#fff 0);-webkit-mask-composite:destination-out;mask-composite:exclude;}
[data-tma-cards="bento"] .tile,[data-tma-cards="bento"] .row-card,[data-tma-cards="bento"] .btile{background:var(--tile);border:1px solid var(--border-strong);box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;}
[data-tma-cards="bento"] .tile::before,[data-tma-cards="bento"] .row-card::before,[data-tma-cards="bento"] .btile::before{display:none;}
[data-tma-cards="paper"] .hero,[data-tma-cards="paper"] .tile,[data-tma-cards="paper"] .row-card{background-image:repeating-linear-gradient(45deg,rgba(255,255,255,0.025) 0 2px,transparent 2px 8px);}
.head-pill{height:30px;padding:0 12px;border-radius:999px;color:var(--ink);font-size:12px;font-weight:650;font-variant-numeric:tabular-nums;display:inline-flex;align-items:center;gap:6px;flex-shrink:0;cursor:pointer;transition:transform .12s ease;}
.head-pill:active{transform:scale(0.94);}
.hero{position:relative;overflow:hidden;border-radius:24px;padding:18px;margin-bottom:12px;}
.hero::after{content:"";position:absolute;inset-block:0;left:0;width:42%%;pointer-events:none;background:linear-gradient(90deg,transparent,rgba(255,255,255,0.11),transparent);animation:sheenSweep 7.5s ease-in-out infinite;}
.hero-pass{background:linear-gradient(135deg,#1b222c 0%%,#10151c 56%%,color-mix(in srgb,var(--accent) 44%%,#10151c) 100%%) !important;color:#f5f5f7;}
.kicker{font-size:10px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--muted);margin-bottom:5px;}
.hero-pass .kicker,.hero-pass p{color:rgba(245,245,247,0.76);}
.hero h1{margin:0 0 5px;font-size:21px;font-weight:750;letter-spacing:-0.03em;line-height:1.15;}
.hero p{margin:0;font-size:13px;color:var(--muted);line-height:1.45;}
.bar-track{height:7px;border-radius:999px;background:var(--raised);overflow:hidden;margin-top:12px;}
.bar-fill{height:100%%;border-radius:999px;background:linear-gradient(90deg,var(--accent),color-mix(in srgb,var(--accent) 60%%,#fff));transition:width .35s cubic-bezier(.32,.72,0,1);}
.bar-meta{display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted);margin-top:6px;font-variant-numeric:tabular-nums;}
.search-wrap{position:relative;margin-top:12px;}
.search-wrap svg{position:absolute;left:11px;top:50%%;transform:translateY(-50%%);color:var(--muted);pointer-events:none;}
.search{width:100%%;height:38px;padding:0 12px 0 34px;border-radius:12px;border:1px solid var(--border-strong);background:rgba(var(--surface-background-rgb),0.55);color:var(--ink);font-size:13.5px;outline:none;}
.chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:10px;scrollbar-width:none;}
.chips::-webkit-scrollbar{display:none;}
.chip{height:30px;padding:0 12px;border-radius:999px;border:1px solid var(--border-strong);background:rgba(var(--surface-background-rgb),0.72);color:var(--muted);font-size:12px;font-weight:600;white-space:nowrap;cursor:pointer;flex-shrink:0;}
.chip.active{background:var(--accent);color:#fff;border-color:transparent;}
.days{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-bottom:12px;}
.day-btn{padding:8px 4px;border-radius:14px;border:1px solid var(--border);background:rgba(var(--surface-background-rgb),0.75);color:var(--ink);display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;font-variant-numeric:tabular-nums;}
.day-btn span{font-size:10.5px;color:var(--muted);}
.day-btn strong{font-size:14px;font-weight:700;}
.day-btn.active{background:var(--accent);border-color:transparent;color:#ffffff;}
.day-btn.active span{color:rgba(255,255,255,0.85);}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}
.tile{border-radius:21px;padding:13px;color:var(--ink);text-align:left;cursor:pointer;display:flex;flex-direction:column;justify-content:space-between;min-height:146px;transition:transform .16s cubic-bezier(.32,.72,0,1);overflow:hidden;}
.tile:active{transform:scale(0.96);}
.tile-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;gap:4px;}
.icon-box{width:34px;height:34px;border-radius:11px;background:rgba(var(--surface-background-rgb),0.7);border:0.5px solid var(--border-strong);display:grid;place-items:center;color:var(--ink);flex-shrink:0;}
.tag{font-size:10.5px;font-weight:650;padding:3px 8px;border-radius:999px;background:rgba(255,255,255,0.08);color:var(--muted);white-space:nowrap;}
[data-tma-theme="light"] .tag{background:rgba(13,22,31,0.07);}
.tag-green{background:rgba(48,209,88,0.16) !important;color:var(--green) !important;}
.tag-mythic{background:rgba(245,158,11,0.18) !important;color:#fbbf24 !important;}
.tag-epic{background:rgba(168,85,247,0.18) !important;color:#c084fc !important;}
.tag-rare{background:rgba(0,141,242,0.18) !important;color:#38bdf8 !important;}
.stock-bar{height:3px;border-radius:99px;background:rgba(255,255,255,0.08);overflow:hidden;margin-top:8px;}
.stock-bar i{display:block;height:100%%;background:linear-gradient(90deg,var(--gold),var(--accent));border-radius:99px;}
.t-name{font-size:13.5px;font-weight:650;letter-spacing:-0.015em;line-height:1.25;margin-bottom:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.t-price{font-size:15px;font-weight:750;letter-spacing:-0.02em;font-variant-numeric:tabular-nums;}
.t-unit{font-size:11px;font-weight:500;color:var(--muted);}
.list{display:flex;flex-direction:column;gap:8px;}
.row-card{border-radius:18px;padding:13px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;color:var(--ink);text-align:left;cursor:pointer;width:100%%;transition:transform .14s ease;}
.row-card:active{transform:scale(0.98);}
.ping-dot{width:7px;height:7px;border-radius:50%%;background:var(--green);box-shadow:0 0 8px var(--green);display:inline-block;margin-right:5px;}
.slots{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin:10px 0 14px;}
.slot{height:38px;border-radius:11px;border:1px solid var(--border);background:rgba(var(--surface-background-rgb),0.7);color:var(--ink);font-size:13px;font-weight:600;font-variant-numeric:tabular-nums;cursor:pointer;}
.slot.active{background:var(--accent);color:#fff;border-color:transparent;}
.streak{display:grid;grid-template-columns:repeat(7,1fr);gap:5px;margin:10px 0 12px;}
.st-day{padding:7px 2px;border-radius:10px;background:var(--raised);font-size:10px;font-weight:700;color:var(--muted);text-align:center;}
.st-day.done{background:var(--accent);color:#ffffff;}
.wheel-stage{display:flex;flex-direction:column;align-items:center;padding:20px 14px;border-radius:24px;text-align:center;}
.wheel-ring{width:176px;height:176px;border-radius:50%%;border:2px solid var(--border-strong);background:conic-gradient(from 0deg,var(--raised) 0 60deg,var(--tile) 60deg 120deg,var(--raised) 120deg 180deg,var(--tile) 180deg 240deg,var(--raised) 240deg 300deg,var(--tile) 300deg 360deg);display:grid;place-items:center;margin:12px 0 14px;transition:transform 2.6s cubic-bezier(.16,1,.24,1);}
.wheel-core{width:58px;height:58px;border-radius:50%%;background:var(--bg);border:1.5px solid var(--accent);display:grid;place-items:center;font-size:10.5px;font-weight:750;}
.wheel-ptr{width:10px;height:10px;border-radius:50%%;background:var(--accent);margin-bottom:-6px;z-index:2;}
.reel-box{position:relative;width:100%%;overflow:hidden;border-radius:18px;padding:12px 0;background:rgba(0,0,0,0.28);border:1px solid var(--border-strong);margin:12px 0 14px;}
.reel-needle{position:absolute;top:0;bottom:0;left:50%%;width:2px;background:var(--accent);box-shadow:0 0 12px var(--accent);z-index:4;transform:translateX(-50%%);}
.reel-track{display:flex;gap:8px;padding-left:50%%;transform:translateX(-170px);transition:transform 3.1s cubic-bezier(.12,.84,.18,1);}
.reel-card{width:108px;flex-shrink:0;border-radius:14px;padding:10px 8px;background:var(--tile);border:1px solid var(--border-strong);text-align:center;display:flex;flex-direction:column;gap:5px;align-items:center;}
.reel-card.r-mythic{border-color:#fbbf24;}
.reel-card.r-epic{border-color:#c084fc;}
.reel-card.r-rare{border-color:#38bdf8;}
.tap-wrap{position:relative;display:flex;flex-direction:column;align-items:center;padding:18px 14px;border-radius:24px;text-align:center;margin-bottom:12px;}
.tap-orb{width:154px;height:154px;border-radius:50%%;border:2px solid rgba(255,255,255,0.26);background:radial-gradient(circle at 32%% 28%%,#ff6b8b 0%%,var(--accent) 46%%,#4c0519 100%%);color:#fff;font-size:26px;font-weight:800;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;margin:12px 0;animation:pulseGlow 2.4s ease-in-out infinite;transition:transform 85ms ease-out;}
.tap-orb:active{transform:scale(0.91);}
.tap-pop{position:fixed;font-size:18px;font-weight:800;color:#fff;text-shadow:0 2px 10px var(--accent);pointer-events:none;z-index:130;animation:floatUp .65s ease-out forwards;}
.bento{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-bottom:10px;}
.btile{border-radius:20px;padding:14px;}
.bval{font-size:20px;font-weight:750;letter-spacing:-0.03em;font-variant-numeric:tabular-nums;}
.blbl{font-size:11.5px;color:var(--muted);margin-top:2px;}
.qr-pass{border-radius:22px;padding:18px;text-align:center;margin-bottom:10px;}
.qr-grid{width:116px;height:116px;margin:10px auto;padding:10px;background:#ffffff;border-radius:14px;display:grid;grid-template-columns:repeat(7,1fr);gap:2px;}
.qr-grid i{display:block;border-radius:1.5px;background:#111111;}
.qr-grid i.w{background:transparent;}
.view{display:none;}
.view.active{display:block;animation:viewIn .24s cubic-bezier(.32,.72,0,1);}
.dock-wrap{position:fixed;inset-inline:0;bottom:0;z-index:40;display:flex;justify-content:center;padding:8px 16px calc(env(safe-area-inset-bottom,0px) + 12px);pointer-events:none;}
.dock-row{pointer-events:auto;display:flex;align-items:center;gap:8px;width:100%%;max-width:348px;}
.dock-pill,.dock-profile,.head-pill{position:relative;box-shadow:var(--shadow-M),var(--shadow-S);border:0;-webkit-backdrop-filter:blur(24px) saturate(185%%);backdrop-filter:blur(24px) saturate(185%%);background:linear-gradient(90deg,var(--surface-background) 0%%,rgba(var(--surface-background-rgb),.95) 16.77%%,rgba(var(--surface-background-rgb),.8) 33.54%%,rgba(var(--surface-background-rgb),.7) 50.31%%,rgba(var(--surface-background-rgb),.8) 67.08%%,rgba(var(--surface-background-rgb),.9) 83.85%%,var(--surface-background) 100.62%%);}
.dock-pill::before,.dock-profile::before,.head-pill::before{content:"";position:absolute;inset:0;width:100%%;height:100%%;border:1px solid transparent;border-radius:999px;pointer-events:none;background:var(--glass-rim) border-box;mix-blend-mode:var(--glass-blend);-webkit-mask:linear-gradient(#fff 0,#fff 0) padding-box,linear-gradient(#fff 0,#fff 0);mask:linear-gradient(#fff 0,#fff 0) padding-box exclude,linear-gradient(#fff 0,#fff 0);-webkit-mask-composite:destination-out;mask-composite:exclude;}
.dock-pill{flex:1;display:grid;grid-template-columns:repeat(3,1fr);padding:4px;border-radius:999px;}
.dbtn{height:44px;border:0;border-radius:999px;background:transparent;color:var(--muted);font-size:11px;font-weight:600;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:pointer;}
.dbtn.active{background:var(--dock-pill);color:var(--ink);}
.dock-profile{width:52px;height:52px;flex-shrink:0;border-radius:50%%;color:var(--muted);display:grid;place-items:center;cursor:pointer;}
.dock-profile.active{color:var(--ink);}
.sheet-bg{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,0.58);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);opacity:0;pointer-events:none;transition:opacity .24s ease;display:flex;align-items:flex-end;justify-content:center;}
.sheet-bg.open{opacity:1;pointer-events:auto;}
.sheet{width:100%%;max-width:440px;border-radius:28px 28px 0 0;padding:10px 18px calc(24px + env(safe-area-inset-bottom,0px));transform:translateY(100%%);transition:transform .38s cubic-bezier(.32,.72,0,1);}
.sheet-bg.open .sheet{transform:translateY(0);}
.handle{width:36px;height:4px;border-radius:99px;background:var(--border-strong);margin:0 auto 14px;}
.quote{position:relative;overflow:hidden;border-radius:12px;background:rgba(var(--surface-background-rgb),0.55);border:0.5px solid var(--border);padding:10px 12px 10px 14px;font-size:12.5px;color:var(--muted);line-height:1.45;margin-bottom:14px;}
.quote::before{content:"";position:absolute;inset-block:0;left:0;width:3px;background:var(--accent);}
.stepper{display:inline-flex;align-items:center;gap:10px;height:44px;padding:0 12px;border-radius:14px;background:rgba(var(--surface-background-rgb),0.75);border:1px solid var(--border-strong);}
.stepper button{border:0;background:transparent;color:var(--ink);font-size:17px;font-weight:600;width:22px;cursor:pointer;}
.cta{position:relative;width:100%%;height:44px;border:1px solid transparent;border-radius:15px;background:var(--cta);color:var(--cta-ink);font-size:14.5px;font-weight:650;cursor:pointer;}
.cta-accent{background:linear-gradient(90deg,color-mix(in srgb,var(--accent) 88%%,#000) 0%%,var(--accent) 50%%,color-mix(in srgb,var(--accent) 88%%,#000) 100%%);color:#ffffff;--gx:100%%;--gy:50%%;}
.cta-accent::before{content:"";position:absolute;top:-1px;left:-1px;width:calc(100%% + 2px);height:calc(100%% + 2px);border-radius:inherit;padding:1px;pointer-events:none;mix-blend-mode:overlay;background:radial-gradient(ellipse at var(--gx) var(--gy),rgba(255,255,255,0.48) 0%%,rgba(255,255,255,0.16) 12%%,transparent 42%%);-webkit-mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:brOrbit 4800ms linear infinite;}
.toast{position:fixed;top:12px;left:14px;right:14px;z-index:110;padding:10px 14px;border-radius:15px;color:var(--ink);font-size:12.5px;font-weight:650;text-align:center;opacity:0;transform:translateY(-12px);pointer-events:none;transition:all .24s ease;}
.toast.show{opacity:1;transform:translateY(0);}
</style>
</head>
<body>
<div class="fx-bg" aria-hidden="true"></div>
<canvas id="fxCanvas" aria-hidden="true"></canvas>
<canvas id="confettiCanvas" aria-hidden="true"></canvas>
<div id="toast" class="toast glass-box"></div>
<div class="tma-topblur" id="topBlur">
  <header class="head">
    <button class="brand-btn" onclick="tapBrand(event)"><span class="brand-dot"></span><span class="brand">%s</span></button>
    <button class="head-pill" id="headBadge" onclick="setTab('second')">Онлайн</button>
  </header>
</div>
<main>
  <section class="view active" id="v-main"></section>
  <section class="view" id="v-second"></section>
  <section class="view" id="v-info"></section>
  <section class="view" id="v-profile"></section>
</main>
<div class="dock-wrap"><div class="dock-row" id="dockRow"></div></div>
<div class="sheet-bg" id="sheetBg" onclick="if(event.target===this)closeSheet()"><div class="sheet glass-box" id="sheetBody"></div></div>
<script>
const MODE = %q;
const TITLE = %q;
const CFG = %s;
if (CFG.theme === 'light') document.documentElement.setAttribute('data-tma-theme','light');
document.documentElement.setAttribute('data-tma-fx', CFG.fx || 'aurora');
document.documentElement.setAttribute('data-tma-cards', CFG.cardStyle || 'glass');
if (CFG.accent) document.documentElement.style.setProperty('--accent', CFG.accent);
const TG = window.Telegram && window.Telegram.WebApp;
if (TG) { try { TG.ready(); TG.expand(); TG.setHeaderColor(CFG.theme==='light'?'#edf1f5':'#080c12'); } catch(e){} }

const DEFAULTS = {
  vpn:[{id:'v1',name:'Нидерланды · AMS-04',tag:'14 ms',price:290,stars:149,desc:'VLESS Reality · 10 Гбит/с'},{id:'v2',name:'Германия · FRA-02',tag:'19 ms',price:290,stars:149,desc:'Минимальный пинг для игр и AI'}],
  case:[{id:'cs1',name:'Telegram Premium · 1 год',tag:'Mythic',price:2990,stars:1490,desc:'Легендарный дроп с шансом 4%%'},{id:'cs2',name:'500 Telegram Stars',tag:'Epic',price:950,stars:500,desc:'Редкий баланс Stars'},{id:'cs3',name:'VPN Pro · 90 дней',tag:'Rare',price:690,stars:349,desc:'VLESS Reality на 3 месяца'},{id:'cs4',name:'Промокод −25%%',tag:'Common',price:150,stars:79,desc:'Гарантированный бонус'}],
  referral:[{id:'rf1',name:'Подписка на канал',tag:'+500 б.',price:0,stars:500,desc:'Награда за подписку'},{id:'rf2',name:'Пригласить 3 друзей',tag:'+1 500 б.',price:0,stars:1500,desc:'+500 б. за каждого друга'}],
  food:[{id:'f1',name:'Рамен Тонкоцу',tag:'460 г',price:690,stars:349,desc:'Насыщенный бульон 14 часов'},{id:'f2',name:'Ролл Лосось Татаки',tag:'240 г',price:740,stars:379,desc:'Обожжённый лосось и соус юдзу'}],
  booking:[{id:'b1',name:'Стрижка и укладка',tag:'60 мин',price:1800,stars:900,desc:'Подбор формы и укладка'},{id:'b2',name:'Оформление бороды',tag:'40 мин',price:1100,stars:550,desc:'Чёткий контур и уход'}],
  course:[{id:'c1',name:'01. Архитектура ботов',tag:'Пройден',price:0,stars:0,desc:'18 мин'},{id:'c2',name:'02. Liquid Glass',tag:'Открыт',price:0,stars:0,desc:'24 мин'}],
  club:[{id:'cl1',name:'Резидент · 1 мес',tag:'Хит',price:1490,stars:749,desc:'Закрытый канал и разборы'},{id:'cl2',name:'Founders Pass',tag:'Год',price:11900,stars:5900,desc:'Полный доступ и аудит'}],
  donate:[{id:'d1',name:'Чашка кофе',tag:'Базовый',price:150,stars:79,desc:'Ник в ленте благодарностей'},{id:'d2',name:'Поддержка выпуска',tag:'Топ',price:500,stars:249,desc:'Ранний доступ к видео'}],
  tickets:[{id:'t1',name:'Танцпол · Early Bird',tag:'Осталось 18',price:1900,stars:950,desc:'Моментальный QR-билет'},{id:'t2',name:'VIP-балкон',tag:'Комфорт',price:4200,stars:2100,desc:'Отдельный вход'}],
  bio:[{id:'l1',name:'Telegram-канал',tag:'14.2K',price:0,stars:0,desc:'Кейсы и дизайн-разборы'},{id:'l2',name:'Личный разбор',tag:'60 мин',price:2900,stars:1490,desc:'Аудит продукта'}],
  wheel:[{id:'w1',name:'Скидка 30%%',tag:'35%%',price:0,stars:0,desc:'Промокод DROP30'},{id:'w2',name:'VIP на 7 дней',tag:'25%%',price:0,stars:0,desc:'Полный доступ'}],
  shop:[{id:'p1',name:'VPN-ключ · 30 дней',tag:'Хит',price:290,stars:149,desc:'Мгновенная выдача VLESS'},{id:'p2',name:'VIP Подписка · 90 дней',tag:'Выгодно',price:690,stars:349,desc:'Закрытый канал и поддержка'}]
};
const ITEMS = Array.isArray(CFG.items) && CFG.items.length ? CFG.items : (DEFAULTS[MODE] || DEFAULTS.shop);
const SUB = CFG.subtitle || 'Сервис внутри Telegram с мгновенной оплатой и выдачей.';
let activeTab='main',activeCat='Все',query='',cart=[],sheetQty=1,selectedDay='Пн 21',selectedSlot='18:00',selectedMod='Стандарт',wheelDeg=0,wonPrize='',doneLessons=new Set(['c1']),donateTotal=68400,donateGoal=100000,donatePick=500;
let caseSpinning=false,caseWon=null,inventory=[],tapCoins=1240,tapEnergy=92,tapQuestDone=new Set(),promoClaimed=false;
function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function haptic(t){try{if(!TG||!TG.HapticFeedback)return;if(t==='success')TG.HapticFeedback.notificationOccurred('success');else TG.HapticFeedback.impactOccurred(t||'light');}catch(_){}}
function showToast(m){const e=document.getElementById('toast');e.textContent=m;e.classList.add('show');clearTimeout(window.__tt);window.__tt=setTimeout(()=>e.classList.remove('show'),2100);}
function copyText(txt,msg){try{navigator.clipboard&&navigator.clipboard.writeText(txt);}catch(_){}haptic('success');showToast(msg||'Скопировано');}
window.addEventListener('scroll',()=>{const tb=document.getElementById('topBlur');if(tb)tb.classList.toggle('scrolled',window.scrollY>2);},{passive:true});
const cfC=document.getElementById('confettiCanvas'),cfX=cfC?cfC.getContext('2d'):null;let cfP=[],cfR=0;
function burstConfetti(cx,cy,n){if(!cfC||!cfX)return;cfC.width=innerWidth;cfC.height=innerHeight;const cs=[CFG.accent||'#c80e32','#fff','#008df2','#30d158','#fbbf24'],ox=cx||innerWidth/2,oy=cy||innerHeight*0.32;for(let i=0;i<(n||40);i++){const a=Math.PI*2*i/(n||40)+(Math.random()-0.5)*0.5,sp=2.8+Math.random()*6.2;cfP.push({x:ox,y:oy,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-3,s:4+Math.random()*5,c:cs[i%%cs.length],r:Math.random()*360,vr:(Math.random()-0.5)*14,life:1});}if(!cfR)tickCF();}
function tickCF(){cfX.clearRect(0,0,cfC.width,cfC.height);cfP=cfP.filter(p=>p.life>0.02);for(const p of cfP){p.x+=p.vx;p.y+=p.vy;p.vy+=0.19;p.vx*=0.985;p.r+=p.vr;p.life-=0.016;cfX.save();cfX.globalAlpha=Math.max(0,p.life);cfX.translate(p.x,p.y);cfX.rotate(p.r*Math.PI/180);cfX.fillStyle=p.c;cfX.fillRect(-p.s/2,-p.s/2,p.s,p.s*0.6);cfX.restore();}if(cfP.length)cfR=requestAnimationFrame(tickCF);else{cfR=0;cfX.clearRect(0,0,cfC.width,cfC.height);}}
function tapBrand(ev){haptic('medium');burstConfetti(ev.clientX,ev.clientY,34);showToast(TITLE+' · Liquid Glass');}
if(CFG.fx==='snow'){const cv=document.getElementById('fxCanvas'),cx=cv&&cv.getContext('2d');if(cv&&cx){let w=cv.width=innerWidth,h=cv.height=innerHeight;const fl=Array.from({length:52},()=>{const z=Math.pow(Math.random(),1.15);return{x:Math.random()*w,y:Math.random()*h,z,r:1+z*2.6,vy:0.45+z*1.3,ph:Math.random()*6.28};});(function f(){cx.clearRect(0,0,w,h);cx.fillStyle=CFG.theme==='light'?'rgba(0,141,242,0.28)':'rgba(255,255,255,0.68)';for(const s of fl){s.y+=s.vy;s.ph+=0.015;s.x+=Math.sin(s.ph)*(0.35+s.z*0.5);if(s.y>h+8){s.y=-8;s.x=Math.random()*w;}cx.globalAlpha=0.25+s.z*0.65;cx.beginPath();cx.arc(s.x,s.y,s.r,0,Math.PI*2);cx.fill();}requestAnimationFrame(f);})();}}
function labelsForMode(){const m={shop:['Витрина','Заказ'],vpn:['Серверы','Ключ'],case:['Кейс','Инвентарь'],referral:['Тапать','Топ'],food:['Меню','Корзина'],booking:['Услуги','Записи'],course:['Уроки','Доступ'],club:['Клуб','Карта'],donate:['Сбор','Стена'],tickets:['Афиша','Билеты'],bio:['Ссылки','Заявка'],wheel:['Колесо','Призы']};return m[MODE]||['Витрина','Заказ'];}
function rarityCls(t){t=String(t||'').toLowerCase();return t.includes('myth')?'r-mythic':t.includes('epic')?'r-epic':t.includes('rare')?'r-rare':'';}
function rarityTagCls(t){t=String(t||'').toLowerCase();return t.includes('myth')?'tag-mythic':t.includes('epic')?'tag-epic':t.includes('rare')?'tag-rare':'';}
function renderDock(){const [mL,sL]=labelsForMode(),r=document.getElementById('dockRow');r.innerHTML=CFG.dock==='minimal'?'<nav class="dock-pill"><button class="dbtn '+(activeTab==='main'?'active':'')+'" onclick="setTab(\'main\')"><span>'+mL+'</span></button><button class="dbtn '+(activeTab==='second'?'active':'')+'" onclick="setTab(\'second\')"><span>'+sL+'</span></button><button class="dbtn '+(activeTab==='profile'?'active':'')+'" onclick="setTab(\'profile\')"><span>Профиль</span></button></nav>':'<nav class="dock-pill"><button class="dbtn '+(activeTab==='main'?'active':'')+'" onclick="setTab(\'main\')"><span>'+mL+'</span></button><button class="dbtn '+(activeTab==='second'?'active':'')+'" onclick="setTab(\'second\')"><span>'+sL+'</span></button><button class="dbtn '+(activeTab==='info'?'active':'')+'" onclick="setTab(\'info\')"><span>О нас</span></button></nav><button class="dock-profile '+(activeTab==='profile'?'active':'')+'" onclick="setTab(\'profile\')">●</button>';}
function renderMain(){
  const el=document.getElementById('v-main');
  if(MODE==='case'){
    const seq=Array.from({length:26},(_,i)=>ITEMS[i%%ITEMS.length]);
    el.innerHTML='<div class="wheel-stage glass-box"><div class="kicker">DROP VAULT · LIVE</div><h1 style="margin:0 0 4px;font-size:20px">'+esc(TITLE)+'</h1><p style="margin:0;font-size:12.5px;color:var(--muted)">'+esc(SUB)+'</p><div class="reel-box"><div class="reel-needle"></div><div class="reel-track" id="reelTrack">'+seq.map(it=>'<div class="reel-card '+rarityCls(it.tag)+'"><span class="tag '+rarityTagCls(it.tag)+'">'+esc(it.tag||'Drop')+'</span><div style="font-size:11px;font-weight:700">'+esc(it.name)+'</div></div>').join('')+'</div></div><button class="cta cta-accent" onclick="openCase()">'+(caseSpinning?'Открываем...':(CFG.cta_label||'Открыть кейс')+' · 99 Stars')+'</button>'+(caseWon?'<div class="quote" style="margin-top:12px;width:100%%;text-align:left">Выпало: <b>'+esc(caseWon.name)+'</b></div>':'')+'</div>';
    return;
  }
  if(MODE==='referral'){
    el.innerHTML='<div class="tap-wrap glass-box"><div class="kicker">БАЛАНС БАЛЛОВ</div><div style="font-size:32px;font-weight:800" id="tapBal">'+tapCoins.toLocaleString('ru-RU')+'</div><button class="tap-orb" onclick="doTap(event)"><span>TAP</span><span style="font-size:11px;opacity:.82">+5 баллов</span></button><div style="width:100%%"><div class="bar-track"><div class="bar-fill" style="width:'+tapEnergy+'%%"></div></div></div></div><div class="list">'+ITEMS.map(it=>{const d=tapQuestDone.has(it.id);return'<button class="row-card glass-box" onclick="claimQuest(\''+esc(it.id)+'\',event)"><div><div style="font-size:13.5px;font-weight:650">'+esc(it.name)+'</div><div style="font-size:11.5px;color:var(--muted)">'+esc(it.desc||'')+'</div></div><span class="tag '+(d?'tag-green':'')+'">'+(d?'Забрано':esc(it.tag||'+500 б.'))+'</span></button>';}).join('')+'</div>';
    return;
  }
  if(MODE==='wheel'){
    el.innerHTML='<div class="wheel-stage glass-box"><div class="kicker">ЕЖЕДНЕВНЫЙ БОНУС</div><h1 style="margin:0 0 4px;font-size:20px">'+esc(TITLE)+'</h1><div class="wheel-ptr"></div><div class="wheel-ring" id="wheelRing" style="transform:rotate('+wheelDeg+'deg)"><div class="wheel-core">DROP</div></div><button class="cta cta-accent" onclick="spinWheel()">'+(wonPrize?'Крутить ещё раз':(CFG.cta_label||'Крутить колесо'))+'</button>'+(wonPrize?'<div class="quote" style="margin-top:12px;width:100%%;text-align:left">Выпало: <b>'+esc(wonPrize)+'</b></div>':'')+'</div>';
    return;
  }
  el.innerHTML='<div class="hero '+(MODE==='vpn'||MODE==='club'||MODE==='tickets'?'hero-pass ':'')+'glass-box"><div class="kicker">'+esc(MODE.toUpperCase())+'</div><h1>'+esc(TITLE)+'</h1><p>'+esc(SUB)+'</p></div><div class="grid">'+ITEMS.map((it,idx)=>'<button class="tile glass-box" onclick="openItemSheet(\''+esc(it.id)+'\')"><div class="tile-head"><span class="tag">'+esc(it.tag||'Хит')+'</span></div><div><div class="t-name">'+esc(it.name)+'</div><div class="t-price">'+Number(it.price||0)+' ₽</div><div class="stock-bar"><i style="width:'+(64-(idx%%3)*16)+'%%"></i></div></div></button>').join('')+'</div>';
}
function renderSecond(){
  const el=document.getElementById('v-second'),sum=cart.reduce((s,c)=>s+Number(c.price||0)*c.qty,0),[,sL]=labelsForMode();
  document.getElementById('headBadge').textContent=MODE==='case'?('Дропы: '+inventory.length):MODE==='referral'?(tapCoins.toLocaleString('ru-RU')+' б.'):(cart.length?(sL+': '+cart.reduce((s,c)=>s+c.qty,0)):'Онлайн');
  if(!cart.length&&!inventory.length){el.innerHTML='<div class="hero glass-box"><div class="kicker">'+sL+'</div><h1>Пока пусто</h1><p>Выберите позицию на главном экране.</p></div>';return;}
  if(MODE==='case'){el.innerHTML='<div class="list">'+inventory.map((d,i)=>'<div class="row-card glass-box"><div><b>'+esc(d.name)+'</b></div><button class="chip active" onclick="inventory.splice('+i+',1);haptic(\'success\');burstConfetti(null,null,36);renderSecond();showToast(\'Приз отправлен в бот\')">Забрать</button></div>').join('')+'</div>';return;}
  el.innerHTML='<div class="hero glass-box"><div class="kicker">ОФОРМЛЕНИЕ</div><h1>Итого '+sum+' ₽</h1></div><button class="cta cta-accent" onclick="sendOrder('+sum+')">'+(CFG.cta_label||'Подтвердить')+' · '+sum+' ₽</button>';
}
function renderRest(){
  document.getElementById('v-info').innerHTML='<div class="hero glass-box"><div class="kicker">О СЕРВИСЕ</div><h1>'+esc(TITLE)+'</h1><p>'+esc(SUB)+'</p></div>';
  document.getElementById('v-profile').innerHTML='<div class="hero hero-pass glass-box"><div class="kicker">ПРОФИЛЬ · LOYALTY XP</div><h1>Клиент Telegram</h1><p>Статус и бонусы синхронизированы с ботом.</p></div>';
}
function sendOrder(sum){
  haptic('success');burstConfetti(null,null,50);
  if(TG){try{TG.sendData(JSON.stringify({action:'order',mode:MODE,total_rub:sum,items:cart}));}catch(_){}}
  cart=[];renderSecond();showToast('Заказ отправлен в Telegram-бот');
}
function doTap(ev){if(tapEnergy<2)return;tapCoins+=5;tapEnergy-=2;haptic('light');const b=document.getElementById('tapBal');if(b)b.textContent=tapCoins.toLocaleString('ru-RU');const p=document.createElement('div');p.className='tap-pop';p.textContent='+5';p.style.left=(ev.clientX||innerWidth/2)+'px';p.style.top=(ev.clientY||240)+'px';document.body.appendChild(p);setTimeout(()=>p.remove(),650);renderSecond();}
function claimQuest(id,ev){if(tapQuestDone.has(id))return;tapQuestDone.add(id);tapCoins+=500;haptic('success');burstConfetti(ev.clientX,ev.clientY,36);renderMain();renderSecond();showToast('+500 баллов');}
function openCase(){if(caseSpinning||!ITEMS.length)return;caseSpinning=true;haptic('medium');renderMain();const w=18+Math.floor(Math.random()*Math.min(4,ITEMS.length)),t=ITEMS[w%%ITEMS.length];requestAnimationFrame(()=>{const tr=document.getElementById('reelTrack');if(tr)tr.style.transform='translateX(-'+(w*116+54)+'px)';});setTimeout(()=>{caseSpinning=false;caseWon=t;inventory.unshift(t);haptic('success');burstConfetti(null,null,56);renderMain();renderSecond();showToast('Дроп: '+t.name);},3200);}
function openItemSheet(id){const it=ITEMS.find(x=>String(x.id)===String(id));if(!it)return;haptic('light');sheetQty=1;const pt=Number(it.price||0)>0?(Number(it.price)+' ₽'):'Бесплатно';document.getElementById('sheetBody').innerHTML='<div class="handle"></div><div class="kicker">'+esc(it.tag||'Детали')+'</div><div style="font-size:20px;font-weight:750;margin-bottom:8px">'+esc(it.name)+'</div><div class="quote">'+esc(it.desc||'')+'</div><button class="cta cta-accent" onclick="commitItem(\''+esc(it.id)+'\')">Добавить · '+pt+'</button>';document.getElementById('sheetBg').classList.add('open');}
function closeSheet(){document.getElementById('sheetBg').classList.remove('open');}
function commitItem(id){const it=ITEMS.find(x=>String(x.id)===String(id));if(!it)return;cart.push({id:it.id,name:it.name,price:Number(it.price||0),qty:sheetQty});closeSheet();haptic('success');burstConfetti(null,null,28);renderSecond();showToast('Добавлено: '+it.name);}
function spinWheel(){if(!ITEMS.length)return;haptic('medium');const i=Math.floor(Math.random()*ITEMS.length);wheelDeg+=1080+i*60+30;const r=document.getElementById('wheelRing');if(r)r.style.transform='rotate('+wheelDeg+'deg)';setTimeout(()=>{wonPrize=ITEMS[i].name;haptic('success');burstConfetti(null,null,52);renderMain();showToast('Выпало: '+wonPrize);},2650);}
function setTab(id){activeTab=id;haptic('light');document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));const t=document.getElementById('v-'+id);if(t)t.classList.add('active');renderDock();}
renderMain();renderSecond();renderRest();renderDock();
</script>
</body>
</html>`, title, title, mode, title, configJSON)
}
