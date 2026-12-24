import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Ban,
  Blocks,
  Bot,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Inbox,
  KeyRound,
  Mail,
  Megaphone,
  Pause,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import { FALLBACK_PRESETS } from '../api/presetsData';
import {
  AnonMessage,
  BotEndUser,
  BotSettings,
  BotSummary,
  FlowNode,
  KeywordTrigger,
  MiniAppItem,
  Preset,
} from '../api/types';
import { AIGeneratorModal } from '../components/AIGeneratorModal';
import { KubaiIcon } from '../components/KubaiIcon';
import { TopBar } from '../components/Layout';
import {
  BotChannelModerationTab,
  BotDatabaseTab,
} from '../components/panel/BotDbAndChannelTabs';
import { RichTelegramText } from '../components/RichTelegramText';
import { NODE_META } from '../components/studio/flowMeta';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

type WorkspaceTab = 'overview' | 'miniapp' | 'crm' | 'db' | 'channel' | 'broadcast' | 'triggers' | 'anon';

function computeTrialProgress(bot: BotSummary): {
  daysLeft: number;
  hoursLeft: number;
  percentLeft: number;
  expired: boolean;
} {
  const endMs = new Date(bot.trial_ends_at).getTime();
  const now = Date.now();
  if (Number.isNaN(endMs) || endMs <= now || bot.plan_mode === 'free_ads') {
    return { daysLeft: 0, hoursLeft: 0, percentLeft: 0, expired: true };
  }
  const diffHours = Math.max(0, Math.floor((endMs - now) / (1000 * 3600)));
  const daysLeft = Math.floor(diffHours / 24);
  const hoursLeft = diffHours % 24;
  const totalTrialHours = 7 * 24;
  const percentLeft = Math.min(100, Math.max(4, Math.round((diffHours / totalTrialHours) * 100)));
  return { daysLeft, hoursLeft, percentLeft, expired: false };
}

