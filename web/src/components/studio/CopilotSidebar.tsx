import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Plug,
  RotateCcw,
  Send,
  Settings2,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api, ApiHttpError } from '../../api/client';
import {
  AIConfigResponse,
  AIPaymentMethod,
  AIProviderId,
  AITestConnectionResponse,
  AITone,
  CopilotMessageItem,
  FlowGraph,
  KeywordTrigger,
} from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { KubaiIcon } from '../KubaiIcon';
import {
  AI_PROVIDERS,
  AI_TONE_OPTIONS,
  ALL_SUGGESTED_MODELS,
  getProviderSpec,
} from './aiProviders';

const STARTER_IDEAS: Array<{
  icon: 'mod-payment' | 'mod-db_action' | 'mod-channel_post' | 'mod-random';
  title: string;
  subtitle: string;
  prompt: string;
}> = [
  {
    icon: 'mod-payment',
    title: 'VPN-магазин с тестом и оплатой',
    subtitle: 'Подписка на канал · CryptoBot / Stars · автовыдача',
    prompt:
      'Сделай бота продажи VPN: бесплатный тест на 3 дня за подписку на канал, оплата через CryptoBot и Telegram Stars, автовыдача ключа',
  },
  {
    icon: 'mod-db_action',
    title: 'Онлайн-запись и отзывы в канал',
    subtitle: 'Прайс · таблица БД bookings · уведомление админу',
    prompt:
      'Хочу бота для барбершопа с прайсом, онлайн-записью в таблицу БД bookings и отзывами клиентов в @канал',
  },
  {
    icon: 'mod-channel_post',
    title: 'Предложка канала с модерацией',
    subtitle: 'Приём постов · БД заявок · Одобрить / Анонимно',
    prompt:
      'Нужен бот предложки для Telegram-канала с сохранением заявок в БД и модерацией Одобрить / Анонимно / Отклонить',
  },
  {
    icon: 'mod-random',
    title: 'Воронка курса + рулетка скидок',
    subtitle: 'Бесплатный урок · колесо 30% · оплата и ИИ',
    prompt:
      'Собери воронку онлайн-школы: бесплатный урок, рулетка скидок 30%, оплата курса и ИИ-куратор',
  },
];

const BUILD_WAIT_STAGES = [
  'Проектируем ветки и переходы…',
  'Пишем живые тексты и кнопки…',
  'Настраиваем модули и связи…',
];

