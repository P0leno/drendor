import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw,
  Send,
} from 'lucide-react';
import { api, ApiHttpError } from '../../api/client';
import {
  MiniAppAIPaymentMethod,
  MiniAppStylePrefs,
} from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { KubaiIcon, KubaiIconName } from '../KubaiIcon';

interface MiniAppChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  plan_steps?: string[];
  quick_replies?: string[];
  build_log?: string[];
  is_build_result?: boolean;
  model_used?: string;
}

const STARTER_BRIEFS: Array<{
  icon: KubaiIconName;
  title: string;
  sub: string;
  prompt: string;
}> = [
  {
    icon: 'mod-payment',
    title: 'VPN-витрина OLED Dark',
    sub: 'Сетка 2×2 · тарифы в ₽ / USDT · шторка оплаты',
    prompt:
      'Сверстай минималистичный OLED Mini App для VPN-сервиса: главная карточка статуса, 4 тарифа сеткой 2×2, выезжающая Liquid Glass шторка с выбором периода и оплатой в CryptoBot / Stars, плюс профиль с активным ключом.',
  },
  {
    icon: 'mod-db_action',
    title: 'Барбершоп · запись iOS',
    sub: 'Услуги с длительностью · слоты времени · визиты',
    prompt:
      'Сделай минималистичный Mini App в стиле Apple для барбершопа: чистый список услуг с длительностью и ценой, выбор мастера и времени в шторке снизу, и вкладка Мои записи.',
  },
  {
    icon: 'ui-miniapp',
    title: 'Закрытый VIP-клуб',
    sub: 'Премиум-витрина · Bento профиль · FAQ',
    prompt:
      'Спроектируй премиальный Apple-минималистичный Mini App закрытого клуба: экран преимуществ, 3 тарифа подписки с переключателем месяц/год, Bento-профиль участника и быстрый вход в канал.',
  },
  {
    icon: 'mod-delivery',
    title: 'Кофейня и предзаказ',
    sub: 'Меню с фильтрами · корзина · быстрый заказ',
    prompt:
      'Сверстай минималистичное меню кофейни в Telegram Mini App: фильтры напитков, карточки с выбором объёма и молока в шторке, рабочая корзина и передача заказа в бот.',
  },
];

const BUILD_STAGES = [
  'Собираем дизайн-систему и SF Pro…',
  'Верстаем экраны, карточки и шторки…',
  'Подключаем стеклянный док и Telegram SDK…',
];

function parseStep(raw: string): { title: string; detail: string } {
  const cleaned = raw.replace(/^\s*\d+[\.\)\-]\s*/, '').trim();
  for (const sep of [' — ', ' – ', ' → ', ': ']) {
    const idx = cleaned.indexOf(sep);
    if (idx > 1 && idx < 48) {
      return {
        title: cleaned.slice(0, idx).trim(),
        detail: cleaned.slice(idx + sep.length).trim(),
      };
    }
  }
  return { title: cleaned, detail: '' };
}

interface MiniAppAICopilotProps {
  stylePrefs: MiniAppStylePrefs;
  currentHtml: string;
  onBuiltHtml: (payload: { html: string; suggestedName?: string; summary?: string }) => void;
  onOpenDomainTab: () => void;
}

