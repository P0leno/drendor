import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Cpu,
  CreditCard,
  Globe,
  Layers,
  Plus,
  Server,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import { FALLBACK_PRESETS } from '../api/presetsData';
import { Preset, SubdomainCheckResponse } from '../api/types';
import { AIGeneratorModal } from '../components/AIGeneratorModal';
import { CrimsonSilkShader } from '../components/CrimsonSilkShader';
import { HeroDualPhones3D } from '../components/HeroDualPhones3D';
import { KubaiIcon, KubaiIconName } from '../components/KubaiIcon';
import { SoarFooter, TopBar } from '../components/Layout';
import { MINIAPP_ARCHETYPES } from '../components/miniapp/appleMiniAppPreview';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { lockAppleScroll, raf } from '../lib/appleMotion';

type MonthsOption = 1 | 3 | 6 | 12;
type PresetFilterId = 'all' | 'hits' | 'shops' | 'channels' | 'funnels' | 'services';

interface RicModalPayload {
  eyebrow: string;
  title: string;
  lead: string;
  body: string;
  bullets: string[];
  ctaLabel?: string;
  ctaTo?: string;
  secondaryLabel?: string;
  secondaryTo?: string;
}

const STATEMENT_TOKENS: Array<{ word: string; accent?: boolean }> = [
  { word: 'Обычно' }, { word: 'запуск' }, { word: 'в' }, { word: 'Telegram' }, { word: 'растягивается' },
  { word: 'на' }, { word: 'недели:' }, { word: 'сервер,' }, { word: 'код,' }, { word: 'платёжки,' },
  { word: 'отдельная' }, { word: 'витрина.' },
  { word: 'В' }, { word: 'Drendor', accent: true }, { word: 'всё' }, { word: 'уже' },
  { word: 'работает' }, { word: 'из', accent: true }, { word: 'коробки', accent: true }, { word: '—' },
  { word: 'соберите' }, { word: 'бота,' }, { word: 'подключите' },
  { word: 'оплату' }, { word: 'без', accent: true }, { word: 'комиссии', accent: true },
  { word: 'и' }, { word: 'откройте' }, { word: 'свой' }, { word: 'Mini' }, { word: 'App' },
  { word: 'на' }, { word: 'личном' }, { word: 'домене' },
  { word: 'за', accent: true }, { word: 'один', accent: true }, { word: 'вечер.', accent: true },
];

const DISCOUNTS: Record<MonthsOption, number> = { 1: 1, 3: 0.9, 6: 0.82, 12: 0.7 };

const PRICING_PLANS = [
  {
    id: 'free' as const,
    name: 'Старт',
    monthlyRub: 0,
    badge: '7 дней Pro',
    highlight: false,
    desc: 'Неделя полного тарифа Pro бесплатно. После теста бот продолжает работать 24/7 с партнёрской подписью.',
    specs: [
      '1 Telegram-бот на облачном хостинге 24/7',
      'Все визуальные блоки и готовые шаблоны',
      'Приём платежей с 0% комиссии сервиса',
      'Бот остаётся в сети после пробной недели',
    ],
  },
  {
    id: 'pro' as const,
    name: 'Pro',
    monthlyRub: 299,
    badge: 'Популярный',
    highlight: true,
    desc: 'Для активных продаж, каналов и сервисов без сторонних подписок и рекламных блоков.',
    specs: [
      'Полное отключение партнёрской рекламы',
      'До 5 активных ботов на хостинге 24/7',
      'Цветные кнопки и премиум-эмодзи Telegram',
      'База клиентов, автовыдача и посты в канал',
    ],
  },
  {
    id: 'miniapp_pro' as const,
    name: 'MiniApp Pro',
    monthlyRub: 490,
    badge: 'Боты + Mini Apps',
    highlight: false,
    desc: 'Все возможности Pro плюс конструктор и облачный хостинг мини-приложений внутри Telegram.',
    specs: [
      'Всё из тарифа Pro без ограничений',
      'Все 12 форматов Mini Apps и загрузка HTML',
      'Облачный адрес app-xxxx.drendor.com',
      'Автоматический SSL-сертификат и CDN',
    ],
  },
  {
    id: 'max' as const,
    name: 'Max',
    monthlyRub: 790,
    badge: 'Для студий',
    highlight: false,
    desc: 'Именной поддомен вашего бренда, повышенные лимиты рассылок и максимум ботов в одном кабинете.',
    specs: [
      'Именной поддомен brand.drendor.com',
      'До 15 активных ботов на одном аккаунте',
      'Раскрытие отправителя в анонимных вопросах',
      'Приоритетная скорость рассылок и ИИ-лимиты',
    ],
  },
];

