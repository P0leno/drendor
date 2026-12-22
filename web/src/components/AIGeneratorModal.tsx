import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronUp, Loader2, X } from 'lucide-react';
import { api, ApiHttpError } from '../api/client';
import { AIPaymentMethod, FlowGraph, KeywordTrigger } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { KubaiIcon, KubaiIconName } from './KubaiIcon';
import { buildLocalAiFallbackFlow, computeBfsAutoLayout } from './studio/flowMeta';

const AI_QUICK_IDEAS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Автошоп',
    prompt:
      'Магазин цифровых ключей и VIP-подписок с проверкой канала, оплатой и построчной автовыдачей товара',
  },
  {
    label: 'VPN-сервис',
    prompt:
      'Продажа VPN-ключей: бесплатный тест на 3 дня за подписку на канал, покупка ключа на 30 дней и инструкция по установке',
  },
  {
    label: 'Предложка',
    prompt:
      'Предложка для Telegram-канала: приём постов от подписчиков, запись в таблицу БД и модерация перед публикацией',
  },
  {
    label: 'VIP-клуб',
    prompt:
      'Платный доступ в закрытый канал и чат: презентация преимуществ, оплата подписки, выдача ссылки и CRM-тег VIP',
  },
  {
    label: 'Запись',
    prompt:
      'Онлайн-запись на услуги: прайс, сбор даты и контакта клиента в таблицу БД и уведомление владельцу',
  },
];

const GENERATION_STEPS = [
  'Проектируем логику и ветки...',
  'Создаём модули и тексты...',
  'Соединяем связи и триггеры...',
];

interface AIGeneratorModalProps {
  open: boolean;
  onClose: () => void;
  botId?: string;
  applyDirectlyToBot?: boolean;
  onGenerated?: (result: {
    flow: FlowGraph;
    triggers: KeywordTrigger[];
    summary: string;
    suggestedName?: string;
  }) => void;
}

