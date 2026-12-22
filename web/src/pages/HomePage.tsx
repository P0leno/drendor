import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Pause,
  Play,
  Plus,
  Sparkles,
  X,
  XCircle,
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
import { lockAppleScroll, raf, ScrollInertia } from '../lib/appleMotion';

type MonthsOption = 1 | 3 | 6 | 12;
type PresetFilterId = 'all' | 'hits' | 'shops' | 'channels' | 'funnels' | 'services';
type UpgraderId = 'vps' | 'old_builder' | 'freelance';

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

// Moment 1: Scrubbed Editorial Statement tokens (production copy)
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

// Moment 2: Pinned Chapters (clear customer-facing production Russian)
const PINNED_CHAPTERS = [
  {
    id: 'engine',
    num: '01',
    title: 'Визуальный редактор сценариев',
    desc: 'Соединяйте команды, меню, проверки подписки, таблицы клиентов и выдачу товаров на одном холсте. Изменения применяются сразу, без перезапуска бота.',
  },
  {
    id: 'ai',
    num: '02',
    title: 'ИИ-помощник для быстрой сборки',
    desc: 'Опишите задачу обычными словами — помощник предложит структуру бота, напишет тексты, расставит кнопки и аккуратно добавит премиум-эмодзи Telegram.',
  },
  {
    id: 'miniapps',
    num: '03',
    title: 'Витрины и Mini Apps на своём адресе',
    desc: 'Запускайте каталоги, кабинеты подписок, курсы и розыгрыши прямо внутри Telegram. Каждое приложение получает адрес вида brand.drendor.com и HTTPS.',
  },
  {
    id: 'payments',
    num: '04',
    title: 'Прямой приём платежей без комиссии',
    desc: 'Подключайте Telegram Stars, CryptoBot, xRocket и СБП за минуту. Все поступления приходят напрямую на ваши счета — Drendor не берёт процент с продаж.',
  },
];

const UPGRADER_MAP: Record<
  UpgraderId,
  {
    label: string;
    gain: string;
    rows: Array<{ title: string; drPct: number; basePct: number; drVal: string; baseVal: string }>;
  }
> = {
  vps: {
    label: 'Свой сервер (VPS) и ручной код',
    gain: 'Запуск в 10 раз быстрее и без администрирования',
    rows: [
      { title: 'Время до запуска бота и Mini App', drPct: 96, basePct: 16, drVal: '3 минуты', baseVal: '2–4 дня' },
      { title: 'Затраты на сервер в первую неделю', drPct: 100, basePct: 28, drVal: '0 ₽', baseVal: 'от 600 ₽/мес' },
      { title: 'Домен и защищённый HTTPS для Mini App', drPct: 98, basePct: 22, drVal: 'Автоматически', baseVal: 'Ручная настройка' },
    ],
  },
  old_builder: {
    label: 'Обычный конструктор ботов',
    gain: 'Боты, Mini Apps и хостинг в одном кабинете',
    rows: [
      { title: 'Конструктор и хостинг Mini Apps', drPct: 96, basePct: 14, drVal: '12 форматов', baseVal: 'Нет в базовом плане' },
      { title: 'Цветные кнопки и премиум-эмодзи Telegram', drPct: 95, basePct: 20, drVal: 'Встроено', baseVal: 'Только обычный текст' },
      { title: 'Работа бота после пробного периода', drPct: 100, basePct: 15, drVal: 'Остаётся онлайн', baseVal: 'Останавливается' },
    ],
  },
  freelance: {
    label: 'Заказ разработки на стороне',
    gain: 'Экономия бюджета и полный контроль над правками',
    rows: [
      { title: 'Сборка сценария, базы и приёма оплат', drPct: 98, basePct: 12, drVal: 'За 1 вечер', baseVal: '1–2 недели' },
      { title: 'Обновление цен, текстов и акций', drPct: 100, basePct: 16, drVal: 'Сами за минуту', baseVal: 'Ожидание и доплата' },
      { title: 'Бюджет для проверки идеи', drPct: 96, basePct: 10, drVal: '0 ₽ (7 дней)', baseVal: 'от 15 000 ₽' },
    ],
  },
};

const DISCOUNTS: Record<MonthsOption, number> = { 1: 1, 3: 0.9, 6: 0.82, 12: 0.7 };