const PRESET_ICON_MAP: Record<string, KubaiIconName> = {
  super_combo: 'ui-modules',
  all_in_one: 'ui-modules',
  anon_questions: 'mod-anon_hub',
  anon_reveal: 'mod-anon_hub',
  support_chat: 'mod-message',
  support_desk: 'mod-message',
  ai_agent: 'mod-ai',
  sub_funnel: 'mod-condition',
  mini_shop: 'mod-payment',
  stars_shop: 'mod-payment',
  digital_autoshop: 'mod-delivery',
  vpn_shop: 'ui-shield',
  channel_suggest: 'mod-channel_post',
  paid_club: 'ui-crown',
  reviews_channel: 'ui-channel',
  classifieds_board: 'ui-broadcast',
  giveaway_roulette: 'mod-random',
  referral_contest: 'ui-users',
  course_warmup: 'mod-delay',
  service_booking: 'mod-db_action',
  hr_anketa: 'mod-input',
  streamer_donates: 'pay-stars',
};

function stripPresetSlop(text: string): string {
  return String(text || '')
    .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '')
    .replace(/\s*⭐\s*/g, ' Stars ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesPresetCategory(preset: Preset, filter: PresetFilterId): boolean {
  if (filter === 'all') return true;
  const cat = (preset.category || '').toLowerCase();
  const id = (preset.id || '').toLowerCase();
  switch (filter) {
    case 'hits':
      return (
        cat === 'universal' ||
        cat === 'viral' ||
        ['super_combo', 'all_in_one', 'anon_questions', 'anon_reveal', 'mini_shop', 'stars_shop', 'vpn_shop', 'channel_suggest'].includes(id)
      );
    case 'shops':
      return (
        cat === 'shops' ||
        cat === 'commerce' ||
        ['mini_shop', 'stars_shop', 'digital_autoshop', 'vpn_shop', 'streamer_donates'].includes(id)
      );
    case 'channels':
      return (
        cat === 'channels' ||
        ['channel_suggest', 'paid_club', 'reviews_channel', 'classifieds_board'].includes(id)
      );
    case 'funnels':
      return (
        cat === 'funnels' ||
        cat === 'growth' ||
        ['sub_funnel', 'giveaway_roulette', 'referral_contest', 'course_warmup'].includes(id)
      );
    case 'services':
      return (
        cat === 'services' ||
        cat === 'support' ||
        cat === 'ai' ||
        ['ai_agent', 'support_chat', 'support_desk', 'service_booking', 'hr_anketa'].includes(id)
      );
    default:
      return true;
  }
}

