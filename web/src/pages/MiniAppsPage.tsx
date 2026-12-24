import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Globe,
  Moon,
  Plus,
  RotateCcw,
  Save,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import {
  BotSummary,
  MiniAppBuilderItem,
  MiniAppItem,
  MiniAppStylePrefs,
  MiniAppTemplateId,
  SubdomainCheckResponse,
} from '../api/types';
import { KubaiIcon } from '../components/KubaiIcon';
import {
  buildAppleMiniAppHtml,
  BUILTIN_ARCHETYPE_IDS,
  getArchetypeMeta,
  getDefaultItemsForArchetype,
  getDefaultSubtitleForArchetype,
  MINIAPP_ACCENT_SWATCHES,
  MINIAPP_ARCHETYPES,
} from '../components/miniapp/appleMiniAppPreview';
import { MiniAppAICopilot } from '../components/miniapp/MiniAppAICopilot';
import {
  compileSiteBlocksToHtml,
  DEFAULT_SITE_BLOCKS,
  MiniAppBlockBuilder,
  SiteBlock,
} from '../components/miniapp/MiniAppBlockBuilder';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

type RightTab = 'blocks' | 'design' | 'ai' | 'domain';
type StageMode = 'preview' | 'code';
type BuilderMode = 'blocks' | 'template' | 'custom';
type MobilePane = 'editor' | 'preview' | 'code';

interface StylePreset {
  id: string;
  label: string;
  swatch: string;
  bg: string;
  prefs: Partial<MiniAppStylePrefs>;
}

const MINIAPP_STYLE_PRESETS: StylePreset[] = [
  {
    id: 'oled_crimson',
    label: 'OLED Crimson',
    swatch: '#e11d48',
    bg: '#080709',
    prefs: { theme: 'oled', accent: '#e11d48', cardStyle: 'glass', fx: 'aurora', radius: 'soft', font: 'sans' },
  },
  {
    id: 'apple_light',
    label: 'Apple Light',
    swatch: '#0071e3',
    bg: '#f5f6f8',
    prefs: { theme: 'light', accent: '#0071e3', cardStyle: 'bento', fx: 'clean', radius: 'soft', font: 'sans' },
  },
  {
    id: 'paper_editorial',
    label: 'Paper',
    swatch: '#18181b',
    bg: '#f6f3ee',
    prefs: { theme: 'light', accent: '#18181b', cardStyle: 'paper', fx: 'clean', radius: 'sharp', font: 'display' },
  },
  {
    id: 'cyber_violet',
    label: 'Cyber Violet',
    swatch: '#8b5cf6',
    bg: '#090712',
    prefs: { theme: 'oled', accent: '#8b5cf6', cardStyle: 'glass', fx: 'grain', radius: 'sharp', font: 'mono' },
  },
  {
    id: 'emerald_luxe',
    label: 'Emerald',
    swatch: '#10b981',
    bg: '#060c0a',
    prefs: { theme: 'oled', accent: '#10b981', cardStyle: 'bento', fx: 'aurora', radius: 'pill', font: 'sans' },
  },
  {
    id: 'sunset_gold',
    label: 'Gold Luxe',
    swatch: '#f59e0b',
    bg: '#0c0905',
    prefs: { theme: 'oled', accent: '#f59e0b', cardStyle: 'glass', fx: 'aurora', radius: 'soft', font: 'display' },
  },
];