export const MiniAppAICopilot: React.FC<MiniAppAICopilotProps> = ({
  stylePrefs,
  currentHtml,
  onBuiltHtml,
  onOpenDomainTab,
}) => {
  const { user, setUserDirect, refreshUser } = useAuth();
  const { pushToast } = useToast();
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const isAdmin = Boolean(user?.is_admin || user?.tg_id === 6252527489);

  const [messages, setMessages] = useState<MiniAppChatMessage[]>([]);
  const [draft, setDraft] = useState<string>('');
  const [planning, setPlanning] = useState<boolean>(false);
  const [building, setBuilding] = useState<boolean>(false);
  const [stageIdx, setStageIdx] = useState<number>(0);

  const [priceRub, setPriceRub] = useState<number>(590);
  const [priceStars, setPriceStars] = useState<number>(299);
  const [payMethod, setPayMethod] = useState<MiniAppAIPaymentMethod>('balance_rub');
  const [showAdminBilling, setShowAdminBilling] = useState<boolean>(false);
  const [modelLabel, setModelLabel] = useState<string>('gpt-4o-mini');
  const [isRealLLM, setIsRealLLM] = useState<boolean>(true);

  useEffect(() => {
    api
      .getAIConfig()
      .then((cfg) => {
        const clean = (cfg.model || cfg.active_engine_label || 'Drendor AI')
          .replace(/^openai\//i, '')
          .replace(/\s*\(Live API\)/i, '');
        setModelLabel(clean);
        setIsRealLLM(Boolean(cfg.is_real_llm));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, planning, building]);

  useEffect(() => {
    if (!building) {
      setStageIdx(0);
      return;
    }
    const t = window.setInterval(() => {
      setStageIdx((v) => (v + 1) % BUILD_STAGES.length);
    }, 2600);
    return () => window.clearInterval(t);
  }, [building]);

  const handlePlan = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || planning || building) return;

    if (!user) {
      pushToast('Войдите через Telegram для работы с ИИ-вёрсткой', 'info');
      return;
    }

    const userMsg: MiniAppChatMessage = {
      id: `mu_${Date.now()}`,
      role: 'user',
      content: text,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!overrideText) setDraft('');
    setPlanning(true);

    try {
      const res = await api.aiMiniApp({
        action: 'plan',
        messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        style: stylePrefs,
      });
      if (res.price_rub) setPriceRub(res.price_rub);
      if (res.price_stars) setPriceStars(res.price_stars);
      if (res.model_used) {
        setModelLabel(res.model_used.replace(/^openai\//i, '').replace(/\s*\(Live API\)/i, ''));
      }
      setIsRealLLM(Boolean(res.is_real_llm));

      setMessages((prev) => [
        ...prev,
        {
          id: `ma_${Date.now()}`,
          role: 'assistant',
          content: res.reply || 'План экранов готов. Можно уточнить детали или запустить вёрстку.',
          plan_steps: res.plan_steps,
          quick_replies: res.quick_replies,
          model_used: res.model_used,
        },
      ]);
    } catch (err: any) {
      const msg = err?.message || 'Ошибка планирования Mini App';
      pushToast(msg, 'error');
      setMessages((prev) => [
        ...prev,
        {
          id: `me_${Date.now()}`,
          role: 'assistant',
          content: `Не удалось составить план (${msg}). Попробуйте повторить запрос.`,
        },
      ]);
    } finally {
      setPlanning(false);
    }
  };

  const handleBuild = async (explicitMethod?: MiniAppAIPaymentMethod) => {
    if (building || planning) return;
    if (!user) {
      pushToast('Войдите через Telegram для генерации вёрстки Mini App', 'info');
      return;
    }

    let history = [...messages];
    const pending = draft.trim();
    if (pending) {
      history = [...history, { id: `mub_${Date.now()}`, role: 'user', content: pending }];
      setMessages(history);
      setDraft('');
    }
    if (history.length === 0) {
      pushToast('Сначала опишите Mini App или выберите пример', 'info');
      return;
    }

    const method: MiniAppAIPaymentMethod =
      explicitMethod || (isAdmin ? 'admin_free' : payMethod);

    setBuilding(true);
    try {
      const res = await api.aiMiniApp({
        action: 'build',
        messages: history.map((m) => ({ role: m.role, content: m.content })),
        style: stylePrefs,
        current_html: currentHtml.length < 18000 ? currentHtml : undefined,
        payment_method: method,
      });

      if (res.requires_payment) {
        if (res.setup_required && res.message) {
          pushToast(res.message, 'info');
          return;
        }
        if (res.invoice_url) {
          window.open(res.invoice_url, '_blank');
          pushToast(
            res.amount_usdt
              ? `Счёт на ${res.amount_usdt} USDT открыт`
              : `Счёт на ${priceStars} Stars открыт в Telegram`
          );
        }
        return;
      }

      if (res.user) setUserDirect(res.user);
      else refreshUser().catch(() => {});

      if (res.html) {
        onBuiltHtml({
          html: res.html,
          suggestedName: res.suggested_name,
          summary: res.summary,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `mb_${Date.now()}`,
            role: 'assistant',
            content:
              res.reply ||
              'Mini App сверстан и загружен в предпросмотр iPhone. Нажмите «Опубликовать», чтобы выложить на *.drendor.com.',
            build_log: res.build_log,
            is_build_result: true,
            model_used: res.model_used,
          },
        ]);
        pushToast(res.summary || 'Вёрстка Mini App готова');
      } else {
        pushToast('ИИ не вернул HTML — попробуйте уточнить задачу', 'info');
      }
    } catch (err: any) {
      if (err instanceof ApiHttpError && err.status === 402) {
        const inv = err.payload?.invoice_url;
        if (inv) {
          window.open(inv, '_blank');
          pushToast(`Недостаточно баланса (${priceRub} ₽) — открыт счёт Telegram Stars`, 'info');
        } else {
          pushToast(`Недостаточно средств (${priceRub} ₽ или ${priceStars} Stars)`, 'error');
        }
      } else {
        const msg = err?.message || 'Ошибка генерации вёрстки';
        pushToast(msg, 'error');
        setMessages((prev) => [
          ...prev,
          {
            id: `meb_${Date.now()}`,
            role: 'assistant',
            content: `Не удалось завершить вёрстку: ${msg}. Повторите попытку.`,
          },
        ]);
      }
    } finally {
      setBuilding(false);
    }
  };

  const lastPlanId = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant' && messages[i].plan_steps?.length) {
        return messages[i].id;
      }
    }
    return null;
  })();

  const priceChipLabel = isAdmin
    ? 'Бесплатно · Admin'
    : payMethod === 'balance_stars' || payMethod === 'stars_invoice'
    ? `${priceStars} Stars`
    : payMethod === 'cryptobot' || payMethod === 'xrocket'
    ? `≈ ${(priceRub / 92).toFixed(2)} USDT`
    : `${priceRub} ₽`;

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* Clean Single-Row Header */}
      <div
        style={{
          padding: '9px 12px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 650,
            color: 'var(--ink-secondary)',
            minWidth: 0,
          }}
        >
          <span
            className="ai-live-dot"
            style={{ background: isRealLLM ? '#10b981' : '#e11d48' }}
          />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {modelLabel}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <span
            style={{
              padding: '3px 9px',
              borderRadius: 999,
              background: 'var(--bg-muted)',
              border: '1px solid var(--border)',
              fontSize: 11,
              fontWeight: 650,
              color: 'var(--ink-secondary)',
            }}
          >
            {isAdmin ? `Admin · 0 ₽ (обычно ${priceRub} ₽)` : `${priceRub} ₽ · ${priceStars} Stars`}
          </span>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              title="Новый проект"
              style={{
                width: 26,
                height: 26,
                borderRadius: 999,
                border: '1px solid var(--border)',
                background: 'var(--bg-muted)',
                color: 'var(--ink-muted)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <RotateCcw size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Chat & Visual Plan Feed */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '14px 12px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {messages.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 2 }}>
            <div style={{ padding: '2px 2px 0' }}>
              <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.02em', marginBottom: 4 }}>
                Индивидуальная ИИ-вёрстка Mini App
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', lineHeight: 1.48 }}>
                Обсудим экраны бесплатно, затем сверстаем чистый интерактивный код в стиле Apple Minimalism ({priceRub} ₽ / {priceStars} Stars).
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {STARTER_BRIEFS.map((b) => (
                <button
                  key={b.title}
                  type="button"
                  onClick={() => handlePlan(b.prompt)}
                  className="module-drag-card"
                  style={{ cursor: 'pointer', padding: '9px 10px' }}
                >
                  <span className="apple-icon-squircle" style={{ width: 32, height: 32, borderRadius: 9 }}>
                    <KubaiIcon name={b.icon} size={16} />
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 650, color: 'var(--ink)' }}>
                      {b.title}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--ink-muted)',
                        marginTop: 2,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {b.sub}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) =>
            msg.role === 'user' ? (
              <div
                key={msg.id}
                style={{
                  alignSelf: 'flex-end',
                  maxWidth: '88%',
                  padding: '9px 13px',
                  borderRadius: '16px 16px 4px 16px',
                  background: 'var(--crimson-600)',
                  color: '#ffffff',
                  fontSize: 13,
                  lineHeight: 1.45,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {msg.content}
              </div>
            ) : (
              <div
                key={msg.id}
                style={{
                  alignSelf: 'flex-start',
                  width: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 9,
                }}
              >
                <div
                  style={{
                    padding: '10px 13px',
                    borderRadius: '15px 15px 15px 4px',
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border)',
                    fontSize: 13,
                    lineHeight: 1.5,
                    color: 'var(--ink)',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {msg.content}
                </div>

                {/* Numbered Visual Screen Blueprint */}
                {msg.plan_steps && msg.plan_steps.length > 0 && (
                  <div
                    style={{
                      padding: '13px 14px',
                      borderRadius: 16,
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-strong)',
                      boxShadow: 'var(--shadow-sm)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 11,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 11.5, fontWeight: 750 }}>Экраны Mini App</span>
                      <span style={{ fontSize: 11, color: 'var(--ink-muted)', fontWeight: 600 }}>
                        {msg.plan_steps.length} блоков
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {msg.plan_steps.map((s, idx) => {
                        const parsed = parseStep(s);
                        const isLast = idx === msg.plan_steps!.length - 1;
                        return (
                          <div key={idx} style={{ display: 'flex', alignItems: 'stretch', gap: 10 }}>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 20, flexShrink: 0 }}>
                              <span
                                style={{
                                  width: 20,
                                  height: 20,
                                  borderRadius: '50%',
                                  background: idx === 0 ? 'var(--crimson-600)' : 'var(--bg-subtle)',
                                  color: idx === 0 ? '#ffffff' : 'var(--ink)',
                                  border: idx === 0 ? 'none' : '1px solid var(--border-strong)',
                                  fontSize: 11,
                                  fontWeight: 750,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                {idx + 1}
                              </span>
                              {!isLast && (
                                <span
                                  style={{
                                    width: 1.5,
                                    flex: 1,
                                    minHeight: 10,
                                    background: 'var(--border-strong)',
                                    margin: '3px 0',
                                  }}
                                />
                              )}
                            </div>
                            <div style={{ paddingBottom: isLast ? 0 : 9, minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: 12.5, fontWeight: 650, lineHeight: 1.3 }}>
                                {parsed.title}
                              </div>
                              {parsed.detail && (
                                <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', lineHeight: 1.4, marginTop: 2 }}>
                                  {parsed.detail}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Paid Build CTA inside latest plan */}
                    {msg.id === lastPlanId && (
                      <div
                        style={{
                          paddingTop: 10,
                          borderTop: '1px solid var(--border)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        {!isAdmin && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {(
                              [
                                { id: 'balance_rub' as const, label: `${priceRub} ₽` },
                                { id: 'balance_stars' as const, label: `${priceStars} Stars` },
                                { id: 'cryptobot' as const, label: 'CryptoBot' },
                                { id: 'xrocket' as const, label: 'xRocket' },
                                { id: 'stars_invoice' as const, label: 'Счёт TG' },
                              ] as const
                            ).map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setPayMethod(m.id)}
                                style={{
                                  height: 26,
                                  padding: '0 8px',
                                  borderRadius: 999,
                                  border:
                                    payMethod === m.id
                                      ? '1px solid var(--crimson-500)'
                                      : '1px solid var(--border)',
                                  background:
                                    payMethod === m.id ? 'var(--crimson-soft)' : 'transparent',
                                  color: payMethod === m.id ? 'var(--crimson-600)' : 'var(--ink-secondary)',
                                  fontSize: 11,
                                  fontWeight: 650,
                                  cursor: 'pointer',
                                }}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={building || planning}
                          onClick={() => handleBuild()}
                          className="btn-pill btn-crimson"
                          style={{
                            width: '100%',
                            height: 40,
                            padding: '0 14px',
                            fontSize: 13,
                            justifyContent: 'space-between',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                            {building ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <KubaiIcon name="ui-copilot" size={15} />
                            )}
                            <span>{building ? 'Верстаем Mini App…' : 'Сверстать Mini App'}</span>
                          </span>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: 'rgba(255,255,255,0.2)',
                              fontSize: 11,
                              fontWeight: 700,
                            }}
                          >
                            {priceChipLabel}
                          </span>
                        </button>

                        {isAdmin && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setShowAdminBilling((v) => !v)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: 'var(--ink-muted)',
                                fontSize: 11.5,
                                fontWeight: 550,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                padding: 0,
                              }}
                            >
                              <span>Тест оплаты ({priceRub} ₽)</span>
                              {showAdminBilling ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                            </button>
                            {showAdminBilling && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
                                <button
                                  type="button"
                                  disabled={building}
                                  onClick={() => handleBuild('balance_rub')}
                                  className="btn-pill btn-surface btn-pill-sm"
                                  style={{ height: 30, fontSize: 11.5, padding: '0 10px' }}
                                >
                                  Списать {priceRub} ₽
                                </button>
                                <button
                                  type="button"
                                  disabled={building}
                                  onClick={() => handleBuild('balance_stars')}
                                  className="btn-pill btn-surface btn-pill-sm"
                                  style={{ height: 30, fontSize: 11.5, padding: '0 10px' }}
                                >
                                  Списать {priceStars} Stars
                                </button>
                                <button
                                  type="button"
                                  disabled={building}
                                  onClick={() => handleBuild('cryptobot')}
                                  className="btn-pill btn-surface btn-pill-sm"
                                  style={{ height: 30, fontSize: 11.5, padding: '0 10px' }}
                                >
                                  CryptoBot
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Completed Build Log */}
                {msg.is_build_result && (
                  <div
                    style={{
                      padding: '11px 13px',
                      borderRadius: 14,
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-strong)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    {msg.build_log && msg.build_log.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--ink-secondary)' }}>
                        {msg.build_log.slice(0, 5).map((line, i) => (
                          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <CheckCircle2 size={13} color="#10b981" style={{ flexShrink: 0 }} />
                            <span>{line}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={onOpenDomainTab}
                      className="btn-pill btn-soft btn-pill-sm"
                      style={{ height: 34, fontSize: 12.5, width: '100%' }}
                    >
                      Опубликовать на *.drendor.com →
                    </button>
                  </div>
                )}

                {msg.quick_replies && msg.quick_replies.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {msg.quick_replies.slice(0, 3).map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={planning || building}
                        onClick={() => handlePlan(q)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: 999,
                          border: '1px solid var(--border-strong)',
                          background: 'var(--bg-elevated)',
                          color: 'var(--ink-secondary)',
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        + {q}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          )
        )}

        {(planning || building) && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 12px',
              borderRadius: 12,
              background: 'var(--bg-muted)',
              border: '1px solid var(--border)',
              fontSize: 12.5,
              color: 'var(--ink-secondary)',
              alignSelf: 'flex-start',
            }}
          >
            <Loader2 size={14} className="animate-spin" color="var(--crimson-600)" />
            <span>{building ? BUILD_STAGES[stageIdx] : 'Проектируем экраны Mini App…'}</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Compact Composer */}
      <div
        style={{
          padding: '10px 12px 12px',
          borderTop: '1px solid var(--border)',
          background: 'var(--bg-elevated)',
          flexShrink: 0,
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handlePlan();
          }}
          style={{ display: 'flex', alignItems: 'flex-end', gap: 7 }}
        >
          <textarea
            rows={2}
            className="soar-textarea"
            style={{
              flex: 1,
              padding: '9px 12px',
              fontSize: 13,
              lineHeight: 1.4,
              resize: 'none',
              minHeight: 42,
              maxHeight: 100,
              borderRadius: 13,
            }}
            placeholder={
              messages.length > 0
                ? 'Уточнить экраны, цвета или попросить правку...'
                : 'Опишите дизайн и разделы вашего Mini App...'
            }
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handlePlan();
              }
            }}
          />
          <button
            type="submit"
            disabled={planning || building || !draft.trim()}
            className="btn-pill btn-crimson"
            style={{ width: 42, height: 42, padding: 0, flexShrink: 0 }}
            aria-label="Отправить"
          >
            <Send size={15} />
          </button>
        </form>
      </div>
    </div>
  );
};
