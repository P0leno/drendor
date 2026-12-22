import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { BillingPaymentMethod } from '../api/types';
import { KubaiIcon, KubaiIconName } from '../components/KubaiIcon';
import { SoarFooter, TopBar } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

type MonthsOption = 1 | 3 | 6 | 12;
type PaidPlanId = 'pro' | 'miniapp_pro' | 'max';

interface PendingCheckoutOrder {
  orderId?: string;
  paymentUrl?: string;
  provider: BillingPaymentMethod;
  amountRub: number;
  amountStars: number;
  amountUsdt: string;
  setupRequired?: boolean;
  message?: string;
  lastStatus?: 'pending' | 'paid' | 'expired' | 'failed';
}

const DISCOUNTS: Record<MonthsOption, number> = {
  1: 1,
  3: 0.9,
  6: 0.82,
  12: 0.7,
};

const PLAN_CARDS = [
  {
    id: 'free' as const,
    name: 'Free · 7 дней',
    monthlyRub: 0,
    badge: 'Старт',
    highlight: false,
    description: 'Полный тест всех возможностей 7 дней, затем бесплатный режим с рекламой.',
    features: [
      '1 Telegram-бот с горячим обновлением 24/7',
      'Все 14 модулей конструктора и готовые пресеты',
      'Анонимные вопросы с раскрытием за Stars',
      '7 дней без рекламы, далее партнёрский футер',
    ],
  },
  {
    id: 'pro' as const,
    name: 'Pro',
    monthlyRub: 299,
    badge: 'Популярный',
    highlight: true,
    description: 'Никакой чужой рекламы, премиум-эмодзи, ИИ-ответы и воронки подписок.',
    features: [
      '100% отключение рекламы и спонсорских ОП',
      'До 5 активных ботов 24/7',
      'Премиум-эмодзи по ссылке и эффекты сообщений',
      'ИИ-агент с базой знаний и тикеты поддержки',
    ],
  },
  {
    id: 'miniapp_pro' as const,
    name: 'MiniApp Pro',
    monthlyRub: 490,
    badge: 'Боты + WebApps',
    highlight: false,
    description: 'Включает Pro и облачный хостинг Telegram Mini Apps на *.drendor.com.',
    features: [
      'Всё из тарифа Pro без рекламы',
      'Все 12 форматов Mini Apps + FX и загрузка .zip/.html',
      'Бесплатный авто-поддомен app-xxxx.drendor.com',
      'Автоматический Cloudflare HTTPS сертификат',
    ],
  },
  {
    id: 'max' as const,
    name: 'Max Creator',
    monthlyRub: 790,
    badge: 'Всё включено',
    highlight: false,
    description: 'Личный поддомен <brand>.drendor.com и бесплатное раскрытие всех анонимок.',
    features: [
      'Личный поддомен yourname.drendor.com',
      'Бесплатное раскрытие анонимок для владельца',
      'До 15 ботов и расширенный лимит ИИ-агента',
      'Приоритетная скорость рассылок и вебхуков',
    ],
  },
];

