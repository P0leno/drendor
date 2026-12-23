import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Cloud,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Plug,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import {
  AdminOverviewResponse,
  AdminPaymentGatewaysResponse,
  PaymentTestProviderResponse,
} from '../api/types';
import { TopBar } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

type AdminTab = 'bots' | 'gateways' | 'ads' | 'domains';

export const AdminPage: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<AdminTab>('bots');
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

      <main className="page-wrap adm-main">
        {/* Compact Linear-style Console Header */}
        <header className="adm-header">
          <div className="adm-header-title">
            <h1>Админ-центр</h1>
            <span className="adm-id-tag tabular-nums">ID 6252527489</span>
          </div>

          <div className="adm-header-actions">
            <button
              type="button"
              onClick={fetchOverview}
              className="adm-btn"
            >
              <RefreshCw size={14} />
              <span>Обновить</span>
            </button>
            <button
              type="button"
              disabled={syncingCf}
              onClick={handleCloudflareSync}
              className="adm-btn adm-btn--primary"
            >
              <Cloud size={14} />
              <span>{syncingCf ? 'Синхронизация...' : 'DNS Sync'}</span>
            </button>
          </div>
        </header>

        {/* Single 4-Column Hairline KPI Strip (Zero floating card walls) */}
        <section className="adm-kpi-strip" aria-label="Сводка платформы">
          <div className="adm-kpi-cell">
            <span className="adm-kpi-label">Боты</span>
            <strong className="adm-kpi-val tabular-nums">{overview?.total_bots ?? 0}</strong>
            <span className="adm-kpi-sub">Владельцев: {overview?.total_users ?? 1}</span>
          </div>

          <div className="adm-kpi-cell">
            <span className="adm-kpi-label">Пользователи</span>
            <strong className="adm-kpi-val tabular-nums">
              {(overview?.total_end_users ?? 0).toLocaleString('ru-RU')}
            </strong>
            <span className="adm-kpi-sub">Аудитория всех ботов</span>
          </div>

          <div className="adm-kpi-cell">
            <span className="adm-kpi-label">Доход</span>
            <strong className="adm-kpi-val tabular-nums">
              {(overview?.revenue_rub ?? 0).toLocaleString('ru-RU')} ₽
            </strong>
            <span className="adm-kpi-sub tabular-nums">
              {(overview?.revenue_stars ?? 0).toLocaleString('ru-RU')} Stars
            </span>
          </div>

          <div className="adm-kpi-cell">
            <span className="adm-kpi-label">Поддомены</span>
            <strong className="adm-kpi-val tabular-nums">{overview?.subdomains.length ?? 0}</strong>
            <span className="adm-kpi-sub">Рекламных кампаний: {overview?.active_ads ?? 0}</span>
          </div>
        </section>

        {/* Clean Underline Section Tabs */}
        <nav className="adm-tabs" role="tablist" aria-label="Разделы админ-центра">
          {(
            [
              { id: 'bots', label: 'Боты', count: overview?.bots.length ?? 0 },
              { id: 'gateways', label: 'Платежи', count: null },
              { id: 'ads', label: 'Реклама', count: overview?.campaigns.length ?? 0 },
              { id: 'domains', label: 'Домены', count: overview?.subdomains.length ?? 0 },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`adm-tab ${tab === item.id ? 'is-active' : ''}`}
            >
              <span>{item.label}</span>
              {item.count !== null && (
                <span className="adm-tab-count tabular-nums">{item.count}</span>
              )}
            </button>
          ))}
        </nav>

        {/* TAB 1: BOTS TABLE */}
        {tab === 'bots' && (
          <section className="adm-panel">
            {loading ? (
              <div className="adm-empty">Загрузка ботов...</div>
            ) : (overview?.bots || []).length === 0 ? (
              <div className="adm-empty">Подключённых ботов пока нет.</div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Бот</th>
                      <th>Статус</th>
                      <th>Тариф</th>
                      <th>Пользователи</th>
                      <th style={{ textAlign: 'right' }}>Действия</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(overview?.bots || []).map((b) => (
                      <tr key={b.id}>
                        <td>
                          <div className="adm-bot-name">{b.name}</div>
                          <a
                            href={`https://t.me/${b.username}`}
                            target="_blank"
                            rel="noreferrer"
                            className="adm-bot-handle"
                          >
                            @{b.username}
                          </a>
                        </td>
                        <td>
                          <span className="adm-status">
                            <span className={`adm-dot ${b.is_running ? 'is-green' : 'is-amber'}`} />
                            {b.is_running ? `Работает · ${b.mode}` : 'Остановлен'}
                          </span>
                        </td>
                        <td>
                          <span className="adm-mono-tag">{b.plan_mode}</span>
                        </td>
                        <td className="tabular-nums" style={{ fontWeight: 600 }}>
                          {b.end_users_count}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            disabled={expiringBotId === b.id}
                            onClick={() => handleExpireTrial(b.id, b.username)}
                            className="adm-btn adm-btn--sm"
                          >
                            <Zap size={13} />
                            <span>
                              {expiringBotId === b.id ? 'Переводим...' : 'Завершить триал'}
                            </span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: PAYMENT GATEWAYS (Flat hairline rows, zero nested cards) */}
        {tab === 'gateways' && (
          <section className="adm-panel">
            <form onSubmit={handleSavePlatformGateways}>
              <div className="adm-panel-head">
                <div>
                  <h2>Платёжные шлюзы</h2>
                  <p>Используются для оплаты тарифов и резервных счетов ботов.</p>
                </div>
                <button
                  type="submit"
                  disabled={savingGw}
                  className="adm-btn adm-btn--primary"
                >
                  {savingGw ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  <span>{savingGw ? 'Сохраняем...' : 'Сохранить'}</span>
                </button>
              </div>

              <div className="adm-rows">
                {/* CryptoBot Row */}
                <div className="adm-gw-row">
                  <div className="adm-gw-meta">
                    <div className="adm-gw-name">CryptoBot</div>
                    <div className="adm-gw-sub">USDT · TON · BTC</div>
                    <span className="adm-status" style={{ marginTop: 6 }}>
                      <span className={`adm-dot ${gwStatus?.cryptobot_configured ? 'is-green' : 'is-muted'}`} />
                      {gwStatus?.cryptobot_configured
                        ? gwStatus.cryptobot_token_masked || 'Настроен'
                        : 'Не задан'}
                    </span>
                  </div>

                  <div className="adm-gw-controls">
                    <div className="adm-input-wrap">
                      <input
                        type={showCbToken ? 'text' : 'password'}
                        className="adm-input"
                        placeholder={
                          gwStatus?.cryptobot_configured
                            ? 'Оставьте пустым, чтобы сохранить текущий токен'
                            : 'API Token (123456:AA...)'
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
                        className="adm-eye-btn"
                        aria-label="Показать токен"
                      >
                        {showCbToken ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>

                    <div className="adm-gw-foot">
                      <label className="adm-check">
                        <input
                          type="checkbox"
                          checked={cbTestnet}
                          onChange={(e) => setCbTestnet(e.target.checked)}
                        />
                        <span>Testnet</span>
                      </label>

                      <button
                        type="button"
                        disabled={testingGw === 'cryptobot'}
                        onClick={() => handleTestPlatformGateway('cryptobot')}
                        className="adm-btn adm-btn--sm"
                      >
                        {testingGw === 'cryptobot' ? <Loader2 size={13} className="animate-spin" /> : <Plug size={13} />}
                        <span>Проверить</span>
                      </button>
                    </div>

                    {cbTestRes && (
                      <div className={`adm-test-msg ${cbTestRes.ok ? 'is-ok' : 'is-err'}`}>
                        {cbTestRes.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                        <span>
                          {cbTestRes.ok
                            ? `${cbTestRes.app_name || 'OK'} · ${cbTestRes.latency_ms ?? 0} мс`
                            : cbTestRes.error || 'Ошибка проверки'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* xRocket Row */}
                <div className="adm-gw-row">
                  <div className="adm-gw-meta">
                    <div className="adm-gw-name">xRocket</div>
                    <div className="adm-gw-sub">TON · USDT · NOT</div>
                    <span className="adm-status" style={{ marginTop: 6 }}>
                      <span className={`adm-dot ${gwStatus?.xrocket_configured ? 'is-green' : 'is-muted'}`} />
                      {gwStatus?.xrocket_configured
                        ? gwStatus.xrocket_api_key_masked || 'Настроен'
                        : 'Не задан'}
                    </span>
                  </div>

                  <div className="adm-gw-controls">
                    <div className="adm-input-wrap">
                      <input
                        type={showXrKey ? 'text' : 'password'}
                        className="adm-input"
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
                        className="adm-eye-btn"
                        aria-label="Показать ключ"
                      >
                        {showXrKey ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>

                    <div className="adm-gw-foot" style={{ justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        disabled={testingGw === 'xrocket'}
                        onClick={() => handleTestPlatformGateway('xrocket')}
                        className="adm-btn adm-btn--sm"
                      >
                        {testingGw === 'xrocket' ? <Loader2 size={13} className="animate-spin" /> : <Plug size={13} />}
                        <span>Проверить</span>
                      </button>
                    </div>

                    {xrTestRes && (
                      <div className={`adm-test-msg ${xrTestRes.ok ? 'is-ok' : 'is-err'}`}>
                        {xrTestRes.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                        <span>
                          {xrTestRes.ok
                            ? `${xrTestRes.app_name || 'OK'} · ${xrTestRes.latency_ms ?? 0} мс`
                            : xrTestRes.error || 'Ошибка проверки'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* SBP Row */}
                <div className="adm-gw-row">
                  <div className="adm-gw-meta">
                    <div className="adm-gw-name">СБП / Platega</div>
                    <div className="adm-gw-sub">Рубли РФ · Касса</div>
                    <span className="adm-status" style={{ marginTop: 6 }}>
                      <span className={`adm-dot ${gwStatus?.sbp_pay_url || sbpUrlInput.trim() ? 'is-green' : 'is-muted'}`} />
                      {gwStatus?.sbp_pay_url || sbpUrlInput.trim() ? 'Настроен' : 'Не задан'}
                    </span>
                  </div>

                  <div className="adm-gw-controls">
                    <input
                      className="adm-input"
                      placeholder="https://pay.platega.io/..."
                      value={sbpUrlInput}
                      onChange={(e) => setSbpUrlInput(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </form>
          </section>
        )}

        {/* TAB 3: AD CAMPAIGNS & BROADCASTS */}
        {tab === 'ads' && (
          <section className="adm-ads-split">
            <form onSubmit={handleCreateAd} className="adm-panel" style={{ padding: 24 }}>
              <h2 className="adm-sub-h2">Новая кампания</h2>

              <div className="adm-form-stack">
                <label className="adm-field">
                  <span>Название</span>
                  <input
                    className="adm-input"
                    required
                    value={adTitle}
                    onChange={(e) => setAdTitle(e.target.value)}
                  />
                </label>

                <label className="adm-field">
                  <span>Текст (HTML)</span>
                  <textarea
                    rows={3}
                    className="adm-textarea"
                    required
                    value={adText}
                    onChange={(e) => setAdText(e.target.value)}
                  />
                </label>

                <div className="adm-field-row">
                  <label className="adm-field">
                    <span>Текст кнопки</span>
                    <input
                      className="adm-input"
                      value={adBtnText}
                      onChange={(e) => setAdBtnText(e.target.value)}
                    />
                  </label>
                  <label className="adm-field">
                    <span>URL кнопки</span>
                    <input
                      className="adm-input"
                      value={adBtnUrl}
                      onChange={(e) => setAdBtnUrl(e.target.value)}
                    />
                  </label>
                </div>

                <div className="adm-field-row">
                  <label className="adm-field">
                    <span>Спонсор ОП (@channel)</span>
                    <input
                      className="adm-input"
                      placeholder="@sponsor_news"
                      value={adSponsorChannel}
                      onChange={(e) => setAdSponsorChannel(e.target.value)}
                    />
                  </label>
                  <label className="adm-field">
                    <span>Формат</span>
                    <select
                      className="adm-input"
                      value={adPlacement}
                      onChange={(e) => setAdPlacement(e.target.value as 'footer' | 'op' | 'both')}
                    >
                      <option value="footer">Футер под сообщениями</option>
                      <option value="op">Обязательная подписка</option>
                      <option value="both">Футер + ОП</option>
                    </select>
                  </label>
                </div>

                <button type="submit" disabled={creatingAd} className="adm-btn adm-btn--primary" style={{ justifyContent: 'center', marginTop: 4 }}>
                  <Plus size={15} />
                  <span>{creatingAd ? 'Создаём...' : 'Создать кампанию'}</span>
                </button>
              </div>
            </form>

            <div className="adm-panel" style={{ padding: 24 }}>
              <h2 className="adm-sub-h2">Активные кампании</h2>

              {(overview?.campaigns || []).length === 0 ? (
                <div className="adm-empty" style={{ padding: '24px 0' }}>
                  Кампаний пока нет.
                </div>
              ) : (
                <div className="adm-rows">
                  {(overview?.campaigns || []).map((camp) => (
                    <div key={camp.id} className="adm-camp-row">
                      <div className="adm-camp-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong>{camp.title}</strong>
                          <span className="adm-mono-tag">{camp.placement}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteAd(camp.id)}
                          className="adm-icon-del"
                          aria-label="Удалить кампанию"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      <p className="adm-camp-text">
                        {camp.text_html.replace(/<[^>]+>/g, '')}
                        {camp.sponsor_channel && (
                          <span style={{ display: 'block', color: 'var(--accent)', marginTop: 4 }}>
                            Спонсор: {camp.sponsor_channel}
                          </span>
                        )}
                      </p>

                      <button
                        type="button"
                        disabled={broadcastingId === camp.id}
                        onClick={() => handleBroadcast(camp.id)}
                        className="adm-btn adm-btn--sm"
                      >
                        <Send size={13} />
                        <span>
                          {broadcastingId === camp.id ? 'Отправляем...' : 'Разослать по Free-ботам'}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 4: SUBDOMAINS TABLE */}
        {tab === 'domains' && (
          <section className="adm-panel">
            {(overview?.subdomains || []).length === 0 ? (
              <div className="adm-empty">Поддоменов пока нет.</div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Домен</th>
                      <th>Статус DNS</th>
                      <th style={{ textAlign: 'right' }}>Открыть</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(overview?.subdomains || []).map((sub) => (
                      <tr key={sub.slug}>
                        <td style={{ fontWeight: 600 }}>
                          {sub.full_domain || `${sub.slug}.drendor.com`}
                        </td>
                        <td>
                          <span className="adm-status">
                            <span className={`adm-dot ${sub.cf_synced ? 'is-green' : 'is-muted'}`} />
                            {sub.cf_synced ? 'Cloudflare CNAME активен' : `Локальный /m/${sub.slug}`}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <a
                            href={sub.local_url || `/m/${sub.slug}/`}
                            target="_blank"
                            rel="noreferrer"
                            className="adm-btn adm-btn--sm"
                          >
                            <ExternalLink size={13} />
                            <span>Открыть</span>
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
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