function parsePlanStep(raw: string): { title: string; detail: string } {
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

function isRedundantBuildChip(text: string): boolean {
  return /собери\s+бота|собрать\s+бота|построй\s+бота/i.test(text);
}

interface CopilotSidebarProps {
  botId: string;
  currentFlow: FlowGraph;
  isBuildingOnCanvas: boolean;
  onStartLiveCanvasBuild: (payload: {
    flow: FlowGraph;
    triggers: KeywordTrigger[];
    buildLog: string[];
    reply: string;
    modelUsed?: string;
  }) => void;
  onOpenSimulatorTab: () => void;
}

export const CopilotSidebar: React.FC<CopilotSidebarProps> = ({
  botId,
  currentFlow,
  isBuildingOnCanvas,
  onStartLiveCanvasBuild,
  onOpenSimulatorTab,
}) => {
  const { user, setUserDirect, refreshUser } = useAuth();
  const { pushToast } = useToast();
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const isAdmin = Boolean(user?.is_admin || user?.tg_id === 6252527489);

  // Saved BYOK AI Config
  const [aiConfig, setAiConfig] = useState<AIConfigResponse>({
    provider: 'platform',
    api_url: '',
    has_api_key: false,
    model: '',
    active_engine_label: 'Drendor Architect',
    is_real_llm: false,
    admin_free: isAdmin,
  });

  // Inline API Settings Drawer
  const [apiDrawerOpen, setApiDrawerOpen] = useState<boolean>(false);
  const [cfgProvider, setCfgProvider] = useState<AIProviderId>('platform');
  const [cfgUrl, setCfgUrl] = useState<string>('');
  const [cfgKey, setCfgKey] = useState<string>('');
  const [cfgModel, setCfgModel] = useState<string>('gpt-4o-mini');
  const [showKey, setShowKey] = useState<boolean>(false);
  const [savingCfg, setSavingCfg] = useState<boolean>(false);
  const [testingCfg, setTestingCfg] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<AITestConnectionResponse | null>(null);

  // Chat state
  const [tone, setTone] = useState<AITone>('friendly');
  const [premiumEmojis, setPremiumEmojis] = useState<boolean>(true);
  const [payMethod, setPayMethod] = useState<'balance_stars' | 'balance_rub'>('balance_stars');
  const [messages, setMessages] = useState<CopilotMessageItem[]>([]);
  const [draft, setDraft] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [building, setBuilding] = useState<boolean>(false);
  const [buildStageIdx, setBuildStageIdx] = useState<number>(0);
  const [priceStars, setPriceStars] = useState<number>(99);
  const [priceRub, setPriceRub] = useState<number>(199);

  useEffect(() => {
    api
      .getAIConfig()
      .then((cfg) => {
        setAiConfig(cfg);
        setCfgProvider(cfg.provider || 'platform');
        setCfgUrl(cfg.api_url || getProviderSpec(cfg.provider).defaultUrl);
        setCfgModel(cfg.model || getProviderSpec(cfg.provider).defaultModel);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending, building]);

  useEffect(() => {
    if (!building) {
      setBuildStageIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setBuildStageIdx((prev) => (prev + 1) % BUILD_WAIT_STAGES.length);
    }, 2400);
    return () => window.clearInterval(timer);
  }, [building]);

  const effectiveAdminFree = Boolean(isAdmin || aiConfig.admin_free);
  const activeProviderSpec = getProviderSpec(cfgProvider);

  const handleSaveApiConfig = async (clearKey = false) => {
    setSavingCfg(true);
    try {
      const saved = await api.saveAIConfig({
        provider: cfgProvider,
        api_url: cfgUrl.trim(),
        api_key: !clearKey && cfgKey.trim() ? cfgKey.trim() : undefined,
        model: cfgModel.trim(),
        clear_key: clearKey,
      });
      setAiConfig(saved);
      if (clearKey) setCfgKey('');
      pushToast(`Модель сохранена: ${saved.active_engine_label}`);
      setApiDrawerOpen(false);
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка сохранения настроек API', 'error');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleTestApiConnection = async () => {
    setTestingCfg(true);
    setTestResult(null);
    try {
      const res = await api.testAIConnection({
        provider: cfgProvider,
        api_url: cfgUrl.trim() || activeProviderSpec.defaultUrl,
        api_key: cfgKey.trim() || undefined,
        model: cfgModel.trim() || activeProviderSpec.defaultModel,
      });
      setTestResult(res);
    } catch (err: any) {
      setTestResult({
        ok: false,
        error: err?.message || 'Ошибка соединения с API',
      });
    } finally {
      setTestingCfg(false);
    }
  };

  const buildAiOverride = () => {
    if (cfgProvider === 'platform' && !cfgKey.trim() && !cfgUrl.trim()) return undefined;
    return {
      provider: cfgProvider,
      api_url: cfgUrl.trim() || undefined,
      api_key: cfgKey.trim() || undefined,
      model: cfgModel.trim() || undefined,
    };
  };

  const handleSendChat = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || sending || building) return;

    if (overrideText && isRedundantBuildChip(overrideText) && messages.length > 0) {
      handleBuildOnCanvas();
      return;
    }

    const userTurn: CopilotMessageItem = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
    };
    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    if (!overrideText) setDraft('');
    setSending(true);

    try {
      // Mirror explicit quick-reply choice on the local toggle too
      if (/без\s+прем|без\s+эмодзи/i.test(text)) {
        setPremiumEmojis(false);
      } else if (/с\s+прем|прем-эмодзи|премиум-эмодзи/i.test(text)) {
        setPremiumEmojis(true);
      }

      const res = await api.copilotChat({
        bot_id: botId !== 'demo' ? botId : undefined,
        messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        current_flow: currentFlow,
        action: 'chat',
        tone,
        premium_emojis: premiumEmojis,
        ai_override: buildAiOverride(),
      });

      if (res.price_stars) setPriceStars(res.price_stars);
      if (res.price_rub) setPriceRub(res.price_rub);

      const cleanQuickReplies = (res.quick_replies || []).filter(
        (q) => q.trim() && !isRedundantBuildChip(q)
      );

      const assistantTurn: CopilotMessageItem = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: res.reply || 'План готов. Уточните детали или нажмите «Собрать бота по плану».',
        plan_steps: res.plan_steps,
        quick_replies: cleanQuickReplies,
        ready_to_build: res.ready_to_build ?? true,
        model_used: res.model_used,
        is_real_llm: res.is_real_llm,
      };
      setMessages((prev) => [...prev, assistantTurn]);
    } catch (err: any) {
      const errMsg = err?.message || 'Ошибка ответа ИИ-ассистента';
      pushToast(errMsg, 'error');
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          content: `Не удалось получить ответ (${errMsg}). Попробуйте ещё раз или проверьте API.`,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleBuildOnCanvas = async (extraInstruction?: string) => {
    if (building || isBuildingOnCanvas) return;

    let historyForBuild = [...messages];
    const pendingText = (extraInstruction ?? draft).trim();
    if (pendingText) {
      const uMsg: CopilotMessageItem = {
        id: `u_build_${Date.now()}`,
        role: 'user',
        content: pendingText,
      };
      historyForBuild = [...historyForBuild, uMsg];
      setMessages(historyForBuild);
      if (!extraInstruction) setDraft('');
    }

    if (historyForBuild.length === 0) {
      pushToast('Сначала опишите задачу или выберите пример', 'info');
      return;
    }

    setBuilding(true);
    try {
      const method: AIPaymentMethod = effectiveAdminFree ? 'admin_free' : payMethod;
      const res = await api.copilotChat({
        bot_id: botId !== 'demo' ? botId : undefined,
        messages: historyForBuild.map((m) => ({ role: m.role, content: m.content })),
        current_flow: currentFlow,
        action: 'build',
        tone,
        premium_emojis: premiumEmojis,
        payment_method: method,
        ai_override: buildAiOverride(),
      });

      if (res.requires_payment && res.invoice_url) {
        window.open(res.invoice_url, '_blank');
        pushToast(`Открыт счёт Telegram Stars на ${priceStars} Stars`);
        return;
      }

      if (res.user) {
        setUserDirect(res.user);
      } else {
        refreshUser().catch(() => {});
      }

      if (res.flow && Array.isArray(res.flow.nodes) && res.flow.nodes.length > 0) {
        const buildLog =
          res.build_log && res.build_log.length > 0
            ? res.build_log
            : res.flow.nodes.map((n) => `Добавляем «${n.data.label || n.type}»`);

        const doneMsg: CopilotMessageItem = {
          id: `b_${Date.now()}`,
          role: 'assistant',
          content:
            res.reply ||
            `Бот собран: ${res.flow.nodes.length} модулей и ${res.flow.edges.length} связей.`,
          build_log: buildLog,
          model_used: res.model_used,
          is_real_llm: res.is_real_llm,
          is_build_result: true,
        };
        setMessages((prev) => [...prev, doneMsg]);

        onStartLiveCanvasBuild({
          flow: res.flow,
          triggers: res.triggers || [],
          buildLog,
          reply: doneMsg.content,
          modelUsed: res.model_used,
        });
      } else {
        pushToast(res.reply || 'ИИ не вернул граф — попробуйте уточнить запрос', 'info');
      }
    } catch (err: any) {
      if (err instanceof ApiHttpError && err.status === 402) {
        const inv = err.payload?.invoice_url;
        if (inv) {
          window.open(inv, '_blank');
          pushToast('Недостаточно баланса — открыт счёт в Telegram Stars', 'info');
        } else {
          pushToast(`Недостаточно средств (${priceStars} Stars или ${priceRub} ₽)`, 'error');
        }
      } else {
        const msg = err?.message || 'Ошибка сборки бота';
        pushToast(msg, 'error');
        setMessages((prev) => [
          ...prev,
          {
            id: `eb_${Date.now()}`,
            role: 'assistant',
            content: `Сборка не завершилась: ${msg}. Нажмите «Собрать бота по плану» ещё раз.`,
          },
        ]);
      }
    } finally {
      setBuilding(false);
    }
  };

  // Find last assistant message index with a plan so only the latest plan shows the primary CTA
  const lastPlanMsgId = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant' && messages[i].plan_steps?.length) {
        return messages[i].id;
      }
    }
    return null;
  })();

  const compactModelName = (aiConfig.model || aiConfig.active_engine_label || 'Drendor AI')
    .replace(/^openai\//i, '')
    .replace(/\s*\(Live API\)/i, '');

  const buildPriceBadge = effectiveAdminFree
    ? 'Бесплатно'
    : payMethod === 'balance_rub'
    ? `${priceRub} ₽`
    : `${priceStars} Stars`;

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* Single-Row Compact Header: Model + Tone + API + Reset */}
      <div
        style={{
          padding: '9px 12px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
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
            overflow: 'hidden',
          }}
          title={aiConfig.active_engine_label}
        >
          <span
            className="ai-live-dot"
            style={{ background: aiConfig.is_real_llm ? '#10b981' : '#e11d48' }}
          />
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {compactModelName}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          <select
            aria-label="Стиль текстов"
            value={tone}
            onChange={(e) => setTone(e.target.value as AITone)}
            style={{
              height: 28,
              padding: '0 8px',
              borderRadius: 999,
              border: '1px solid var(--border)',
              background: 'var(--bg-muted)',
              color: 'var(--ink-secondary)',
              fontSize: 11.5,
              fontWeight: 600,
              cursor: 'pointer',
              outline: 'none',
            }}
          >
            {AI_TONE_OPTIONS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setApiDrawerOpen((v) => !v)}
            style={{
              height: 28,
              padding: '0 9px',
              borderRadius: 999,
              border: apiDrawerOpen
                ? '1px solid var(--crimson-500)'
                : '1px solid var(--border)',
              background: apiDrawerOpen ? 'var(--crimson-soft)' : 'var(--bg-muted)',
              color: apiDrawerOpen ? 'var(--crimson-600)' : 'var(--ink-secondary)',
              fontSize: 11.5,
              fontWeight: 650,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Settings2 size={12} />
            <span>API</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              title="Новый диалог"
              style={{
                width: 28,
                height: 28,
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

      {/* Collapsible Inline BYOK API Drawer */}
      {apiDrawerOpen && (
        <div
          style={{
            padding: '12px 14px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-muted)',
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 750 }}>Свой API / Модель</span>
            {aiConfig.has_api_key && (
              <span className="badge-pill badge-green" style={{ padding: '2px 8px', fontSize: 10.5 }}>
                {aiConfig.api_key_masked || 'Ключ сохранён'}
              </span>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <select
              className="soar-select"
              style={{ padding: '7px 9px', fontSize: 12 }}
              value={cfgProvider}
              onChange={(e) => {
                const nextP = e.target.value as AIProviderId;
                const spec = getProviderSpec(nextP);
                setCfgProvider(nextP);
                setCfgUrl(spec.defaultUrl);
                setCfgModel(spec.defaultModel);
                setTestResult(null);
              }}
            >
              {AI_PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.shortLabel}
                </option>
              ))}
            </select>

            <input
              className="soar-input"
              list="drendor-copilot-models"
              style={{ padding: '7px 9px', fontSize: 12 }}
              placeholder="gpt-4o-mini"
              value={cfgModel}
              onChange={(e) => setCfgModel(e.target.value)}
            />
            <datalist id="drendor-copilot-models">
              {Array.from(
                new Set([...activeProviderSpec.models, ...ALL_SUGGESTED_MODELS])
              ).map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          {cfgProvider !== 'platform' && (
            <>
              <input
                className="soar-input"
                style={{ padding: '7px 10px', fontSize: 12 }}
                placeholder={activeProviderSpec.defaultUrl}
                value={cfgUrl}
                onChange={(e) => setCfgUrl(e.target.value)}
              />

              <div style={{ position: 'relative' }}>
                <input
                  type={showKey ? 'text' : 'password'}
                  className="soar-input"
                  style={{ padding: '7px 34px 7px 10px', fontSize: 12 }}
                  placeholder={
                    aiConfig.has_api_key
                      ? 'Оставьте пустым для сохранённого ключа'
                      : activeProviderSpec.keyPlaceholder
                  }
                  value={cfgKey}
                  onChange={(e) => setCfgKey(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  style={{
                    position: 'absolute',
                    right: 6,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--ink-muted)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                  }}
                >
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </>
          )}

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              disabled={testingCfg}
              onClick={handleTestApiConnection}
              className="btn-pill btn-surface btn-pill-sm"
              style={{ flex: 1, height: 32, padding: '0 10px', fontSize: 12 }}
            >
              {testingCfg ? <Loader2 size={13} className="animate-spin" /> : <Plug size={13} />}
              <span>Проверить</span>
            </button>

            <button
              type="button"
              disabled={savingCfg}
              onClick={() => handleSaveApiConfig(false)}
              className="btn-pill btn-crimson btn-pill-sm"
              style={{ flex: 1, height: 32, padding: '0 10px', fontSize: 12 }}
            >
              <span>{savingCfg ? '...' : 'Сохранить'}</span>
            </button>

            {aiConfig.has_api_key && (
              <button
                type="button"
                disabled={savingCfg}
                onClick={() => handleSaveApiConfig(true)}
                title="Удалить ключ"
                className="btn-pill btn-surface btn-pill-sm"
                style={{ width: 32, height: 32, padding: 0, color: '#e11d48' }}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>

          {testResult && (
            <div
              style={{
                padding: '7px 10px',
                borderRadius: 10,
                background: testResult.ok ? 'rgba(16,185,129,0.12)' : 'rgba(225,29,72,0.1)',
                fontSize: 11.5,
                fontWeight: 650,
                color: testResult.ok ? '#059669' : '#e11d48',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {testResult.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {testResult.ok
                  ? `${testResult.latency_ms ?? 0} ms · ${testResult.model || cfgModel}`
                  : testResult.error || 'Ошибка подключения'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Chat Conversation Feed */}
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 4 }}>
            <div style={{ padding: '4px 4px 0' }}>
              <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.02em', marginBottom: 4 }}>
                Опишите бота — покажу план и соберу
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', lineHeight: 1.45 }}>
                Сначала согласуем понятную схему по шагам (бесплатно), затем одним кликом перенесём на холст.
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {STARTER_IDEAS.map((idea) => (
                <button
                  key={idea.title}
                  type="button"
                  onClick={() => handleSendChat(idea.prompt)}
                  className="module-drag-card"
                  style={{ cursor: 'pointer', padding: '10px 11px' }}
                >
                  <span className="apple-icon-squircle" style={{ width: 32, height: 32, borderRadius: 9 }}>
                    <KubaiIcon name={idea.icon} size={16} />
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 650, color: 'var(--ink)' }}>
                      {idea.title}
                    </div>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: 'var(--ink-muted)',
                        marginTop: 2,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {idea.subtitle}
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
                {/* Concise Assistant Reply */}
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

                {/* Visual Numbered Timeline Plan Card */}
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
                      gap: 12,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 750,
                          color: 'var(--ink)',
                          letterSpacing: '-0.01em',
                        }}
                      >
                        Как будет работать бот
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--ink-muted)', fontWeight: 600 }}>
                        {msg.plan_steps.length} шагов
                      </span>
                    </div>

                    {/* Connected Vertical Stepper */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                      {msg.plan_steps.map((rawStep, idx) => {
                        const parsed = parsePlanStep(rawStep);
                        const isLast = idx === msg.plan_steps!.length - 1;
                        return (
                          <div
                            key={idx}
                            style={{
                              display: 'flex',
                              alignItems: 'stretch',
                              gap: 10,
                            }}
                          >
                            {/* Number + Connector Line */}
                            <div
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                width: 20,
                                flexShrink: 0,
                              }}
                            >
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
                                  flexShrink: 0,
                                }}
                              >
                                {idx + 1}
                              </span>
                              {!isLast && (
                                <span
                                  style={{
                                    width: 1.5,
                                    flex: 1,
                                    minHeight: 12,
                                    background: 'var(--border-strong)',
                                    margin: '3px 0',
                                  }}
                                />
                              )}
                            </div>

                            {/* Step Content */}
                            <div style={{ paddingBottom: isLast ? 0 : 10, minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  fontSize: 13,
                                  fontWeight: 650,
                                  color: 'var(--ink)',
                                  lineHeight: 1.32,
                                }}
                              >
                                {parsed.title}
                              </div>
                              {parsed.detail && (
                                <div
                                  style={{
                                    fontSize: 12,
                                    color: 'var(--ink-secondary)',
                                    lineHeight: 1.4,
                                    marginTop: 2,
                                  }}
                                >
                                  {parsed.detail}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Direct Build CTA right inside the active Plan Card */}
                    {msg.id === lastPlanMsgId && (
                      <div
                        style={{
                          paddingTop: 10,
                          borderTop: '1px solid var(--border)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        {!effectiveAdminFree && (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              fontSize: 11.5,
                              color: 'var(--ink-muted)',
                            }}
                          >
                            <span>Оплата сборки</span>
                            <div style={{ display: 'inline-flex', gap: 4 }}>
                              {(
                                [
                                  { id: 'balance_stars' as const, label: `${priceStars} Stars` },
                                  { id: 'balance_rub' as const, label: `${priceRub} ₽` },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setPayMethod(opt.id)}
                                  style={{
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    border:
                                      payMethod === opt.id
                                        ? '1px solid var(--crimson-500)'
                                        : '1px solid var(--border)',
                                    background:
                                      payMethod === opt.id ? 'var(--crimson-soft)' : 'transparent',
                                    color: 'var(--ink)',
                                    fontSize: 11,
                                    fontWeight: 650,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Premium Emojis & Colored Buttons Toggle right before Build */}
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            fontSize: 11.5,
                            color: 'var(--ink-secondary)',
                          }}
                        >
                          <span>Прем-эмодзи и цвета кнопок</span>
                          <div style={{ display: 'inline-flex', gap: 4 }}>
                            {[
                              { val: true, label: 'С эмодзи' },
                              { val: false, label: 'Без' },
                            ].map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() => setPremiumEmojis(opt.val)}
                                style={{
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                  border:
                                    premiumEmojis === opt.val
                                      ? '1px solid var(--crimson-500)'
                                      : '1px solid var(--border)',
                                  background:
                                    premiumEmojis === opt.val ? 'var(--crimson-soft)' : 'transparent',
                                  color: 'var(--ink)',
                                  fontSize: 11,
                                  fontWeight: 650,
                                  cursor: 'pointer',
                                }}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={building || isBuildingOnCanvas || sending}
                          onClick={() => handleBuildOnCanvas()}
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
                            {building || isBuildingOnCanvas ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <KubaiIcon name="ui-copilot" size={15} />
                            )}
                            <span>
                              {isBuildingOnCanvas
                                ? 'Собираем на холсте…'
                                : building
                                ? 'Генерируем схему…'
                                : 'Собрать бота по плану'}
                            </span>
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
                            {buildPriceBadge}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Completed Build Result Card */}
                {msg.is_build_result && (
                  <div
                    style={{
                      padding: '11px 13px',
                      borderRadius: 14,
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-strong)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 9,
                    }}
                  >
                    {msg.build_log && msg.build_log.length > 0 && (
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--ink-secondary)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        {msg.build_log.slice(0, 6).map((line, i) => (
                          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <CheckCircle2 size={13} color="#10b981" style={{ flexShrink: 0 }} />
                            <span>{line}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={onOpenSimulatorTab}
                      className="btn-pill btn-crimson btn-pill-sm"
                      style={{ height: 34, fontSize: 12.5, width: '100%' }}
                    >
                      <KubaiIcon name="ui-test" size={15} />
                      <span>Протестировать бота</span>
                    </button>
                  </div>
                )}

                {/* Clickable Refinement Chips */}
                {msg.quick_replies && msg.quick_replies.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {msg.quick_replies.slice(0, 3).map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={sending || building}
                        onClick={() => handleSendChat(chip)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: 999,
                          border: '1px solid var(--border-strong)',
                          background: 'var(--bg-elevated)',
                          color: 'var(--ink-secondary)',
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          )
        )}

        {(sending || building) && (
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
            <span>
              {building ? BUILD_WAIT_STAGES[buildStageIdx] : 'Составляем понятный план…'}
            </span>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Clean Compact Composer Footer */}
      <div
        style={{
          padding: '10px 12px 12px',
          borderTop: '1px solid var(--border)',
          background: 'var(--bg-elevated)',
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
          flexShrink: 0,
        }}
      >
        {!lastPlanMsgId && draft.trim().length > 8 && (
          <button
            type="button"
            disabled={building || isBuildingOnCanvas || sending}
            onClick={() => handleBuildOnCanvas()}
            className="btn-pill btn-soft btn-pill-sm"
            style={{ width: '100%', height: 34, fontSize: 12.5 }}
          >
            <KubaiIcon name="ui-copilot" size={14} />
            <span>Собрать сразу ({buildPriceBadge})</span>
          </button>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendChat();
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
              maxHeight: 104,
              borderRadius: 13,
            }}
            placeholder={
              messages.length > 0
                ? 'Уточнить план (цена, @канал, убрать шаг)...'
                : 'Опишите, какой бот вам нужен...'
            }
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendChat();
              }
            }}
          />
          <button
            type="submit"
            disabled={sending || building || !draft.trim()}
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