export const PanelPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, loading: authLoading, refreshUser } = useAuth();
  const { pushToast } = useToast();

  const [bots, setBots] = useState<BotSummary[]>([]);
  const [miniapps, setMiniapps] = useState<MiniAppItem[]>([]);
  const [bindingMiniAppId, setBindingMiniAppId] = useState<string | null>(null);
  const [presets, setPresets] = useState<Preset[]>(FALLBACK_PRESETS);
  const [loadingBots, setLoadingBots] = useState<boolean>(true);
  const [selectedBotId, setSelectedBotId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');

  // AI Architect Modal
  const [aiModalOpen, setAiModalOpen] = useState<boolean>(false);

  // Selected Bot Flow Nodes (for Triggers dropdown)
  const [botNodes, setBotNodes] = useState<FlowNode[]>([]);

  // Tab 2: CRM End-Users
  const [crmUsers, setCrmUsers] = useState<BotEndUser[]>([]);
  const [loadingCrm, setLoadingCrm] = useState<boolean>(false);
  const [crmSearch, setCrmSearch] = useState<string>('');
  const [dmTargetUser, setDmTargetUser] = useState<BotEndUser | null>(null);
  const [dmText, setDmText] = useState<string>('');
  const [sendingDm, setSendingDm] = useState<boolean>(false);

  // Tab 3: Broadcast
  const [bcText, setBcText] = useState<string>(
    '<b>Специальное предложение для подписчиков</b>\nЗаберите бонус прямо сейчас по кнопке ниже:'
  );
  const [bcPhotoUrl, setBcPhotoUrl] = useState<string>('');
  const [bcButtonText, setBcButtonText] = useState<string>('Забрать бонус');
  const [bcButtonUrl, setBcButtonUrl] = useState<string>('');
  const [bcFilterTag, setBcFilterTag] = useState<string>('');
  const [sendingBc, setSendingBc] = useState<boolean>(false);

  // Tab 4: Keyword Triggers
  const [triggers, setTriggers] = useState<KeywordTrigger[]>([]);
  const [savingTriggers, setSavingTriggers] = useState<boolean>(false);

  // Tab 5: Anon Inbox + Settings
  const [anonMessages, setAnonMessages] = useState<AnonMessage[]>([]);
  const [loadingAnon, setLoadingAnon] = useState<boolean>(false);
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [settingsForm, setSettingsForm] = useState<BotSettings>({});
  const [savingSettings, setSavingSettings] = useState<boolean>(false);

  // Create Bot Wizard Modal
  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [createStep, setCreateStep] = useState<1 | 2>(1);
  const [newToken, setNewToken] = useState<string>('');
  const [newName, setNewName] = useState<string>('');
  const [newPresetId, setNewPresetId] = useState<string>('all_in_one');
  const [creatingBot, setCreatingBot] = useState<boolean>(false);

  const loadBotsAndPresets = useCallback(async () => {
    setLoadingBots(true);
    try {
      const [presetList, botList] = await Promise.all([api.getPresets(), api.getBots()]);
      setPresets(presetList);
      setBots(botList);
      if (botList.length > 0 && !selectedBotId) {
        setSelectedBotId(botList[0].id);
      }
    } catch {
      // unauthenticated or warming up
    } finally {
      setLoadingBots(false);
    }
  }, [selectedBotId]);

  useEffect(() => {
    if (!authLoading) loadBotsAndPresets();
  }, [authLoading, loadBotsAndPresets]);

  useEffect(() => {
    if (!user) return;
    api.getMiniApps().then(setMiniapps).catch(() => {});
  }, [user]);

  const handleBindMiniApp = async (botId: string, miniappId: string) => {
    setBindingMiniAppId(miniappId || '__unbind__');
    try {
      await api.bindMiniAppToBot(botId, miniappId);
      const [freshBots, freshApps] = await Promise.all([api.getBots(), api.getMiniApps()]);
      setBots(freshBots);
      setMiniapps(freshApps);
      pushToast(
        miniappId
          ? 'Mini App привязан к боту · включена защита Telegram initData (HMAC-SHA256)'
          : 'Mini App отвязан от бота'
      );
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка привязки Mini App', 'error');
    } finally {
      setBindingMiniAppId(null);
    }
  };

  useEffect(() => {
    const presetParam = searchParams.get('preset');
    if (presetParam && user) {
      setNewPresetId(presetParam);
      setCreateOpen(true);
      searchParams.delete('preset');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, user]);

  const selectedBot = useMemo(
    () => bots.find((b) => b.id === selectedBotId) || bots[0] || null,
    [bots, selectedBotId]
  );

  // Load workspace details when selectedBot changes
  useEffect(() => {
    if (!selectedBot || !user) return;
    setSettingsForm({
      ai_system_prompt:
        selectedBot.settings?.ai_system_prompt ||
        'Ты дружелюбный ИИ-ассистент проекта. Отвечай кратко и помогай пользователям.',
      support_chat_id: selectedBot.settings?.support_chat_id || '',
      mandatory_channel: selectedBot.settings?.mandatory_channel || '',
      anon_reveal_price_stars: selectedBot.settings?.anon_reveal_price_stars ?? 49,
      ads_enabled: selectedBot.settings?.ads_enabled ?? false,
      payments: {
        cryptobot_token: selectedBot.settings?.payments?.cryptobot_token || '',
        cryptobot_testnet: Boolean(selectedBot.settings?.payments?.cryptobot_testnet),
        xrocket_api_key: selectedBot.settings?.payments?.xrocket_api_key || '',
        sbp_pay_url: selectedBot.settings?.payments?.sbp_pay_url || '',
        default_crypto_asset: selectedBot.settings?.payments?.default_crypto_asset || 'USDT',
      },
    });

    api
      .getBotDetail(selectedBot.id)
      .then((detail) => {
        setBotNodes(detail.flow.nodes || []);
        setTriggers(detail.triggers || []);
      })
      .catch(() => {});

    setLoadingCrm(true);
    api
      .getBotUsers(selectedBot.id)
      .then(setCrmUsers)
      .catch(() => setCrmUsers([]))
      .finally(() => setLoadingCrm(false));

    setLoadingAnon(true);
    api
      .getAnonMessages(selectedBot.id)
      .then(setAnonMessages)
      .catch(() => setAnonMessages([]))
      .finally(() => setLoadingAnon(false));
  }, [selectedBot?.id, user]);

  const totalAudience = useMemo(
    () => bots.reduce((acc, b) => acc + (b.end_users_count || 0), 0),
    [bots]
  );

  const allCrmTags = useMemo(() => {
    const s = new Set<string>(['VIP', 'Покупатель', 'Лид']);
    for (const u of crmUsers) {
      for (const t of u.tags) s.add(t);
    }
    return Array.from(s);
  }, [crmUsers]);

  const filteredCrmUsers = useMemo(() => {
    const q = crmSearch.trim().toLowerCase();
    if (!q) return crmUsers;
    return crmUsers.filter(
      (u) =>
        u.first_name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        String(u.tg_id).includes(q) ||
        u.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [crmUsers, crmSearch]);

  const handleCreateBot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newToken.trim()) {
      pushToast('Вставьте HTTP API токен из @BotFather', 'error');
      return;
    }
    setCreatingBot(true);
    try {
      const created = await api.createBot({
        token: newToken.trim(),
        preset_id: newPresetId,
        name: newName.trim() || undefined,
      });
      pushToast(`Бот @${created.username} запущен!`);
      setCreateOpen(false);
      setNewToken('');
      setNewName('');
      navigate(`/studio/${encodeURIComponent(created.id)}`);
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка проверки токена в Telegram', 'error');
    } finally {
      setCreatingBot(false);
    }
  };

  const handleToggleBot = async (bot: BotSummary) => {
    try {
      const updated = await api.toggleBot(bot.id);
      setBots((prev) => prev.map((b) => (b.id === bot.id ? updated : b)));
      pushToast(
        updated.is_running
          ? `Бот @${updated.username} активен`
          : `Бот @${updated.username} остановлен`
      );
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка переключения статуса', 'error');
    }
  };

  const handleDeleteBot = async (bot: BotSummary) => {
    if (!window.confirm(`Удалить бота @${bot.username}?`)) return;
    try {
      await api.deleteBot(bot.id);
      const next = bots.filter((b) => b.id !== bot.id);
      setBots(next);
      if (selectedBotId === bot.id) setSelectedBotId(next[0]?.id || '');
      pushToast(`Бот @${bot.username} удалён`, 'info');
    } catch (err: any) {
      pushToast(err?.message || 'Не удалось удалить бота', 'error');
    }
  };

  // CRM Actions
  const handleModifyUserTag = async (
    u: BotEndUser,
    patch: { add_tag?: string; remove_tag?: string; is_banned?: boolean; points_delta?: number }
  ) => {
    if (!selectedBot) return;
    try {
      const updated = await api.updateBotUserTag(selectedBot.id, u.tg_id, patch);
      setCrmUsers((prev) => prev.map((item) => (item.tg_id === u.tg_id ? updated : item)));
      pushToast('Профиль пользователя обновлён');
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка обновления CRM', 'error');
    }
  };

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBot || !dmTargetUser || !dmText.trim()) return;
    setSendingDm(true);
    try {
      await api.messageBotUser(selectedBot.id, dmTargetUser.tg_id, dmText.trim());
      pushToast(`Сообщение отправлено пользователю ${dmTargetUser.first_name}!`);
      setDmText('');
      setDmTargetUser(null);
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка отправки личного сообщения', 'error');
    } finally {
      setSendingDm(false);
    }
  };

  // Broadcast Action
  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBot || !bcText.trim()) return;
    setSendingBc(true);
    try {
      const res = await api.sendBotBroadcast(selectedBot.id, {
        text: bcText.trim(),
        photo_url: bcPhotoUrl.trim() || undefined,
        button_text: bcButtonText.trim() || undefined,
        button_url: bcButtonUrl.trim() || undefined,
        filter_tag: bcFilterTag || undefined,
      });
      pushToast(`Рассылка выполнена! Доставлено: ${res.sent} из ${res.total_matched}`);
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка запуска рассылки', 'error');
    } finally {
      setSendingBc(false);
    }
  };

  // Triggers Save Action
  const handleSaveTriggers = async () => {
    if (!selectedBot) return;
    setSavingTriggers(true);
    try {
      const saved = await api.saveBotTriggers(
        selectedBot.id,
        triggers.filter((t) => t.keyword.trim() !== '')
      );
      setTriggers(saved);
      pushToast('Ключевые слова сохранены и горячо применены!');
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка сохранения триггеров', 'error');
    } finally {
      setSavingTriggers(false);
    }
  };

  // Anon & Settings Actions
  const handleRevealSender = async (msg: AnonMessage) => {
    if (!selectedBot) return;
    setRevealingId(msg.id);
    try {
      const revealed = await api.revealAnonMessage(selectedBot.id, msg.id);
      setAnonMessages((prev) => prev.map((m) => (m.id === msg.id ? revealed : m)));
      await refreshUser();
      pushToast('Отправитель раскрыт!');
    } catch (err: any) {
      pushToast(err?.message || 'Недостаточно Stars или нужен тариф Max', 'error');
    } finally {
      setRevealingId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBot) return;
    setSavingSettings(true);
    try {
      const updated = await api.updateBotSettings(selectedBot.id, settingsForm);
      setBots((prev) => prev.map((b) => (b.id === selectedBot.id ? updated : b)));
      pushToast('Настройки бота сохранены!');
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка сохранения настроек', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  if (!authLoading && !user) {
    return (
      <div>
        <TopBar variant="solid" />
        <div className="page-wrap" style={{ paddingTop: 64, textAlign: 'center', maxWidth: 560 }}>
          <div className="soar-card" style={{ padding: 40 }}>
            <Bot size={32} color="var(--accent)" style={{ marginBottom: 12 }} />
            <h1 className="display-md" style={{ marginBottom: 10 }}>
              Войдите через Telegram
            </h1>
            <p style={{ color: 'var(--label-2)', margin: '0 0 24px', fontSize: 15 }}>
              Подтвердите вход за 3 секунды, чтобы управлять ботами, CRM-базой, рассылками и ИИ-архитектором.
            </p>
            <Link to="/login" className="btn-pill btn-crimson btn-pill-lg">
              Войти по 2-значному коду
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
        {/* Compact Linear-style Workspace Header */}
        <header className="adm-header">
          <div className="adm-header-title">
            <h1>Панель ботов</h1>
            <span className="adm-mono-tag">{(user?.plan || 'free').toUpperCase()}</span>
          </div>

          <div className="adm-header-actions">
            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="adm-btn"
            >
              <KubaiIcon name="ui-copilot" size={14} />
              <span>ИИ-Архитектор</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateStep(1);
                setCreateOpen(true);
              }}
              className="adm-btn adm-btn--primary"
            >
              <Plus size={15} />
              <span>Создать бота</span>
            </button>
          </div>
        </header>

        {/* Single 4-Column Hairline KPI Strip */}
        <section className="adm-kpi-strip" aria-label="Сводка аккаунта">
          <div className="adm-kpi-cell">
            <span className="adm-kpi-label">Боты</span>
            <strong className="adm-kpi-val tabular-nums">{bots.length}</strong>
            <span className="adm-kpi-sub" style={{ color: 'var(--green)' }}>
              Обновление без перезапуска
            </span>
          </div>

          <div className="adm-kpi-cell">
            <span className="adm-kpi-label">Аудитория</span>
            <strong className="adm-kpi-val tabular-nums">
              {Math.max(totalAudience, crmUsers.length).toLocaleString('ru-RU')}
            </strong>
            <span className="adm-kpi-sub">Теги, баллы, рефералы</span>
          </div>

          <div className="adm-kpi-cell">
            <span className="adm-kpi-label">Баланс</span>
            <strong className="adm-kpi-val tabular-nums">
              {(user?.balance_stars ?? 0).toLocaleString('ru-RU')} Stars
            </strong>
            <span className="adm-kpi-sub tabular-nums">
              {(user?.balance_rub ?? 0).toLocaleString('ru-RU')} ₽ ·{' '}
              <Link to="/plans" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>
                Пополнить
              </Link>
            </span>
          </div>

          <div className="adm-kpi-cell">
            <span className="adm-kpi-label">Mini Apps</span>
            <strong className="adm-kpi-val">*.drendor.com</strong>
            <span className="adm-kpi-sub">
              <Link to="/miniapps" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>
                Открыть Mini App Studio
              </Link>
            </span>
          </div>
        </section>

        {/* BOT SELECTOR */}
        {loadingBots ? (
          <div className="adm-panel">
            <div className="adm-empty">Загрузка ботов...</div>
          </div>
        ) : bots.length === 0 ? (
          <div className="adm-panel" style={{ padding: 40, textAlign: 'center' }}>
            <Bot size={32} color="var(--accent)" style={{ marginBottom: 10 }} />
            <h3 style={{ margin: '0 0 6px', fontSize: 18, fontWeight: 700 }}>
              Подключите первого бота
            </h3>
            <p style={{ margin: '0 0 20px', color: 'var(--label-2)', fontSize: 14 }}>
              Вставьте токен из @BotFather или соберите сценарий через ИИ-Архитектор.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setCreateOpen(true)} className="adm-btn adm-btn--primary">
                <Plus size={15} /> Вставить токен @BotFather
              </button>
              <button type="button" onClick={() => setAiModalOpen(true)} className="adm-btn">
                <Wand2 size={15} /> Собрать с ИИ
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Compact Bot Switcher Strip */}
            <div className="pnl-bot-bar">
              {bots.map((b) => {
                const selected = selectedBot?.id === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBotId(b.id)}
                    className={`adm-btn adm-btn--sm ${selected ? 'pnl-bot-pill--active' : ''}`}
                  >
                    <span className={`adm-dot ${b.is_running ? 'is-green' : 'is-amber'}`} />
                    <span>@{b.username}</span>
                  </button>
                );
              })}
            </div>

            {/* Clean Underline Workspace Tabs */}
            {selectedBot && (
              <>
                <nav className="adm-tabs" role="tablist" aria-label="Разделы управления ботом">
                  {([
                    { id: 'overview' as WorkspaceTab, label: 'Обзор' },
                    { id: 'miniapp' as WorkspaceTab, label: 'Mini App' },
                    { id: 'crm' as WorkspaceTab, label: 'Пользователи', count: crmUsers.length },
                    { id: 'db' as WorkspaceTab, label: 'База данных' },
                    { id: 'channel' as WorkspaceTab, label: 'Канал' },
                    { id: 'broadcast' as WorkspaceTab, label: 'Рассылки' },
                    { id: 'triggers' as WorkspaceTab, label: 'Триггеры', count: triggers.length },
                    { id: 'anon' as WorkspaceTab, label: 'Анонимки', count: anonMessages.length },
                  ]).map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className={`adm-tab ${active ? 'is-active' : ''}`}
                        onClick={() => setActiveTab(tab.id)}
                      >
                        <span>{tab.label}</span>
                        {tab.count !== undefined && tab.count > 0 && (
                          <span className="adm-tab-count tabular-nums">{tab.count}</span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                <div className="adm-panel" style={{ padding: activeTab === 'overview' || activeTab === 'miniapp' ? 0 : 24 }}>
                  {/* TAB 1: OVERVIEW & STUDIO LAUNCHPAD (Flat hairline rows, zero nested cards) */}
                  {activeTab === 'overview' && (() => {
                    const trial = computeTrialProgress(selectedBot);
                    const refLink = `https://t.me/${selectedBot.username}?start=ref_${user?.tg_id || 6252527489}`;
                    return (
                      <div className="adm-rows">
                        {/* Row 1: Bot Identity & Primary Actions */}
                        <div className="adm-panel-head" style={{ borderBottom: 0 }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                              <h2 style={{ fontSize: 17 }}>{selectedBot.name}</h2>
                              <a
                                href={`https://t.me/${selectedBot.username}`}
                                target="_blank"
                                rel="noreferrer"
                                className="adm-bot-handle"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}
                              >
                                @{selectedBot.username} <ExternalLink size={13} />
                              </a>
                            </div>
                            <p className="tabular-nums" style={{ marginTop: 4 }}>
                              {selectedBot.is_running ? `Активен (${selectedBot.mode})` : 'Остановлен'} · Пользователей: {Math.max(selectedBot.end_users_count, crmUsers.length)} · Доход: {selectedBot.revenue_stars} Stars
                            </p>
                          </div>

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            <button
                              type="button"
                              onClick={() => navigate(`/studio/${encodeURIComponent(selectedBot.id)}`)}
                              className="adm-btn adm-btn--primary"
                            >
                              <Blocks size={15} />
                              <span>Открыть конструктор</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setAiModalOpen(true)}
                              className="adm-btn"
                            >
                              <KubaiIcon name="ui-copilot" size={14} />
                              <span>Собрать с ИИ</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const res = await api.syncBotCommands(selectedBot.id);
                                  pushToast(
                                    res.note ||
                                      `Меню /команд синхронизировано (${res.commands.length})`
                                  );
                                } catch (err: any) {
                                  pushToast(err?.message || 'Ошибка синхронизации команд', 'error');
                                }
                              }}
                              className="adm-btn"
                              title="Автоматически прописать /команды бота в меню Telegram без @BotFather"
                            >
                              <Sparkles size={14} />
                              <span>Меню /команд</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleBot(selectedBot)}
                              className="adm-btn"
                            >
                              {selectedBot.is_running ? <Pause size={14} /> : <Play size={14} />}
                              <span>{selectedBot.is_running ? 'Пауза' : 'Запустить'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBot(selectedBot)}
                              className="adm-btn"
                              style={{ padding: '0 10px', color: 'var(--accent-text)' }}
                              aria-label="Удалить бота"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Row 2: Billing / Trial Status */}
                        <div className="pnl-row">
                          {trial.expired || selectedBot.plan_mode === 'free_ads' ? (
                            <>
                              <div>
                                <div className="adm-gw-name" style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                                  <span className="adm-dot is-amber" />
                                  <span>Рекламный режим · пробный период завершён</span>
                                </div>
                                <div className="adm-gw-sub">
                                  Бот продолжает работать 24/7 с партнёрской подписью.
                                </div>
                              </div>
                              <Link
                                to={`/plans?bot=${encodeURIComponent(selectedBot.id)}`}
                                className="adm-btn adm-btn--primary adm-btn--sm"
                              >
                                Убрать рекламу · 299 ₽
                              </Link>
                            </>
                          ) : (
                            <div style={{ width: '100%' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                  <Clock size={13} color="var(--accent)" /> Бесплатный Pro-триал
                                </span>
                                <span className="tabular-nums" style={{ color: 'var(--label-2)' }}>
                                  Осталось {trial.daysLeft}д {trial.hoursLeft}ч
                                </span>
                              </div>
                              <div style={{ height: 6, borderRadius: 999, background: 'var(--bg-subtle)', overflow: 'hidden' }}>
                                <div style={{ width: `${trial.percentLeft}%`, height: '100%', background: '#e11d48' }} />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Row 3: Referral Link */}
                        <div className="pnl-row">
                          <div>
                            <div className="adm-gw-name">Реферальная ссылка</div>
                            <div className="adm-gw-sub">
                              За каждого приглашённого по <code>?start=ref_...</code> начисляется +1 реферал и +10 баллов.
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(refLink);
                              pushToast(`Реф-ссылка скопирована: ${refLink}`);
                            }}
                            className="adm-btn adm-btn--sm"
                          >
                            <Copy size={13} />
                            <span>Копировать</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* TAB: MINI APP BINDING & TELEGRAM INITDATA SECURITY */}
                  {activeTab === 'miniapp' && (() => {
                    const boundApp = miniapps.find((m) => m.bot_id === selectedBot.id);
                    return (
                      <div className="adm-rows">
                        <div className="adm-panel-head" style={{ borderBottom: 0 }}>
                          <div>
                            <h2>Mini App внутри @{selectedBot.username}</h2>
                            <p>
                              Привязанный Mini App защищён криптографической проверкой Telegram <code>initData</code> (HMAC-SHA256 токеном этого бота) и блокирует открытие вне Telegram.
                            </p>
                          </div>
                          <Link
                            to={`/miniapps?bot=${encodeURIComponent(selectedBot.id)}`}
                            className="adm-btn adm-btn--primary"
                          >
                            <Plus size={14} />
                            <span>Создать / редактировать Mini App</span>
                          </Link>
                        </div>

                        {boundApp ? (
                          <div className="pnl-row">
                            <div>
                              <div className="adm-gw-name" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span className="adm-dot is-green" />
                                <span>{boundApp.title}</span>
                                <span className="adm-mono-tag">{boundApp.slug}.drendor.com</span>
                                <span className="adm-mono-tag" style={{ color: 'var(--green)' }}>
                                  HMAC-SHA256 initData
                                </span>
                              </div>
                              <div className="adm-gw-sub">
                                Доступ только через Telegram WebApp (забаненные в CRM блокируются автоматически)
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <a
                                href={`${boundApp.public_url || `/m/${boundApp.slug}/`}?preview=1`}
                                target="_blank"
                                rel="noreferrer"
                                className="adm-btn adm-btn--sm"
                              >
                                <ExternalLink size={13} /> Превью
                              </a>
                              <button
                                type="button"
                                disabled={bindingMiniAppId !== null}
                                onClick={() => handleBindMiniApp(selectedBot.id, '')}
                                className="adm-btn adm-btn--sm"
                                style={{ color: 'var(--accent-text)' }}
                              >
                                Отвязать
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="pnl-row">
                            <div>
                              <div className="adm-gw-name">Mini App ещё не привязан</div>
                              <div className="adm-gw-sub">
                                Выберите существующий Mini App ниже или создайте новый — после привязки включится защита по токену @{selectedBot.username}.
                              </div>
                            </div>
                          </div>
                        )}

                        {miniapps.length > 0 && (
                          <div style={{ padding: '16px 24px 20px' }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--label-3)', marginBottom: 10 }}>
                              Ваши Mini Apps ({miniapps.length})
                            </div>
                            <div className="adm-rows" style={{ border: '1px solid var(--separator)', borderRadius: 12, overflow: 'hidden' }}>
                              {miniapps.map((app) => {
                                const isBoundHere = boundApp?.id === app.id;
                                return (
                                  <div
                                    key={app.id}
                                    style={{
                                      padding: '12px 14px',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: 10,
                                      flexWrap: 'wrap',
                                    }}
                                  >
                                    <div>
                                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>{app.title}</div>
                                      <div style={{ fontSize: 12, color: 'var(--label-2)' }}>
                                        {app.slug}.drendor.com · {app.template_id}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={isBoundHere || bindingMiniAppId !== null}
                                      onClick={() => handleBindMiniApp(selectedBot.id, app.id)}
                                      className={`adm-btn adm-btn--sm ${isBoundHere ? '' : 'adm-btn--primary'}`}
                                    >
                                      {isBoundHere
                                        ? 'Привязан к этому боту'
                                        : bindingMiniAppId === app.id
                                          ? 'Привязываем...'
                                          : 'Привязать к боту'}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {/* TAB 2: BOT CRM USERS */}
                {activeTab === 'crm' && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 850 }}>
                          База пользователей @{selectedBot.username}
                        </h3>
                        <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-secondary)' }}>
                          Управляй тегами, баллами, просматривай ответы анкет и пиши клиентам лично от имени бота.
                        </p>
                      </div>
                      <input
                        className="soar-input"
                        style={{ maxWidth: 280 }}
                        placeholder="Поиск по имени, @username, тегу..."
                        value={crmSearch}
                        onChange={(e) => setCrmSearch(e.target.value)}
                      />
                    </div>

                    {loadingCrm ? (
                      <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-muted)' }}>
                        Загружаем CRM-базу...
                      </div>
                    ) : filteredCrmUsers.length === 0 ? (
                      <div className="glass-inset" style={{ padding: 28, borderRadius: 16, textAlign: 'center', color: 'var(--ink-secondary)' }}>
                        Пользователи появятся здесь сразу после нажатия /start в боте @{selectedBot.username}.
                      </div>
                    ) : (
                      <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                          <thead>
                            <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--ink-muted)' }}>
                              <th style={{ padding: '10px 8px' }}>Пользователь</th>
                              <th style={{ padding: '10px 8px' }}>CRM-Теги</th>
                              <th style={{ padding: '10px 8px' }}>Баллы / Реф.</th>
                              <th style={{ padding: '10px 8px' }}>Данные анкеты</th>
                              <th style={{ padding: '10px 8px', textAlign: 'right' }}>Действия</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredCrmUsers.map((u) => (
                              <tr key={u.tg_id} style={{ borderBottom: '1px solid var(--border)', opacity: u.is_banned ? 0.55 : 1 }}>
                                <td style={{ padding: '12px 8px' }}>
                                  <div style={{ fontWeight: 800 }}>
                                    {u.first_name} {u.is_banned && <span className="badge-pill badge-amber">БАН</span>}
                                  </div>
                                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                                    {u.username ? `@${u.username}` : ''} · ID {u.tg_id}
                                  </div>
                                </td>

                                <td style={{ padding: '12px 8px' }}>
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                                    {u.tags.map((t) => (
                                      <span
                                        key={t}
                                        className="badge-pill badge-crimson"
                                        style={{ cursor: 'pointer' }}
                                        title="Нажмите, чтобы снять тег"
                                        onClick={() => handleModifyUserTag(u, { remove_tag: t })}
                                      >
                                        {t} ×
                                      </span>
                                    ))}
                                    <select
                                      aria-label="Добавить тег"
                                      value=""
                                      onChange={(e) => {
                                        if (e.target.value) {
                                          handleModifyUserTag(u, { add_tag: e.target.value });
                                          e.target.value = '';
                                        }
                                      }}
                                      style={{
                                        padding: '3px 7px',
                                        borderRadius: 999,
                                        border: '1px dashed var(--border-strong)',
                                        background: 'transparent',
                                        color: 'var(--ink-secondary)',
                                        fontSize: 11.5,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      <option value="">+ Тег</option>
                                      {allCrmTags.map((tg) => (
                                        <option key={tg} value={tg}>
                                          {tg}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </td>

                                <td style={{ padding: '12px 8px', fontWeight: 700 }}>
                                  <span>{u.points} б.</span> ·{' '}
                                  <span style={{ color: '#059669' }}>{u.referrals_count} реф.</span>
                                  <button
                                    type="button"
                                    onClick={() => handleModifyUserTag(u, { points_delta: 10 })}
                                    style={{
                                      marginLeft: 6,
                                      padding: '2px 6px',
                                      borderRadius: 6,
                                      border: '1px solid var(--border)',
                                      background: 'var(--bg-muted)',
                                      color: 'var(--ink)',
                                      fontSize: 11,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    +10
                                  </button>
                                </td>

                                <td style={{ padding: '12px 8px', fontSize: 12 }}>
                                  {Object.entries(u.variables || {}).length === 0 ? (
                                    <span style={{ color: 'var(--ink-muted)' }}>—</span>
                                  ) : (
                                    Object.entries(u.variables).map(([k, v]) => (
                                      <div key={k}>
                                        <strong>{k}:</strong> {v}
                                      </div>
                                    ))
                                  )}
                                </td>

                                <td style={{ padding: '12px 8px', textAlign: 'right' }}>
                                  <div style={{ display: 'inline-flex', gap: 6 }}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDmTargetUser(u);
                                        setDmText('');
                                      }}
                                      className="btn-pill btn-soft btn-pill-sm"
                                      style={{ height: 32, padding: '0 11px', fontSize: 12 }}
                                    >
                                      <Mail size={13} /> Написать в ЛС
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleModifyUserTag(u, { is_banned: !u.is_banned })
                                      }
                                      className="btn-pill btn-surface btn-pill-sm"
                                      style={{ height: 32, padding: '0 9px', fontSize: 12 }}
                                      title={u.is_banned ? 'Разбанить' : 'Забанить'}
                                    >
                                      <Ban size={13} color={u.is_banned ? '#10b981' : '#e11d48'} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB: BOT CUSTOM DATABASE */}
                {activeTab === 'db' && (
                  <BotDatabaseTab
                    botId={selectedBot.id}
                    botUsername={selectedBot.username}
                  />
                )}

                {/* TAB: CHANNEL POSTING & MODERATION QUEUE */}
                {activeTab === 'channel' && (
                  <BotChannelModerationTab
                    botId={selectedBot.id}
                    botUsername={selectedBot.username}
                    defaultChannel={selectedBot.settings?.mandatory_channel}
                  />
                )}

                {/* TAB 3: BROADCAST BY CRM TAG */}
                {activeTab === 'broadcast' && (
                  <form
                    onSubmit={handleSendBroadcast}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
                      gap: 22,
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <h3 style={{ margin: 0, fontSize: 18, fontWeight: 850, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <span className="apple-icon-squircle" style={{ width: 32, height: 32, borderRadius: 9 }}>
                          <KubaiIcon name="ui-broadcast" size={16} />
                        </span>
                        <span>Рассылка от имени @{selectedBot.username}</span>
                      </h3>

                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 750, marginBottom: 4 }}>
                          СЕГМЕНТ ПОЛУЧАТЕЛЕЙ (CRM-ТЕГ)
                        </label>
                        <select
                          className="soar-select"
                          value={bcFilterTag}
                          onChange={(e) => setBcFilterTag(e.target.value)}
                        >
                          <option value="">Всем активным пользователям ({crmUsers.filter((u) => !u.is_banned).length})</option>
                          {allCrmTags.map((tg) => (
                            <option key={tg} value={tg}>
                              Только с тегом «{tg}»
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 750, marginBottom: 4 }}>
                          ТЕКСТ ПОСТА (ПОДДЕРЖИВАЕТ HTML И &lt;tg-emoji&gt;)
                        </label>
                        <textarea
                          rows={4}
                          className="soar-textarea"
                          required
                          value={bcText}
                          onChange={(e) => setBcText(e.target.value)}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 750, marginBottom: 4 }}>
                          ССЫЛКА НА ФОТО (НЕОБЯЗАТЕЛЬНО)
                        </label>
                        <input
                          className="soar-input"
                          placeholder="https://..."
                          value={bcPhotoUrl}
                          onChange={(e) => setBcPhotoUrl(e.target.value)}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 750, marginBottom: 4 }}>
                            ТЕКСТ КНОПКИ
                          </label>
                          <input
                            className="soar-input"
                            value={bcButtonText}
                            onChange={(e) => setBcButtonText(e.target.value)}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 750, marginBottom: 4 }}>
                            URL КНОПКИ
                          </label>
                          <input
                            className="soar-input"
                            placeholder="https://t.me/..."
                            value={bcButtonUrl}
                            onChange={(e) => setBcButtonUrl(e.target.value)}
                          />
                        </div>
                      </div>

                      <button type="submit" disabled={sendingBc} className="btn-pill btn-crimson">
                        <Megaphone size={16} />
                        <span>{sendingBc ? 'Отправляем рассылку...' : 'Запустить рассылку сейчас'}</span>
                      </button>
                    </div>

                    {/* Live Telegram Post Preview */}
                    <div
                      className="glass-surface"
                      style={{
                        borderRadius: 20,
                        padding: 20,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                      }}
                    >
                      <div style={{ fontSize: 11.5, color: 'var(--accent-text)', fontWeight: 700, marginBottom: 10 }}>
                        ПРЕВЬЮ СООБЩЕНИЯ В TELEGRAM
                      </div>
                      <div
                        className="glass-inset"
                        style={{
                          padding: 14,
                          borderRadius: '16px 16px 16px 4px',
                          fontSize: 14,
                          lineHeight: 1.5,
                        }}
                      >
                        {bcPhotoUrl && (
                          <div style={{ marginBottom: 8, padding: '8px 10px', borderRadius: 10, background: 'var(--fill-2)', fontSize: 12 }}>
                            Фото: {bcPhotoUrl}
                          </div>
                        )}
                        <RichTelegramText html={bcText} />
                      </div>
                      {bcButtonText && (
                        <div className="glass-preview-btn" style={{ marginTop: 8 }}>
                          {bcButtonText}
                        </div>
                      )}
                    </div>
                  </form>
                )}

                {/* TAB 4: KEYWORD TRIGGERS */}
                {activeTab === 'triggers' && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 850, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <span className="apple-icon-squircle" style={{ width: 32, height: 32, borderRadius: 9 }}>
                            <KubaiIcon name="ui-triggers" size={16} />
                          </span>
                          <span>Автоответы по ключевым словам</span>
                        </h3>
                        <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-secondary)' }}>
                          Когда пользователь пишет слово (например «прайс», «каталог», «оператор»), бот сразу переходит к выбранному кубику!
                        </p>
                      </div>

                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          onClick={() =>
                            setTriggers((prev) => [
                              ...prev,
                              {
                                id: `tr_${Date.now().toString(36)}`,
                                keyword: 'прайс',
                                match_mode: 'contains',
                                target_node_id: botNodes[1]?.id || botNodes[0]?.id || '',
                                reply_text: '',
                              },
                            ])
                          }
                          className="btn-pill btn-soft btn-pill-sm"
                        >
                          <Plus size={14} /> Добавить слово
                        </button>
                        <button
                          type="button"
                          disabled={savingTriggers}
                          onClick={handleSaveTriggers}
                          className="btn-pill btn-crimson btn-pill-sm"
                        >
                          <KeyRound size={14} />
                          <span>{savingTriggers ? 'Сохраняем...' : 'Сохранить триггеры'}</span>
                        </button>
                      </div>
                    </div>

                    {triggers.length === 0 ? (
                      <div className="glass-inset" style={{ padding: 26, borderRadius: 16, textAlign: 'center', color: 'var(--ink-secondary)' }}>
                        Нет активных ключевых слов — нажмите «+ Добавить слово», чтобы настроить реакцию на фразы пользователей.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {triggers.map((tr, idx) => (
                          <div
                            key={tr.id}
                            className="glass-inset"
                            style={{
                              padding: 12,
                              borderRadius: 14,
                              display: 'grid',
                              gridTemplateColumns: '1.1fr 0.9fr 1.4fr 1.4fr auto',
                              gap: 8,
                              alignItems: 'center',
                            }}
                          >
                            <input
                              className="soar-input"
                              placeholder="Ключевое слово (прайс)"
                              value={tr.keyword}
                              onChange={(e) => {
                                const next = [...triggers];
                                next[idx] = { ...tr, keyword: e.target.value };
                                setTriggers(next);
                              }}
                            />
                            <select
                              className="soar-select"
                              value={tr.match_mode || 'contains'}
                              onChange={(e) => {
                                const next = [...triggers];
                                next[idx] = {
                                  ...tr,
                                  match_mode: e.target.value as KeywordTrigger['match_mode'],
                                };
                                setTriggers(next);
                              }}
                            >
                              <option value="contains">Содержит слово</option>
                              <option value="exact">Точное совпадение</option>
                              <option value="starts_with">Начинается с</option>
                            </select>

                            <select
                              className="soar-select"
                              value={tr.target_node_id || ''}
                              onChange={(e) => {
                                const next = [...triggers];
                                next[idx] = { ...tr, target_node_id: e.target.value };
                                setTriggers(next);
                              }}
                            >
                              <option value="">— Только быстрый текст —</option>
                              {botNodes.map((n) => (
                                <option key={n.id} value={n.id}>
                                  → [{NODE_META[n.type]?.badge}] {n.data.label || NODE_META[n.type]?.title}
                                </option>
                              ))}
                            </select>

                            <input
                              className="soar-input"
                              placeholder="Или быстрый текстовый ответ..."
                              value={tr.reply_text || ''}
                              onChange={(e) => {
                                const next = [...triggers];
                                next[idx] = { ...tr, reply_text: e.target.value };
                                setTriggers(next);
                              }}
                            />

                            <button
                              type="button"
                              onClick={() => setTriggers((prev) => prev.filter((x) => x.id !== tr.id))}
                              style={{ border: 'none', background: 'transparent', color: '#e11d48', cursor: 'pointer', padding: 6 }}
                            >
                              <Trash2 size={15} color="var(--accent-text)" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 5: ANON INBOX & BOT SETTINGS */}
                {activeTab === 'anon' && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 24 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 850 }}>
                          <Inbox size={18} color="#e11d48" style={{ verticalAlign: -3 }} /> Входящие анонимки
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            const link = `https://t.me/${selectedBot.username}?start=anon`;
                            navigator.clipboard?.writeText(link);
                            pushToast(`Ссылка скопирована: ${link}`);
                          }}
                          className="btn-pill btn-soft btn-pill-sm"
                        >
                          <Copy size={13} /> t.me/{selectedBot.username}?start=anon
                        </button>
                      </div>

                      {loadingAnon ? (
                        <div style={{ color: 'var(--ink-muted)' }}>Загрузка...</div>
                      ) : anonMessages.length === 0 ? (
                        <div className="glass-inset" style={{ padding: 22, borderRadius: 16, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                          Пока нет входящих анонимных сообщений.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {anonMessages.map((msg) => (
                            <div
                              key={msg.id}
                              className="glass-inset"
                              style={{
                                padding: 14,
                                borderRadius: 16,
                              }}
                            >
                              <div style={{ fontWeight: 650, fontSize: 14.5, marginBottom: 8 }}>
                                «{msg.text}»
                              </div>
                              {msg.is_revealed ? (
                                <div style={{ fontSize: 12.5, fontWeight: 750, color: '#059669' }}>
                                  {msg.sender_first_name || 'Юзер'}{' '}
                                  {msg.sender_username ? `(@${msg.sender_username})` : ''} · ID {msg.sender_tg_id}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={revealingId === msg.id}
                                  onClick={() => handleRevealSender(msg)}
                                  className="btn-pill btn-crimson btn-pill-sm"
                                >
                                  <Eye size={14} /> Кто отправил? ({msg.reveal_price_stars || 49} Stars)
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Bot Settings Form */}
                    <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <h3 style={{ margin: 0, fontSize: 18, fontWeight: 850, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <span className="apple-icon-squircle" style={{ width: 32, height: 32, borderRadius: 9 }}>
                          <KubaiIcon name="ui-inspector" size={16} />
                        </span>
                        <span>Настройки бота</span>
                      </h3>

                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 750, marginBottom: 4 }}>
                          Цена раскрытия анонимки (Telegram Stars)
                        </label>
                        <input
                          type="number"
                          className="soar-input"
                          value={settingsForm.anon_reveal_price_stars ?? 49}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              anon_reveal_price_stars: Number(e.target.value),
                            })
                          }
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 750, marginBottom: 4 }}>
                          Глобальный обязательный канал (@channel)
                        </label>
                        <input
                          className="soar-input"
                          placeholder="@mychannel"
                          value={settingsForm.mandatory_channel || ''}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, mandatory_channel: e.target.value })
                          }
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 750, marginBottom: 4 }}>
                          Chat ID группы поддержки
                        </label>
                        <input
                          className="soar-input"
                          placeholder="По умолчанию — в ЛС владельца"
                          value={settingsForm.support_chat_id || ''}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, support_chat_id: e.target.value })
                          }
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 750, marginBottom: 4 }}>
                          Системный промпт ИИ по умолчанию
                        </label>
                        <textarea
                          rows={3}
                          className="soar-textarea"
                          value={settingsForm.ai_system_prompt || ''}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, ai_system_prompt: e.target.value })
                          }
                        />
                      </div>

                      {/* Bot Payment Gateways Config (CryptoBot / xRocket / SBP) */}
                      <div
                        className="glass-inset"
                        style={{
                          padding: 14,
                          borderRadius: 16,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                        }}
                      >
                        <div style={{ fontSize: 12.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
                          <KubaiIcon name="mod-payment" size={15} />
                          <span>Платёжные шлюзы бота (CryptoBot / xRocket / СБП)</span>
                        </div>
                        <input
                          type="password"
                          className="soar-input"
                          style={{ background: 'var(--bg-elevated)', padding: '8px 11px', fontSize: 13 }}
                          placeholder="CryptoBot API Token"
                          value={settingsForm.payments?.cryptobot_token || ''}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              payments: {
                                ...settingsForm.payments,
                                cryptobot_token: e.target.value,
                              },
                            })
                          }
                        />
                        <input
                          type="password"
                          className="soar-input"
                          style={{ background: 'var(--bg-elevated)', padding: '8px 11px', fontSize: 13 }}
                          placeholder="xRocket Pay API Key"
                          value={settingsForm.payments?.xrocket_api_key || ''}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              payments: {
                                ...settingsForm.payments,
                                xrocket_api_key: e.target.value,
                              },
                            })
                          }
                        />
                        <input
                          className="soar-input"
                          style={{ background: 'var(--bg-elevated)', padding: '8px 11px', fontSize: 13 }}
                          placeholder="Ссылка СБП / Platega (https://...)"
                          value={settingsForm.payments?.sbp_pay_url || ''}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              payments: {
                                ...settingsForm.payments,
                                sbp_pay_url: e.target.value,
                              },
                            })
                          }
                        />
                      </div>

                      <button type="submit" disabled={savingSettings} className="btn-pill btn-crimson btn-pill-sm">
                        <Sparkles size={14} /> {savingSettings ? 'Сохраняем...' : 'Сохранить настройки'}
                      </button>
                    </form>
                  </div>
                )}
                </div>
              </>
            )}
          </>
        )}
      </main>

      {/* DIRECT MESSAGE TO CRM USER MODAL */}
      {dmTargetUser && (
        <div className="modal-backdrop" onClick={() => setDmTargetUser(null)}>
          <div
            className="soar-card apple-modal-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 460, padding: 26 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 750 }}>
                Личное сообщение · {dmTargetUser.first_name}
              </h3>
              <button
                type="button"
                onClick={() => setDmTargetUser(null)}
                className="apple-icon-btn"
                aria-label="Закрыть"
                style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSendDirectMessage} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <textarea
                rows={4}
                required
                className="soar-textarea"
                placeholder="Напишите сообщение — оно придёт пользователю прямо от имени вашего бота..."
                value={dmText}
                onChange={(e) => setDmText(e.target.value)}
              />
              <button type="submit" disabled={sendingDm} className="btn-pill btn-crimson">
                <Send size={15} /> {sendingDm ? 'Отправляем...' : 'Отправить в Telegram'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CREATE NEW BOT MODAL */}
      {createOpen && (
        <div className="modal-backdrop" onClick={() => setCreateOpen(false)}>
          <div
            className="soar-card apple-modal-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 640, padding: 30, maxHeight: '90vh', overflowY: 'auto' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <div>
                <span className="badge-pill badge-crimson" style={{ marginBottom: 6 }}>
                  Шаг {createStep} из 2 · 7 дней Pro бесплатно
                </span>
                <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Создать нового бота</h2>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="apple-icon-btn"
                aria-label="Закрыть"
                style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateBot}>
              {createStep === 1 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="glass-inset" style={{ padding: 14, borderRadius: 16, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                    1. Открой <strong>@BotFather</strong> в Telegram и отправь <code>/newbot</code>.<br />
                    2. Скопируй токен вида <code>123456789:AAH...</code> и вставь ниже.
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                      Токен бота из @BotFather *
                    </label>
                    <input
                      className="soar-input"
                      required
                      value={newToken}
                      onChange={(e) => setNewToken(e.target.value)}
                      placeholder="123456789:AAH_your_token_from_BotFather"
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                      Название (необязательно)
                    </label>
                    <input
                      className="soar-input"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Определится автоматически"
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                    <button type="button" onClick={() => setCreateOpen(false)} className="btn-pill btn-surface btn-pill-sm">
                      Отмена
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!newToken.trim()) {
                          pushToast('Вставьте токен из @BotFather', 'error');
                          return;
                        }
                        setCreateStep(2);
                      }}
                      className="btn-pill btn-crimson btn-pill-sm"
                    >
                      Далее: выбрать пресет →
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                    {presets.map((pr) => {
                      const active = newPresetId === pr.id;
                      return (
                        <button
                          key={pr.id}
                          type="button"
                          className="glass-node-btn"
                          aria-pressed={active}
                          onClick={() => setNewPresetId(pr.id)}
                          style={{
                            textAlign: 'left',
                            padding: 14,
                            borderRadius: 16,
                          }}
                        >
                          <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>{pr.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{pr.description}</div>
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                    <button type="button" onClick={() => setCreateStep(1)} className="btn-pill btn-surface btn-pill-sm">
                      ← Назад
                    </button>
                    <button type="submit" disabled={creatingBot} className="btn-pill btn-crimson">
                      <Zap size={16} /> {creatingBot ? 'Подключаем...' : 'Запустить бота →'}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* PAID AI BOT ARCHITECT MODAL */}
      <AIGeneratorModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        botId={selectedBot?.id}
        applyDirectlyToBot={Boolean(selectedBot?.id)}
        onGenerated={() => {
          if (selectedBot) {
            navigate(`/studio/${encodeURIComponent(selectedBot.id)}`);
          }
        }}
      />

      <footer className="operate-mini-footer">
        <div className="page-wrap" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <span>Drendor · Панель управления</span>
          <div style={{ display: 'flex', gap: 18 }}>
            <Link to="/plans">Тарифы</Link>
            <Link to="/miniapps">Mini Apps</Link>
            <Link to="/studio/demo">Студия</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