export const AIGeneratorModal: React.FC<AIGeneratorModalProps> = ({
  open,
  onClose,
  botId,
  applyDirectlyToBot = false,
  onGenerated,
}) => {
  const navigate = useNavigate();
  const { user, refreshUser, setUserDirect } = useAuth();
  const { pushToast } = useToast();

  const [prompt, setPrompt] = useState<string>('');
  const [optPay, setOptPay] = useState<boolean>(true);
  const [optSubCheck, setOptSubCheck] = useState<boolean>(false);
  const [optDelivery, setOptDelivery] = useState<boolean>(false);
  const [optAiAgent, setOptAiAgent] = useState<boolean>(false);

  const isAdmin = Boolean(user?.is_admin || user?.tg_id === 6252527489);
  const hasPaidPlan = Boolean(
    isAdmin || user?.plan === 'pro' || user?.plan === 'miniapp_pro' || user?.plan === 'max'
  );
  // Paid/Pro users get Premium Emojis + Colored Buttons enabled automatically; Free users are offered it with 1-click decline!
  const [optPremiumEmojis, setOptPremiumEmojis] = useState<boolean>(true);
  const [adminFree, setAdminFree] = useState<boolean>(isAdmin);
  const [priceStars, setPriceStars] = useState<number>(99);
  const [priceRub, setPriceRub] = useState<number>(199);
  const [balanceStars, setBalanceStars] = useState<number>(user?.balance_stars ?? 0);
  const [balanceRub, setBalanceRub] = useState<number>(user?.balance_rub ?? 0);

  const [selectedPayMethod, setSelectedPayMethod] = useState<
    'balance_stars' | 'balance_rub' | 'stars_invoice'
  >('balance_stars');
  const [showAdminBilling, setShowAdminBilling] = useState<boolean>(false);

  const [generating, setGenerating] = useState<boolean>(false);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [toppingUp, setToppingUp] = useState<boolean>(false);

  useEffect(() => {
    setAdminFree(Boolean(user?.is_admin || user?.tg_id === 6252527489));
    setBalanceStars(user?.balance_stars ?? 0);
    setBalanceRub(user?.balance_rub ?? 0);
  }, [user]);

  useEffect(() => {
    if (!open || !user) return;
    api
      .generateBotFlowWithAI({
        prompt: 'quote',
        payment_method: 'preview_quote',
      })
      .then((q) => {
        if (q.admin_free !== undefined) setAdminFree(Boolean(q.admin_free));
        if (q.price_stars) setPriceStars(q.price_stars);
        if (q.price_rub) setPriceRub(q.price_rub);
        if (q.user_balance_stars !== undefined) setBalanceStars(q.user_balance_stars);
        if (q.user_balance_rub !== undefined) setBalanceRub(q.user_balance_rub);
      })
      .catch(() => {});
  }, [open, user]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !generating) onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, generating, onClose]);

  if (!open) return null;

  const buildFullPrompt = () => {
    const base = prompt.trim();
    const extras: string[] = [];
    if (optPay) extras.push('приём оплаты (Stars / CryptoBot / xRocket)');
    if (optSubCheck) extras.push('проверка подписки на канал');
    if (optDelivery) extras.push('автовыдача цифровых товаров');
    if (optAiAgent) extras.push('ИИ-консультант');
    return extras.length > 0 ? `${base}. Подключить: ${extras.join(', ')}.` : base;
  };

  const handleTopupDemo = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    setToppingUp(true);
    try {
      const res = await api.topupTestBalance(200, 500);
      if (res.user) {
        setUserDirect(res.user);
        setBalanceStars(res.user.balance_stars);
        setBalanceRub(res.user.balance_rub);
      } else {
        await refreshUser();
        setBalanceStars((prev) => prev + 200);
        setBalanceRub((prev) => prev + 500);
      }
      pushToast('Баланс пополнен (+200 Stars / +500 ₽)');
    } finally {
      setToppingUp(false);
    }
  };

  const handleRunArchitect = async (method: AIPaymentMethod) => {
    if (!prompt.trim()) {
      pushToast('Опишите задачу или выберите идею', 'error');
      return;
    }
    if (!user) {
      pushToast('Войдите через Telegram для запуска ИИ-Архитектора', 'info');
      onClose();
      navigate('/login');
      return;
    }

    setGenerating(true);
    setStepIdx(0);
    const stepTimer = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % GENERATION_STEPS.length);
    }, 650);

    try {
      const fullPrompt = buildFullPrompt();
      const res = await api.generateBotFlowWithAI({
        prompt: fullPrompt,
        bot_id: botId && botId !== 'demo' ? botId : undefined,
        apply_to_bot: Boolean(applyDirectlyToBot && botId && botId !== 'demo'),
        payment_method: method,
        premium_emojis: optPremiumEmojis,
      });

      if (res.requires_payment && res.invoice_url) {
        window.open(res.invoice_url, '_blank');
        pushToast(`Счёт на ${priceStars} Stars открыт в Telegram`);
        return;
      }

      if (res.user) {
        setUserDirect(res.user);
      } else {
        await refreshUser();
      }

      const generatedFlow = res.flow
        ? computeBfsAutoLayout(res.flow)
        : buildLocalAiFallbackFlow(fullPrompt).flow;
      const generatedTriggers = res.triggers || [];
      const summary =
        res.summary || `Собран граф из ${generatedFlow.nodes.length} модулей`;

      pushToast(summary);

      if (onGenerated) {
        onGenerated({
          flow: generatedFlow,
          triggers: generatedTriggers,
          summary,
          suggestedName: res.suggested_name,
        });
        onClose();
      } else {
        const targetId = botId || 'demo';
        onClose();
        navigate(`/studio/${encodeURIComponent(targetId)}`, {
          state: {
            aiGeneratedFlow: generatedFlow,
            aiGeneratedTriggers: generatedTriggers,
            aiBuildLog: res.build_log || [],
            aiSummary: summary,
          },
        });
      }
    } catch (err: any) {
      if (err instanceof ApiHttpError && err.status === 402) {
        const inv = err.payload?.invoice_url;
        if (inv) {
          window.open(inv, '_blank');
          pushToast('Недостаточно баланса — открыт счёт Telegram Stars', 'info');
        } else {
          pushToast(`Недостаточно средств (${priceStars} Stars или ${priceRub} ₽)`, 'error');
        }
      } else {
        const fb = buildLocalAiFallbackFlow(buildFullPrompt());
        if (onGenerated) {
          onGenerated(fb);
          onClose();
          pushToast(fb.summary);
        } else {
          pushToast(err?.message || 'Ошибка генерации сценария', 'error');
        }
      }
    } finally {
      window.clearInterval(stepTimer);
      setGenerating(false);
    }
  };

  const moduleToggles: Array<{
    id: string;
    label: string;
    icon: KubaiIconName;
    checked: boolean;
    toggle: () => void;
  }> = [
    {
      id: 'pay',
      label: 'Оплата',
      icon: 'mod-payment',
      checked: optPay,
      toggle: () => setOptPay((v) => !v),
    },
    {
      id: 'sub',
      label: 'Подписка',
      icon: 'mod-condition',
      checked: optSubCheck,
      toggle: () => setOptSubCheck((v) => !v),
    },
    {
      id: 'deliv',
      label: 'Выдача',
      icon: 'mod-delivery',
      checked: optDelivery,
      toggle: () => setOptDelivery((v) => !v),
    },
    {
      id: 'ai',
      label: 'ИИ-чат',
      icon: 'mod-ai',
      checked: optAiAgent,
      toggle: () => setOptAiAgent((v) => !v),
    },
  ];

  const primaryCtaLabel = generating
    ? 'Собираем...'
    : adminFree
    ? 'Собрать бота'
    : selectedPayMethod === 'balance_rub'
    ? `Собрать · ${priceRub} ₽`
    : `Собрать · ${priceStars} Stars`;

  return (
    <div className="modal-backdrop" onClick={() => !generating && onClose()}>
      <div
        className="soar-card apple-modal-sheet"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 520,
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: 26,
          borderRadius: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
        }}
      >
        {/* Minimal Apple Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <span className="apple-icon-squircle" style={{ width: 36, height: 36, borderRadius: 11 }}>
              <KubaiIcon name="ui-copilot" size={18} />
            </span>
            <div>
              <h2
                style={{
                  margin: 0,
                  fontSize: 19,
                  fontWeight: 700,
                  letterSpacing: '-0.025em',
                  lineHeight: 1.2,
                }}
              >
                ИИ-Архитектор
              </h2>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 2 }}>
                Опишите задачу — соберём готовый граф бота
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={onClose}
            aria-label="Закрыть"
            className="apple-icon-btn"
            style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Prompt Input + 5 Clean Quick Chips */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <textarea
            rows={4}
            className="soar-textarea"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Например: магазин VPN-ключей с проверкой канала, оплатой в CryptoBot и автовыдачей..."
            style={{
              padding: '13px 15px',
              fontSize: 14.5,
              lineHeight: 1.5,
              resize: 'none',
              borderRadius: 16,
            }}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {AI_QUICK_IDEAS.map((idea) => {
              const active = prompt === idea.prompt;
              return (
                <button
                  key={idea.label}
                  type="button"
                  className="glass-node-btn"
                  aria-pressed={active}
                  onClick={() => setPrompt(idea.prompt)}
                  style={{
                    height: 32,
                    padding: '0 13px',
                    borderRadius: 999,
                    fontSize: 12.5,
                    fontWeight: active ? 650 : 550,
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  {idea.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact Single-Row Monochrome Module Toggles */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>
            Включить модули
          </span>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            {moduleToggles.map((item) => (
              <button
                key={item.id}
                type="button"
                className="glass-node-btn"
                aria-pressed={item.checked}
                onClick={item.toggle}
                style={{
                  flex: '1 1 auto',
                  height: 38,
                  padding: '0 12px',
                  borderRadius: 12,
                  fontSize: 12.5,
                  fontWeight: item.checked ? 650 : 550,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap',
                }}
              >
                <KubaiIcon name={item.icon} size={14} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          {/* Premium Emojis & Colored Buttons Smart Consent Switch */}
          <div
            className="glass-inset"
            style={{
              marginTop: 4,
              padding: '10px 12px',
              borderRadius: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12.5, fontWeight: 650, color: 'var(--label)' }}>
                Премиум-эмодзи и цветные кнопки
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--label-2)', marginTop: 1 }}>
                {hasPaidPlan
                  ? 'Активно автоматически на вашем тарифе · тексты и кнопки'
                  : optPremiumEmojis
                  ? 'Предлагаем с прем-эмодзи и цветами — можно отключить справа'
                  : 'Отключено — соберём чистый сценарий без прем-эмодзи'}
              </div>
            </div>
            <div className="apple-segmented apple-segmented--pill" role="group" aria-label="Премиум-эмодзи">
              <button
                type="button"
                className="apple-segmented-btn"
                aria-pressed={optPremiumEmojis}
                onClick={() => setOptPremiumEmojis(true)}
                style={{ minHeight: 28, padding: '0 10px', fontSize: 11.5 }}
              >
                С эмодзи
              </button>
              <button
                type="button"
                className="apple-segmented-btn"
                aria-pressed={!optPremiumEmojis}
                onClick={() => setOptPremiumEmojis(false)}
                style={{ minHeight: 28, padding: '0 10px', fontSize: 11.5 }}
              >
                Без них
              </button>
            </div>
          </div>
        </div>

        {/* Subtle Generation Status */}
        {generating && (
          <div
            className="glass-inset"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 9,
              padding: '10px 13px',
              borderRadius: 14,
              fontSize: 13,
              color: 'var(--ink-secondary)',
            }}
          >
            <Loader2 size={15} className="animate-spin" color="var(--crimson-600)" />
            <span>{GENERATION_STEPS[stepIdx]}</span>
          </div>
        )}

        {/* Non-Admin Compact Payment Selector */}
        {!adminFree && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
              paddingTop: 14,
              borderTop: '1px solid var(--border)',
            }}
          >
            <div className="apple-segmented apple-segmented--pill" role="group" aria-label="Способ оплаты ИИ">
              {(
                [
                  { id: 'balance_stars' as const, label: `${priceStars} Stars` },
                  { id: 'balance_rub' as const, label: `${priceRub} ₽` },
                  { id: 'stars_invoice' as const, label: 'Счёт TG' },
                ] as const
              ).map((opt) => {
                const active = selectedPayMethod === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className="apple-segmented-btn"
                    aria-pressed={active}
                    onClick={() => setSelectedPayMethod(opt.id)}
                    style={{ minHeight: 28, padding: '0 11px', fontSize: 12 }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--ink-muted)' }}>
              <span>
                Баланс: <strong style={{ color: 'var(--ink)' }}>{balanceStars}</strong> Stars · {balanceRub} ₽
              </span>
              {balanceStars < priceStars && (
                <button
                  type="button"
                  disabled={toppingUp}
                  onClick={handleTopupDemo}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--crimson-600)',
                    fontSize: 12,
                    fontWeight: 650,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  {toppingUp ? '...' : '+200'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Clean Single Footer Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            paddingTop: adminFree ? 16 : 2,
            borderTop: adminFree ? '1px solid var(--border)' : 'none',
          }}
        >
          {adminFree ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 13, color: 'var(--ink-secondary)', fontWeight: 550 }}>
                Бесплатно · Admin
              </span>
              <button
                type="button"
                onClick={() => setShowAdminBilling((v) => !v)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--ink-muted)',
                  fontSize: 12,
                  fontWeight: 550,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  padding: '2px 4px',
                }}
              >
                <span>Оплата</span>
                {showAdminBilling ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            </div>
          ) : (
            <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              Соберёт и откроет в конструкторе
            </span>
          )}

          <button
            type="button"
            disabled={generating || !prompt.trim()}
            onClick={() =>
              handleRunArchitect(adminFree ? 'admin_free' : selectedPayMethod)
            }
            className="btn-pill btn-crimson"
            style={{ height: 42, padding: '0 20px', fontSize: 14 }}
          >
            {generating ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <KubaiIcon name="ui-copilot" size={16} />
            )}
            <span>{primaryCtaLabel}</span>
          </button>
        </div>

        {/* Optional Collapsible Admin Billing Test Controls */}
        {adminFree && showAdminBilling && (
          <div
            className="glass-inset"
            style={{
              padding: 12,
              borderRadius: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12,
                color: 'var(--ink-secondary)',
              }}
            >
              <span>
                Баланс: <strong>{balanceStars} Stars</strong> · {balanceRub} ₽
              </span>
              <button
                type="button"
                disabled={toppingUp}
                onClick={handleTopupDemo}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--crimson-600)',
                  fontSize: 12,
                  fontWeight: 650,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                {toppingUp ? '...' : '+200 Stars'}
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={generating || !prompt.trim()}
                onClick={() => handleRunArchitect('balance_stars')}
                className="btn-pill btn-surface btn-pill-sm"
                style={{ flex: 1, height: 34, fontSize: 12, padding: '0 10px' }}
              >
                Тест {priceStars} Stars
              </button>
              <button
                type="button"
                disabled={generating || !prompt.trim()}
                onClick={() => handleRunArchitect('balance_rub')}
                className="btn-pill btn-surface btn-pill-sm"
                style={{ flex: 1, height: 34, fontSize: 12, padding: '0 10px' }}
              >
                Тест {priceRub} ₽
              </button>
              <button
                type="button"
                disabled={generating || !prompt.trim()}
                onClick={() => handleRunArchitect('stars_invoice')}
                className="btn-pill btn-surface btn-pill-sm"
                style={{ flex: 1, height: 34, fontSize: 12, padding: '0 10px' }}
              >
                Счёт XTR
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