export const PlansPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, refreshUser, setUserDirect } = useAuth();
  const { pushToast } = useToast();

  const [months, setMonths] = useState<MonthsOption>(1);
  const [checkoutPlan, setCheckoutPlan] = useState<PaidPlanId | null>(null);
  const [method, setMethod] = useState<BillingPaymentMethod>('stars');
  const [paying, setPaying] = useState<boolean>(false);
  const [pendingOrder, setPendingOrder] = useState<PendingCheckoutOrder | null>(null);
  const [checkingOrder, setCheckingOrder] = useState<boolean>(false);

  const botIdParam = searchParams.get('bot') || undefined;

  const closeCheckoutModal = () => {
    setCheckoutPlan(null);
    setPendingOrder(null);
    setCheckingOrder(false);
  };

  useEffect(() => {
    if (!checkoutPlan) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCheckoutModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [checkoutPlan]);

  const getDiscountedMonthly = (base: number) => Math.round(base * DISCOUNTS[months]);
  const getTotalRub = (base: number) => getDiscountedMonthly(base) * months;
  const getTotalStars = (base: number) => Math.max(1, Math.round(getTotalRub(base) / 1.85));
  const getTotalUsdt = (base: number) => Math.max(1, getTotalRub(base) / 92).toFixed(2);

  const activeModalCard = PLAN_CARDS.find((c) => c.id === checkoutPlan);

  const handleConfirmUpgrade = async () => {
    if (!checkoutPlan || !activeModalCard) return;
    if (!user) {
      navigate('/login');
      return;
    }
    setPaying(true);
    try {
      const res = await api.upgradePlan({
        plan: checkoutPlan,
        months,
        bot_id: botIdParam,
        method,
      });

      const payUrl = res.payment_url || res.invoice_url;

      if (res.upgraded && !payUrl && !res.setup_required) {
        if (res.user) setUserDirect(res.user);
        else await refreshUser();
        pushToast(`Тариф ${checkoutPlan.toUpperCase()} активирован`);
        closeCheckoutModal();
        navigate('/panel');
        return;
      }

      const nextPending: PendingCheckoutOrder = {
        orderId: res.order_id,
        paymentUrl: payUrl,
        provider: method,
        amountRub: res.amount_rub ?? getTotalRub(activeModalCard.monthlyRub),
        amountStars: res.amount_stars ?? getTotalStars(activeModalCard.monthlyRub),
        amountUsdt: res.amount_usdt || getTotalUsdt(activeModalCard.monthlyRub),
        setupRequired: res.setup_required,
        message: res.message,
        lastStatus: 'pending',
      };
      setPendingOrder(nextPending);

      if (payUrl && !res.setup_required) {
        window.open(payUrl, '_blank');
        pushToast('Счёт создан. Оплатите его и нажмите «Проверить оплату».');
      } else if (res.message) {
        pushToast(res.message, 'info');
      }
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка создания счёта', 'error');
    } finally {
      setPaying(false);
    }
  };

  const handleCheckPendingOrder = async () => {
    if (!pendingOrder?.orderId) {
      pushToast('Нет активного номера заказа для проверки', 'info');
      return;
    }
    setCheckingOrder(true);
    try {
      const res = await api.checkBillingOrder(pendingOrder.orderId);
      setPendingOrder((prev) => (prev ? { ...prev, lastStatus: res.status } : null));
      if (res.status === 'paid') {
        if (res.user) setUserDirect(res.user);
        else await refreshUser();
        pushToast(`Оплата подтверждена. Тариф ${checkoutPlan?.toUpperCase()} активирован.`);
        closeCheckoutModal();
        navigate('/panel');
      } else if (res.status === 'expired' || res.status === 'failed') {
        pushToast(res.message || 'Срок действия счёта истёк — создайте новый счёт', 'error');
      } else {
        pushToast(res.message || 'Оплата ещё не поступила — попробуйте через пару секунд', 'info');
      }
    } catch (err: any) {
      pushToast(err?.message || 'Не удалось проверить статус оплаты', 'error');
    } finally {
      setCheckingOrder(false);
    }
  };

  const getMethodIcon = (m: BillingPaymentMethod): KubaiIconName => {
    if (m === 'stars') return 'pay-stars';
    if (m === 'cryptobot') return 'pay-cryptobot';
    if (m === 'xrocket') return 'pay-xrocket';
    if (m === 'sbp') return 'pay-sbp';
    return 'mod-payment';
  };

  return (
    <div>
      <TopBar />

      <main className="page-wrap" style={{ paddingTop: 'clamp(28px, 4.5vw, 52px)' }}>
        {/* Clean Apple Header */}
        <div style={{ textAlign: 'center', maxWidth: 680, margin: '0 auto 32px' }}>
          <span className="badge-pill badge-crimson" style={{ marginBottom: 14 }}>
            Хостинг 24/7 · 7 дней Pro бесплатно
          </span>
          <h1 className="display-xl" style={{ marginBottom: 12 }}>
            Тарифы и хостинг
          </h1>
          <p className="t-body" style={{ margin: '0 auto 24px', color: 'var(--label-2)' }}>
            Все 14 модулей и готовые пресеты входят в любой тариф. Оплата в Telegram Stars, CryptoBot, xRocket или по СБП.
          </p>

          <div className="apple-segmented apple-segmented--pill" role="group" aria-label="Срок подписки">
            {(
              [
                { m: 1 as MonthsOption, label: '1 месяц' },
                { m: 3 as MonthsOption, label: '3 мес −10%' },
                { m: 6 as MonthsOption, label: '6 мес −18%' },
                { m: 12 as MonthsOption, label: '12 мес −30%' },
              ]
            ).map((opt) => (
              <button
                key={opt.m}
                type="button"
                className="apple-segmented-btn"
                aria-pressed={months === opt.m}
                onClick={() => setMonths(opt.m)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 4 Aligned Pricing Cards */}
        <div className="apple-grid-4">
          {PLAN_CARDS.map((card) => {
            const perMonth = card.monthlyRub === 0 ? 0 : getDiscountedMonthly(card.monthlyRub);
            const starsEquiv = card.monthlyRub === 0 ? 0 : Math.round(perMonth / 1.85);

            return (
              <article
                key={card.id}
                className={card.highlight ? 'glass-surface glass-orbit' : 'apple-card'}
                style={{
                  padding: 24,
                  borderRadius: 22,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 20,
                  minWidth: 0,
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 8 }}>
                    <span className={`badge-pill ${card.highlight ? 'badge-crimson' : 'badge-neutral'}`}>
                      {card.badge}
                    </span>
                    {user?.plan === card.id && (
                      <span className="badge-pill badge-green">Ваш тариф</span>
                    )}
                  </div>

                  <h2 className="t-headline" style={{ margin: '0 0 6px', fontSize: '1.25rem' }}>
                    {card.name}
                  </h2>
                  <p className="t-footnote" style={{ margin: '0 0 18px', color: 'var(--label-2)', minHeight: 38 }}>
                    {card.description}
                  </p>

                  <div style={{ marginBottom: 20 }}>
                    <span className="tabular-nums" style={{ fontSize: '2.125rem', fontWeight: 700, letterSpacing: '-0.03em' }}>
                      {perMonth} ₽
                    </span>
                    <span className="t-footnote" style={{ color: 'var(--label-3)', fontWeight: 500 }}>
                      {card.monthlyRub === 0 ? ' / 7 дней' : ' / мес'}
                    </span>
                    <div className="t-caption tabular-nums" style={{ color: 'var(--accent-text)', marginTop: 2, minHeight: 16 }}>
                      {starsEquiv > 0 ? `или ≈ ${starsEquiv} Telegram Stars` : 'далее 0 ₽ в рекламном режиме'}
                    </div>
                  </div>

                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 9 }}>
                    {card.features.map((f) => (
                      <li key={f} className="t-footnote" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, color: 'var(--label-2)' }}>
                        <Check size={15} color="var(--accent-text)" style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {card.id === 'free' ? (
                  <button
                    type="button"
                    onClick={() => navigate(user ? '/panel' : '/login')}
                    className="btn-pill btn-tinted-neutral"
                    style={{ width: '100%' }}
                  >
                    Начать бесплатно
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingOrder(null);
                      setCheckoutPlan(card.id);
                    }}
                    className={`btn-pill ${card.highlight ? 'btn-crimson' : 'btn-tinted-neutral'}`}
                    style={{ width: '100%' }}
                  >
                    Подключить {card.name}
                  </button>
                )}
              </article>
            );
          })}
        </div>

        {/* Grouped AI Add-ons */}
        <section style={{ marginTop: 28 }}>
          <div className="t-caption" style={{ color: 'var(--label-3)', marginBottom: 10, paddingLeft: 6 }}>
            РАЗОВЫЕ ИИ-УСЛУГИ
          </div>
          <div className="apple-list">
            <div className="apple-list-row" style={{ flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="apple-icon-squircle soft-active" style={{ width: 36, height: 36 }}>
                  <KubaiIcon name="ui-copilot" size={18} />
                </span>
                <div>
                  <div className="t-headline" style={{ fontSize: '0.9375rem' }}>ИИ-сборка Telegram-бота</div>
                  <div className="t-footnote" style={{ color: 'var(--label-2)' }}>
                    Полная схема модулей, кнопки, тексты и подключение платежей по описанию
                  </div>
                </div>
              </div>
              <span className="t-headline tabular-nums" style={{ fontSize: '0.9375rem', color: 'var(--accent-text)' }}>
                199 ₽ / 99 Stars
              </span>
            </div>
            <div className="apple-list-row" style={{ flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="apple-icon-squircle soft-active" style={{ width: 36, height: 36 }}>
                  <KubaiIcon name="ui-miniapp" size={18} />
                </span>
                <div>
                  <div className="t-headline" style={{ fontSize: '0.9375rem' }}>ИИ-разработка Telegram Mini App</div>
                  <div className="t-footnote" style={{ color: 'var(--label-2)' }}>
                    Готовая Apple OLED / Light вёрстка под бренд и публикация на *.drendor.com
                  </div>
                </div>
              </div>
              <span className="t-headline tabular-nums" style={{ fontSize: '0.9375rem', color: 'var(--accent-text)' }}>
                590 ₽ / 299 Stars
              </span>
            </div>
          </div>
        </section>
      </main>

      {/* APPLE CHECKOUT SHEET MODAL */}
      {checkoutPlan && activeModalCard && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-modal-title"
          onClick={closeCheckoutModal}
        >
          <div
            className="apple-card apple-modal-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 480, padding: 24, maxHeight: '90vh', overflowY: 'auto' }}
          >
            <div className="sheet-grabber" aria-hidden="true" />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <div>
                <span className="badge-pill badge-crimson">Подписка · {months} мес.</span>
                <h3 id="checkout-modal-title" className="display-md" style={{ marginTop: 8 }}>
                  Тариф {activeModalCard.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeCheckoutModal}
                aria-label="Закрыть окно оплаты"
                className="apple-icon-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div
              className="glass-inset"
              style={{
                padding: '14px 16px',
                borderRadius: 16,
                marginBottom: 16,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span className="t-subhead" style={{ fontWeight: 600 }}>К оплате за {months} мес.</span>
              <div style={{ textAlign: 'right' }}>
                <div className="tabular-nums" style={{ fontSize: '1.375rem', fontWeight: 700 }}>
                  {getTotalRub(activeModalCard.monthlyRub)} ₽
                </div>
                <div className="t-caption tabular-nums" style={{ color: 'var(--label-2)' }}>
                  ≈ {getTotalStars(activeModalCard.monthlyRub)} Stars · ≈ {getTotalUsdt(activeModalCard.monthlyRub)} USDT
                </div>
              </div>
            </div>

            {pendingOrder ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div
                  className="glass-inset"
                  style={{
                    padding: 16,
                    borderRadius: 16,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span className="apple-icon-squircle active" style={{ width: 38, height: 38 }}>
                      <KubaiIcon name={getMethodIcon(pendingOrder.provider)} size={18} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="t-headline" style={{ fontSize: '0.9375rem' }}>
                        {pendingOrder.provider === 'cryptobot'
                          ? 'Счёт CryptoBot (USDT / TON)'
                          : pendingOrder.provider === 'xrocket'
                          ? 'Счёт xRocket (TON / USDT)'
                          : pendingOrder.provider === 'stars'
                          ? 'Счёт Telegram Stars (XTR)'
                          : 'Счёт СБП / Карта'}
                      </div>
                      <div className="t-caption tabular-nums" style={{ color: 'var(--label-2)' }}>
                        {pendingOrder.orderId ? `Заказ #${pendingOrder.orderId}` : 'Готово к оплате'}
                        {' · '}
                        {pendingOrder.provider === 'cryptobot' || pendingOrder.provider === 'xrocket'
                          ? `${pendingOrder.amountUsdt} USDT`
                          : pendingOrder.provider === 'stars'
                          ? `${pendingOrder.amountStars} Stars`
                          : `${pendingOrder.amountRub} ₽`}
                      </div>
                    </div>
                    <span
                      className={`badge-pill ${
                        pendingOrder.lastStatus === 'paid'
                          ? 'badge-green'
                          : pendingOrder.lastStatus === 'expired'
                          ? 'badge-crimson'
                          : 'badge-amber'
                      }`}
                    >
                      {pendingOrder.lastStatus === 'paid'
                        ? 'Оплачено'
                        : pendingOrder.lastStatus === 'expired'
                        ? 'Истёк'
                        : 'Ожидает'}
                    </span>
                  </div>

                  {pendingOrder.message && (
                    <div className="t-footnote" style={{ color: 'var(--label-2)' }}>
                      {pendingOrder.message}
                    </div>
                  )}
                </div>

                {pendingOrder.paymentUrl && (
                  <a
                    href={pendingOrder.paymentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-pill btn-crimson"
                    style={{ width: '100%' }}
                  >
                    <ExternalLink size={16} />
                    <span>Открыть счёт в Telegram</span>
                  </a>
                )}

                {pendingOrder.orderId && (
                  <button
                    type="button"
                    disabled={checkingOrder}
                    onClick={handleCheckPendingOrder}
                    className="btn-pill btn-surface"
                    style={{ width: '100%' }}
                  >
                    {checkingOrder ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={15} />}
                    <span>{checkingOrder ? 'Проверяем оплату...' : 'Проверить оплату'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPendingOrder(null)}
                  className="btn-pill btn-tinted-neutral btn-pill-sm"
                  style={{ width: '100%' }}
                >
                  <ArrowLeft size={14} />
                  <span>Выбрать другой способ оплаты</span>
                </button>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 18 }}>
                  {(
                    [
                      {
                        id: 'stars' as BillingPaymentMethod,
                        title: 'Telegram Stars',
                        sub: 'Инвойс XTR через @maintestksdcjsdbjbot',
                        icon: 'pay-stars' as KubaiIconName,
                      },
                      {
                        id: 'cryptobot' as BillingPaymentMethod,
                        title: 'CryptoBot (USDT / TON)',
                        sub: 'Автоматический счёт через @CryptoBot',
                        icon: 'pay-cryptobot' as KubaiIconName,
                      },
                      {
                        id: 'xrocket' as BillingPaymentMethod,
                        title: 'xRocket (TON / USDT)',
                        sub: 'Моментальная крипто-оплата через @xrocket',
                        icon: 'pay-xrocket' as KubaiIconName,
                      },
                      {
                        id: 'sbp' as BillingPaymentMethod,
                        title: 'СБП / Карта',
                        sub: 'Система быстрых платежей · любой банк РФ',
                        icon: 'pay-sbp' as KubaiIconName,
                      },
                      {
                        id: 'balance' as BillingPaymentMethod,
                        title: `Баланс (${user?.balance_rub ?? 0} ₽ / ${user?.balance_stars ?? 0} Stars)`,
                        sub: 'Списание с внутреннего счёта аккаунта',
                        icon: 'mod-payment' as KubaiIconName,
                      },
                    ]
                  ).map((pm) => {
                    const active = method === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setMethod(pm.id)}
                        className={`pay-gateway-card ${active ? 'active' : ''}`}
                      >
                        <span className={`apple-icon-squircle ${active ? 'active' : ''}`} style={{ width: 36, height: 36 }}>
                          <KubaiIcon name={pm.icon} size={18} />
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="t-headline" style={{ fontSize: '0.875rem' }}>{pm.title}</div>
                          <div className="t-caption" style={{ color: 'var(--label-2)' }}>{pm.sub}</div>
                        </div>
                        {active && <CheckCircle2 size={17} color="var(--accent-text)" />}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={paying}
                  onClick={handleConfirmUpgrade}
                  className="btn-pill btn-crimson"
                  style={{ width: '100%' }}
                >
                  {paying ? <Loader2 size={16} className="animate-spin" /> : null}
                  <span>{paying ? 'Формируем счёт...' : 'Оплатить и активировать'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <SoarFooter />
    </div>
  );
};