const PRICING_PLANS = [
  {
    id: 'free' as const,
    code: '01',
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
    code: '02',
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
    code: '03',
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
    code: '04',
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
  const navigate = useNavigate();

  const [presets, setPresets] = useState<Preset[]>(FALLBACK_PRESETS);
  const [presetFilter, setPresetFilter] = useState<PresetFilterId>('all');
  const [showAllPresets, setShowAllPresets] = useState(false);

  // Moment 1 & 2 interactive state
  const [wordProgress, setWordProgress] = useState(0.14);
  const [activeChapter, setActiveChapter] = useState(0);
  const [chapterLockedByClick, setChapterLockedByClick] = useState(false);
  const [diagramPaused, setDiagramPaused] = useState(false);
  const [diagramRestartKey, setDiagramRestartKey] = useState(0);
  const [aiEmojiConsent, setAiEmojiConsent] = useState(true);
  const [selectedMiniAppIdx, setSelectedMiniAppIdx] = useState(0);
  const [payDemoRub, setPayDemoRub] = useState(490);

  // Subdomain checker
  const [slugInput, setSlugInput] = useState('mybrand');
  const [slugChecking, setSlugChecking] = useState(false);
  const [slugResult, setSlugResult] = useState<SubdomainCheckResponse | null>(null);

  // Upgrader + Pricing + Modals
  const [upgraderBase, setUpgraderBase] = useState<UpgraderId>('vps');
  const [months, setMonths] = useState<MonthsOption>(1);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [ricModal, setRicModal] = useState<RicModalPayload | null>(null);

  const statementRef = useRef<HTMLElement | null>(null);
  const pinnedRef = useRef<HTMLElement | null>(null);
  const monolithRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    api
      .getPresets()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setPresets(list);
      })
      .catch(() => {});
  }, []);

  // Scroll choreography: Moment 1 (word-highlight) + Moment 2 (pinned-chapters) + Monolith inertia
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setWordProgress(1);
      return;
    }

    const monolithInertia = new ScrollInertia({
      ease: 0.08,
      onDraw: (v) => {
        if (monolithRef.current) {
          const y = (v - 0.5) * -32;
          monolithRef.current.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
        }
      },
    });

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

        if (pinnedRef.current && !chapterLockedByClick && window.innerWidth >= 980) {
          const r = pinnedRef.current.getBoundingClientRect();
          if (r.top < vh * 0.45 && r.bottom > vh * 0.3) {
            const p = Math.max(0, Math.min(0.999, (vh * 0.35 - r.top) / Math.max(1, r.height - vh * 0.4)));
            setActiveChapter(Math.min(3, Math.floor(p * 4)));
          }
        }

        if (monolithRef.current) {
          const r = monolithRef.current.getBoundingClientRect();
          const p = (vh - r.top) / (vh + r.height);
          monolithInertia.setProgress(p);
        }
      });
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      monolithInertia.destroy();
    };
  }, [chapterLockedByClick]);

  // ric-modal Escape + zero-CLS scroll lock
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

  const activeUpgrader = UPGRADER_MAP[upgraderBase];
  const activeMiniApp = MINIAPP_ARCHETYPES[selectedMiniAppIdx] || MINIAPP_ARCHETYPES[0];

  return (
    <div style={{ minHeight: '100vh', background: '#080708', color: '#f5f2ef' }}>
      <TopBar variant="hero" />

      <main id="main-content">
        {/* =====================================================================
            SCREEN 1 — AWWWARDS EDITORIAL HERO (WebGL Crimson Silk + Dual 3D Phones)
           ===================================================================== */}
        <section className="aw-hero">
          <div className="aw-wrap" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div className="aw-hero-split">
              {/* Left Span-5 Editorial Headline + Human Prod Copy + Symmetric Actions */}
              <div style={{ minWidth: 0 }}>
                <h1 className="aw-h1 aw-enter" style={{ marginBottom: 22 }}>
                  Конструктор
                  <br />
                  Telegram-ботов
                  <br />
                  <span className="aw-crimson">и Mini Apps.</span>
                </h1>

                <p
                  className="aw-enter aw-enter-d1"
                  style={{
                    margin: '0 0 32px',
                    fontSize: '1.0625rem',
                    lineHeight: 1.58,
                    color: '#a39ba0',
                    maxWidth: 468,
                  }}
                >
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

              {/* Right Span-7: Pure Animated Crimson Silk Shader + Two 3D Titanium iPhones */}
              <div className="aw-shader-stage aw-enter aw-enter-d1">
                <CrimsonSilkShader />
                <HeroDualPhones3D />
              </div>
            </div>

            {/* Redesigned Architectural 4-Column Bottom Strip (Production Copy) */}
            <div className="aw-hero-dock aw-enter aw-enter-d3">
              {[
                ['01', 'Запуск за 3 минуты', 'Выберите готовый шаблон или соберите свой сценарий из блоков'],
                ['02', '0% комиссии с продаж', 'Оплата через Telegram Stars, CryptoBot, xRocket и СБП напрямую вам'],
                ['03', 'Хостинг 24/7 в облаке', 'Боты и Mini Apps работают стабильно на защищённом HTTPS-домене'],
                ['04', '7 дней Pro бесплатно', 'Полный доступ сразу после входа, без привязки банковской карты'],
              ].map(([num, title, desc]) => (
                <div key={num} className="aw-hero-dock-cell">
                  <span className="aw-mono-tag aw-crimson" style={{ fontSize: 11 }}>{num}</span>
                  <div style={{ fontSize: 14.5, fontWeight: 600, color: '#f5f2ef', letterSpacing: '-0.01em' }}>
                    {title}
                  </div>
                  <div style={{ fontSize: 12.5, lineHeight: 1.48, color: '#8f888c' }}>
                    {desc}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* =====================================================================
            SCREEN 2 — MOMENT 1: SCRUBBED EDITORIAL WORD-HIGHLIGHT (#080708)
           ===================================================================== */}
        <section ref={statementRef} className="aw-statement-band" data-moment="word-highlight">
          <div className="aw-wrap">
            <div className="aw-mono-tag aw-crimson" style={{ marginBottom: 24 }}>
              01 · ПОДХОД DRENDOR
            </div>
            <p className="aw-word-highlight">
              {STATEMENT_TOKENS.map((tk, i) => {
                const threshold = i / STATEMENT_TOKENS.length;
                const lit = wordProgress >= threshold;
                const color = lit
                  ? tk.accent
                    ? '#ff385c'
                    : '#f5f2ef'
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
            SCREENS 3–4 — MOMENT 2: PINNED CHAPTERS ON WARM PAPER (#f4f1ec)
           ===================================================================== */}
        <section ref={pinnedRef} className="aw-paper-band theme-light" data-moment="pinned-chapters">
          <div className="aw-wrap">
            <div style={{ marginBottom: 42 }}>
              <div className="aw-mono-tag aw-crimson" style={{ marginBottom: 10 }}>
                02 · ВОЗМОЖНОСТИ ПЛАТФОРМЫ
              </div>
              <h2 className="aw-h2" style={{ color: '#141213', maxWidth: 720 }}>
                Всё необходимое для работы в Telegram.
              </h2>
            </div>

            <div className="aw-pinned-grid">
              {/* Left 4 Chapters */}
              <div>
                {PINNED_CHAPTERS.map((ch, idx) => {
                  const active = idx === activeChapter;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      aria-current={active ? 'step' : undefined}
                      className="aw-chapter-btn"
                      onClick={() => {
                        setActiveChapter(idx);
                        setChapterLockedByClick(true);
                        window.setTimeout(() => setChapterLockedByClick(false), 1800);
                      }}
                      style={{ opacity: active ? 1 : 0.48 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span
                          className="aw-mono-tag"
                          style={{ color: active ? '#be123c' : '#7d767a' }}
                        >
                          {ch.num}
                        </span>
                        <h3 className="aw-h3" style={{ color: '#141213' }}>
                          {ch.title}
                        </h3>
                      </div>
                      <p style={{ margin: '4px 0 0 28px', fontSize: 15, lineHeight: 1.52, color: '#524c4f' }}>
                        {ch.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Right Sticky Obsidian Product Stage */}
              <div className="aw-sticky-stage">
                {/* Chapter 01: Live Pulsing Comet Lanes Diagram */}
                {activeChapter === 0 && (
                  <div
                    onMouseEnter={() => setDiagramRestartKey((k) => k + 1)}
                    style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', gap: 20 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div>
                        <div className="aw-mono-tag aw-crimson">АВТОМАТИЗАЦИЯ СЦЕНАРИЕВ</div>
                        <div style={{ fontSize: 18, fontWeight: 600, marginTop: 4 }}>
                          Как бот обрабатывает обращения
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDiagramPaused((p) => !p)}
                        aria-label={diagramPaused ? 'Возобновить анимацию схемы' : 'Остановить анимацию схемы'}
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: '50%',
                          border: '1px solid rgba(255,255,255,0.16)',
                          background: '#191619',
                          color: '#f5f2ef',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        {diagramPaused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
                      </button>
                    </div>

                    <svg
                      key={diagramRestartKey}
                      viewBox="0 0 640 290"
                      width="100%"
                      height="270"
                      role="img"
                      aria-label="Схема обработки команд в Drendor: Telegram -> Drendor -> Оплата, База клиентов, Публикация в канал"
                    >
                      <defs>
                        <linearGradient id="awComet" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#e11d48" stopOpacity="0" />
                          <stop offset="60%" stopColor="#e11d48" stopOpacity="0.9" />
                          <stop offset="100%" stopColor="#ff6b86" stopOpacity="1" />
                        </linearGradient>
                      </defs>

                      <path d="M 148 145 L 252 145" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" fill="none" />
                      <path d="M 382 145 C 425 145, 425 56, 468 56" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" fill="none" />
                      <path d="M 382 145 L 468 145" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" fill="none" />
                      <path d="M 382 145 C 425 145, 425 234, 468 234" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" fill="none" />

                      <path d="M 148 145 L 252 145" stroke="url(#awComet)" strokeWidth="2.6" fill="none" className={`aw-comet-path ${diagramPaused ? 'is-paused' : ''}`} />
                      <path d="M 382 145 C 425 145, 425 56, 468 56" stroke="url(#awComet)" strokeWidth="2.6" fill="none" className={`aw-comet-path ${diagramPaused ? 'is-paused' : ''}`} style={{ animationDelay: '0.35s' }} />
                      <path d="M 382 145 L 468 145" stroke="url(#awComet)" strokeWidth="2.6" fill="none" className={`aw-comet-path ${diagramPaused ? 'is-paused' : ''}`} style={{ animationDelay: '0.7s' }} />
                      <path d="M 382 145 C 425 145, 425 234, 468 234" stroke="url(#awComet)" strokeWidth="2.6" fill="none" className={`aw-comet-path ${diagramPaused ? 'is-paused' : ''}`} style={{ animationDelay: '1.05s' }} />

                      <rect x="14" y="114" width="134" height="62" rx="14" fill="#171417" stroke="rgba(255,255,255,0.14)" />
                      <text x="30" y="140" fill="#f5f2ef" fontSize="13" fontWeight="600" fontFamily="Onest, sans-serif">Клиент в чате</text>
                      <text x="30" y="160" fill="#9b9498" fontSize="11" fontFamily="JetBrains Mono, monospace">/start · Кнопка</text>

                      <rect x="252" y="106" width="130" height="78" rx="16" fill="#1f0910" stroke="#e11d48" strokeWidth="1.5" />
                      <text x="270" y="139" fill="#ffffff" fontSize="14" fontWeight="700" fontFamily="Unbounded, sans-serif">DRENDOR</text>
                      <text x="270" y="162" fill="#ff6b86" fontSize="11" fontFamily="JetBrains Mono, monospace">Облако 24/7</text>

                      <rect x="468" y="25" width="158" height="62" rx="14" fill="#171417" stroke="rgba(255,255,255,0.14)" />
                      <text x="484" y="51" fill="#f5f2ef" fontSize="12.5" fontWeight="600" fontFamily="Onest, sans-serif">Приём оплаты</text>
                      <text x="484" y="70" fill="#9b9498" fontSize="10.5" fontFamily="JetBrains Mono, monospace">Stars · USDT · СБП</text>

                      <rect x="468" y="114" width="158" height="62" rx="14" fill="#171417" stroke="rgba(255,255,255,0.14)" />
                      <text x="484" y="140" fill="#f5f2ef" fontSize="12.5" fontWeight="600" fontFamily="Onest, sans-serif">Выдача и база</text>
                      <text x="484" y="159" fill="#9b9498" fontSize="10.5" fontFamily="JetBrains Mono, monospace">Ключи · CRM-запись</text>

                      <rect x="468" y="203" width="158" height="62" rx="14" fill="#171417" stroke="rgba(255,255,255,0.14)" />
                      <text x="484" y="229" fill="#f5f2ef" fontSize="12.5" fontWeight="600" fontFamily="Onest, sans-serif">Пост в канал</text>
                      <text x="484" y="248" fill="#9b9498" fontSize="10.5" fontFamily="JetBrains Mono, monospace">Модерация · Архив</text>
                    </svg>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.10)', paddingTop: 16 }}>
                      <span className="aw-mono-tag" style={{ color: '#9b9498' }}>ОБНОВЛЕНИЕ БЕЗ ПЕРЕЗАПУСКА</span>
                      <Link to="/studio/demo" className="aw-btn aw-btn-primary aw-btn-sm">
                        <span>Открыть редактор</span>
                        <ArrowUpRight size={15} />
                      </Link>
                    </div>
                  </div>
                )}

                {/* Chapter 02: Interactive AI Copilot Stage */}
                {activeChapter === 1 && (
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', gap: 18 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        <div className="aw-mono-tag aw-crimson">ИИ-ПОМОЩНИК</div>
                        <div style={{ fontSize: 18, fontWeight: 600, marginTop: 4 }}>
                          От описания до готового сценария
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAiEmojiConsent((v) => !v)}
                        className="aw-btn aw-btn-outline aw-btn-sm"
                        style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}
                      >
                        Премиум-эмодзи: {aiEmojiConsent ? 'Да' : 'Нет'}
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ padding: 14, borderRadius: 14, background: '#191619', fontSize: 14, color: '#e6e0e3' }}>
                        <strong style={{ color: '#ff4769' }}>Запрос:</strong> Собери бота для продажи подписок с проверкой канала, пробным доступом на 3 дня и оплатой через Stars и CryptoBot.
                      </div>
                      <div style={{ padding: 16, borderRadius: 14, background: '#141114', border: '1px solid rgba(225,29,72,0.34)', fontSize: 13.5, color: '#ccc6c9' }}>
                        <div style={{ fontWeight: 600, color: '#ffffff', marginBottom: 8 }}>
                          План сборки · 6 шагов · {aiEmojiConsent ? 'С премиум-эмодзи и цветными кнопками' : 'Строгое текстовое оформление'}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, fontSize: 12.5 }}>
                          <span>01. Приветствие и реф-учёт</span>
                          <span>02. Проверка подписки на канал</span>
                          <span>03. Выдача пробного доступа</span>
                          <span>04. Оплата в Stars и USDT</span>
                          <span>05. Автовыдача доступа из базы</span>
                          <span>06. Кнопка входа в Mini App</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.10)', paddingTop: 16 }}>
                      <span className="aw-mono-tag" style={{ color: '#9b9498' }}>ГОТОВЫЙ ГРАФ ЗА МИНУТУ</span>
                      <button type="button" onClick={() => setAiModalOpen(true)} className="aw-btn aw-btn-primary aw-btn-sm">
                        <Sparkles size={14} />
                        <span>Попробовать ИИ</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Chapter 03: Live 12 Mini Apps + Subdomain Checker */}
                {activeChapter === 2 && (
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', gap: 16 }}>
                    <div>
                      <div className="aw-mono-tag aw-crimson">TELEGRAM MINI APPS</div>
                      <div style={{ fontSize: 18, fontWeight: 600, marginTop: 4 }}>
                        12 форматов приложений и личный поддомен
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {MINIAPP_ARCHETYPES.slice(0, 8).map((m, idx) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSelectedMiniAppIdx(idx)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 980,
                            border: selectedMiniAppIdx === idx ? '1px solid #e11d48' : '1px solid rgba(255,255,255,0.14)',
                            background: selectedMiniAppIdx === idx ? 'rgba(225,29,72,0.18)' : '#171417',
                            color: '#f5f2ef',
                            fontSize: 12.5,
                            fontWeight: 500,
                            cursor: 'pointer',
                          }}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    <div style={{ padding: 16, borderRadius: 14, background: '#171417', border: '1px solid rgba(255,255,255,0.10)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <strong style={{ fontSize: 15 }}>{activeMiniApp.defaultTitle}</strong>
                        <span className="aw-mono-tag aw-crimson">{activeMiniApp.badge}</span>
                      </div>
                      <p style={{ margin: '0 0 12px', fontSize: 13.5, color: '#a39ba0', lineHeight: 1.48 }}>
                        {activeMiniApp.shortDesc}
                      </p>
                      <form onSubmit={handleCheckSubdomain} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ flex: '1 1 180px', display: 'flex', alignItems: 'center', background: '#0b0a0b', border: '1px solid rgba(255,255,255,0.16)', borderRadius: 980, padding: '0 14px', height: 40 }}>
                          <input
                            type="text"
                            value={slugInput}
                            onChange={(e) => {
                              setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                              setSlugResult(null);
                            }}
                            aria-label="Адрес вашего Mini App"
                            style={{ border: 0, background: 'transparent', color: '#ffffff', fontSize: 13.5, fontWeight: 600, outline: 'none', width: '100%' }}
                          />
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: '#8b8488' }}>.drendor.com</span>
                        </div>
                        <button type="submit" disabled={slugChecking} className="aw-btn aw-btn-primary aw-btn-sm">
                          {slugChecking ? '...' : 'Проверить'}
                        </button>
                      </form>
                      {slugResult && (
                        <div style={{ marginTop: 10, fontSize: 12.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, color: slugResult.available ? '#22c55e' : '#ff385c' }}>
                          {slugResult.available ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                          {slugResult.full_domain} — {slugResult.available ? 'свободен для подключения' : 'уже занят'}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.10)', paddingTop: 16 }}>
                      <span className="aw-mono-tag" style={{ color: '#9b9498' }}>HTTPS И ЗАГРУЗКА СВОЕГО HTML</span>
                      <Link to={`/miniapps?template=${activeMiniApp.id}`} className="aw-btn aw-btn-primary aw-btn-sm">
                        <span>Открыть {activeMiniApp.label}</span>
                        <ArrowUpRight size={15} />
                      </Link>
                    </div>
                  </div>
                )}

                {/* Chapter 04: Interactive 4-Gateway Payment Terminal */}
                {activeChapter === 3 && (
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', gap: 18 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <div className="aw-mono-tag aw-crimson">ПРЯМЫЕ ПЛАТЕЖИ · 0% КОМИССИИ</div>
                        <div style={{ fontSize: 18, fontWeight: 600, marginTop: 4 }}>
                          Расчёт суммы по способам оплаты
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {[299, 490, 990].map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setPayDemoRub(val)}
                            className="tabular-nums"
                            style={{
                              height: 34,
                              padding: '0 12px',
                              borderRadius: 980,
                              border: payDemoRub === val ? '1px solid #e11d48' : '1px solid rgba(255,255,255,0.14)',
                              background: payDemoRub === val ? '#e11d48' : '#171417',
                              color: '#ffffff',
                              fontSize: 12.5,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {val} ₽
                          </button>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                      {[
                        { name: 'Telegram Stars', val: `${Math.round(payDemoRub / 2)} ★`, sub: 'Оплата прямо внутри чата' },
                        { name: 'CryptoBot', val: `${(payDemoRub / 92).toFixed(2)} USDT`, sub: 'USDT, TON и Bitcoin' },
                        { name: 'xRocket Pay', val: `${(payDemoRub / 480).toFixed(2)} TON`, sub: 'Зачисление на ваш кошелёк' },
                        { name: 'СБП и карты РФ', val: `${payDemoRub} ₽`, sub: 'QR-код любого банка' },
                      ].map((row) => (
                        <div key={row.name} style={{ padding: 14, borderRadius: 14, background: '#171417', border: '1px solid rgba(255,255,255,0.09)' }}>
                          <div style={{ fontSize: 12, color: '#9b9498', marginBottom: 4 }}>{row.name}</div>
                          <div className="tabular-nums" style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, color: '#f5f2ef' }}>
                            {row.val}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#7c7579', marginTop: 4 }}>{row.sub}</div>
                        </div>
                      ))}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.10)', paddingTop: 16 }}>
                      <span className="aw-mono-tag" style={{ color: '#22c55e' }}>100% ВЫРУЧКИ НА ВАШ СЧЁТ</span>
                      <Link to="/plans" className="aw-btn aw-btn-primary aw-btn-sm">
                        <span>Подключить оплату</span>
                        <ArrowUpRight size={15} />
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            SCREEN 5 — 3D RUBY MONOLITH + 7-DAY HOSTING & COMPARISON (#080708)
           ===================================================================== */}
        <section className="aw-obsidian-band">
          <div className="aw-wrap">
            <div className="aw-pinned-grid" style={{ alignItems: 'center' }}>
              {/* Left Monumental 3D Obsidian-Ruby Sculpture */}
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                <img
                  ref={monolithRef}
                  src="/images/awwwards/crimson-monolith.webp"
                  alt="Кристальный модуль облачного хостинга Drendor"
                  style={{
                    width: 'min(100%, 460px)',
                    height: 'auto',
                    display: 'block',
                  }}
                />
              </div>

              {/* Right Hosting Philosophy + Comparison */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                <div>
                  <div className="aw-mono-tag aw-crimson" style={{ marginBottom: 10 }}>
                    03 · ОБЛАЧНЫЙ ХОСТИНГ 24/7
                  </div>
                  <h2 className="aw-h2" style={{ marginBottom: 14 }}>
                    7 дней Pro бесплатно.
                    <br />
                    Затем бот остаётся онлайн.
                  </h2>
                  <p style={{ margin: 0, fontSize: 16, lineHeight: 1.56, color: '#a39ba0' }}>
                    Первую неделю вы пользуетесь всеми возможностями без ограничений и без привязки карты. По окончании теста бот продолжит принимать заявки бесплатно — или вы перейдёте на Pro от 299 ₽ в месяц.
                  </p>
                </div>

                {/* Interactive Comparison Box */}
                <div className="aw-card-dark" style={{ padding: 24 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18 }}>
                    <div style={{ fontWeight: 600, fontSize: 15, color: '#f5f2ef' }}>
                      {activeUpgrader.gain}
                    </div>
                    <select
                      aria-label="Сравнить Drendor с альтернативой"
                      value={upgraderBase}
                      onChange={(e) => setUpgraderBase(e.target.value as UpgraderId)}
                      className="soar-select"
                      style={{ width: 'auto', minHeight: 38, padding: '6px 14px', borderRadius: 980, fontSize: 13 }}
                    >
                      {(Object.keys(UPGRADER_MAP) as UpgraderId[]).map((k) => (
                        <option key={k} value={k}>
                          {UPGRADER_MAP[k].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {activeUpgrader.rows.map((r) => (
                      <div key={r.title}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                          <span style={{ color: '#e6e0e3' }}>{r.title}</span>
                          <span className="tabular-nums" style={{ color: '#ff4769', fontWeight: 600 }}>
                            {r.drVal} <span style={{ color: '#7c7579', fontWeight: 400 }}>/ {r.baseVal}</span>
                          </span>
                        </div>
                        <div style={{ height: 7, borderRadius: 999, background: '#242024', overflow: 'hidden' }}>
                          <div style={{ width: `${r.drPct}%`, height: '100%', background: 'linear-gradient(90deg, #c80e32, #ff385c)', borderRadius: 999, transition: 'width 500ms ease' }} />
                        </div>
                        <div style={{ height: 4, borderRadius: 999, background: '#1c181c', overflow: 'hidden', marginTop: 4 }}>
                          <div style={{ width: `${r.basePct}%`, height: '100%', background: '#5b5559', borderRadius: 999, transition: 'width 500ms ease' }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    className="aw-btn aw-btn-outline aw-btn-sm"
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
            SCREEN 6 — READY TEMPLATES EDITORIAL INDEX ON WARM PAPER (#presets)
           ===================================================================== */}
        <section id="presets" className="aw-paper-band theme-light">
          <div className="aw-wrap">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, marginBottom: 34 }}>
              <div>
                <div className="aw-mono-tag aw-crimson" style={{ marginBottom: 10 }}>
                  04 · ГОТОВЫЕ РЕШЕНИЯ
                </div>
                <h2 className="aw-h2" style={{ color: '#141213' }}>
                  18 шаблонов для старта.
                </h2>
              </div>

              <div className="aw-pill-group">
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
                    className="aw-pill-btn"
                    aria-pressed={presetFilter === id}
                    onClick={() => {
                      setPresetFilter(id);
                      setShowAllPresets(false);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="apple-grid-3">
              {visiblePresets.map((preset) => {
                const iconName = PRESET_ICON_MAP[preset.id] || 'ui-modules';
                const cleanName = stripPresetSlop(preset.name);
                const cleanDesc = stripPresetSlop(preset.description);
                const modCount = preset.default_flow?.nodes?.length || 6;
                return (
                  <article
                    key={preset.id}
                    className="aw-card-paper"
                    style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 18 }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                        <span style={{ width: 40, height: 40, borderRadius: 11, background: 'rgba(225,29,72,0.10)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          <KubaiIcon name={iconName} size={20} color="#be123c" />
                        </span>
                        <span className="aw-mono-tag" style={{ color: '#7d767a' }}>
                          {modCount} БЛОКОВ
                        </span>
                      </div>
                      <h3 style={{ fontFamily: 'var(--font)', fontSize: 17, fontWeight: 700, color: '#141213', margin: '0 0 7px' }}>
                        {cleanName}
                      </h3>
                      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.48, color: '#5d575a' }}>
                        {cleanDesc}
                      </p>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, borderTop: '1px solid rgba(20,18,19,0.09)' }}>
                      <Link
                        to={`/studio/demo?preset=${encodeURIComponent(preset.id)}`}
                        style={{ fontSize: 14, fontWeight: 600, color: '#be123c', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <span>Открыть в редакторе</span>
                        <ArrowUpRight size={15} />
                      </Link>

                      <button
                        type="button"
                        aria-label={`Подробнее о шаблоне ${cleanName}`}
                        onClick={() =>
                          setRicModal({
                            eyebrow: `Шаблон · ${modCount} блоков`,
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
                        style={{
                          width: 44,
                          height: 44,
                          border: 0,
                          background: 'transparent',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <span style={{ width: 34, height: 34, borderRadius: '50%', background: '#141213', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Plus size={16} />
                        </span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {filteredPresets.length > 6 && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 30, flexWrap: 'wrap' }}>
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
            SCREEN 7 — ARCHITECTURAL PRICING MATRIX (#pricing, #080708)
           ===================================================================== */}
        <section id="pricing" className="aw-obsidian-band">
          <div className="aw-wrap">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, marginBottom: 36 }}>
              <div>
                <div className="aw-mono-tag aw-crimson" style={{ marginBottom: 10 }}>
                  05 · ТАРИФЫ
                </div>
                <h2 className="aw-h2">Понятные условия без комиссий.</h2>
              </div>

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

            <div className="apple-grid-4">
              {PRICING_PLANS.map((plan) => {
                const eff = Math.round(plan.monthlyRub * DISCOUNTS[months]);
                return (
                  <div
                    key={plan.id}
                    className="aw-card-dark"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 20,
                      borderTop: plan.highlight ? '2px solid #e11d48' : undefined,
                      background: plan.highlight
                        ? 'linear-gradient(180deg, rgba(225, 29, 72, 0.14) 0%, #131113 42%)'
                        : '#131113',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                        <span className="aw-mono-tag" style={{ color: plan.highlight ? '#ff4769' : '#7c7579' }}>
                          {plan.code} · {plan.badge}
                        </span>
                      </div>
                      <h3 className="aw-h3" style={{ color: '#f5f2ef', marginBottom: 10 }}>
                        {plan.name}
                      </h3>
                      <div className="tabular-nums" style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', fontWeight: 700, marginBottom: 10 }}>
                        {eff === 0 ? '0 ₽' : `${eff} ₽`}
                        <span style={{ fontSize: 13.5, fontWeight: 400, color: '#8b8488' }}>/мес</span>
                      </div>
                      <p style={{ margin: '0 0 18px', fontSize: 13.5, color: '#9b9498', lineHeight: 1.5 }}>
                        {plan.desc}
                      </p>
                      <ul style={{ listStyle: 'none', padding: '16px 0 0', margin: 0, borderTop: '1px solid rgba(255,255,255,0.09)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {plan.specs.map((sp) => (
                          <li key={sp} style={{ display: 'flex', gap: 8, fontSize: 13.5, color: '#e6e0e3' }}>
                            <Check size={15} color={plan.highlight ? '#ff4769' : '#22c55e'} style={{ flexShrink: 0, marginTop: 3 }} />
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

      {/* Authentic ric-modal Detail Sheet */}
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
              <div className="aw-mono-tag aw-crimson" style={{ marginBottom: 10 }}>
                {ricModal.eyebrow}
              </div>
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