export const MiniAppsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { pushToast } = useToast();

  const initialTemplateParam = (searchParams.get('template') || '').toLowerCase();
  const hasExplicitTemplate = BUILTIN_ARCHETYPE_IDS.has(initialTemplateParam);
  const initialArchetype: MiniAppTemplateId = hasExplicitTemplate
    ? (initialTemplateParam as MiniAppTemplateId)
    : 'shop';
  const initialMeta = getArchetypeMeta(initialArchetype);

  // Responsive mobile detection (< 960px switches to clean full-screen Editor / Preview / Code tabs)
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 960 : false
  );
  const [mobilePane, setMobilePane] = useState<MobilePane>('editor');
  const [cssEditorOpen, setCssEditorOpen] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobile(window.innerWidth < 960);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Studio layout state
  const [rightTab, setRightTab] = useState<RightTab>(hasExplicitTemplate ? 'design' : 'blocks');
  const [stageMode, setStageMode] = useState<StageMode>('preview');
  const [builderMode, setBuilderMode] = useState<BuilderMode>(hasExplicitTemplate ? 'template' : 'blocks');
  const [siteBlocks, setSiteBlocks] = useState<SiteBlock[]>(DEFAULT_SITE_BLOCKS);

  const handleBlocksChange = (next: SiteBlock[]) => {
    setSiteBlocks(next);
    setBuilderMode('blocks');
    setCustomHtml(null);
  };

  // Existing projects & bots
  const [miniapps, setMiniapps] = useState<MiniAppItem[]>([]);
  const [bots, setBots] = useState<BotSummary[]>([]);
  const [activeAppId, setActiveAppId] = useState<string>(''); // '' = creating new project

  // Visual Builder State
  const [archetype, setArchetype] = useState<MiniAppTemplateId>(initialArchetype);
  const [title, setTitle] = useState<string>(initialMeta.defaultTitle);
  const [subtitle, setSubtitle] = useState<string>(getDefaultSubtitleForArchetype(initialArchetype));
  const [ctaLabel, setCtaLabel] = useState<string>(initialMeta.defaultCta);
  const [stylePrefs, setStylePrefs] = useState<MiniAppStylePrefs>({
    theme: 'oled',
    accent: '#e11d48',
    dock: '3p1',
    fx: 'aurora',
    cardStyle: 'glass',
    radius: 'soft',
    font: 'sans',
    customCss: '',
  });
  const [items, setItems] = useState<MiniAppBuilderItem[]>(() =>
    getDefaultItemsForArchetype(initialArchetype)
  );

  // Bespoke AI / Custom HTML override (null = render from Visual Builder live)
  const [customHtml, setCustomHtml] = useState<string | null>(null);

  // Domain & Hosting State
  const [botId, setBotId] = useState<string>('');
  const [domainMode, setDomainMode] = useState<'auto' | 'custom'>(
    searchParams.get('slug') ? 'custom' : 'auto'
  );
  const [customSlug, setCustomSlug] = useState<string>(searchParams.get('slug') || 'mybrand');
  const [checkResult, setCheckResult] = useState<SubdomainCheckResponse | null>(null);
  const [publishing, setPublishing] = useState<boolean>(false);
  const [uploadingZip, setUploadingZip] = useState<boolean>(false);

  const activeApp = useMemo(
    () => miniapps.find((a) => a.id === activeAppId) || null,
    [miniapps, activeAppId]
  );

  useEffect(() => {
    if (!user) return;
    api
      .getMiniApps()
      .then((list) => setMiniapps(list))
      .catch(() => {});
    api
      .getBots()
      .then((b) => {
        setBots(b);
        if (b.length > 0) setBotId(b[0].id);
      })
      .catch(() => {});
  }, [user]);

  // Subdomain live check
  useEffect(() => {
    if (domainMode !== 'custom' || activeApp) return;
    const clean = customSlug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (clean.length < 2) {
      setCheckResult(null);
      return;
    }
    const t = window.setTimeout(() => {
      api
        .checkSubdomain(clean)
        .then(setCheckResult)
        .catch(() =>
          setCheckResult({
            available: !['admin', 'api', 'www'].includes(clean),
            is_custom: true,
            full_domain: `${clean}.drendor.com`,
            local_url: `/m/${clean}/`,
          })
        );
    }, 260);
    return () => window.clearTimeout(t);
  }, [customSlug, domainMode, activeApp]);

  const blocksHtml = useMemo(
    () =>
      compileSiteBlocksToHtml(siteBlocks, {
        brand: title || 'Drendor App',
        accent: stylePrefs.accent || '#e11d48',
        surface: stylePrefs.theme === 'light' ? 'light' : 'oled',
        cardStyle: stylePrefs.cardStyle || 'glass',
        fx: stylePrefs.fx || 'aurora',
        radius: stylePrefs.radius || 'soft',
        font: stylePrefs.font || 'sans',
        customCss: stylePrefs.customCss || '',
      }),
    [siteBlocks, title, stylePrefs]
  );

  const visualHtml = useMemo(
    () =>
      buildAppleMiniAppHtml({
        title,
        subtitle,
        ctaLabel,
        mode: archetype,
        style: stylePrefs,
        items,
      }),
    [title, subtitle, ctaLabel, archetype, stylePrefs, items]
  );

  const liveHtml =
    builderMode === 'custom' && customHtml !== null
      ? customHtml
      : builderMode === 'blocks'
        ? blocksHtml
        : visualHtml;

  const handleSelectArchetype = (next: MiniAppTemplateId) => {
    const meta = getArchetypeMeta(next);
    setArchetype(next);
    setBuilderMode('template');
    setCustomHtml(null);
    setTitle(meta.defaultTitle);
    setSubtitle(getDefaultSubtitleForArchetype(next));
    setItems(getDefaultItemsForArchetype(next));
    setCtaLabel(meta.defaultCta);
  };

  const handleSelectProject = (id: string) => {
    setActiveAppId(id);
    if (!id) {
      setCustomHtml(null);
      setBuilderMode('blocks');
      return;
    }
    const app = miniapps.find((a) => a.id === id);
    if (!app) return;
    setTitle(app.title || 'Mini App');
    setBotId(app.bot_id || '');
    const cfg = (app.config || {}) as Record<string, any>;
    if (cfg.subtitle) setSubtitle(String(cfg.subtitle));
    if (cfg.cta_label) setCtaLabel(String(cfg.cta_label));
    setStylePrefs((p) => ({
      ...p,
      theme: cfg.theme === 'light' || cfg.theme === 'oled' ? cfg.theme : p.theme,
      accent: cfg.accent ? String(cfg.accent) : p.accent,
      dock: cfg.dock === 'minimal' || cfg.dock === '3p1' ? cfg.dock : p.dock,
      fx:
        cfg.fx === 'aurora' || cfg.fx === 'snow' || cfg.fx === 'grain' || cfg.fx === 'clean'
          ? cfg.fx
          : p.fx,
      cardStyle:
        cfg.cardStyle === 'glass' || cfg.cardStyle === 'bento' || cfg.cardStyle === 'paper'
          ? cfg.cardStyle
          : p.cardStyle,
      radius:
        cfg.radius === 'sharp' || cfg.radius === 'soft' || cfg.radius === 'pill'
          ? cfg.radius
          : p.radius,
      font:
        cfg.font === 'sans' || cfg.font === 'display' || cfg.font === 'mono'
          ? cfg.font
          : p.font,
      customCss: typeof cfg.customCss === 'string' ? cfg.customCss : '',
    }));
    if (Array.isArray(cfg.items) && cfg.items.length > 0) {
      setItems(cfg.items as MiniAppBuilderItem[]);
    }
    if (Array.isArray(cfg.siteBlocks) && cfg.siteBlocks.length > 0) {
      setSiteBlocks(cfg.siteBlocks as SiteBlock[]);
      setBuilderMode('blocks');
      setCustomHtml(null);
    } else if (BUILTIN_ARCHETYPE_IDS.has(app.template_id)) {
      setArchetype(app.template_id);
      setBuilderMode('template');
      setCustomHtml(null);
    }
  };

  const handlePublishOrSave = async () => {
    if (!user) {
      pushToast('Войдите через Telegram, чтобы опубликовать Mini App', 'info');
      return;
    }
    setPublishing(true);
    try {
      const configPayload = {
        subtitle,
        cta_label: ctaLabel,
        theme: stylePrefs.theme,
        accent: stylePrefs.accent,
        dock: stylePrefs.dock,
        fx: stylePrefs.fx || 'aurora',
        cardStyle: stylePrefs.cardStyle || 'glass',
        radius: stylePrefs.radius || 'soft',
        font: stylePrefs.font || 'sans',
        customCss: stylePrefs.customCss || '',
        builderMode,
        siteBlocks: builderMode === 'blocks' ? siteBlocks : undefined,
        items,
      };
      const isCompiledHtml = builderMode === 'blocks' || (builderMode === 'custom' && customHtml !== null);
      const tplId: MiniAppTemplateId = isCompiledHtml ? 'ai_custom' : archetype;

      if (activeApp) {
        const res = await api.updateMiniApp(activeApp.id, {
          bot_id: botId || undefined,
          title: title.trim() || 'Mini App',
          template_id: tplId,
          config: configPayload,
          html_content: isCompiledHtml ? liveHtml : '',
        });
        setMiniapps((prev) => prev.map((x) => (x.id === activeApp.id ? res.miniapp : x)));
        pushToast(`Обновлено на ${res.public_url}`);
      } else {
        const res = await api.createMiniApp({
          bot_id: botId || undefined,
          title: title.trim() || 'Mini App',
          template_id: tplId,
          custom_subdomain: domainMode === 'custom' ? customSlug.trim().toLowerCase() : undefined,
          config: configPayload,
          html_content: isCompiledHtml ? liveHtml : undefined,
        });
        setMiniapps((prev) => [res.miniapp, ...prev]);
        setActiveAppId(res.miniapp.id);
        pushToast(`Опубликовано на ${res.public_url}`);
      }
    } catch (err: any) {
      pushToast(
        err?.message || 'Для хостинга Mini App подключите тариф MiniApp Pro (490 ₽) или Max',
        'error'
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleUploadBundle = async (file: File) => {
    if (!activeApp) {
      pushToast('Сначала опубликуйте проект или выберите существующий', 'info');
      return;
    }
    setUploadingZip(true);
    try {
      await api.uploadMiniAppBundle(activeApp.id, file);
      if (file.name.toLowerCase().endsWith('.html') || file.name.toLowerCase().endsWith('.htm')) {
        const txt = await file.text();
        setCustomHtml(txt);
      }
      pushToast(`Файл ${file.name} опубликован на ${activeApp.slug}.drendor.com`);
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка загрузки .zip / .html', 'error');
    } finally {
      setUploadingZip(false);
    }
  };

  const previewDomainLabel = activeApp
    ? `${activeApp.slug}.drendor.com`
    : domainMode === 'custom'
    ? `${customSlug || 'mybrand'}.drendor.com`
    : 'app-live.drendor.com';

  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--bg)' }}>
      {/* ================================================================= */}
      {/* 1. CLEAN STUDIO TOP BAR (ADAPTIVE DESKTOP + MOBILE)               */}
      {/* ================================================================= */}
      <header
        className="apple-glass ide-topbar-mobile"
        style={{
          height: 54,
          padding: isMobile ? '0 10px' : '0 16px',
          border: 'none',
          borderBottom: '0.5px solid var(--separator)',
          display: isMobile ? 'flex' : 'grid',
          gridTemplateColumns: isMobile ? undefined : '1fr auto 1fr',
          justifyContent: isMobile ? 'space-between' : undefined,
          alignItems: 'center',
          gap: isMobile ? 8 : 12,
          flexShrink: 0,
          zIndex: 30,
        }}
      >
        {/* Left: Back + Project Picker */}
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 6 : 10, minWidth: 0, flex: isMobile ? 1 : undefined }}>
          <Link
            to={user ? '/panel' : '/'}
            className="btn-pill btn-glass btn-pill-sm"
            style={{ minHeight: 34, padding: isMobile ? '0 10px' : '0 12px', fontSize: 12.5, flexShrink: 0 }}
            aria-label="Назад"
          >
            <ArrowLeft size={14} /> {!isMobile && (user ? 'Панель' : 'Назад')}
          </Link>

          <select
            aria-label="Выбор проекта Mini App"
            value={activeAppId}
            onChange={(e) => handleSelectProject(e.target.value)}
            className="soar-select"
            style={{
              minHeight: 34,
              height: 34,
              maxWidth: isMobile ? '100%' : 210,
              flex: isMobile ? 1 : undefined,
              minWidth: 0,
              padding: '0 10px',
              borderRadius: 999,
              fontSize: 12.5,
              fontWeight: 650,
              cursor: 'pointer',
            }}
          >
            <option value="">+ Новый Mini App</option>
            {miniapps.map((app) => (
              <option key={app.id} value={app.id}>
                {app.slug}.drendor.com
              </option>
            ))}
          </select>
        </div>

        {/* Center (Desktop): Apple Segmented Preview | HTML Code Toggle */}
        {!isMobile && (
          <div className="apple-segmented apple-segmented--pill" role="group" aria-label="Режим сцены Mini App">
            <button
              type="button"
              className="apple-segmented-btn"
              aria-pressed={stageMode === 'preview'}
              onClick={() => setStageMode('preview')}
              style={{ minHeight: 28, padding: '0 13px', fontSize: 12 }}
            >
              <Smartphone size={13} /> Превью
            </button>
            <button
              type="button"
              className="apple-segmented-btn"
              aria-pressed={stageMode === 'code'}
              onClick={() => setStageMode('code')}
              style={{ minHeight: 28, padding: '0 13px', fontSize: 12 }}
            >
              <Code2 size={13} /> Код HTML
            </button>
          </div>
        )}

        {/* Right: Theme Toggle + Publish CTA */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, flexShrink: 0 }}>
          {!isMobile && (
            <button
              type="button"
              onClick={toggleTheme}
              title="Переключить тему студии"
              className="apple-icon-btn"
              style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
            >
              {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
            </button>
          )}

          {!user ? (
            <Link to="/login" className="btn-pill btn-crimson btn-pill-sm" style={{ height: 34, fontSize: 12 }}>
              {isMobile ? 'Войти' : 'Войти для публикации'}
            </Link>
          ) : (
            <button
              type="button"
              disabled={publishing}
              onClick={handlePublishOrSave}
              className="btn-pill btn-crimson btn-pill-sm"
              style={{ height: 34, padding: isMobile ? '0 12px' : '0 15px', fontSize: 12.5 }}
            >
              <Save size={14} />
              <span>
                {publishing
                  ? '...'
                  : activeApp
                  ? 'Сохранить'
                  : isMobile
                  ? 'Опубл.'
                  : 'Опубликовать'}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Mode Bar: Full-Screen Editor | Live Preview | HTML Code */}
      {isMobile && (
        <div
          style={{
            padding: '8px 10px',
            borderBottom: '0.5px solid var(--separator)',
            background: 'var(--bg-elevated)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexShrink: 0,
          }}
        >
          <div className="apple-segmented apple-segmented--pill" style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {(
              [
                { id: 'editor' as const, label: 'Редактор' },
                { id: 'preview' as const, label: 'Превью' },
                { id: 'code' as const, label: 'Код' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                className="apple-segmented-btn"
                aria-pressed={mobilePane === m.id}
                onClick={() => {
                  setMobilePane(m.id);
                  if (m.id === 'preview') setStageMode('preview');
                  if (m.id === 'code') setStageMode('code');
                }}
                style={{ minHeight: 32, padding: '0 8px', fontSize: 12.5, fontWeight: 600 }}
              >
                {m.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            title="Переключить тему студии"
            className="apple-icon-btn"
            style={{ width: 34, height: 34, minWidth: 34, minHeight: 34, flexShrink: 0 }}
          >
            {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* 2. MAIN WORKSPACE: IPHONE PREVIEW STAGE + RIGHT IDE PANEL         */}
      {/* ================================================================= */}
      <div className="miniapp-studio-body" style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
        {/* CENTER STAGE */}
        {(!isMobile || mobilePane !== 'editor') && (
        <div
          className="studio-canvas-bg"
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: stageMode === 'code' ? (isMobile ? 10 : 18) : isMobile ? '10px 10px 14px' : '16px 20px',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          {(isMobile ? mobilePane === 'preview' : stageMode === 'preview') ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, maxHeight: '100%', width: '100%' }}>
              {/* Minimalist Titanium iPhone Frame */}
              <div
                style={{
                  width: isMobile ? 'min(368px, 100%)' : 368,
                  height: isMobile ? 'calc(100dvh - 172px)' : 'min(736px, calc(100vh - 122px))',
                  borderRadius: isMobile ? 28 : 46,
                  padding: isMobile ? 6 : 10,
                  background: '#111113',
                  border: '2px solid rgba(255,255,255,0.12)',
                  boxShadow: '0 28px 72px rgba(0, 0, 0, 0.34)',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* Dynamic Island + Authentic Telegram Mini App Bar */}
                <div
                  style={{
                    height: 44,
                    padding: '6px 14px 4px',
                    display: 'grid',
                    gridTemplateColumns: '1fr auto 1fr',
                    alignItems: 'center',
                    color: stylePrefs.theme === 'light' && customHtml === null ? '#111111' : '#f3f3f3',
                    background: stylePrefs.theme === 'light' && customHtml === null ? '#f5f5f7' : '#000000',
                    borderRadius: '36px 36px 0 0',
                    fontSize: 12,
                  }}
                >
                  <span style={{ opacity: 0.65, fontWeight: 500 }}>Закрыть</span>
                  <div
                    style={{
                      width: 82,
                      height: 22,
                      borderRadius: 999,
                      background: '#000000',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                  />
                  <span style={{ textAlign: 'right', opacity: 0.65, fontWeight: 700, letterSpacing: 1 }}>
                    •••
                  </span>
                </div>

                {/* Live Interactive Mini App Viewport */}
                <div
                  style={{
                    flex: 1,
                    borderRadius: '0 0 36px 36px',
                    overflow: 'hidden',
                    background: stylePrefs.theme === 'light' ? '#f5f5f7' : '#000000',
                  }}
                >
                  <iframe
                    srcDoc={liveHtml}
                    title="Telegram Mini App Preview"
                    sandbox="allow-scripts allow-forms allow-popups"
                    style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
                  />
                </div>
              </div>

              {/* Quiet Live Domain Pill Below Frame */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <span
                  className="glass-surface"
                  style={{
                    height: 32,
                    padding: '0 13px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--ink-secondary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Globe size={12.5} />
                  <span>https://{previewDomainLabel}</span>
                </span>

                {activeApp && (
                  <a
                    href={activeApp.preview_url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-pill btn-surface btn-pill-sm"
                    style={{ height: 30, padding: '0 11px', fontSize: 12 }}
                  >
                    Открыть <ExternalLink size={12} />
                  </a>
                )}

                {customHtml !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomHtml(null);
                      pushToast('Возвращён визуальный конструктор');
                    }}
                    className="btn-pill btn-soft btn-pill-sm"
                    style={{ height: 30, padding: '0 11px', fontSize: 12 }}
                  >
                    <RotateCcw size={12} /> Вернуть шаблон
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Full-Height HTML Code Editor */
            <div
              className="soar-card"
              style={{
                width: '100%',
                maxWidth: 880,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  padding: '10px 14px',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 700, fontFamily: 'ui-monospace, SF Mono, monospace' }}>
                  index.html · {Math.round(liveHtml.length / 1024 * 10) / 10} KB
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(liveHtml);
                    pushToast('HTML скопирован');
                  }}
                  className="btn-pill btn-surface btn-pill-sm"
                  style={{ height: 30, padding: '0 11px', fontSize: 12 }}
                >
                  <Copy size={12.5} /> Копировать
                </button>
              </div>
              <textarea
                value={liveHtml}
                onChange={(e) => {
                  setCustomHtml(e.target.value);
                  setBuilderMode('custom');
                }}
                spellCheck={false}
                style={{
                  flex: 1,
                  width: '100%',
                  border: 'none',
                  outline: 'none',
                  resize: 'none',
                  padding: 16,
                  background: 'var(--bg-muted)',
                  color: 'var(--ink)',
                  fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
                  fontSize: 12.5,
                  lineHeight: 1.55,
                }}
              />
            </div>
          )}
        </div>
        )}

        {/* ================================================================= */}
        {/* 3. RIGHT IDE PANEL (416px DESKTOP / 100% MOBILE)                  */}
        {/* ================================================================= */}
        {(!isMobile || mobilePane === 'editor') && (
        <aside
          className="glass-panel miniapp-right-aside"
          style={{
            width: isMobile ? '100%' : 416,
            flexShrink: 0,
            borderLeft: isMobile ? 'none' : '0.5px solid var(--separator)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
            flex: isMobile ? 1 : undefined,
          }}
        >
          {/* Clean Underline Sidebar Tabs */}
          <nav className="adm-tabs adm-tabs--sidebar" role="tablist" aria-label="Настройки Mini App">
            {(
              [
                { id: 'blocks' as const, label: 'Блоки' },
                { id: 'design' as const, label: 'Стиль' },
                { id: 'ai' as const, label: 'ИИ' },
                { id: 'domain' as const, label: 'Домен' },
              ] as const
            ).map((t) => {
              const active = rightTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`adm-tab ${active ? 'is-active' : ''}`}
                  onClick={() => setRightTab(t.id)}
                >
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>

          {/* TAB 0: VISUAL WEBSITE BLOCK BUILDER (Tilda/Framer-style) */}
          {rightTab === 'blocks' && (
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '14px 14px 28px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <MiniAppBlockBuilder blocks={siteBlocks} onChange={handleBlocksChange} />
            </div>
          )}

          {/* TAB 1: VISUAL DESIGN BUILDER */}
          {rightTab === 'design' && (
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '14px 14px 28px',
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
              }}
            >
              {builderMode === 'custom' && customHtml !== null && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'var(--crimson-soft)',
                    border: '1px solid var(--crimson-soft-strong)',
                    fontSize: 12,
                    color: 'var(--crimson-600)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span>Активен свой HTML / ИИ-код</span>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomHtml(null);
                      setBuilderMode('blocks');
                    }}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--crimson-600)',
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                      textDecoration: 'underline',
                    }}
                  >
                    К блокам
                  </button>
                </div>
              )}

              {/* One-Tap Visual Style Presets */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--label-3)' }}>
                    Готовые стили (1 клик)
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--label-3)' }}>
                    {builderMode === 'blocks' ? 'Блоки' : builderMode === 'template' ? 'Шаблон' : 'HTML'}
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 7 }}>
                  {MINIAPP_STYLE_PRESETS.map((pr) => {
                    const active =
                      stylePrefs.theme === pr.prefs.theme &&
                      stylePrefs.accent.toLowerCase() === (pr.prefs.accent || '').toLowerCase() &&
                      (stylePrefs.cardStyle || 'glass') === pr.prefs.cardStyle;
                    return (
                      <button
                        key={pr.id}
                        type="button"
                        onClick={() => {
                          setStylePrefs((p) => ({ ...p, ...pr.prefs }));
                          if (builderMode === 'custom') {
                            setBuilderMode('blocks');
                            setCustomHtml(null);
                          }
                        }}
                        style={{
                          padding: '8px 8px',
                          borderRadius: 12,
                          border: active ? `1.5px solid ${pr.swatch}` : '1px solid var(--separator-strong)',
                          background: 'var(--fill-2)',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: 6,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, width: '100%' }}>
                          <span
                            style={{
                              width: 18,
                              height: 18,
                              borderRadius: 6,
                              background: pr.bg,
                              border: '1px solid rgba(128,128,128,0.3)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <span style={{ width: 8, height: 8, borderRadius: '50%', background: pr.swatch }} />
                          </span>
                          <span style={{ fontSize: 11, fontWeight: active ? 750 : 600, color: 'var(--label)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {pr.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Archetype Selector — 10 Built-in Formats */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--label-3)' }}>
                    Формат приложения
                  </span>
                  <span className="badge-pill badge-neutral" style={{ padding: '1px 7px' }}>
                    {MINIAPP_ARCHETYPES.length} видов
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 7 }}>
                  {MINIAPP_ARCHETYPES.map((a) => {
                    const active = archetype === a.id && customHtml === null;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        className="glass-node-btn"
                        aria-pressed={active}
                        onClick={() => handleSelectArchetype(a.id)}
                        title={a.shortDesc}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 13,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                        }}
                      >
                        <span
                          className={`apple-icon-squircle ${active ? 'active' : ''}`}
                          style={{ width: 28, height: 28, borderRadius: 8 }}
                        >
                          <KubaiIcon name={a.icon} size={14} />
                        </span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 12, fontWeight: active ? 700 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {a.label}
                          </div>
                          <div style={{ fontSize: 10, color: active ? 'var(--accent-text)' : 'var(--label-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {a.badge}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Surface Theme + Dock Style */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
                    Поверхность
                  </div>
                  <div className="apple-segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                    {(
                      [
                        { id: 'oled' as const, label: 'OLED' },
                        { id: 'light' as const, label: 'Light' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className="apple-segmented-btn"
                        aria-pressed={stylePrefs.theme === m.id}
                        onClick={() => setStylePrefs((p) => ({ ...p, theme: m.id }))}
                        style={{ minHeight: 30, padding: '0 6px', fontSize: 12 }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
                    Нижний док
                  </div>
                  <div className="apple-segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                    {(
                      [
                        { id: '3p1' as const, label: '3+1' },
                        { id: 'minimal' as const, label: 'Капсула' },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        className="apple-segmented-btn"
                        aria-pressed={stylePrefs.dock === d.id}
                        onClick={() => setStylePrefs((p) => ({ ...p, dock: d.id }))}
                        style={{ minHeight: 30, padding: '0 6px', fontSize: 12 }}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Visual Atmosphere FX + Card Material Style */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
                    Атмосфера и эффекты (FX + конфетти)
                  </div>
                  <div className="apple-segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)' }}>
                    {(
                      [
                        { id: 'aurora' as const, label: 'Аврора' },
                        { id: 'snow' as const, label: 'Снег' },
                        { id: 'grain' as const, label: 'Grain' },
                        { id: 'clean' as const, label: 'Чисто' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className="apple-segmented-btn"
                        aria-pressed={(stylePrefs.fx || 'aurora') === f.id}
                        onClick={() => setStylePrefs((p) => ({ ...p, fx: f.id }))}
                        style={{ minHeight: 30, padding: '0 4px', fontSize: 11.5 }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
                    Стиль карточек
                  </div>
                  <div className="apple-segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
                    {(
                      [
                        { id: 'glass' as const, label: 'Стекло' },
                        { id: 'bento' as const, label: 'Bento' },
                        { id: 'paper' as const, label: 'Paper' },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="apple-segmented-btn"
                        aria-pressed={(stylePrefs.cardStyle || 'glass') === c.id}
                        onClick={() => setStylePrefs((p) => ({ ...p, cardStyle: c.id }))}
                        style={{ minHeight: 30, padding: '0 6px', fontSize: 11.5 }}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Accent Swatches + Custom Color Picker */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)' }}>
                  Акцентный цвет
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {MINIAPP_ACCENT_SWATCHES.map((sw) => {
                    const active = stylePrefs.accent.toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() => setStylePrefs((p) => ({ ...p, accent: sw.hex }))}
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          background: sw.hex,
                          border: active ? '2.5px solid var(--ink)' : '2px solid var(--bg-elevated)',
                          boxShadow: active ? '0 0 0 2px var(--border-strong)' : 'none',
                          cursor: 'pointer',
                        }}
                      />
                    );
                  })}
                  <input
                    type="color"
                    aria-label="Свой акцентный цвет"
                    title="Выбрать любой цвет"
                    value={stylePrefs.accent}
                    onChange={(e) => setStylePrefs((p) => ({ ...p, accent: e.target.value }))}
                    style={{
                      width: 24,
                      height: 24,
                      padding: 0,
                      border: '1px solid var(--separator-strong)',
                      borderRadius: '50%',
                      background: 'transparent',
                      cursor: 'pointer',
                    }}
                  />
                </div>
              </div>

              {/* Corner Radius + Typography */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
                    Скругление
                  </div>
                  <div className="apple-segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
                    {(
                      [
                        { id: 'sharp' as const, label: 'Остр.' },
                        { id: 'soft' as const, label: 'Мягк.' },
                        { id: 'pill' as const, label: 'Капс.' },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        className="apple-segmented-btn"
                        aria-pressed={(stylePrefs.radius || 'soft') === r.id}
                        onClick={() => setStylePrefs((p) => ({ ...p, radius: r.id }))}
                        style={{ minHeight: 30, padding: '0 4px', fontSize: 11 }}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
                    Шрифт
                  </div>
                  <div className="apple-segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
                    {(
                      [
                        { id: 'sans' as const, label: 'Sans' },
                        { id: 'display' as const, label: 'Displ.' },
                        { id: 'mono' as const, label: 'Mono' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className="apple-segmented-btn"
                        aria-pressed={(stylePrefs.font || 'sans') === f.id}
                        onClick={() => setStylePrefs((p) => ({ ...p, font: f.id }))}
                        style={{ minHeight: 30, padding: '0 4px', fontSize: 11 }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Collapsible Custom CSS Editor */}
              <div
                style={{
                  borderRadius: 12,
                  border: '1px solid var(--separator-strong)',
                  background: 'var(--fill-2)',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => setCssEditorOpen((v) => !v)}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--label)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    fontWeight: 650,
                    cursor: 'pointer',
                  }}
                >
                  <span>Свой CSS (стилизация)</span>
                  <span style={{ fontSize: 11, color: 'var(--label-3)' }}>
                    {cssEditorOpen ? 'Скрыть' : stylePrefs.customCss ? 'Активен' : 'Открыть'}
                  </span>
                </button>
                {cssEditorOpen && (
                  <div style={{ padding: '0 10px 10px' }}>
                    <textarea
                      rows={4}
                      spellCheck={false}
                      className="soar-textarea"
                      style={{
                        fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
                        fontSize: 11.5,
                        padding: '8px 10px',
                        resize: 'vertical',
                      }}
                      placeholder={'.blk-hero { border-color: var(--accent); }\nh1 { font-size: 24px; }'}
                      value={stylePrefs.customCss || ''}
                      onChange={(e) => setStylePrefs((p) => ({ ...p, customCss: e.target.value }))}
                    />
                  </div>
                )}
              </div>

              {/* Core Texts */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 4 }}>
                    Название бренда
                  </label>
                  <input
                    className="soar-input"
                    style={{ padding: '8px 11px', fontSize: 13 }}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 4 }}>
                    Короткое описание
                  </label>
                  <textarea
                    rows={2}
                    className="soar-textarea"
                    style={{ padding: '8px 11px', fontSize: 13, resize: 'none' }}
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 4 }}>
                    Текст главной кнопки
                  </label>
                  <input
                    className="soar-input"
                    style={{ padding: '8px 11px', fontSize: 13 }}
                    value={ctaLabel}
                    onChange={(e) => setCtaLabel(e.target.value)}
                  />
                </div>
              </div>

              {/* Visual Items / Services Editor */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)' }}>
                    Позиции ({items.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => [
                        ...prev,
                        {
                          id: `i_${Date.now().toString(36)}`,
                          name: 'Новая позиция',
                          tag: 'Новое',
                          price: 490,
                          stars: 249,
                          desc: 'Краткое описание предложения.',
                        },
                      ])
                    }
                    className="btn-pill btn-soft btn-pill-sm"
                    style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
                  >
                    <Plus size={13} /> Добавить
                  </button>
                </div>

                {items.map((it, idx) => (
                  <div
                    key={it.id}
                    className="glass-inset"
                    style={{
                      padding: 10,
                      borderRadius: 14,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input
                        className="soar-input"
                        style={{ flex: 1, padding: '6px 9px', fontSize: 12.5, background: 'var(--bg-elevated)' }}
                        placeholder="Название"
                        value={it.name}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...it, name: e.target.value };
                          setItems(next);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
                        aria-label="Удалить позицию"
                        style={{ border: 'none', background: 'transparent', color: 'var(--ink-muted)', cursor: 'pointer', padding: 4 }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: 6 }}>
                      <input
                        className="soar-input"
                        style={{ padding: '6px 9px', fontSize: 12, background: 'var(--bg-elevated)' }}
                        placeholder="Метка (Хит / 60 мин)"
                        value={it.tag}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...it, tag: e.target.value };
                          setItems(next);
                        }}
                      />
                      <input
                        type="number"
                        className="soar-input"
                        style={{ padding: '6px 9px', fontSize: 12, background: 'var(--bg-elevated)' }}
                        placeholder="₽"
                        value={it.price}
                        onChange={(e) => {
                          const p = Number(e.target.value) || 0;
                          const next = [...items];
                          next[idx] = { ...it, price: p, stars: Math.max(0, Math.round(p / 2)) };
                          setItems(next);
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: PAID AI MINI APP LAYOUT DEVELOPER (590 RUB — ALWAYS MOUNTED) */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: rightTab === 'ai' ? 'flex' : 'none',
              flexDirection: 'column',
            }}
          >
            <MiniAppAICopilot
              stylePrefs={stylePrefs}
              currentHtml={liveHtml}
              onBuiltHtml={({ html, suggestedName }) => {
                setCustomHtml(html);
                setBuilderMode('custom');
                if (suggestedName) setTitle(suggestedName);
                setStageMode('preview');
                if (isMobile) setMobilePane('preview');
              }}
              onOpenDomainTab={() => setRightTab('domain')}
            />
          </div>

          {/* TAB 3: DOMAIN, BOT LINKING & .ZIP/.HTML UPLOAD */}
          {rightTab === 'domain' && (
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '14px 14px 28px',
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
              }}
            >
              {!activeApp ? (
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 7 }}>
                    Поддомен Cloudflare SSL
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                    <button
                      type="button"
                      className="glass-node-btn"
                      aria-pressed={domainMode === 'auto'}
                      onClick={() => setDomainMode('auto')}
                      style={{ padding: 11, borderRadius: 14 }}
                    >
                      <div style={{ fontSize: 12.5, fontWeight: 700 }}>app-xxxx</div>
                      <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                        Авто · MiniApp Pro
                      </div>
                    </button>
                    <button
                      type="button"
                      className="glass-node-btn"
                      aria-pressed={domainMode === 'custom'}
                      onClick={() => setDomainMode('custom')}
                      style={{ padding: 11, borderRadius: 14 }}
                    >
                      <div style={{ fontSize: 12.5, fontWeight: 700 }}>Своё имя</div>
                      <div style={{ fontSize: 11, color: 'var(--accent-text)', marginTop: 2, fontWeight: 600 }}>
                        Тариф Max
                      </div>
                    </button>
                  </div>

                  {domainMode === 'custom' && (
                    <div>
                      <div
                        className="glass-inset"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          padding: '7px 11px',
                          borderRadius: 13,
                        }}
                      >
                        <input
                          value={customSlug}
                          onChange={(e) =>
                            setCustomSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
                          }
                          placeholder="yourbrand"
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--ink)',
                            fontSize: 13.5,
                            fontWeight: 700,
                            outline: 'none',
                            width: '100%',
                          }}
                        />
                        <span style={{ fontSize: 12.5, color: 'var(--ink-muted)', fontWeight: 600 }}>
                          .drendor.com
                        </span>
                      </div>
                      {checkResult && (
                        <div
                          style={{
                            marginTop: 6,
                            fontSize: 12,
                            fontWeight: 650,
                            color: checkResult.available ? '#059669' : '#e11d48',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          {checkResult.available ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                          <span>
                            {checkResult.available
                              ? `Свободен: ${checkResult.full_domain}`
                              : checkResult.reason || 'Адрес занят'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className="glass-inset"
                  style={{
                    padding: 12,
                    borderRadius: 14,
                  }}
                >
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 650 }}>
                    Активный домен
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 750, color: 'var(--crimson-600)', marginTop: 2 }}>
                    https://{activeApp.slug}.drendor.com
                  </div>
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 5 }}>
                  Привязать к Telegram-боту
                </label>
                <select
                  className="soar-select"
                  style={{ padding: '8px 11px', fontSize: 13 }}
                  value={botId}
                  onChange={(e) => setBotId(e.target.value)}
                >
                  <option value="">Без привязки</option>
                  {bots.map((b) => (
                    <option key={b.id} value={b.id}>
                      @{b.username}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={publishing}
                onClick={handlePublishOrSave}
                className="btn-pill btn-crimson"
                style={{ width: '100%', height: 42, fontSize: 13.5 }}
              >
                <Save size={15} />
                <span>
                  {publishing
                    ? 'Сохраняем на Cloudflare Edge...'
                    : activeApp
                    ? `Обновить ${activeApp.slug}.drendor.com`
                    : 'Опубликовать на *.drendor.com'}
                </span>
              </button>

              {/* Upload .zip / .html */}
              <div
                style={{
                  paddingTop: 14,
                  borderTop: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>Свой билд (.zip / .html)</span>
                  <label
                    className="btn-pill btn-surface btn-pill-sm"
                    style={{ height: 30, padding: '0 11px', fontSize: 12, cursor: 'pointer' }}
                  >
                    <Upload size={13} />
                    <span>{uploadingZip ? 'Загрузка...' : 'Загрузить'}</span>
                    <input
                      type="file"
                      accept=".zip,.html,.htm"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadBundle(f);
                      }}
                    />
                  </label>
                </div>

                {/* Published Mini Apps List */}
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginTop: 4 }}>
                  Опубликованные проекты ({miniapps.length})
                </div>
                {miniapps.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    Пока нет опубликованных Mini Apps.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {miniapps.map((app) => {
                      const selected = app.id === activeAppId;
                      return (
                        <div
                          key={app.id}
                          onClick={() => handleSelectProject(app.id)}
                          className="glass-node-btn"
                          aria-pressed={selected}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 13,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {app.title}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                              {app.slug}.drendor.com
                            </div>
                          </div>
                          <a
                            href={app.preview_url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(ev) => ev.stopPropagation()}
                            style={{ color: 'var(--ink-secondary)', padding: 4 }}
                            title="Открыть в новой вкладке"
                          >
                            <ExternalLink size={14} />
                          </a>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
        )}
      </div>
    </div>
  );
};