export const HomePage: React.FC = () => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const navigate = useNavigate();

  const [presets, setPresets] = useState<Preset[]>(FALLBACK_PRESETS);
  const [presetFilter, setPresetFilter] = useState<PresetFilterId>('all');
  const [showAllPresets, setShowAllPresets] = useState(false);

  const [wordProgress, setWordProgress] = useState(0.14);
  const [payDemoRub, setPayDemoRub] = useState(490);

  // Subdomain checker inside Bento
  const [slugInput, setSlugInput] = useState('mybrand');
  const [slugChecking, setSlugChecking] = useState(false);
  const [slugResult, setSlugResult] = useState<SubdomainCheckResponse | null>(null);

  // Pricing + Modals
  const [months, setMonths] = useState<MonthsOption>(1);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [ricModal, setRicModal] = useState<RicModalPayload | null>(null);

  const statementRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    api
      .getPresets()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setPresets(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setWordProgress(1);
      return;
    }

    const onScroll = () => {
      raf.read(() => {
        const vh = window.innerHeight || 900;
        if (statementRef.current) {
          const r = statementRef.current.getBoundingClientRect();
          const start = vh * 0.88;
          const end = vh * 0.16;
          const raw = (start - r.top) / Math.max(1, start - end);
          setWordProgress(Math.max(0.08, Math.min(1, raw)));
        }
      });
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!ricModal) return;
    lockAppleScroll(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRicModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      lockAppleScroll(false);
    };
  }, [ricModal]);

  const handleCheckSubdomain = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = slugInput.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 28);
    setSlugInput(clean);
    if (!clean) return;
    setSlugChecking(true);
    try {
      const res = await api.checkSubdomain(clean);
      setSlugResult(res);
    } catch {
      setSlugResult({
        available: clean.length >= 3,
        is_custom: true,
        full_domain: `${clean}.drendor.com`,
        local_url: `https://${clean}.drendor.com`,
      });
    } finally {
      setSlugChecking(false);
    }
  };

  const filteredPresets = useMemo(
    () => presets.filter((p) => matchesPresetCategory(p, presetFilter)),
    [presets, presetFilter]
  );
  const visiblePresets = showAllPresets ? filteredPresets : filteredPresets.slice(0, 6);
  const isLight = theme === 'light';

  return (
    <div className="aw-page-root">
      <TopBar variant="hero" />

      <main id="main-content">
        {/* =====================================================================
            SCREEN 1 — HERO (Interactive Live Bot Preview over Crimson Silk)
           ===================================================================== */}
        <section className="aw-hero">
          <div className="aw-wrap" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div className="aw-hero-split">
              <div style={{ minWidth: 0 }}>
                <h1 className="aw-h1 aw-enter" style={{ marginBottom: 22 }}>
                  Конструктор
                  <br />
                  Telegram-ботов
                  <br />
                  <span className="aw-crimson">и Mini Apps.</span>
                </h1>

                <p className="aw-hero-lead aw-enter aw-enter-d1">
                  Собирайте ботов и мини-приложения без кода: визуальный редактор, готовые шаблоны, прямой приём оплат и круглосуточный хостинг в одном сервисе.
                </p>

                <div className="aw-hero-cta-row aw-enter aw-enter-d2">
                  <Link to={user ? '/panel' : '/login'} className="aw-btn aw-btn-primary">
                    <span>Создать бота</span>
                    <ArrowUpRight size={17} />
                  </Link>
                  <Link to="/studio/demo" className="aw-btn aw-btn-outline">
                    <span>Попробовать студию</span>
                  </Link>
                </div>
              </div>

              {/* Right Stage: Live Interactive Telegram Bot & Mini App Preview */}
              <div className="aw-shader-stage aw-shader-stage--interactive aw-enter aw-enter-d1">
                <CrimsonSilkShader />
                <HeroDualPhones3D />
              </div>
            </div>

            {/* Bottom 4-Column Sculptural KPI Strip */}
            <div className="aw-hero-kpi aw-enter aw-enter-d3">
              {[
                { num: '3', unit: 'мин', desc: 'От идеи до готового бота по шаблону без кода' },
                { num: '0', unit: '%', desc: 'Комиссия с оплат в Stars, CryptoBot, xRocket и СБП' },
                { num: '24', unit: '/7', desc: 'Облачный хостинг ботов и Mini Apps с HTTPS' },
                { num: '7', unit: 'дней', desc: 'Полный тариф Pro бесплатно, без привязки карты' },
              ].map((kpi) => (
                <div key={kpi.num + kpi.unit} className="aw-hero-kpi-cell">
                  <div className="aw-hero-kpi-val tabular-nums">
                    {kpi.num}
                    <span className="aw-crimson">{kpi.unit}</span>
                  </div>
                  <div className="aw-hero-kpi-desc">{kpi.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* =====================================================================
            SCREEN 2 — EDITORIAL WORD-HIGHLIGHT STATEMENT
           ===================================================================== */}
        <section ref={statementRef} className="aw-statement-band" data-moment="word-highlight">
          <div className="aw-wrap">
            <p className="aw-word-highlight">
              {STATEMENT_TOKENS.map((tk, i) => {
                const threshold = i / STATEMENT_TOKENS.length;
                const lit = wordProgress >= threshold;
                const color = lit
                  ? tk.accent
                    ? isLight
                      ? '#be123c'
                      : '#ff385c'
                    : 'var(--label)'
                  : isLight
                    ? '#cfc7bf'
                    : '#383236';
                return (
                  <React.Fragment key={i}>
                    <span className="aw-word-token" style={{ color }}>
                      {tk.word}
                    </span>{' '}
                  </React.Fragment>
                );
              })}
            </p>
          </div>
        </section>

        {/* =====================================================================
            SCREEN 3 — REDESIGNED CAPABILITIES BENTO (Replaces Old Pinned Chapters)
           ===================================================================== */}
        <section className="aw-section-band aw-section-alt">
          <div className="aw-wrap">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, marginBottom: 38 }}>
              <h2 className="aw-h2" style={{ maxWidth: 680 }}>
                Всё необходимое для работы в Telegram.
              </h2>
              <Link to="/studio/demo" className="aw-btn aw-btn-outline aw-btn-sm">
                <span>Открыть редактор</span>
                <ArrowUpRight size={15} />
              </Link>
            </div>

            <div className="aw-cap-bento">
              {/* Card 1 (Wide): Visual Studio */}
              <article className="aw-cap-card aw-cap-card--wide">
                <div className="aw-cap-head">
                  <span className="aw-cap-ico"><Layers size={20} /></span>
                  <div>
                    <h3 className="aw-h3">Визуальный редактор сценариев</h3>
                    <p className="aw-cap-sub">
                      14 модулей на одном холсте: меню, проверка подписки, таблицы БД, автовыдача и посты в канал. Правки применяются без перезапуска бота.
                    </p>
                  </div>
                </div>
                <div className="aw-cap-flow-strip">
                  {['Команда /start', 'Проверка канала', 'Оплата 0%', 'Автовыдача и CRM'].map((step, i) => (
                    <div key={step} className={`aw-cap-step ${i === 2 ? 'is-accent' : ''}`}>
                      <span className="aw-cap-step-num">0{i + 1}</span>
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </article>

              {/* Card 2: AI Builder */}
              <article className="aw-cap-card">
                <div className="aw-cap-head">
                  <span className="aw-cap-ico"><Sparkles size={20} /></span>
                  <div>
                    <h3 className="aw-h3">Сборка бота через ИИ</h3>
                    <p className="aw-cap-sub">
                      Опишите задачу обычными словами — ИИ составит структуру, тексты, цветные кнопки и премиум-эмодзи.
                    </p>
                  </div>
                </div>
                <button type="button" onClick={() => setAiModalOpen(true)} className="aw-btn aw-btn-primary aw-btn-sm" style={{ alignSelf: 'flex-start', marginTop: 'auto' }}>
                  <Sparkles size={14} />
                  <span>Собрать с ИИ</span>
                </button>
              </article>

              {/* Card 3: Mini Apps + Live Subdomain Checker */}
              <article className="aw-cap-card">
                <div className="aw-cap-head">
                  <span className="aw-cap-ico"><Globe size={20} /></span>
                  <div>
                    <h3 className="aw-h3">Mini Apps на *.drendor.com</h3>
                    <p className="aw-cap-sub">
                      {MINIAPP_ARCHETYPES.length} форматов витрин, загрузка своего HTML и автоматический HTTPS.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleCheckSubdomain} className="aw-domain-form">
                  <div className="aw-domain-input-wrap">
                    <input
                      type="text"
                      value={slugInput}
                      onChange={(e) => {
                        setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                        setSlugResult(null);
                      }}
                      aria-label="Адрес вашего Mini App"
                    />
                    <span>.drendor.com</span>
                  </div>
                  <button type="submit" disabled={slugChecking} className="aw-btn aw-btn-primary aw-btn-sm">
                    {slugChecking ? '...' : 'Проверить'}
                  </button>
                </form>

                {slugResult && (
                  <div style={{ fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, color: slugResult.available ? 'var(--green)' : 'var(--accent)' }}>
                    {slugResult.available ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                    {slugResult.full_domain} — {slugResult.available ? 'свободен' : 'занят'}
                  </div>
                )}
              </article>

              {/* Card 4 (Wide): Direct Payments 0% Calculator */}
              <article className="aw-cap-card aw-cap-card--wide">
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
                  <div className="aw-cap-head" style={{ flex: '1 1 280px' }}>
                    <span className="aw-cap-ico"><CreditCard size={20} /></span>
                    <div>
                      <h3 className="aw-h3">Прямой приём платежей · 0% комиссии</h3>
                      <p className="aw-cap-sub">
                        Деньги поступают напрямую на ваши счета и кошельки — Drendor не берёт процент с оборота.
                      </p>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[299, 490, 990].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setPayDemoRub(val)}
                        className={`aw-amt-chip tabular-nums ${payDemoRub === val ? 'is-active' : ''}`}
                      >
                        {val} ₽
                      </button>
                    ))}
                  </div>
                </div>

                <div className="aw-pay-strip">
                  {[
                    { name: 'Telegram Stars', val: `${Math.round(payDemoRub / 2)} ★` },
                    { name: 'CryptoBot', val: `${(payDemoRub / 92).toFixed(2)} USDT` },
                    { name: 'xRocket', val: `${(payDemoRub / 480).toFixed(2)} TON` },
                    { name: 'СБП / карты РФ', val: `${payDemoRub} ₽` },
                  ].map((g) => (
                    <div key={g.name} className="aw-pay-mini">
                      <span>{g.name}</span>
                      <strong className="tabular-nums">{g.val}</strong>
                    </div>
                  ))}
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* =====================================================================
            SCREEN 4 — CLOUD HOSTING 24/7 (Live Runtime Visual Instead of Crystal!)
           ===================================================================== */}
        <section className="aw-section-band">
          <div className="aw-wrap">
            <div className="aw-pinned-grid" style={{ alignItems: 'center' }}>
              {/* Left: Live Cloud Runtime Telemetry Card (Replaces Crystal!) */}
              <div className="aw-runtime-panel">
                <div className="aw-runtime-top">
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                    <span className="aw-runtime-badge-ico">
                      <Server size={18} color="#ffffff" />
                    </span>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700 }}>Drendor Cloud Runtime</div>
                      <div style={{ fontSize: 12.5, color: 'var(--label-2)' }}>Изолированный Go-кластер · HTTPS</div>
                    </div>
                  </div>
                  <span className="aw-runtime-live">
                    <span className="aw-hero-demo-dot" />
                    Онлайн
                  </span>
                </div>

                <div className="aw-runtime-metrics">
                  <div className="aw-runtime-stat">
                    <Zap size={16} color="var(--accent)" />
                    <div className="aw-runtime-num tabular-nums">12 мс</div>
                    <div className="aw-runtime-lbl">Средний ответ бота</div>
                  </div>
                  <div className="aw-runtime-stat">
                    <ShieldCheck size={16} color="var(--green)" />
                    <div className="aw-runtime-num tabular-nums">99.9%</div>
                    <div className="aw-runtime-lbl">Аптайм 24/7</div>
                  </div>
                  <div className="aw-runtime-stat">
                    <Cpu size={16} color="var(--accent)" />
                    <div className="aw-runtime-num tabular-nums">0 сек</div>
                    <div className="aw-runtime-lbl">Простой при правках</div>
                  </div>
                </div>

                {/* Live Activity Rows */}
                <div className="aw-runtime-log">
                  {[
                    { bot: '@pulse_shop_bot', event: 'Выдан ключ после оплаты Stars', time: '11 мс' },
                    { bot: 'pulse.drendor.com', event: 'Загрузка Mini App · Cloudflare Edge', time: '9 мс' },
                    { bot: '@support_desk_bot', event: 'Новый тикет #418 сохранён в БД', time: '13 мс' },
                  ].map((item) => (
                    <div key={item.bot + item.time} className="aw-runtime-row">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{item.bot}</div>
                        <div style={{ fontSize: 12, color: 'var(--label-2)' }}>{item.event}</div>
                      </div>
                      <span className="aw-runtime-ping tabular-nums">{item.time}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right: Hosting Copy & Speed Proof */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                <div>
                  <h2 className="aw-h2" style={{ marginBottom: 14 }}>
                    7 дней Pro бесплатно.
                    <br />
                    Затем бот остаётся онлайн.
                  </h2>
                  <p style={{ margin: 0, fontSize: 16, lineHeight: 1.58, color: 'var(--label-2)' }}>
                    Запустите бота на быстром Go-ядре в облаке — без аренды VPS, Docker и настройки SSL. Первую неделю вы пользуетесь всеми функциями бесплатно, а дальше бот продолжает отвечать клиентам 24/7 и не теряет заявки.
                  </p>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                  <Link to={user ? '/panel' : '/login'} className="aw-btn aw-btn-primary">
                    <span>Запустить бесплатно</span>
                    <ArrowUpRight size={16} />
                  </Link>
                  <button
                    type="button"
                    className="aw-btn aw-btn-outline"
                    onClick={() =>
                      setRicModal({
                        eyebrow: 'Инфраструктура Drendor',
                        title: 'Облачный запуск без аренды серверов.',
                        lead: 'Подключаете токен из BotFather — хостинг, база данных и защищённый HTTPS поднимаются автоматически.',
                        body: 'Drendor берёт на себя стабильную обработку сообщений, хранение клиентских таблиц, построчную выдачу цифровых товаров и публикацию мини-приложений на поддоменах *.drendor.com.',
                        bullets: [
                          'Настройка меню команд Telegram прямо из личного кабинета',
                          'Экспорт и перенос сценария бота в файле в один клик',
                          'Корректное отображение цветных кнопок и эмодзи на всех устройствах',
                        ],
                        ctaLabel: 'Попробовать студию',
                        ctaTo: '/studio/demo',
                      })
                    }
                  >
                    <Plus size={15} />
                    <span>Как устроен хостинг</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            SCREEN 5 — REDESIGNED TEMPLATES CATALOG (Clean Interactive Shelf, #presets)
           ===================================================================== */}
        <section id="presets" className="aw-section-band aw-section-alt">
          <div className="aw-wrap">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, marginBottom: 28 }}>
              <div>
                <h2 className="aw-h2" style={{ marginBottom: 8 }}>
                  18 шаблонов для старта.
                </h2>
                <p style={{ margin: 0, fontSize: 15, color: 'var(--label-2)' }}>
                  Выберите готовый сценарий — каждый можно изменить в визуальном редакторе за пару минут.
                </p>
              </div>
            </div>

            {/* Clean Underline Category Tabs (Replaces Heavy Pill Bar) */}
            <div className="aw-cat-tabs" role="tablist" aria-label="Категории шаблонов">
              {(
                [
                  ['all', 'Все'],
                  ['hits', 'Популярные'],
                  ['shops', 'Продажи'],
                  ['channels', 'Каналы'],
                  ['funnels', 'Воронки'],
                  ['services', 'ИИ и сервисы'],
                ] as Array<[PresetFilterId, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={presetFilter === id}
                  className={`aw-cat-tab ${presetFilter === id ? 'is-active' : ''}`}
                  onClick={() => {
                    setPresetFilter(id);
                    setShowAllPresets(false);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Clean 2-Column Editorial List Grid */}
            <div className="aw-preset-grid">
              {visiblePresets.map((preset) => {
                const iconName = PRESET_ICON_MAP[preset.id] || 'ui-modules';
                const cleanName = stripPresetSlop(preset.name);
                const cleanDesc = stripPresetSlop(preset.description);
                return (
                  <article key={preset.id} className="aw-preset-item">
                    <div className="aw-preset-ico">
                      <KubaiIcon name={iconName} size={20} color="var(--accent)" />
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h3 className="aw-preset-title">{cleanName}</h3>
                      <p className="aw-preset-desc">{cleanDesc}</p>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 12 }}>
                        <Link
                          to={`/studio/demo?preset=${encodeURIComponent(preset.id)}`}
                          className="aw-preset-link"
                        >
                          <span>Открыть в студии</span>
                          <ArrowUpRight size={14} />
                        </Link>
                        <button
                          type="button"
                          className="aw-preset-more"
                          onClick={() =>
                            setRicModal({
                              eyebrow: 'Шаблон',
                              title: cleanName,
                              lead: cleanDesc,
                              body: preset.monetize_hint || 'Готовый сценарий с продуманными шагами, приёмом оплат и круглосуточным облачным хостингом.',
                              bullets: [
                                'Подключение к вашему боту из BotFather занимает меньше минуты',
                                'Поддержка оплаты через Telegram Stars, CryptoBot, xRocket и СБП',
                                '7 дней тарифа Pro включены сразу после регистрации',
                              ],
                              ctaLabel: 'Запустить шаблон',
                              ctaTo: user ? `/panel?preset=${encodeURIComponent(preset.id)}` : `/login?preset=${encodeURIComponent(preset.id)}`,
                              secondaryLabel: 'Смотреть в студии',
                              secondaryTo: `/studio/demo?preset=${encodeURIComponent(preset.id)}`,
                            })
                          }
                        >
                          Подробнее
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {filteredPresets.length > 6 && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 32, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setShowAllPresets((v) => !v)} className="aw-btn aw-btn-outline aw-btn-sm">
                  {showAllPresets ? 'Свернуть каталог' : `Показать все ${filteredPresets.length} шаблонов`}
                </button>
                <button type="button" onClick={() => setAiModalOpen(true)} className="aw-btn aw-btn-primary aw-btn-sm">
                  <Sparkles size={15} />
                  <span>Собрать свой через ИИ</span>
                </button>
              </div>
            )}
          </div>
        </section>

        {/* =====================================================================
            SCREEN 6 — PRICING MATRIX (#pricing, Dual Light/Dark Theme)
           ===================================================================== */}
        <section id="pricing" className="aw-section-band">
          <div className="aw-wrap">
            <div style={{ textAlign: 'center', marginBottom: 44 }}>
              <h2 className="aw-h2" style={{ marginBottom: 22 }}>Понятные условия без комиссий.</h2>

              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <div className="aw-pill-group">
                  {([1, 3, 6, 12] as MonthsOption[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className="aw-pill-btn"
                      aria-pressed={months === m}
                      onClick={() => setMonths(m)}
                    >
                      {m === 1 ? '1 мес' : m === 3 ? '3 мес −10%' : m === 6 ? '6 мес −18%' : '12 мес −30%'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="apple-grid-4">
              {PRICING_PLANS.map((plan) => {
                const eff = Math.round(plan.monthlyRub * DISCOUNTS[months]);
                return (
                  <div
                    key={plan.id}
                    className={`aw-price-card ${plan.highlight ? 'is-featured' : ''}`}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                        <span className={plan.highlight ? 'aw-price-badge-hot' : 'aw-price-badge'}>
                          {plan.badge}
                        </span>
                      </div>
                      <h3 className="aw-h3" style={{ marginBottom: 10 }}>
                        {plan.name}
                      </h3>
                      <div className="tabular-nums" style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', fontWeight: 700, marginBottom: 10 }}>
                        {eff === 0 ? '0 ₽' : `${eff} ₽`}
                        <span style={{ fontSize: 13.5, fontWeight: 400, color: 'var(--label-2)' }}>/мес</span>
                      </div>
                      <p style={{ margin: '0 0 18px', fontSize: 13.5, color: 'var(--label-2)', lineHeight: 1.5 }}>
                        {plan.desc}
                      </p>
                      <ul className="aw-price-list">
                        {plan.specs.map((sp) => (
                          <li key={sp}>
                            <Check size={15} color={plan.highlight ? '#ff385c' : 'var(--green)'} style={{ flexShrink: 0, marginTop: 3 }} />
                            <span>{sp}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Link
                      to={plan.id === 'free' ? (user ? '/panel' : '/login') : `/plans?plan=${plan.id}&months=${months}`}
                      className={`aw-btn aw-btn-sm ${plan.highlight ? 'aw-btn-primary' : 'aw-btn-outline'}`}
                      style={{ width: '100%' }}
                    >
                      <span>{plan.id === 'free' ? 'Начать бесплатно' : 'Выбрать тариф'}</span>
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <SoarFooter />

      {/* Detail Modal */}
      {ricModal && (
        <div
          className="apple-modal"
          role="dialog"
          aria-modal="true"
          aria-label={ricModal.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setRicModal(null);
          }}
        >
          <div className="apple-modal-sheet">
            <div className="apple-modal-close-wrap">
              <button
                type="button"
                className="apple-modal-close"
                aria-label="Закрыть окно"
                onClick={() => setRicModal(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: 'clamp(34px, 5vw, 52px)' }}>
              <h2 className="aw-h2" style={{ marginBottom: 16 }}>
                {ricModal.title}
              </h2>
              <p style={{ fontSize: 18, fontWeight: 600, color: '#f5f2ef', margin: '0 0 14px', lineHeight: 1.45 }}>
                {ricModal.lead}
              </p>
              <p style={{ fontSize: 15.5, color: '#a39ba0', margin: '0 0 24px', lineHeight: 1.56 }}>
                {ricModal.body}
              </p>
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 30px', display: 'flex', flexDirection: 'column', gap: 11 }}>
                {ricModal.bullets.map((b) => (
                  <li key={b} style={{ display: 'flex', gap: 10, fontSize: 15 }}>
                    <Check size={17} color="#ff385c" style={{ flexShrink: 0, marginTop: 3 }} />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                {ricModal.ctaTo && ricModal.ctaLabel && (
                  <Link to={ricModal.ctaTo} onClick={() => setRicModal(null)} className="aw-btn aw-btn-primary">
                    <span>{ricModal.ctaLabel}</span>
                    <ArrowUpRight size={16} />
                  </Link>
                )}
                {ricModal.secondaryTo && ricModal.secondaryLabel && (
                  <Link to={ricModal.secondaryTo} onClick={() => setRicModal(null)} className="aw-btn aw-btn-outline">
                    <span>{ricModal.secondaryLabel}</span>
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <AIGeneratorModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        onGenerated={(result) => {
          try {
            sessionStorage.setItem('drendor_ai_generated_flow', JSON.stringify(result));
          } catch {}
          setAiModalOpen(false);
          navigate(user ? '/panel' : '/studio/demo');
        }}
      />
    </div>
  );
};
