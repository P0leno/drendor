import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  CheckCircle2,
  Cloud,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Megaphone,
  Plug,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import {
  AdminOverviewResponse,
  AdminPaymentGatewaysResponse,
  PaymentTestProviderResponse,
} from '../api/types';
import { KubaiIcon } from '../components/KubaiIcon';
import { TopBar } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const AdminPage: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const { pushToast } = useToast();

  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncingCf, setSyncingCf] = useState<boolean>(false);
  const [expiringBotId, setExpiringBotId] = useState<string | null>(null);
  const [broadcastingId, setBroadcastingId] = useState<string | null>(null);

  // Create Ad Campaign form
  const [adTitle, setAdTitle] = useState<string>('Партнёрский блок Drendor');
  const [adText, setAdText] = useState<string>(
    'Создай такого же бота с анонимками за 30 секунд на <b>drendor.com</b>'
  );
  const [adBtnText, setAdBtnText] = useState<string>('Создать бота бесплатно');
  const [adBtnUrl, setAdBtnUrl] = useState<string>('https://t.me/maintestksdcjsdbjbot');
  const [adSponsorChannel, setAdSponsorChannel] = useState<string>('');
  const [adPlacement, setAdPlacement] = useState<'footer' | 'op' | 'both'>('footer');
  const [creatingAd, setCreatingAd] = useState<boolean>(false);

  // Platform Payment Gateways (CryptoBot / xRocket / SBP)
  const [gwStatus, setGwStatus] = useState<AdminPaymentGatewaysResponse | null>(null);
  const [cbTokenInput, setCbTokenInput] = useState<string>('');
  const [cbTestnet, setCbTestnet] = useState<boolean>(false);
  const [xrKeyInput, setXrKeyInput] = useState<string>('');
  const [sbpUrlInput, setSbpUrlInput] = useState<string>('');
  const [showCbToken, setShowCbToken] = useState<boolean>(false);
  const [showXrKey, setShowXrKey] = useState<boolean>(false);
  const [savingGw, setSavingGw] = useState<boolean>(false);
  const [testingGw, setTestingGw] = useState<'cryptobot' | 'xrocket' | null>(null);
  const [cbTestRes, setCbTestRes] = useState<PaymentTestProviderResponse | null>(null);
  const [xrTestRes, setXrTestRes] = useState<PaymentTestProviderResponse | null>(null);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [data, gw] = await Promise.all([
        api.getAdminOverview(),
        api.getAdminPaymentGateways().catch(() => null),
      ]);
      setOverview(data);
      if (gw) {
        setGwStatus(gw);
        setCbTestnet(Boolean(gw.cryptobot_testnet));
        setSbpUrlInput(gw.sbp_pay_url || '');
      }
    } catch (err: any) {
      pushToast(err?.message || 'Доступно только владельцу 6252527489', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const handleTestPlatformGateway = async (provider: 'cryptobot' | 'xrocket') => {
    const token = provider === 'cryptobot' ? cbTokenInput.trim() : xrKeyInput.trim();
    if (!token) {
      pushToast(
        provider === 'cryptobot'
          ? 'Введите CryptoBot API Token для проверки'
          : 'Введите xRocket Pay API Key для проверки',
        'info'
      );
      return;
    }
    setTestingGw(provider);
    if (provider === 'cryptobot') setCbTestRes(null);
    else setXrTestRes(null);
    try {
      const res = await api.testPaymentProvider({
        provider,
        token,
        testnet: provider === 'cryptobot' ? cbTestnet : undefined,
      });
      if (provider === 'cryptobot') setCbTestRes(res);
      else setXrTestRes(res);
    } catch (err: any) {
      const fail: PaymentTestProviderResponse = {
        ok: false,
        provider,
        error: err?.message || 'Ошибка соединения с API',
      };
      if (provider === 'cryptobot') setCbTestRes(fail);
      else setXrTestRes(fail);
    } finally {
      setTestingGw(null);
    }
  };

  const handleSavePlatformGateways = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGw(true);
    try {
      const saved = await api.saveAdminPaymentGateways({
        ...(cbTokenInput.trim() ? { cryptobot_token: cbTokenInput.trim() } : {}),
        cryptobot_testnet: cbTestnet,
        ...(xrKeyInput.trim() ? { xrocket_api_key: xrKeyInput.trim() } : {}),
        sbp_pay_url: sbpUrlInput.trim(),
      });
      setGwStatus(saved);
      setCbTokenInput('');
      setXrKeyInput('');
      pushToast('Платёжные шлюзы платформы сохранены!');
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка сохранения платёжных шлюзов', 'error');
    } finally {
      setSavingGw(false);
    }
  };

  useEffect(() => {
    if (!authLoading && user) {
      fetchOverview();
    }
  }, [authLoading, user, fetchOverview]);

  const handleExpireTrial = async (botId: string, username: string) => {
    setExpiringBotId(botId);
    try {
      const res = await api.expireBotTrial(botId);
      pushToast(
        res.message ||
          `Триал @${username} завершён! Бот переведён в рекламный режим + отправлено TG-уведомление.`
      );
      await fetchOverview();
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка принудительного завершения триала', 'error');
    } finally {
      setExpiringBotId(null);
    }
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingAd(true);
    try {
      await api.createAdminAd({
        title: adTitle,
        text_html: adText,
        button_text: adBtnText,
        button_url: adBtnUrl,
        sponsor_channel: adSponsorChannel.trim() || undefined,
        placement: adPlacement,
        is_active: true,
      });
      pushToast('Рекламная кампания запущена на всех Free-ботах!');
      await fetchOverview();
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка создания рекламной кампании', 'error');
    } finally {
      setCreatingAd(false);
    }
  };

  const handleDeleteAd = async (id: string) => {
    try {
      await api.deleteAdminAd(id);
      pushToast('Кампания удалена', 'info');
      await fetchOverview();
    } catch (err: any) {
      pushToast(err?.message || 'Не удалось удалить кампанию', 'error');
    }
  };

  const handleBroadcast = async (id: string) => {
    setBroadcastingId(id);
    try {
      const res = await api.broadcastAdminAd(id);
      pushToast(`Рассылка завершена! Доставлено: ${res.sent}, ошибок: ${res.failed}`);
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка рассылки по базе Free-ботов', 'error');
    } finally {
      setBroadcastingId(null);
    }
  };

  const handleCloudflareSync = async () => {
    setSyncingCf(true);
    try {
      const res = await api.syncCloudflareDns();
      pushToast(res.message || 'Cloudflare DNS (drendor.com & *.drendor.com) синхронизирован!');
      await fetchOverview();
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка синхронизации Cloudflare API', 'error');
    } finally {
      setSyncingCf(false);
    }
  };

  if (!authLoading && (!user || !user.is_admin)) {
    return (
      <div>
        <TopBar variant="solid" />
        <div className="page-wrap" style={{ paddingTop: 64, maxWidth: 560, textAlign: 'center' }}>
          <div className="soar-card" style={{ padding: 40 }}>
            <ShieldAlert size={36} color="var(--accent)" style={{ marginBottom: 12 }} />
            <h1 className="display-md" style={{ marginBottom: 10 }}>
              Консоль владельца (6252527489)
            </h1>
            <p style={{ color: 'var(--label-2)', margin: '0 0 22px', fontSize: 14.5 }}>
              Войдите как администратор платформы через страницу входа, чтобы управлять ботами, рекламой и Cloudflare DNS.
            </p>
            <Link to="/login" className="btn-pill btn-crimson">
              Войти как Admin (6252527489)
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <TopBar variant="solid" />

      <main className="page-wrap" style={{ paddingTop: 28 }}>
        {/* Header */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            marginBottom: 24,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <h1 className="display-md" style={{ margin: 0 }}>Админ-центр Drendor</h1>
            <span className="badge-pill badge-neutral tabular-nums">TG ID 6252527489</span>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={fetchOverview}
              className="btn-pill btn-surface btn-pill-sm"
            >
              <RefreshCw size={14} /> Обновить сводку
            </button>
            <button
              type="button"
              disabled={syncingCf}
              onClick={handleCloudflareSync}
              className="btn-pill btn-crimson btn-pill-sm"
            >
              <Cloud size={15} />
              <span>
                {syncingCf ? 'Синхронизация...' : 'Cloudflare drendor.com DNS Sync'}
              </span>
            </button>
          </div>
        </div>

        {/* 1. KPI CARDS */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 14,
            marginBottom: 28,
          }}
        >
          <div className="apple-card" style={{ padding: 20 }}>
            <div className="t-caption" style={{ color: 'var(--label-3)' }}>Боты на платформе</div>
            <div className="operate-kpi-val tabular-nums" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Bot size={20} color="var(--accent)" />
              {overview?.total_bots ?? 0}
            </div>
            <div className="t-caption" style={{ color: 'var(--label-3)', marginTop: 4 }}>
              Владельцев: {overview?.total_users ?? 1}
            </div>
          </div>

          <div className="apple-card" style={{ padding: 20 }}>
            <div className="t-caption" style={{ color: 'var(--label-3)' }}>Юзеры всех ботов</div>
            <div className="operate-kpi-val tabular-nums" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={20} color="var(--accent)" />
              {(overview?.total_end_users ?? 0).toLocaleString('ru-RU')}
            </div>
            <div className="t-caption" style={{ color: 'var(--green)', fontWeight: 600, marginTop: 4 }}>
              Доступны для рассылки Free-сети
            </div>
          </div>

          <div className="apple-card" style={{ padding: 20 }}>
            <div className="t-caption" style={{ color: 'var(--label-3)' }}>Доход RUB / Stars</div>
            <div className="operate-kpi-val tabular-nums" style={{ fontSize: '1.55rem' }}>
              {(overview?.revenue_rub ?? 0).toLocaleString('ru-RU')} ₽{' '}
              <span style={{ fontSize: 14, color: 'var(--accent-text)', fontWeight: 600 }}>
                · {(overview?.revenue_stars ?? 0).toLocaleString('ru-RU')} Stars
              </span>
            </div>
            <div className="t-caption" style={{ color: 'var(--label-3)', marginTop: 4 }}>
              Подписки + комиссии Stars
            </div>
          </div>

          <div className="apple-card" style={{ padding: 20 }}>
            <div className="t-caption" style={{ color: 'var(--label-3)' }}>
              Поддомены *.drendor.com
            </div>
            <div className="operate-kpi-val tabular-nums">
              {overview?.subdomains.length ?? 0}
            </div>
            <div className="t-caption" style={{ color: 'var(--label-3)', marginTop: 4 }}>
              Активных рекламных кампаний: {overview?.active_ads ?? 0}
            </div>
          </div>
        </div>

        {/* 1.5 PLATFORM PAYMENT GATEWAYS (CryptoBot / xRocket / SBP) */}
        <section className="soar-card" style={{ padding: 26, marginBottom: 24 }}>
          <form onSubmit={handleSavePlatformGateways}>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 18,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                <span className="apple-icon-squircle" style={{ width: 40, height: 40 }}>
                  <KubaiIcon name="mod-payment" size={20} />
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
                    Платёжные шлюзы платформы (CryptoBot / xRocket / СБП)
                  </h2>
                  <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--ink-secondary)' }}>
                    Используются для биллинга тарифов Drendor и как резервные шлюзы ботов.
                  </p>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingGw}
                className="btn-pill btn-crimson btn-pill-sm"
              >
                {savingGw ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>{savingGw ? 'Сохраняем...' : 'Сохранить шлюзы'}</span>
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                gap: 14,
              }}
            >
              {/* CryptoBot Card */}
              <div
                style={{
                  padding: 16,
                  borderRadius: 18,
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <span className="apple-icon-squircle" style={{ width: 34, height: 34 }}>
                      <KubaiIcon name="pay-cryptobot" size={18} />
                    </span>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14.5 }}>CryptoBot</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>USDT / TON / BTC</div>
                    </div>
                  </div>
                  <span
                    className={`badge-pill ${
                      gwStatus?.cryptobot_configured ? 'badge-green' : 'badge-amber'
                    }`}
                  >
                    {gwStatus?.cryptobot_configured
                      ? gwStatus.cryptobot_token_masked || 'Настроен'
                      : 'Не задан'}
                  </span>
                </div>

                <div style={{ position: 'relative' }}>
                  <input
                    type={showCbToken ? 'text' : 'password'}
                    className="soar-input"
                    style={{ background: 'var(--bg-elevated)', paddingRight: 38, fontSize: 13 }}
                    placeholder={
                      gwStatus?.cryptobot_configured
                        ? 'Оставьте пустым, чтобы сохранить текущий токен'
                        : 'CryptoBot API Token (123456:AA...)'
                    }
                    value={cbTokenInput}
                    onChange={(e) => {
                      setCbTestRes(null);
                      setCbTokenInput(e.target.value);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCbToken((v) => !v)}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--ink-muted)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                    }}
                  >
                    {showCbToken ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 650,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={cbTestnet}
                      onChange={(e) => setCbTestnet(e.target.checked)}
                      style={{ accentColor: '#e11d48' }}
                    />
                    <span>Testnet</span>
                  </label>

                  <button
                    type="button"
                    disabled={testingGw === 'cryptobot'}
                    onClick={() => handleTestPlatformGateway('cryptobot')}
                    className="btn-pill btn-surface btn-pill-sm"
                    style={{ height: 32, padding: '0 12px', fontSize: 12 }}
                  >
                    {testingGw === 'cryptobot' ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Plug size={13} />
                    )}
                    <span>Проверить</span>
                  </button>
                </div>

                {cbTestRes && (
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: cbTestRes.ok ? 'rgba(16,185,129,0.12)' : 'rgba(225,29,72,0.1)',
                      color: cbTestRes.ok ? '#059669' : '#e11d48',
                      fontSize: 12,
                      fontWeight: 650,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    {cbTestRes.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                    <span>
                      {cbTestRes.ok
                        ? `${cbTestRes.app_name || 'OK'} · ${cbTestRes.latency_ms ?? 0} мс`
                        : cbTestRes.error || 'Ошибка проверки'}
                    </span>
                  </div>
                )}
              </div>

              {/* xRocket Card */}
              <div
                style={{
                  padding: 16,
                  borderRadius: 18,
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <span className="apple-icon-squircle" style={{ width: 34, height: 34 }}>
                      <KubaiIcon name="pay-xrocket" size={18} />
                    </span>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14.5 }}>xRocket</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>TON / USDT / NOT</div>
                    </div>
                  </div>
                  <span
                    className={`badge-pill ${
                      gwStatus?.xrocket_configured ? 'badge-green' : 'badge-amber'
                    }`}
                  >
                    {gwStatus?.xrocket_configured
                      ? gwStatus.xrocket_api_key_masked || 'Настроен'
                      : 'Не задан'}
                  </span>
                </div>

                <div style={{ position: 'relative' }}>
                  <input
                    type={showXrKey ? 'text' : 'password'}
                    className="soar-input"
                    style={{ background: 'var(--bg-elevated)', paddingRight: 38, fontSize: 13 }}
                    placeholder={
                      gwStatus?.xrocket_configured
                        ? 'Оставьте пустым, чтобы сохранить текущий ключ'
                        : 'xRocket Pay API Key'
                    }
                    value={xrKeyInput}
                    onChange={(e) => {
                      setXrTestRes(null);
                      setXrKeyInput(e.target.value);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowXrKey((v) => !v)}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--ink-muted)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                    }}
                  >
                    {showXrKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    disabled={testingGw === 'xrocket'}
                    onClick={() => handleTestPlatformGateway('xrocket')}
                    className="btn-pill btn-surface btn-pill-sm"
                    style={{ height: 32, padding: '0 12px', fontSize: 12 }}
                  >
                    {testingGw === 'xrocket' ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Plug size={13} />
                    )}
                    <span>Проверить</span>
                  </button>
                </div>

                {xrTestRes && (
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: xrTestRes.ok ? 'rgba(16,185,129,0.12)' : 'rgba(225,29,72,0.1)',
                      color: xrTestRes.ok ? '#059669' : '#e11d48',
                      fontSize: 12,
                      fontWeight: 650,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    {xrTestRes.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                    <span>
                      {xrTestRes.ok
                        ? `${xrTestRes.app_name || 'OK'} · ${xrTestRes.latency_ms ?? 0} мс`
                        : xrTestRes.error || 'Ошибка проверки'}
                    </span>
                  </div>
                )}
              </div>

              {/* SBP Card */}
              <div
                style={{
                  padding: 16,
                  borderRadius: 18,
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <span className="apple-icon-squircle" style={{ width: 34, height: 34 }}>
                      <KubaiIcon name="pay-sbp" size={18} />
                    </span>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14.5 }}>СБП / Platega</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>Рубли РФ · Касса</div>
                    </div>
                  </div>
                  <span
                    className={`badge-pill ${
                      gwStatus?.sbp_pay_url || sbpUrlInput.trim() ? 'badge-green' : 'badge-amber'
                    }`}
                  >
                    {gwStatus?.sbp_pay_url || sbpUrlInput.trim() ? 'Настроен' : 'Не задан'}
                  </span>
                </div>

                <input
                  className="soar-input"
                  style={{ background: 'var(--bg-elevated)', fontSize: 13 }}
                  placeholder="https://pay.platega.io/..."
                  value={sbpUrlInput}
                  onChange={(e) => setSbpUrlInput(e.target.value)}
                />

                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', lineHeight: 1.4 }}>
                  URL платёжной страницы СБП для подписок Drendor и дефолтных счетов ботов.
                </div>
              </div>
            </div>
          </form>
        </section>

        {/* 2. ALL BOTS TABLE + EXPIRE 7D TRIAL BUTTON */}
        <section className="soar-card" style={{ padding: 26, marginBottom: 24, overflowX: 'auto' }}>
          <h2 style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 800 }}>
            Все подключённые боты
          </h2>
          <p style={{ margin: '0 0 18px', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
            Кнопка «Истечь 7д триал» мгновенно переводит бота в <code>free_ads</code> и отправляет реальное уведомление владельцу от @maintestksdcjsdbjbot.
          </p>

          {loading ? (
            <div style={{ padding: 20, color: 'var(--ink-muted)' }}>Загрузка списка ботов...</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--ink-muted)' }}>
                  <th style={{ padding: '10px 8px' }}>Бот</th>
                  <th style={{ padding: '10px 8px' }}>Статус</th>
                  <th style={{ padding: '10px 8px' }}>Режим тарифа</th>
                  <th style={{ padding: '10px 8px' }}>Юзеры</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Действия тестирования</th>
                </tr>
              </thead>
              <tbody>
                {(overview?.bots || []).map((b) => (
                  <tr key={b.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '12px 8px', fontWeight: 750 }}>
                      <div>{b.name}</div>
                      <a
                        href={`https://t.me/${b.username}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: 'var(--crimson-600)', fontSize: 12.5 }}
                      >
                        @{b.username}
                      </a>
                    </td>
                    <td style={{ padding: '12px 8px' }}>
                      <span className={`badge-pill ${b.is_running ? 'badge-green' : 'badge-amber'}`}>
                        {b.is_running ? `Running · ${b.mode}` : 'Stopped'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 8px' }}>
                      <span
                        className={`badge-pill ${
                          b.plan_mode === 'free_ads' ? 'badge-amber' : 'badge-crimson'
                        }`}
                      >
                        {b.plan_mode}
                      </span>
                    </td>
                    <td style={{ padding: '12px 8px', fontWeight: 700 }}>{b.end_users_count}</td>
                    <td style={{ padding: '12px 8px', textAlign: 'right' }}>
                      <button
                        type="button"
                        disabled={expiringBotId === b.id}
                        onClick={() => handleExpireTrial(b.id, b.username)}
                        className="btn-pill btn-soft btn-pill-sm"
                        style={{ height: 34, padding: '0 13px', fontSize: 12.5 }}
                      >
                        <Zap size={13} />
                        <span>
                          {expiringBotId === b.id
                            ? 'Переводим...'
                            : 'Истечь 7д триал (Тест рекламы + TG уведомления)'}
                        </span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* 3. РЕКЛАМНЫЙ ЦЕНТР + РАССЫЛКА ПО ВСЕМ FREE-БОТАМ */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))',
            gap: 22,
            marginBottom: 24,
          }}
        >
          {/* Create Ad Campaign */}
          <form onSubmit={handleCreateAd} className="soar-card" style={{ padding: 26 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Megaphone size={20} color="#e11d48" />
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Рекламный центр</h2>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                  Название кампании
                </label>
                <input
                  className="soar-input"
                  required
                  value={adTitle}
                  onChange={(e) => setAdTitle(e.target.value)}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                  Текст рекламного блока / рассылки (HTML)
                </label>
                <textarea
                  rows={3}
                  className="soar-textarea"
                  required
                  value={adText}
                  onChange={(e) => setAdText(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                    Текст кнопки
                  </label>
                  <input
                    className="soar-input"
                    value={adBtnText}
                    onChange={(e) => setAdBtnText(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                    URL кнопки
                  </label>
                  <input
                    className="soar-input"
                    value={adBtnUrl}
                    onChange={(e) => setAdBtnUrl(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                    Обязательный спонсор (@channel)
                  </label>
                  <input
                    className="soar-input"
                    placeholder="@sponsor_news"
                    value={adSponsorChannel}
                    onChange={(e) => setAdSponsorChannel(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                    Формат показа
                  </label>
                  <select
                    className="soar-select"
                    value={adPlacement}
                    onChange={(e) => setAdPlacement(e.target.value as 'footer' | 'op' | 'both')}
                  >
                    <option value="footer">Футер под сообщениями</option>
                    <option value="op">Обязательная подписка (ОП)</option>
                    <option value="both">Футер + ОП вместе</option>
                  </select>
                </div>
              </div>

              <button type="submit" disabled={creatingAd} className="btn-pill btn-crimson" style={{ marginTop: 6 }}>
                <Plus size={16} />
                <span>{creatingAd ? 'Создаём...' : 'Добавить рекламную кампанию'}</span>
              </button>
            </div>
          </form>

          {/* Active Campaigns + Broadcast */}
          <div className="soar-card" style={{ padding: 26 }}>
            <h3 style={{ margin: '0 0 14px', fontSize: 19, fontWeight: 800 }}>
              Активные кампании и рассылки
            </h3>

            {(overview?.campaigns || []).length === 0 ? (
              <div style={{ padding: 20, borderRadius: 14, background: 'var(--bg-muted)', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                Нет созданных кампаний — создайте первую слева, чтобы включить футер на Free-ботах или запустить рассылку.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {(overview?.campaigns || []).map((camp) => (
                  <div
                    key={camp.id}
                    style={{
                      padding: 15,
                      borderRadius: 16,
                      background: 'var(--bg-muted)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <strong style={{ fontSize: 15 }}>{camp.title}</strong>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="badge-pill badge-crimson">{camp.placement}</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteAd(camp.id)}
                          style={{ border: 'none', background: 'transparent', color: '#e11d48', cursor: 'pointer' }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: 13,
                        color: 'var(--ink-secondary)',
                        marginBottom: 10,
                        wordBreak: 'break-word',
                      }}
                    >
                      {camp.text_html.replace(/<[^>]+>/g, '')}
                      {camp.sponsor_channel && (
                        <span style={{ display: 'block', color: 'var(--crimson-600)', fontWeight: 700, marginTop: 3 }}>
                          Спонсор ОП: {camp.sponsor_channel}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={broadcastingId === camp.id}
                      onClick={() => handleBroadcast(camp.id)}
                      className="btn-pill btn-crimson btn-pill-sm"
                      style={{ width: '100%' }}
                    >
                      <KubaiIcon name="ui-broadcast" size={15} />
                      <span>
                        {broadcastingId === camp.id
                          ? 'Отправляем рассылку...'
                          : 'Запустить рассылку по всем Free-ботам'}
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 4. CLOUDFLARE *.DRENDOR.COM SUBDOMAIN STATUS TABLE */}
        <section className="soar-card" style={{ padding: 26 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
                Статус поддоменов *.drendor.com (Cloudflare DNS)
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                Автоматические CNAME записи и локальные маршруты <code>/m/&lt;slug&gt;/</code>.
              </p>
            </div>
            <button
              type="button"
              disabled={syncingCf}
              onClick={handleCloudflareSync}
              className="btn-pill btn-soft btn-pill-sm"
            >
              <Cloud size={15} /> Проверить и синхронизировать CNAME
            </button>
          </div>

          {(overview?.subdomains || []).length === 0 ? (
            <div style={{ fontSize: 13.5, color: 'var(--ink-muted)' }}>
              Поддомены появятся здесь сразу после публикации первого Mini App.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              {(overview?.subdomains || []).map((sub) => (
                <div
                  key={sub.slug}
                  style={{
                    padding: 14,
                    borderRadius: 16,
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14.5 }}>
                      {sub.full_domain || `${sub.slug}.drendor.com`}
                    </div>
                    <div style={{ fontSize: 12, color: sub.cf_synced ? '#059669' : 'var(--ink-muted)' }}>
                      {sub.cf_synced ? '● Cloudflare CNAME активен' : '● Локальный роут /m/' + sub.slug}
                    </div>
                  </div>
                  <a
                    href={sub.local_url || `/m/${sub.slug}/`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-pill btn-surface btn-pill-sm"
                    style={{ padding: '0 10px' }}
                  >
                    <ExternalLink size={14} />
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <footer className="operate-mini-footer">
        <div className="page-wrap" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <span>Drendor · Админ-центр</span>
          <span>Cloudflare Edge · Go Runtime</span>
        </div>
      </footer>
    </div>
  );
};
