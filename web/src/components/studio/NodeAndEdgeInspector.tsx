import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bold,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Loader2,
  Lock,
  Maximize2,
  Phone,
  Plug,
  Quote,
  SmilePlus,
  Sparkles,
  Trash2,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  AIProviderId,
  AITestConnectionResponse,
  AITone,
  CryptoAsset,
  CustomEmojiItem,
  EdgePathStyle,
  EmojiPack,
  FlowButton,
  FlowEdge,
  FlowNode,
  PaymentProviderId,
  PaymentTestProviderResponse,
} from '../../api/types';
import { useToast } from '../../context/ToastContext';
import { getModuleIconName, getPaymentIconName, KubaiIcon } from '../KubaiIcon';
import { RichTelegramText, TG_EFFECTS } from '../RichTelegramText';
import {
  AI_PROVIDERS,
  AI_TONE_OPTIONS,
  ALL_SUGGESTED_MODELS,
  getProviderSpec,
} from './aiProviders';
import { EmojiThumb } from './EmojiThumb';
import { ARROW_COLOR_PRESETS, NODE_META } from './flowMeta';

const STANDARD_BUTTON_EMOJIS = [
  '🔥', '⭐', '💎', '🚀', '⚡', '👑', '🎁', '✅',
  '❤️', '💬', '🛒', '💳', '🛡️', '🔒', '📱', '🌐',
  '📩', '🔔', '🎯', '🏆', '🎉', '💡', '⚙️', '📊',
  '🤖', '🧠', '✨', '📌', '📂', '👤', '💸', '🔑',
  '🆘', '❓', '➡️', '⬅️', '🔄', '❌', '✔️', '🌟',
];

type NodeSubTab = 'text' | 'settings' | 'emoji';

interface NodeAndEdgeInspectorProps {
  botName?: string;
  selectedNode: FlowNode | null;
  selectedEdge: FlowEdge | null;
  onClearSelectedEdge: () => void;
  onUpdateNodeData: (patch: Partial<FlowNode['data']>) => void;
  onDuplicateNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onUpdateEdge: (edgeId: string, patch: Partial<FlowEdge>) => void;
  onApplyStyleToAllEdges: (pathStyle: EdgePathStyle, color?: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  emojiPacks: EmojiPack[];
  emojiLookup: Record<string, CustomEmojiItem>;
  emojiLink: string;
  setEmojiLink: (v: string) => void;
  loadingPack: boolean;
  onLoadEmojiPack: (e: React.FormEvent) => void;
}

const TEXT_FIRST_TYPES = new Set([
  'message',
  'input',
  'delivery',
  'anon_hub',
  'ai',
  'channel_post',
  'webhook',
]);

function getPrimaryTextMeta(node: FlowNode): {
  field: keyof FlowNode['data'] | null;
  label: string;
  placeholder: string;
  showTelegramPreview: boolean;
  varChip: { snippet: string; label: string };
} {
  switch (node.type) {
    case 'message':
      return {
        field: 'text',
        label: 'Текст сообщения',
        placeholder: 'Напишите текст сообщения в Telegram (поддерживается HTML и <tg-emoji>)...',
        showTelegramPreview: true,
        varChip: { snippet: '{first_name}', label: '{Имя}' },
      };
    case 'input':
      return {
        field: 'prompt_text',
        label: 'Текст вопроса пользователю',
        placeholder: 'Например: Напишите ваш телефон или удобное время записи...',
        showTelegramPreview: true,
        varChip: { snippet: '{first_name}', label: '{Имя}' },
      };
    case 'delivery':
      return {
        field: 'delivery_text',
        label: 'Шаблон автовыдачи ({item} = выданный ключ)',
        placeholder: 'Ваш ключ доступа: <code>{item}</code>',
        showTelegramPreview: true,
        varChip: { snippet: '{item}', label: '{item}' },
      };
    case 'anon_hub':
      return {
        field: 'intro_text',
        label: 'Приветствие анонимного блока',
        placeholder: 'Отправьте анонимный вопрос — автор скрыт...',
        showTelegramPreview: true,
        varChip: { snippet: '{first_name}', label: '{Имя}' },
      };
    case 'ai':
      return {
        field: 'system_prompt',
        label: 'Системная роль ИИ-агента',
        placeholder: 'Ты вежливый консультант компании. Отвечай кратко и помогай клиенту оформить заказ...',
        showTelegramPreview: false,
        varChip: { snippet: '{first_name}', label: '{Имя}' },
      };
    case 'channel_post':
      return {
        field: 'post_template',
        label: 'Шаблон публикации в канал',
        placeholder: '📢 Новая запись от {first_name}:\n\n{user_answer}',
        showTelegramPreview: true,
        varChip: { snippet: '{user_answer}', label: '{ответ}' },
      };
    case 'webhook':
      return {
        field: 'note_template',
        label: 'Шаблон уведомления администратору',
        placeholder: 'Новая заявка от {first_name}: {client_contact}',
        showTelegramPreview: true,
        varChip: { snippet: '{first_name}', label: '{Имя}' },
      };
    case 'payment':
      return {
        field: 'product_desc',
        label: 'Описание товара в счёте Telegram',
        placeholder: 'Мгновенная выдача доступа сразу после оплаты...',
        showTelegramPreview: false,
        varChip: { snippet: '{first_name}', label: '{Имя}' },
      };
    default:
      return {
        field: null,
        label: '',
        placeholder: '',
        showTelegramPreview: false,
        varChip: { snippet: '{first_name}', label: '{Имя}' },
      };
  }
}

export const NodeAndEdgeInspector: React.FC<NodeAndEdgeInspectorProps> = ({
  botName,
  selectedNode,
  selectedEdge,
  onClearSelectedEdge,
  onUpdateNodeData,
  onDuplicateNode,
  onDeleteNode,
  onUpdateEdge,
  onApplyStyleToAllEdges,
  onDeleteEdge,
  emojiPacks,
  emojiLookup,
  emojiLink,
  setEmojiLink,
  loadingPack,
  onLoadEmojiPack,
}) => {
  const { pushToast } = useToast();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const modalTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [subTab, setSubTab] = useState<NodeSubTab>('text');
  const [copyTone, setCopyTone] = useState<AITone>('friendly');
  const [copywriting, setCopywriting] = useState<boolean>(false);
  const [fullscreenOpen, setFullscreenOpen] = useState<boolean>(false);
  const [btnEmojiPickerId, setBtnEmojiPickerId] = useState<string | null>(null);
  const [btnEmojiPackTab, setBtnEmojiPackTab] = useState<string>('first');

  // BYOK AI Node testing state
  const [showAiKey, setShowAiKey] = useState<boolean>(false);
  const [testingAi, setTestingAi] = useState<boolean>(false);
  const [aiTestResult, setAiTestResult] = useState<AITestConnectionResponse | null>(null);

  // Payment Gateway Keys & Testing state
  const [payKeysOpen, setPayKeysOpen] = useState<boolean>(false);
  const [showCbToken, setShowCbToken] = useState<boolean>(false);
  const [showXrKey, setShowXrKey] = useState<boolean>(false);
  const [testingProvider, setTestingProvider] = useState<'cryptobot' | 'xrocket' | null>(null);
  const [cbTestResult, setCbTestResult] = useState<PaymentTestProviderResponse | null>(null);
  const [xrTestResult, setXrTestResult] = useState<PaymentTestProviderResponse | null>(null);

  // Smart default sub-tab when switching nodes
  useEffect(() => {
    setAiTestResult(null);
    setShowAiKey(false);
    setCbTestResult(null);
    setXrTestResult(null);
    setShowCbToken(false);
    setShowXrKey(false);
    if (!selectedNode) return;
    if (TEXT_FIRST_TYPES.has(selectedNode.type)) {
      setSubTab((prev) => (prev === 'emoji' ? 'emoji' : 'text'));
    } else {
      setSubTab('settings');
    }
  }, [selectedNode?.id, selectedNode?.type]);

  // Close fullscreen editor on Escape
  useEffect(() => {
    if (!fullscreenOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setFullscreenOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreenOpen]);

  const primaryMeta = selectedNode ? getPrimaryTextMeta(selectedNode) : null;
  const primaryValue =
    selectedNode && primaryMeta?.field
      ? String((selectedNode.data as Record<string, unknown>)[primaryMeta.field] || '')
      : '';

  const insertAtCursor = (
    snippet: string,
    wrapPair?: [string, string],
    useModalRef = false
  ) => {
    if (!selectedNode || !primaryMeta?.field) {
      pushToast('Выберите блок с текстом (Сообщение, Вопрос, Автовыдача, Пост)', 'info');
      return;
    }
    const field = primaryMeta.field;
    const currentVal = String((selectedNode.data as Record<string, unknown>)[field] || '');
    const el = useModalRef ? modalTextareaRef.current : textareaRef.current;

    if (!el) {
      onUpdateNodeData({
        [field]: wrapPair
          ? `${currentVal}${wrapPair[0]}текст${wrapPair[1]}`
          : `${currentVal}${snippet}`,
      });
      return;
    }

    const start = el.selectionStart ?? currentVal.length;
    const end = el.selectionEnd ?? currentVal.length;
    const selectedText = currentVal.slice(start, end);
    const replacement = wrapPair
      ? `${wrapPair[0]}${selectedText || 'текст'}${wrapPair[1]}`
      : snippet;

    const nextVal = currentVal.slice(0, start) + replacement + currentVal.slice(end);
    onUpdateNodeData({ [field]: nextVal });

    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + replacement.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleCopywriteAI = async () => {
    if (!selectedNode || !primaryMeta?.field) return;
    setCopywriting(true);
    try {
      const res = await api.copywriteText({
        node_type: selectedNode.type,
        label: selectedNode.data.label || NODE_META[selectedNode.type].title,
        bot_name: botName,
        tone: copyTone,
        current_text: primaryValue,
      });
      if (res.text) {
        onUpdateNodeData({ [primaryMeta.field]: res.text });
        pushToast(
          res.model_used ? `Текст сгенерирован (${res.model_used})` : 'Тест-текст обновлён!'
        );
      }
    } catch (err: any) {
      pushToast(err?.message || 'Не удалось сгенерировать текст', 'error');
    } finally {
      setCopywriting(false);
    }
  };

  const handleTestNodeAI = async () => {
    if (!selectedNode) return;
    setTestingAi(true);
    setAiTestResult(null);
    const provider: AIProviderId = selectedNode.data.ai_provider || 'platform';
    try {
      const res = await api.testAIConnection({
        provider,
        api_url: selectedNode.data.ai_api_url || getProviderSpec(provider).defaultUrl,
        api_key: selectedNode.data.ai_api_key || '',
        model:
          selectedNode.data.ai_model ||
          selectedNode.data.model_hint ||
          getProviderSpec(provider).defaultModel,
      });
      setAiTestResult(res);
    } catch (err: any) {
      setAiTestResult({
        ok: false,
        error: err?.message || 'Ошибка соединения с API',
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleTestPaymentGateway = async (provider: 'cryptobot' | 'xrocket') => {
    if (!selectedNode) return;
    const token =
      provider === 'cryptobot'
        ? (selectedNode.data.cryptobot_token || '').trim()
        : (selectedNode.data.xrocket_api_key || '').trim();
    if (!token) {
      pushToast(
        provider === 'cryptobot'
          ? 'Введите CryptoBot API Token для проверки'
          : 'Введите xRocket Pay API Key для проверки',
        'info'
      );
      return;
    }
    setTestingProvider(provider);
    if (provider === 'cryptobot') setCbTestResult(null);
    else setXrTestResult(null);
    try {
      const res = await api.testPaymentProvider({
        provider,
        token,
        testnet: provider === 'cryptobot' ? Boolean(selectedNode.data.cryptobot_testnet) : undefined,
      });
      if (provider === 'cryptobot') setCbTestResult(res);
      else setXrTestResult(res);
    } catch (err: any) {
      const fail: PaymentTestProviderResponse = {
        ok: false,
        provider,
        error: err?.message || 'Ошибка соединения с платёжным API',
      };
      if (provider === 'cryptobot') setCbTestResult(fail);
      else setXrTestResult(fail);
    } finally {
      setTestingProvider(null);
    }
  };

  // =========================================================================
  // DEDICATED CLEAN EDGE INSPECTOR (no cluttered stacking with node fields!)
  // =========================================================================
  if (selectedEdge) {
    return (
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '18px 20px 28px',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <button
            type="button"
            onClick={onClearSelectedEdge}
            className="studio-dock-btn"
            style={{
              height: 30,
              padding: '0 10px',
              background: 'var(--bg-muted)',
              border: '1px solid var(--border)',
              color: 'var(--ink)',
            }}
          >
            <ArrowLeft size={13} /> К кубику
          </button>

          <button
            type="button"
            onClick={() => onDeleteEdge(selectedEdge.id)}
            className="studio-dock-btn"
            style={{
              height: 30,
              padding: '0 11px',
              background: 'var(--crimson-soft)',
              color: 'var(--crimson-600)',
            }}
          >
            <Trash2 size={13} /> Удалить
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="apple-icon-squircle" style={{ width: 36, height: 36 }}>
            <KubaiIcon name="ui-inspector" size={18} />
          </span>
          <div>
            <h3 style={{ margin: '0 0 2px', fontSize: 16, fontWeight: 800 }}>Настройка стрелки</h3>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-muted)' }}>
              Цвет, форма и подпись связи между кубиками.
            </p>
          </div>
        </div>

        {/* Color Swatches */}
        <div>
          <label style={labelStyle}>Цвет линии</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {ARROW_COLOR_PRESETS.map((sw) => {
              const active =
                (selectedEdge.color || '#E11D48').toLowerCase() === sw.hex.toLowerCase();
              return (
                <button
                  key={sw.hex}
                  type="button"
                  title={sw.name}
                  onClick={() => onUpdateEdge(selectedEdge.id, { color: sw.hex })}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: sw.hex,
                    border: active ? '3px solid var(--ink)' : '2px solid #ffffff',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.16)',
                    cursor: 'pointer',
                  }}
                />
              );
            })}
            <label
              title="Свой HEX цвет"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 999,
                background: 'var(--bg-muted)',
                border: '1px solid var(--border-strong)',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <input
                type="color"
                value={selectedEdge.color || '#E11D48'}
                onChange={(e) => onUpdateEdge(selectedEdge.id, { color: e.target.value })}
                style={{
                  width: 18,
                  height: 18,
                  border: 'none',
                  background: 'none',
                  padding: 0,
                  cursor: 'pointer',
                }}
              />
              <span>HEX</span>
            </label>
          </div>
        </div>

        {/* Path Shape */}
        <div>
          <label style={labelStyle}>Форма стрелки</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {(
              [
                { id: 'smoothstep' as EdgePathStyle, label: 'Умная 90°' },
                { id: 'bezier' as EdgePathStyle, label: 'Плавная' },
                { id: 'straight' as EdgePathStyle, label: 'Прямая' },
              ] as const
            ).map((ps) => {
              const active = (selectedEdge.pathStyle || 'smoothstep') === ps.id;
              return (
                <button
                  key={ps.id}
                  type="button"
                  onClick={() => onUpdateEdge(selectedEdge.id, { pathStyle: ps.id })}
                  style={{
                    padding: '9px 10px',
                    borderRadius: 12,
                    border: active
                      ? '1.5px solid var(--crimson-500)'
                      : '1px solid var(--border-strong)',
                    background: active ? 'var(--crimson-soft)' : 'var(--bg-muted)',
                    color: active ? 'var(--crimson-600)' : 'var(--ink)',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {ps.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Animated + Stroke Width */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: 10 }}>
          <div>
            <label style={labelStyle}>Движение потока</label>
            <button
              type="button"
              onClick={() =>
                onUpdateEdge(selectedEdge.id, { animated: !selectedEdge.animated })
              }
              style={{
                width: '100%',
                height: 38,
                borderRadius: 12,
                border: selectedEdge.animated
                  ? '1.5px solid #10b981'
                  : '1px solid var(--border-strong)',
                background: selectedEdge.animated ? 'rgba(16,185,129,0.1)' : 'var(--bg-muted)',
                color: 'var(--ink)',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <Zap size={14} color={selectedEdge.animated ? '#10b981' : 'var(--ink-muted)'} />
              <span>{selectedEdge.animated ? 'Включено' : 'Выключено'}</span>
            </button>
          </div>

          <div>
            <label style={labelStyle}>Толщина</label>
            <div style={{ display: 'flex', gap: 5 }}>
              {[2, 3, 4].map((w) => {
                const active = Math.round(selectedEdge.strokeWidth || 2.5) === w;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onUpdateEdge(selectedEdge.id, { strokeWidth: w })}
                    style={{
                      flex: 1,
                      height: 38,
                      borderRadius: 12,
                      border: active
                        ? '1.5px solid var(--crimson-500)'
                        : '1px solid var(--border-strong)',
                      background: active ? 'var(--crimson-soft)' : 'var(--bg-muted)',
                      color: active ? 'var(--crimson-600)' : 'var(--ink)',
                      fontSize: 12,
                      fontWeight: 750,
                      cursor: 'pointer',
                    }}
                  >
                    {w}px
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Edge Label */}
        <div>
          <label style={labelStyle}>Подпись на стрелке</label>
          <input
            className="soar-input"
            placeholder="Например: Оплачено"
            value={selectedEdge.label || ''}
            onChange={(e) => onUpdateEdge(selectedEdge.id, { label: e.target.value })}
          />
        </div>

        <button
          type="button"
          onClick={() =>
            onApplyStyleToAllEdges(
              selectedEdge.pathStyle || 'smoothstep',
              selectedEdge.color
            )
          }
          className="btn-pill btn-surface btn-pill-sm"
          style={{ width: '100%', height: 38, fontSize: 12.5 }}
        >
          Применить стиль ко всем стрелкам
        </button>
      </div>
    );
  }

  // Empty node fallback
  if (!selectedNode) {
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 28,
          textAlign: 'center',
          color: 'var(--ink-muted)',
          fontSize: 13.5,
        }}
      >
        Нажмите на любой кубик или стрелку на холсте, чтобы настроить его.
      </div>
    );
  }

  const meta = NODE_META[selectedNode.type];
  const nodeAiProvider: AIProviderId = selectedNode.data.ai_provider || 'platform';
  const nodeProviderSpec = getProviderSpec(nodeAiProvider);

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* Clean Compact Node Header */}
      <div
        style={{
          padding: '14px 18px 12px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
            <span className="apple-icon-squircle" style={{ width: 32, height: 32, borderRadius: 9 }}>
              <KubaiIcon name={getModuleIconName(selectedNode.type)} size={17} />
            </span>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 999,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                color: 'var(--ink-secondary)',
                fontSize: 11.5,
                fontWeight: 750,
              }}
            >
              {meta.badge}
            </span>
          </div>

          {selectedNode.type !== 'start' && (
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                onClick={() => onDuplicateNode(selectedNode.id)}
                className="studio-dock-btn"
                title="Дублировать кубик"
                style={{
                  height: 28,
                  padding: '0 9px',
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                }}
              >
                <Copy size={12.5} /> Копия
              </button>
              <button
                type="button"
                onClick={() => onDeleteNode(selectedNode.id)}
                className="studio-dock-btn"
                title="Удалить кубик"
                style={{
                  height: 28,
                  width: 28,
                  padding: 0,
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                  color: '#e11d48',
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          )}
        </div>

        <input
          className="soar-input"
          style={{ padding: '8px 12px', fontSize: 14, fontWeight: 700 }}
          placeholder="Название кубика..."
          value={selectedNode.data.label || ''}
          onChange={(e) => onUpdateNodeData({ label: e.target.value })}
        />

        {/* 3 Clean Internal Sub-Tabs */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            padding: 3,
            borderRadius: 12,
            background: 'var(--bg-muted)',
            border: '1px solid var(--border)',
            gap: 3,
          }}
        >
          {(
            [
              { id: 'text' as NodeSubTab, label: 'Текст' },
              { id: 'settings' as NodeSubTab, label: 'Настройки' },
              { id: 'emoji' as NodeSubTab, label: 'Эмодзи' },
            ] as const
          ).map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                style={{
                  padding: '6px 8px',
                  borderRadius: 9,
                  border: 'none',
                  background: active ? 'var(--bg-elevated)' : 'transparent',
                  color: active ? 'var(--ink)' : 'var(--ink-muted)',
                  boxShadow: active ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                  fontSize: 12.5,
                  fontWeight: active ? 750 : 600,
                  cursor: 'pointer',
                  transition: 'all 0.16s ease',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                }}
              >
                {t.id === 'emoji' && <KubaiIcon name="ui-emoji" size={13} />}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-Tab Scrollable Body */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '16px 18px 28px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        {/* ================================================================ */}
        {/* SUB-TAB 1: SPACIOUS TEXT EDITOR                                  */}
        {/* ================================================================ */}
        {subTab === 'text' && (
          <>
            {primaryMeta?.field ? (
              <>
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <label style={{ ...labelStyle, marginBottom: 0 }}>{primaryMeta.label}</label>
                    <button
                      type="button"
                      onClick={() => setFullscreenOpen(true)}
                      style={{
                        border: '1px solid var(--border-strong)',
                        background: 'var(--bg-muted)',
                        color: 'var(--ink)',
                        borderRadius: 8,
                        padding: '4px 9px',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                      title="Открыть просторный полноэкранный редактор"
                    >
                      <Maximize2 size={12} /> Во весь экран
                    </button>
                  </div>

                  {/* Clean Compact Formatting + AI Copywrite Toolbar */}
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      padding: '6px 8px',
                      marginBottom: 8,
                      borderRadius: 12,
                      background: 'var(--bg-muted)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        onClick={() => insertAtCursor('', ['<b>', '</b>'])}
                        title="Жирный"
                        style={toolbarBtnStyle}
                      >
                        <Bold size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => insertAtCursor('', ['<tg-spoiler>', '</tg-spoiler>'])}
                        title="Спойлер"
                        style={toolbarBtnStyle}
                      >
                        <EyeOff size={12.5} /> Спойлер
                      </button>
                      <button
                        type="button"
                        onClick={() => insertAtCursor('', ['<blockquote>', '</blockquote>'])}
                        title="Цитата"
                        style={toolbarBtnStyle}
                      >
                        <Quote size={12.5} />
                      </button>
                      <button
                        type="button"
                        onClick={() => insertAtCursor(primaryMeta.varChip.snippet)}
                        title="Вставить переменную"
                        style={toolbarBtnStyle}
                      >
                        {primaryMeta.varChip.label}
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <select
                        aria-label="Тон ИИ-текста"
                        value={copyTone}
                        onChange={(e) => setCopyTone(e.target.value as AITone)}
                        style={{
                          height: 27,
                          borderRadius: 8,
                          border: '1px solid var(--border-strong)',
                          background: 'var(--bg-elevated)',
                          color: 'var(--ink)',
                          fontSize: 11.5,
                          fontWeight: 650,
                          padding: '0 6px',
                          cursor: 'pointer',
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
                        disabled={copywriting}
                        onClick={handleCopywriteAI}
                        style={{
                          height: 27,
                          padding: '0 9px',
                          borderRadius: 8,
                          border: 'none',
                          background: 'var(--crimson-soft)',
                          color: 'var(--crimson-600)',
                          fontSize: 11.5,
                          fontWeight: 750,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        {copywriting ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Sparkles size={12} />
                        )}
                        <span>Тест-текст</span>
                      </button>
                    </div>
                  </div>

                  {/* LARGE COMFORTABLE TEXTAREA (min-height 240px!) */}
                  <textarea
                    ref={textareaRef}
                    className="ide-textarea-lg"
                    placeholder={primaryMeta.placeholder}
                    value={primaryValue}
                    onChange={(e) =>
                      onUpdateNodeData({ [primaryMeta.field!]: e.target.value })
                    }
                  />
                </div>

                {/* Secondary text area for AI Knowledge Base */}
                {selectedNode.type === 'ai' && (
                  <div>
                    <label style={labelStyle}>База знаний (прайс, FAQ, условия)</label>
                    <textarea
                      className="ide-textarea-lg"
                      style={{ minHeight: 170 }}
                      placeholder="Укажите цены, график работы, условия доставки и частые вопросы..."
                      value={selectedNode.data.knowledge_base || ''}
                      onChange={(e) => onUpdateNodeData({ knowledge_base: e.target.value })}
                    />
                  </div>
                )}

                {/* Secondary text area for Channel Post Anonymous template */}
                {selectedNode.type === 'channel_post' &&
                  (selectedNode.data.post_mode || 'moderation') === 'moderation' && (
                    <div>
                      <label style={labelStyle}>Шаблон анонимного поста</label>
                      <textarea
                        className="ide-textarea-lg"
                        style={{ minHeight: 120 }}
                        placeholder="📢 Анонимный пост:\n\n{user_answer}"
                        value={selectedNode.data.anon_template || ''}
                        onChange={(e) => onUpdateNodeData({ anon_template: e.target.value })}
                      />
                    </div>
                  )}

                {/* Live Telegram Preview Box */}
                {primaryMeta.showTelegramPreview && (
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: 14,
                      background: 'var(--bg-muted)',
                      border: '1px solid var(--border)',
                      fontSize: 13.5,
                      lineHeight: 1.5,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        color: 'var(--ink-muted)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.03em',
                        marginBottom: 6,
                      }}
                    >
                      Превью в Telegram
                    </div>
                    <RichTelegramText html={primaryValue} emojiLookup={emojiLookup} />
                  </div>
                )}
              </>
            ) : (
              <div
                style={{
                  padding: 20,
                  borderRadius: 16,
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontWeight: 750, fontSize: 14, marginBottom: 6 }}>
                  У кубика «{meta.title}» нет текстового сообщения
                </div>
                <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--ink-secondary)' }}>
                  Все его параметры логики находятся во вкладке «Настройки».
                </p>
                <button
                  type="button"
                  onClick={() => setSubTab('settings')}
                  className="btn-pill btn-soft btn-pill-sm"
                  style={{ height: 34, fontSize: 12.5 }}
                >
                  Перейти в Настройки →
                </button>
              </div>
            )}
          </>
        )}

        {/* ================================================================ */}
        {/* SUB-TAB 2: SETTINGS (ALL 14 BLOCK TYPES + FULL BYOK AI API!)     */}
        {/* ================================================================ */}
        {subTab === 'settings' && (
          <>
            {/* 1. START */}
            {selectedNode.type === 'start' && (
              <div>
                <label style={labelStyle}>Команда запуска</label>
                <input
                  className="soar-input"
                  value={selectedNode.data.trigger || '/start'}
                  onChange={(e) => onUpdateNodeData({ trigger: e.target.value })}
                />
              </div>
            )}

            {/* 2. MESSAGE: BUTTONS + MEDIA + EFFECTS + FLAGS */}
            {selectedNode.type === 'message' && (
              <>
                {/* Inline Buttons */}
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 8,
                    }}
                  >
                    <label style={{ ...labelStyle, marginBottom: 0 }}>
                      Кнопки под сообщением
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const nextBtns: FlowButton[] = [
                          ...(selectedNode.data.buttons || []),
                          {
                            id: `b_${Date.now().toString(36)}`,
                            text: 'Новая кнопка',
                            kind: 'next',
                          },
                        ];
                        onUpdateNodeData({ buttons: nextBtns });
                      }}
                      style={{
                        border: 'none',
                        background: 'var(--crimson-soft)',
                        color: 'var(--crimson-600)',
                        borderRadius: 999,
                        padding: '4px 11px',
                        fontSize: 12,
                        fontWeight: 750,
                        cursor: 'pointer',
                      }}
                    >
                      + Кнопка
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {(selectedNode.data.buttons || []).length === 0 && (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          background: 'var(--bg-muted)',
                          fontSize: 12.5,
                          color: 'var(--ink-muted)',
                        }}
                      >
                        Кнопок пока нет — нажмите «+ Кнопка».
                      </div>
                    )}
                    {(selectedNode.data.buttons || []).map((btn, idx) => {
                      const stylePalette: Array<{
                        id: NonNullable<FlowButton['style']>;
                        label: string;
                        swatch: string;
                      }> = [
                        { id: '', label: 'Стекло', swatch: 'rgba(148,163,184,0.45)' },
                        { id: 'primary', label: 'Синяя', swatch: '#008DF2' },
                        { id: 'success', label: 'Зелёная', swatch: '#30d158' },
                        { id: 'danger', label: 'Красная', swatch: '#e11d48' },
                      ];
                      const pickerOpen = btnEmojiPickerId === btn.id;
                      const currentEmoji = btn.icon_custom_emoji_id
                        ? emojiLookup[btn.icon_custom_emoji_id]
                        : undefined;
                      const updateBtn = (patch: Partial<FlowButton>) => {
                        const list = [...(selectedNode.data.buttons || [])];
                        list[idx] = { ...btn, ...patch };
                        onUpdateNodeData({ buttons: list });
                      };
                      return (
                        <div
                          key={btn.id}
                          className="glass-inset"
                          style={{
                            padding: 10,
                            borderRadius: 14,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <button
                              type="button"
                              onClick={() => setBtnEmojiPickerId(pickerOpen ? null : btn.id)}
                              title="Премиум-эмодзи кнопки (Telegram Bot API 9.4)"
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 10,
                                border: btn.icon_custom_emoji_id
                                  ? '1px solid var(--accent)'
                                  : '1px solid var(--separator-strong)',
                                background: btn.icon_custom_emoji_id
                                  ? 'var(--crimson-soft)'
                                  : 'var(--fill-2)',
                                color: 'var(--label)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                flexShrink: 0,
                                fontSize: 15,
                              }}
                            >
                              {currentEmoji ? (
                                <EmojiThumb emoji={currentEmoji} size={20} />
                              ) : btn.icon_emoji ? (
                                <span>{btn.icon_emoji}</span>
                              ) : (
                                <SmilePlus size={15} />
                              )}
                            </button>
                            <input
                              className="soar-input"
                              style={{ padding: '7px 10px', fontSize: 13, minHeight: 34 }}
                              value={btn.text}
                              onChange={(e) => updateBtn({ text: e.target.value })}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const list = (selectedNode.data.buttons || []).filter(
                                  (b) => b.id !== btn.id
                                );
                                onUpdateNodeData({ buttons: list });
                              }}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#e11d48',
                                cursor: 'pointer',
                                padding: '0 4px',
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>

                          {/* Telegram Bot API 9.4 Button Color Swatches */}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              {stylePalette.map((st) => {
                                const active = (btn.style || '') === st.id;
                                return (
                                  <button
                                    key={st.id || 'default'}
                                    type="button"
                                    onClick={() => updateBtn({ style: st.id })}
                                    title={`Цвет кнопки: ${st.label}`}
                                    style={{
                                      height: 24,
                                      padding: '0 8px',
                                      borderRadius: 999,
                                      border: active
                                        ? `1.5px solid ${st.id ? st.swatch : 'var(--accent)'}`
                                        : '1px solid var(--separator-strong)',
                                      background: active ? 'var(--fill)' : 'transparent',
                                      color: 'var(--label)',
                                      fontSize: 10.5,
                                      fontWeight: active ? 700 : 550,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: 8,
                                        height: 8,
                                        borderRadius: '50%',
                                        background: st.swatch,
                                        flexShrink: 0,
                                      }}
                                    />
                                    <span>{st.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                            {btn.icon_custom_emoji_id && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateBtn({ icon_custom_emoji_id: '', icon_emoji: '' })
                                }
                                style={{
                                  border: 'none',
                                  background: 'transparent',
                                  color: 'var(--label-3)',
                                  fontSize: 11,
                                  cursor: 'pointer',
                                  padding: 0,
                                }}
                              >
                                Убрать эмодзи ×
                              </button>
                            )}
                          </div>

                          {/* Inline Premium & Standard Emoji Picker for this Button */}
                          {pickerOpen && (() => {
                            const activePack =
                              btnEmojiPackTab === 'unicode'
                                ? null
                                : emojiPacks.find((pk) => pk.name === btnEmojiPackTab) || emojiPacks[0] || null;
                            const activeTabKey =
                              btnEmojiPackTab === 'unicode'
                                ? 'unicode'
                                : activePack?.name || 'unicode';

                            const applyStandardEmoji = (glyph: string) => {
                              const prev = (btn.icon_emoji || '').trim();
                              let nextText = btn.text || '';
                              if (prev && !btn.icon_custom_emoji_id && nextText.startsWith(prev + ' ')) {
                                nextText = nextText.slice(prev.length + 1);
                              }
                              updateBtn({
                                icon_custom_emoji_id: '',
                                icon_emoji: glyph,
                                text: nextText ? `${glyph} ${nextText}` : glyph,
                              });
                              setBtnEmojiPickerId(null);
                            };

                            const handleSmartManualInput = (raw: string) => {
                              const v = raw.trim();
                              // Support pasting <tg-emoji emoji-id="123">🔥</tg-emoji>
                              const tagMatch = v.match(/emoji-id=["']?(\d+)["']?[^>]*>([^<]*)/i);
                              if (tagMatch) {
                                updateBtn({
                                  icon_custom_emoji_id: tagMatch[1],
                                  icon_emoji: tagMatch[2].trim() || '✨',
                                });
                                return;
                              }
                              // Pure numeric Custom Emoji ID
                              if (/^\d+$/.test(v)) {
                                updateBtn({ icon_custom_emoji_id: v });
                                return;
                              }
                              if (v === '') {
                                updateBtn({ icon_custom_emoji_id: '', icon_emoji: '' });
                                return;
                              }
                              // Any regular Unicode emoji pasted directly
                              applyStandardEmoji(v);
                            };

                            return (
                              <div
                                style={{
                                  padding: 10,
                                  borderRadius: 13,
                                  background: 'rgba(var(--surface-background-rgb), 0.92)',
                                  border: '1px solid var(--separator-strong)',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 8,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, fontWeight: 700, color: 'var(--label-2)' }}>
                                  <span>Эмодзи в кнопку (Premium и обычные)</span>
                                  <button
                                    type="button"
                                    onClick={() => setBtnEmojiPickerId(null)}
                                    style={{ border: 'none', background: 'transparent', color: 'var(--accent)', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}
                                  >
                                    Готово
                                  </button>
                                </div>

                                {/* Pack switcher pills */}
                                <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 2 }}>
                                  {emojiPacks.map((pk) => {
                                    const active = activeTabKey === pk.name;
                                    return (
                                      <button
                                        key={pk.name}
                                        type="button"
                                        onClick={() => setBtnEmojiPackTab(pk.name)}
                                        style={{
                                          flexShrink: 0,
                                          height: 24,
                                          padding: '0 9px',
                                          borderRadius: 999,
                                          border: active ? '1px solid var(--accent)' : '1px solid var(--separator)',
                                          background: active ? 'var(--crimson-soft)' : 'var(--fill-2)',
                                          color: active ? 'var(--accent)' : 'var(--label-2)',
                                          fontSize: 11,
                                          fontWeight: active ? 700 : 600,
                                          cursor: 'pointer',
                                          whiteSpace: 'nowrap',
                                        }}
                                      >
                                        {pk.title} ({pk.emojis.length})
                                      </button>
                                    );
                                  })}
                                  <button
                                    type="button"
                                    onClick={() => setBtnEmojiPackTab('unicode')}
                                    style={{
                                      flexShrink: 0,
                                      height: 24,
                                      padding: '0 9px',
                                      borderRadius: 999,
                                      border: activeTabKey === 'unicode' ? '1px solid var(--accent)' : '1px solid var(--separator)',
                                      background: activeTabKey === 'unicode' ? 'var(--crimson-soft)' : 'var(--fill-2)',
                                      color: activeTabKey === 'unicode' ? 'var(--accent)' : 'var(--label-2)',
                                      fontSize: 11,
                                      fontWeight: activeTabKey === 'unicode' ? 700 : 600,
                                      cursor: 'pointer',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    Обычные ({STANDARD_BUTTON_EMOJIS.length})
                                  </button>
                                </div>

                                {/* Full emoji grid (all icons in pack, scrollable) */}
                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                                    gap: 5,
                                    maxHeight: 248,
                                    overflowY: 'auto',
                                    paddingRight: 2,
                                  }}
                                >
                                  {activeTabKey === 'unicode'
                                    ? STANDARD_BUTTON_EMOJIS.map((glyph) => (
                                        <button
                                          key={glyph}
                                          type="button"
                                          title={`Вставить ${glyph} в текст кнопки`}
                                          onClick={() => applyStandardEmoji(glyph)}
                                          style={{
                                            height: 32,
                                            borderRadius: 8,
                                            border: '1px solid var(--separator)',
                                            background: 'var(--fill-2)',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            cursor: 'pointer',
                                            fontSize: 17,
                                          }}
                                        >
                                          {glyph}
                                        </button>
                                      ))
                                    : (activePack?.emojis || []).map((em, eIdx) => {
                                        const chosen = btn.icon_custom_emoji_id === em.custom_emoji_id;
                                        return (
                                          <button
                                            key={`${em.custom_emoji_id}_${eIdx}`}
                                            type="button"
                                            title={`${em.emoji} · ID ${em.custom_emoji_id}`}
                                            onClick={() => {
                                              updateBtn({
                                                icon_custom_emoji_id: em.custom_emoji_id,
                                                icon_emoji: em.emoji,
                                              });
                                              setBtnEmojiPickerId(null);
                                            }}
                                            style={{
                                              height: 32,
                                              borderRadius: 8,
                                              border: chosen ? '1.5px solid var(--accent)' : '1px solid var(--separator)',
                                              background: chosen ? 'var(--crimson-soft)' : 'var(--fill-2)',
                                              display: 'inline-flex',
                                              alignItems: 'center',
                                              justifyContent: 'center',
                                              cursor: 'pointer',
                                              padding: 2,
                                            }}
                                          >
                                            <EmojiThumb emoji={em} size={21} />
                                          </button>
                                        );
                                      })}
                                </div>

                                {/* Load any pack right from button picker */}
                                <form
                                  onSubmit={(ev) => {
                                    setBtnEmojiPackTab('first');
                                    onLoadEmojiPack(ev);
                                  }}
                                  style={{ display: 'flex', gap: 5 }}
                                >
                                  <input
                                    className="soar-input"
                                    style={{ minHeight: 30, padding: '4px 9px', fontSize: 11.5 }}
                                    placeholder="Ссылка на пак: t.me/addemoji/..."
                                    value={emojiLink}
                                    onChange={(e) => setEmojiLink(e.target.value)}
                                  />
                                  <button
                                    type="submit"
                                    disabled={loadingPack}
                                    className="btn-pill btn-crimson btn-pill-sm"
                                    style={{ height: 30, padding: '0 10px', fontSize: 11, flexShrink: 0 }}
                                  >
                                    {loadingPack ? '...' : '+ Пак'}
                                  </button>
                                </form>

                                {/* Smart manual paste: Custom Emoji ID, <tg-emoji>, or any Unicode emoji */}
                                <input
                                  className="soar-input"
                                  style={{ minHeight: 30, padding: '4px 9px', fontSize: 11.5 }}
                                  placeholder="ID, <tg-emoji> или любой эмодзи вручную..."
                                  value={btn.icon_custom_emoji_id || ''}
                                  onChange={(e) => handleSmartManualInput(e.target.value)}
                                />
                              </div>
                            );
                          })()}

                          <div style={{ display: 'flex', gap: 6 }}>
                            <select
                              className="soar-select"
                              style={{ padding: '7px 9px', fontSize: 12.5, minHeight: 34 }}
                              value={btn.kind}
                              onChange={(e) => updateBtn({ kind: e.target.value as FlowButton['kind'] })}
                            >
                              <option value="next">Стрелка к кубику</option>
                              <option value="webapp">Открыть Mini App</option>
                              <option value="url">Внешняя ссылка</option>
                              <option value="pay_stars">Быстрый счёт Stars</option>
                            </select>

                            {(btn.kind === 'url' || btn.kind === 'webapp') && (
                              <input
                                className="soar-input"
                                style={{ padding: '7px 9px', fontSize: 12.5, minHeight: 34 }}
                                placeholder="https://shop.drendor.com"
                                value={btn.url || ''}
                                onChange={(e) => updateBtn({ url: e.target.value })}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Media Attachment */}
                <div>
                  <label style={labelStyle}>Медиа-вложение</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select
                      className="soar-select"
                      style={{ width: 112, padding: '8px 10px', fontSize: 13 }}
                      value={selectedNode.data.media_kind || 'photo'}
                      onChange={(e) =>
                        onUpdateNodeData({
                          media_kind: e.target.value as 'photo' | 'video' | 'document',
                        })
                      }
                    >
                      <option value="photo">Фото</option>
                      <option value="video">Видео</option>
                      <option value="document">Файл</option>
                    </select>
                    <input
                      className="soar-input"
                      style={{ padding: '8px 11px', fontSize: 13 }}
                      placeholder="https://... (URL)"
                      value={selectedNode.data.media_url || selectedNode.data.photo_url || ''}
                      onChange={(e) =>
                        onUpdateNodeData({ media_url: e.target.value, photo_url: e.target.value })
                      }
                    />
                  </div>
                </div>

                {/* Effects */}
                <div>
                  <label style={labelStyle}>
                    <Flame size={12} style={{ verticalAlign: -1, marginRight: 4 }} />
                    Эффект сообщения Telegram
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {[
                      { id: '', label: 'Без эффекта' },
                      ...Object.entries(TG_EFFECTS).map(([id, v]) => ({ id, label: v.label })),
                    ].map((eff) => {
                      const active = (selectedNode.data.effect_id || '') === eff.id;
                      return (
                        <button
                          key={eff.id || 'none'}
                          type="button"
                          onClick={() => onUpdateNodeData({ effect_id: eff.id })}
                          style={{
                            padding: '5px 11px',
                            borderRadius: 999,
                            border: active
                              ? '1.5px solid var(--crimson-500)'
                              : '1px solid var(--border-strong)',
                            background: active ? 'var(--crimson-soft)' : 'var(--bg-muted)',
                            color: active ? 'var(--crimson-600)' : 'var(--ink)',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {eff.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Flags */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <label style={checkboxLabelStyle}>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedNode.data.protect_content)}
                      onChange={(e) => onUpdateNodeData({ protect_content: e.target.checked })}
                      style={{ accentColor: '#e11d48' }}
                    />
                    <Lock size={14} color="#e11d48" />
                    <span>Запретить пересылку и сохранение</span>
                  </label>

                  <label style={checkboxLabelStyle}>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedNode.data.request_contact)}
                      onChange={(e) => onUpdateNodeData({ request_contact: e.target.checked })}
                      style={{ accentColor: '#e11d48' }}
                    />
                    <Phone size={14} color="#e11d48" />
                    <span>Кнопка «Поделиться контактом»</span>
                  </label>
                </div>
              </>
            )}

            {/* 3. INPUT */}
            {selectedNode.type === 'input' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={labelStyle}>Переменная</label>
                    <input
                      className="soar-input"
                      placeholder="client_phone"
                      value={selectedNode.data.variable || ''}
                      onChange={(e) => onUpdateNodeData({ variable: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Тип ответа</label>
                    <select
                      className="soar-select"
                      value={selectedNode.data.input_kind || 'text'}
                      onChange={(e) =>
                        onUpdateNodeData({
                          input_kind: e.target.value as 'text' | 'contact' | 'photo',
                        })
                      }
                    >
                      <option value="text">Любой текст</option>
                      <option value="contact">Контакт / Телефон</option>
                      <option value="photo">Фото / Скриншот</option>
                    </select>
                  </div>
                </div>
                <label style={checkboxLabelStyle}>
                  <input
                    type="checkbox"
                    checked={selectedNode.data.forward_to_owner ?? true}
                    onChange={(e) => onUpdateNodeData({ forward_to_owner: e.target.checked })}
                    style={{ accentColor: '#e11d48' }}
                  />
                  <span>Пересылать ответ владельцу бота в ЛС</span>
                </label>
              </>
            )}

            {/* 4. CONDITION */}
            {selectedNode.type === 'condition' && (
              <>
                <div>
                  <label style={labelStyle}>Что проверяем?</label>
                  <select
                    className="soar-select"
                    value={selectedNode.data.check || 'sub_channel'}
                    onChange={(e) =>
                      onUpdateNodeData({ check: e.target.value as FlowNode['data']['check'] })
                    }
                  >
                    <option value="sub_channel">Подписка на Telegram-канал</option>
                    <option value="has_tag">У юзера есть CRM-тег</option>
                    <option value="min_referrals">Пригласил ≥ N друзей</option>
                    <option value="text_contains">Текст содержит слово</option>
                    <option value="var_equals">Переменная анкеты равна</option>
                    <option value="is_pro">Платный Pro-статус</option>
                  </select>
                </div>

                {(selectedNode.data.check || 'sub_channel') === 'sub_channel' && (
                  <div>
                    <label style={labelStyle}>Канал (@channel)</label>
                    <input
                      className="soar-input"
                      placeholder="@mychannel"
                      value={selectedNode.data.channel_username || ''}
                      onChange={(e) => onUpdateNodeData({ channel_username: e.target.value })}
                    />
                  </div>
                )}

                {selectedNode.data.check === 'has_tag' && (
                  <div>
                    <label style={labelStyle}>Название CRM-тега</label>
                    <input
                      className="soar-input"
                      placeholder="VIP"
                      value={selectedNode.data.tag_name || ''}
                      onChange={(e) => onUpdateNodeData({ tag_name: e.target.value })}
                    />
                  </div>
                )}

                {selectedNode.data.check === 'min_referrals' && (
                  <div>
                    <label style={labelStyle}>Минимум друзей</label>
                    <input
                      type="number"
                      min={1}
                      className="soar-input"
                      value={selectedNode.data.min_referrals ?? 3}
                      onChange={(e) => onUpdateNodeData({ min_referrals: Number(e.target.value) })}
                    />
                  </div>
                )}

                {(selectedNode.data.check === 'text_contains' ||
                  selectedNode.data.check === 'var_equals') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {selectedNode.data.check === 'var_equals' && (
                      <div>
                        <label style={labelStyle}>Имя переменной</label>
                        <input
                          className="soar-input"
                          placeholder="city"
                          value={selectedNode.data.variable || ''}
                          onChange={(e) => onUpdateNodeData({ variable: e.target.value })}
                        />
                      </div>
                    )}
                    <div>
                      <label style={labelStyle}>Значение</label>
                      <input
                        className="soar-input"
                        placeholder="Искомое значение..."
                        value={selectedNode.data.value || ''}
                        onChange={(e) => onUpdateNodeData({ value: e.target.value })}
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {/* 5. DELAY */}
            {selectedNode.type === 'delay' && (
              <>
                <div>
                  <label style={labelStyle}>Пауза (секунды)</label>
                  <input
                    type="number"
                    min={1}
                    max={86400}
                    className="soar-input"
                    value={selectedNode.data.delay_seconds ?? 5}
                    onChange={(e) => onUpdateNodeData({ delay_seconds: Number(e.target.value) })}
                  />
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    {[
                      { s: 3, label: '3 сек' },
                      { s: 10, label: '10 сек' },
                      { s: 60, label: '1 мин' },
                      { s: 3600, label: '1 час' },
                    ].map((p) => (
                      <button
                        key={p.s}
                        type="button"
                        onClick={() => onUpdateNodeData({ delay_seconds: p.s })}
                        className="btn-pill btn-surface btn-pill-sm"
                        style={{ height: 30, padding: '0 11px', fontSize: 12 }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                <label style={checkboxLabelStyle}>
                  <input
                    type="checkbox"
                    checked={selectedNode.data.show_typing ?? true}
                    onChange={(e) => onUpdateNodeData({ show_typing: e.target.checked })}
                    style={{ accentColor: '#e11d48' }}
                  />
                  <span>Показывать статус «бот печатает...»</span>
                </label>
              </>
            )}

            {/* 6. PAYMENT — Telegram Stars + CryptoBot + xRocket + SBP */}
            {selectedNode.type === 'payment' && (() => {
              const activeProviders: PaymentProviderId[] =
                selectedNode.data.pay_providers && selectedNode.data.pay_providers.length > 0
                  ? selectedNode.data.pay_providers
                  : ['stars', 'cryptobot', 'xrocket'];

              const toggleProvider = (id: PaymentProviderId) => {
                const exists = activeProviders.includes(id);
                if (exists && activeProviders.length <= 1) {
                  pushToast('Должен быть включён хотя бы один способ оплаты', 'info');
                  return;
                }
                const next = exists
                  ? activeProviders.filter((p) => p !== id)
                  : [...activeProviders, id];
                onUpdateNodeData({ pay_providers: next });
              };

              const hasCustomKeys = Boolean(
                selectedNode.data.cryptobot_token ||
                  selectedNode.data.xrocket_api_key ||
                  selectedNode.data.sbp_pay_url
              );

              const gatewayItems: Array<{
                id: PaymentProviderId;
                title: string;
                sub: string;
              }> = [
                { id: 'stars', title: 'Telegram Stars', sub: 'XTR' },
                { id: 'cryptobot', title: 'CryptoBot', sub: 'USDT / TON / BTC' },
                { id: 'xrocket', title: 'xRocket', sub: 'TON / USDT / NOT' },
                { id: 'sbp', title: 'СБП / Platega', sub: 'Рубли РФ' },
              ];

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* 4 Selectable Monochrome Apple-Minimalist Gateway Cards */}
                  <div>
                    <label style={labelStyle}>Платёжные шлюзы</label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      {gatewayItems.map((gw) => {
                        const active = activeProviders.includes(gw.id);
                        return (
                          <button
                            key={gw.id}
                            type="button"
                            onClick={() => toggleProvider(gw.id)}
                            className={`pay-gateway-card ${active ? 'active' : ''}`}
                          >
                            <span
                              className={`apple-icon-squircle ${active ? 'active' : ''}`}
                              style={{ width: 34, height: 34, borderRadius: 9 }}
                            >
                              <KubaiIcon name={getPaymentIconName(gw.id)} size={18} />
                            </span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: 12.5,
                                  fontWeight: 750,
                                  lineHeight: 1.2,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {gw.title}
                              </div>
                              <div
                                style={{
                                  fontSize: 11,
                                  color: active ? 'var(--crimson-600)' : 'var(--ink-muted)',
                                  marginTop: 2,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {gw.sub}
                              </div>
                            </div>
                            {active && (
                              <Check
                                size={14}
                                color="var(--crimson-600)"
                                style={{ flexShrink: 0 }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Product Title & Description */}
                  <div>
                    <label style={labelStyle}>Название товара / услуги</label>
                    <input
                      className="soar-input"
                      value={selectedNode.data.product_title || ''}
                      onChange={(e) => onUpdateNodeData({ product_title: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Описание счёта</label>
                    <input
                      className="soar-input"
                      value={selectedNode.data.product_desc || ''}
                      onChange={(e) => onUpdateNodeData({ product_desc: e.target.value })}
                    />
                  </div>

                  {/* Prices: Stars + RUB + Crypto Asset + Crypto Amount */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={labelStyle}>Цена в Stars (XTR)</label>
                      <input
                        type="number"
                        min={1}
                        className="soar-input"
                        value={selectedNode.data.stars_amount ?? 99}
                        onChange={(e) =>
                          onUpdateNodeData({ stars_amount: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Цена в рублях (₽)</label>
                      <input
                        type="number"
                        min={0}
                        className="soar-input"
                        value={selectedNode.data.rub_amount ?? 199}
                        onChange={(e) => onUpdateNodeData({ rub_amount: Number(e.target.value) })}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: 10 }}>
                    <div>
                      <label style={labelStyle}>Крипто-валюта</label>
                      <select
                        className="soar-select"
                        value={selectedNode.data.crypto_asset || 'USDT'}
                        onChange={(e) =>
                          onUpdateNodeData({ crypto_asset: e.target.value as CryptoAsset })
                        }
                      >
                        <option value="USDT">USDT</option>
                        <option value="TON">TON</option>
                        <option value="BTC">BTC</option>
                        <option value="NOT">NOT</option>
                        <option value="TRX">TRX</option>
                      </select>
                    </div>
                    <div>
                      <label style={labelStyle}>Сумма в крипте</label>
                      <input
                        className="soar-input"
                        placeholder="2.5"
                        value={selectedNode.data.crypto_amount ?? '2.5'}
                        onChange={(e) => onUpdateNodeData({ crypto_amount: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Collapsible «Ключи платёжных систем» */}
                  <div
                    style={{
                      borderRadius: 14,
                      border: '1px solid var(--border-strong)',
                      background: 'var(--bg-muted)',
                      overflow: 'hidden',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setPayKeysOpen((v) => !v)}
                      style={{
                        width: '100%',
                        padding: '11px 13px',
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--ink)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 13,
                        fontWeight: 750,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <KeyRound size={14} color="var(--ink-secondary)" />
                        <span>Ключи платёжных систем</span>
                        {hasCustomKeys && (
                          <span
                            className="badge-pill badge-green"
                            style={{ padding: '1px 7px', fontSize: 10.5 }}
                          >
                            Заданы
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        size={15}
                        color="var(--ink-muted)"
                        style={{
                          transform: payKeysOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 0.18s ease',
                        }}
                      />
                    </button>

                    {payKeysOpen && (
                      <div
                        style={{
                          padding: '4px 13px 14px',
                          borderTop: '1px solid var(--border)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 12,
                        }}
                      >
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', lineHeight: 1.4, paddingTop: 6 }}>
                          Пустые поля автоматически используют ключи из настроек бота или платформы.
                        </div>

                        {/* CryptoBot Token + Testnet + Test button */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                          <label style={{ ...labelStyle, marginBottom: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <KubaiIcon name="pay-cryptobot" size={14} />
                            <span>CryptoBot API Token</span>
                          </label>
                          <div style={{ position: 'relative' }}>
                            <input
                              type={showCbToken ? 'text' : 'password'}
                              className="soar-input"
                              style={{ paddingRight: 38, background: 'var(--bg-elevated)' }}
                              placeholder="123456:AAxxxxxxxxxxxxxxxxx"
                              value={selectedNode.data.cryptobot_token || ''}
                              onChange={(e) => {
                                setCbTestResult(null);
                                onUpdateNodeData({ cryptobot_token: e.target.value });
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
                                padding: 4,
                              }}
                            >
                              {showCbToken ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              flexWrap: 'wrap',
                            }}
                          >
                            <label style={{ ...checkboxLabelStyle, fontSize: 12 }}>
                              <input
                                type="checkbox"
                                checked={Boolean(selectedNode.data.cryptobot_testnet)}
                                onChange={(e) =>
                                  onUpdateNodeData({ cryptobot_testnet: e.target.checked })
                                }
                                style={{ accentColor: '#e11d48' }}
                              />
                              <span>Testnet (@CryptoTestnetBot)</span>
                            </label>

                            <button
                              type="button"
                              disabled={testingProvider === 'cryptobot'}
                              onClick={() => handleTestPaymentGateway('cryptobot')}
                              className="btn-pill btn-surface btn-pill-sm"
                              style={{ height: 30, padding: '0 11px', fontSize: 11.5 }}
                            >
                              {testingProvider === 'cryptobot' ? (
                                <Loader2 size={12.5} className="animate-spin" />
                              ) : (
                                <Plug size={12.5} />
                              )}
                              <span>Проверить CryptoBot</span>
                            </button>
                          </div>

                          {cbTestResult && (
                            <div
                              style={{
                                padding: '8px 10px',
                                borderRadius: 10,
                                background: cbTestResult.ok
                                  ? 'rgba(16, 185, 129, 0.12)'
                                  : 'rgba(225, 29, 72, 0.1)',
                                border: `1px solid ${
                                  cbTestResult.ok
                                    ? 'rgba(16,185,129,0.3)'
                                    : 'rgba(225,29,72,0.3)'
                                }`,
                                fontSize: 11.5,
                                fontWeight: 650,
                                color: cbTestResult.ok ? '#059669' : '#e11d48',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                            >
                              {cbTestResult.ok ? (
                                <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
                              ) : (
                                <XCircle size={14} style={{ flexShrink: 0 }} />
                              )}
                              <span style={{ wordBreak: 'break-word' }}>
                                {cbTestResult.ok
                                  ? `${cbTestResult.app_name || 'CryptoBot OK'} · ${cbTestResult.latency_ms ?? 0} мс`
                                  : cbTestResult.error || 'Неверный токен CryptoBot'}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* xRocket API Key + Test button */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                          <label style={{ ...labelStyle, marginBottom: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <KubaiIcon name="pay-xrocket" size={14} />
                            <span>xRocket Pay API Key</span>
                          </label>
                          <div style={{ position: 'relative' }}>
                            <input
                              type={showXrKey ? 'text' : 'password'}
                              className="soar-input"
                              style={{ paddingRight: 38, background: 'var(--bg-elevated)' }}
                              placeholder="xrocket-pay-key-..."
                              value={selectedNode.data.xrocket_api_key || ''}
                              onChange={(e) => {
                                setXrTestResult(null);
                                onUpdateNodeData({ xrocket_api_key: e.target.value });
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
                                padding: 4,
                              }}
                            >
                              {showXrKey ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              disabled={testingProvider === 'xrocket'}
                              onClick={() => handleTestPaymentGateway('xrocket')}
                              className="btn-pill btn-surface btn-pill-sm"
                              style={{ height: 30, padding: '0 11px', fontSize: 11.5 }}
                            >
                              {testingProvider === 'xrocket' ? (
                                <Loader2 size={12.5} className="animate-spin" />
                              ) : (
                                <Plug size={12.5} />
                              )}
                              <span>Проверить xRocket</span>
                            </button>
                          </div>

                          {xrTestResult && (
                            <div
                              style={{
                                padding: '8px 10px',
                                borderRadius: 10,
                                background: xrTestResult.ok
                                  ? 'rgba(16, 185, 129, 0.12)'
                                  : 'rgba(225, 29, 72, 0.1)',
                                border: `1px solid ${
                                  xrTestResult.ok
                                    ? 'rgba(16,185,129,0.3)'
                                    : 'rgba(225,29,72,0.3)'
                                }`,
                                fontSize: 11.5,
                                fontWeight: 650,
                                color: xrTestResult.ok ? '#059669' : '#e11d48',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                            >
                              {xrTestResult.ok ? (
                                <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
                              ) : (
                                <XCircle size={14} style={{ flexShrink: 0 }} />
                              )}
                              <span style={{ wordBreak: 'break-word' }}>
                                {xrTestResult.ok
                                  ? `${xrTestResult.app_name || 'xRocket OK'} · ${xrTestResult.latency_ms ?? 0} мс`
                                  : xrTestResult.error || 'Неверный ключ xRocket'}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* SBP Pay URL */}
                        <div>
                          <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <KubaiIcon name="pay-sbp" size={14} />
                            <span>Ссылка СБП / Касса (Platega)</span>
                          </label>
                          <input
                            className="soar-input"
                            style={{ background: 'var(--bg-elevated)' }}
                            placeholder="https://pay.platega.io/..."
                            value={selectedNode.data.sbp_pay_url || ''}
                            onChange={(e) => onUpdateNodeData({ sbp_pay_url: e.target.value })}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* 7. DELIVERY */}
            {selectedNode.type === 'delivery' && (
              <>
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 6,
                    }}
                  >
                    <label style={{ ...labelStyle, marginBottom: 0 }}>Режим выдачи</label>
                    <span className="badge-pill badge-green">
                      Остаток: {(selectedNode.data.stock_items || []).length} шт.
                    </span>
                  </div>
                  <select
                    className="soar-select"
                    value={selectedNode.data.delivery_mode || 'stock_list'}
                    onChange={(e) =>
                      onUpdateNodeData({
                        delivery_mode: e.target.value as 'stock_list' | 'reusable',
                      })
                    }
                  >
                    <option value="stock_list">Построчно (1 ключ = 1 покупателю)</option>
                    <option value="reusable">Многоразовый бонус / ссылка</option>
                  </select>
                </div>

                <div>
                  <label style={labelStyle}>Список ключей (по 1 на строку)</label>
                  <textarea
                    className="ide-textarea-lg"
                    style={{ minHeight: 160 }}
                    placeholder={'KEY-001\nKEY-002\nKEY-003'}
                    value={(selectedNode.data.stock_items || []).join('\n')}
                    onChange={(e) =>
                      onUpdateNodeData({
                        stock_items: e.target.value
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </div>
              </>
            )}

            {/* 8. TAG CRM */}
            {selectedNode.type === 'tag_crm' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={labelStyle}>Добавить тег</label>
                    <input
                      className="soar-input"
                      placeholder="VIP"
                      value={selectedNode.data.add_tag || ''}
                      onChange={(e) => onUpdateNodeData({ add_tag: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Баллы (+/-)</label>
                    <input
                      type="number"
                      className="soar-input"
                      value={selectedNode.data.points_delta ?? 10}
                      onChange={(e) => onUpdateNodeData({ points_delta: Number(e.target.value) })}
                    />
                  </div>
                </div>
                <label style={checkboxLabelStyle}>
                  <input
                    type="checkbox"
                    checked={selectedNode.data.send_referral_card ?? true}
                    onChange={(e) => onUpdateNodeData({ send_referral_card: e.target.checked })}
                    style={{ accentColor: '#e11d48' }}
                  />
                  <span>Отправить реферальную карточку (?start=ref_...)</span>
                </label>
              </>
            )}

            {/* 9. RANDOM */}
            {selectedNode.type === 'random' && (
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 13,
                    fontWeight: 750,
                    marginBottom: 8,
                  }}
                >
                  <span>Шанс ветки «Выигрыш»</span>
                  <strong style={{ color: '#10b981' }}>
                    {selectedNode.data.chance_percent ?? 25}%
                  </strong>
                </div>
                <input
                  type="range"
                  min={1}
                  max={99}
                  value={selectedNode.data.chance_percent ?? 25}
                  onChange={(e) => onUpdateNodeData({ chance_percent: Number(e.target.value) })}
                  style={{ width: '100%', accentColor: '#e11d48' }}
                />
              </div>
            )}

            {/* 10. WEBHOOK */}
            {selectedNode.type === 'webhook' && (
              <>
                <label style={checkboxLabelStyle}>
                  <input
                    type="checkbox"
                    checked={selectedNode.data.notify_owner ?? true}
                    onChange={(e) => onUpdateNodeData({ notify_owner: e.target.checked })}
                    style={{ accentColor: '#e11d48' }}
                  />
                  <span>Отправить карточку заявки владельцу бота в ЛС</span>
                </label>
                <div>
                  <label style={labelStyle}>Внешний HTTP Webhook URL</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select
                      className="soar-select"
                      style={{ width: 92 }}
                      value={selectedNode.data.webhook_method || 'POST'}
                      onChange={(e) =>
                        onUpdateNodeData({ webhook_method: e.target.value as 'POST' | 'GET' })
                      }
                    >
                      <option value="POST">POST</option>
                      <option value="GET">GET</option>
                    </select>
                    <input
                      className="soar-input"
                      placeholder="https://hooks.zapier.com/..."
                      value={selectedNode.data.webhook_url || ''}
                      onChange={(e) => onUpdateNodeData({ webhook_url: e.target.value })}
                    />
                  </div>
                </div>
              </>
            )}

            {/* 11. AI BLOCK — FULL BYOK API CONFIGURATION */}
            {selectedNode.type === 'ai' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border)',
                    fontSize: 12.5,
                    color: 'var(--ink-secondary)',
                    lineHeight: 1.45,
                  }}
                >
                  Подключите свой API-ключ OpenAI, DeepSeek, OpenRouter, Gemini или используйте
                  встроенный <strong>Drendor Cloud</strong>.
                </div>

                {/* Provider */}
                <div>
                  <label style={labelStyle}>Провайдер ИИ</label>
                  <select
                    className="soar-select"
                    value={nodeAiProvider}
                    onChange={(e) => {
                      const nextProv = e.target.value as AIProviderId;
                      const spec = getProviderSpec(nextProv);
                      setAiTestResult(null);
                      onUpdateNodeData({
                        ai_provider: nextProv,
                        ai_api_url: spec.defaultUrl,
                        ai_model: spec.defaultModel,
                        model_hint: spec.defaultModel,
                      });
                    }}
                  >
                    {AI_PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* API Base URL */}
                <div>
                  <label style={labelStyle}>API Base URL</label>
                  <input
                    className="soar-input"
                    placeholder={
                      nodeAiProvider === 'platform'
                        ? 'Используется серверный API платформы'
                        : nodeProviderSpec.defaultUrl
                    }
                    value={selectedNode.data.ai_api_url ?? nodeProviderSpec.defaultUrl}
                    onChange={(e) => onUpdateNodeData({ ai_api_url: e.target.value })}
                  />
                </div>

                {/* API Key with Show/Hide Eye */}
                <div>
                  <label style={labelStyle}>API Key</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showAiKey ? 'text' : 'password'}
                      className="soar-input"
                      style={{ paddingRight: 40 }}
                      placeholder={nodeProviderSpec.keyPlaceholder}
                      value={selectedNode.data.ai_api_key || ''}
                      onChange={(e) => onUpdateNodeData({ ai_api_key: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAiKey((v) => !v)}
                      title={showAiKey ? 'Скрыть ключ' : 'Показать ключ'}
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
                        padding: 4,
                      }}
                    >
                      {showAiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {/* Model + datalist */}
                <div>
                  <label style={labelStyle}>Модель</label>
                  <input
                    className="soar-input"
                    list="drendor-node-ai-models"
                    placeholder={nodeProviderSpec.defaultModel}
                    value={selectedNode.data.ai_model ?? selectedNode.data.model_hint ?? ''}
                    onChange={(e) =>
                      onUpdateNodeData({ ai_model: e.target.value, model_hint: e.target.value })
                    }
                  />
                  <datalist id="drendor-node-ai-models">
                    {Array.from(
                      new Set([...nodeProviderSpec.models, ...ALL_SUGGESTED_MODELS])
                    ).map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
                    {nodeProviderSpec.models.slice(0, 4).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onUpdateNodeData({ ai_model: m, model_hint: m })}
                        style={{
                          padding: '3px 8px',
                          borderRadius: 999,
                          border:
                            (selectedNode.data.ai_model || selectedNode.data.model_hint) === m
                              ? '1px solid var(--crimson-500)'
                              : '1px solid var(--border)',
                          background:
                            (selectedNode.data.ai_model || selectedNode.data.model_hint) === m
                              ? 'var(--crimson-soft)'
                              : 'var(--bg-muted)',
                          color: 'var(--ink-secondary)',
                          fontSize: 11,
                          fontWeight: 650,
                          cursor: 'pointer',
                        }}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Temperature & Dialog Memory */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 12,
                    padding: 12,
                    borderRadius: 14,
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12,
                        fontWeight: 700,
                        marginBottom: 6,
                      }}
                    >
                      <span>Температура</span>
                      <span style={{ color: 'var(--crimson-600)' }}>
                        {(selectedNode.data.ai_temperature ?? 0.7).toFixed(1)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.1}
                      value={selectedNode.data.ai_temperature ?? 0.7}
                      onChange={(e) =>
                        onUpdateNodeData({ ai_temperature: Number(e.target.value) })
                      }
                      style={{ width: '100%', accentColor: '#e11d48' }}
                    />
                  </div>

                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12,
                        fontWeight: 700,
                        marginBottom: 6,
                      }}
                    >
                      <span>Память</span>
                      <span style={{ color: 'var(--crimson-600)' }}>
                        {selectedNode.data.ai_max_history ?? 8} сообщ.
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={20}
                      step={1}
                      value={selectedNode.data.ai_max_history ?? 8}
                      onChange={(e) =>
                        onUpdateNodeData({ ai_max_history: Number(e.target.value) })
                      }
                      style={{ width: '100%', accentColor: '#e11d48' }}
                    />
                  </div>
                </div>

                {/* Test Connection Button & Result */}
                <button
                  type="button"
                  disabled={testingAi}
                  onClick={handleTestNodeAI}
                  className="btn-pill btn-surface btn-pill-sm"
                  style={{ width: '100%', height: 40, fontSize: 13 }}
                >
                  {testingAi ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Plug size={14} color="#e11d48" />
                  )}
                  <span>{testingAi ? 'Проверяем подключение...' : 'Проверить API'}</span>
                </button>

                {aiTestResult && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: aiTestResult.ok
                        ? 'rgba(16, 185, 129, 0.12)'
                        : 'rgba(225, 29, 72, 0.1)',
                      border: `1px solid ${
                        aiTestResult.ok ? 'rgba(16,185,129,0.35)' : 'rgba(225,29,72,0.32)'
                      }`,
                      fontSize: 12.5,
                      lineHeight: 1.45,
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                    }}
                  >
                    {aiTestResult.ok ? (
                      <CheckCircle2 size={16} color="#059669" style={{ flexShrink: 0, marginTop: 1 }} />
                    ) : (
                      <XCircle size={16} color="#e11d48" style={{ flexShrink: 0, marginTop: 1 }} />
                    )}
                    <div style={{ minWidth: 0, wordBreak: 'break-word' }}>
                      {aiTestResult.ok ? (
                        <>
                          <strong style={{ color: '#059669' }}>
                            {aiTestResult.latency_ms ?? 0} ms ·{' '}
                            {aiTestResult.model || selectedNode.data.ai_model || 'OK'}
                          </strong>
                          {aiTestResult.reply && (
                            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                              {aiTestResult.reply}
                            </div>
                          )}
                        </>
                      ) : (
                        <span style={{ color: '#e11d48', fontWeight: 650 }}>
                          {aiTestResult.error || 'Не удалось подключиться к API'}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 12. ANON HUB */}
            {selectedNode.type === 'anon_hub' && (
              <div>
                <label style={labelStyle}>Стоимость раскрытия автора (Stars ⭐)</label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  className="soar-input"
                  value={selectedNode.data.reveal_price_stars ?? 49}
                  onChange={(e) =>
                    onUpdateNodeData({ reveal_price_stars: Number(e.target.value) })
                  }
                />
              </div>
            )}

            {/* 13. DB ACTION */}
            {selectedNode.type === 'db_action' && (
              <>
                <div>
                  <label style={labelStyle}>Таблица базы данных</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
                    {['submissions', 'orders', 'reviews', 'bookings', 'leads'].map((tbl) => (
                      <button
                        key={tbl}
                        type="button"
                        onClick={() => onUpdateNodeData({ db_table: tbl })}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 999,
                          border:
                            (selectedNode.data.db_table || 'submissions') === tbl
                              ? '1.5px solid var(--crimson-500)'
                              : '1px solid var(--border-strong)',
                          background:
                            (selectedNode.data.db_table || 'submissions') === tbl
                              ? 'var(--crimson-soft)'
                              : 'var(--bg-muted)',
                          color: 'var(--ink)',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {tbl}
                      </button>
                    ))}
                  </div>
                  <input
                    className="soar-input"
                    value={selectedNode.data.db_table || 'submissions'}
                    onChange={(e) => onUpdateNodeData({ db_table: e.target.value })}
                  />
                </div>

                <div>
                  <label style={labelStyle}>Операция</label>
                  <select
                    className="soar-select"
                    value={selectedNode.data.db_op || 'insert'}
                    onChange={(e) =>
                      onUpdateNodeData({
                        db_op: e.target.value as 'insert' | 'find_latest' | 'count',
                      })
                    }
                  >
                    <option value="insert">Сохранить запись (insert)</option>
                    <option value="find_latest">Прочитать записи (find_latest)</option>
                    <option value="count">Посчитать количество (count)</option>
                  </select>
                </div>

                {(selectedNode.data.db_op || 'insert') === 'insert' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: 8 }}>
                    <div>
                      <label style={labelStyle}>Колонка</label>
                      <input
                        className="soar-input"
                        value={selectedNode.data.db_field_key || 'text'}
                        onChange={(e) => onUpdateNodeData({ db_field_key: e.target.value })}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Значение</label>
                      <input
                        className="soar-input"
                        value={selectedNode.data.db_field_value || '{user_answer}'}
                        onChange={(e) => onUpdateNodeData({ db_field_value: e.target.value })}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label style={labelStyle}>Переменная результата</label>
                  <input
                    className="soar-input"
                    value={selectedNode.data.result_var || 'db_result'}
                    onChange={(e) => onUpdateNodeData({ result_var: e.target.value })}
                  />
                </div>

                <label style={checkboxLabelStyle}>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedNode.data.only_my_rows)}
                    onChange={(e) => onUpdateNodeData({ only_my_rows: e.target.checked })}
                    style={{ accentColor: '#e11d48' }}
                  />
                  <span>Только записи текущего пользователя</span>
                </label>
              </>
            )}

            {/* 14. CHANNEL POST */}
            {selectedNode.type === 'channel_post' && (
              <>
                <div>
                  <label style={labelStyle}>Целевой канал (@channel или -100...)</label>
                  <input
                    className="soar-input"
                    placeholder="@drendor_news"
                    value={selectedNode.data.channel_target || ''}
                    onChange={(e) => onUpdateNodeData({ channel_target: e.target.value })}
                  />
                </div>

                <div>
                  <label style={labelStyle}>Режим публикации</label>
                  <select
                    className="soar-select"
                    value={selectedNode.data.post_mode || 'moderation'}
                    onChange={(e) =>
                      onUpdateNodeData({ post_mode: e.target.value as 'moderation' | 'direct' })
                    }
                  >
                    <option value="moderation">Предложка (модерация админа)</option>
                    <option value="direct">Прямой пост в @канал</option>
                  </select>
                </div>

                <div>
                  <label style={labelStyle}>Кнопка под постом</label>
                  <input
                    className="soar-input"
                    placeholder="Предложить новость"
                    value={selectedNode.data.channel_button_text || ''}
                    onChange={(e) => onUpdateNodeData({ channel_button_text: e.target.value })}
                  />
                </div>
              </>
            )}
          </>
        )}

        {/* ================================================================ */}
        {/* SUB-TAB 3: DEDICATED CLEAN PREMIUM EMOJI PACK PICKER             */}
        {/* ================================================================ */}
        {subTab === 'emoji' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
              Вставьте ссылку на любой Telegram Emoji Pack — клик по эмодзи сразу добавит{' '}
              <code>&lt;tg-emoji&gt;</code> в текст кубика.
            </div>

            <form onSubmit={onLoadEmojiPack} style={{ display: 'flex', gap: 6 }}>
              <input
                className="soar-input"
                style={{ padding: '8px 11px', fontSize: 13 }}
                placeholder="https://t.me/addemoji/..."
                value={emojiLink}
                onChange={(e) => setEmojiLink(e.target.value)}
              />
              <button
                type="submit"
                disabled={loadingPack}
                className="btn-pill btn-crimson btn-pill-sm"
                style={{ height: 38, padding: '0 14px', fontSize: 12.5 }}
              >
                {loadingPack ? '...' : 'Открыть'}
              </button>
            </form>

            {emojiPacks.map((pack) => (
              <div
                key={pack.name}
                style={{
                  padding: 12,
                  borderRadius: 14,
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 750,
                    color: 'var(--ink-secondary)',
                    marginBottom: 8,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span>{pack.title}</span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--label-3)' }}>
                    {pack.emojis.length} шт.
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, maxHeight: 420, overflowY: 'auto', paddingRight: 2 }}>
                  {pack.emojis.map((em, eIdx) => (
                    <button
                      key={`${em.custom_emoji_id}_${eIdx}`}
                      type="button"
                      onClick={() => {
                        insertAtCursor(
                          `<tg-emoji emoji-id="${em.custom_emoji_id}">${em.emoji || '✨'}</tg-emoji>`
                        );
                        pushToast(`Вставлен эмодзи ${em.emoji || '✨'}`);
                      }}
                      title={`Вставить ${em.emoji} · ID ${em.custom_emoji_id}`}
                      style={{
                        height: 38,
                        borderRadius: 10,
                        border: '1px solid var(--border)',
                        background: 'var(--bg-elevated)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 19,
                      }}
                    >
                      <EmojiThumb emoji={em} size={24} />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* FULLSCREEN DISTRACTION-FREE TEXT EDITOR MODAL (820px wide!)       */}
      {/* ================================================================= */}
      {fullscreenOpen && primaryMeta?.field && (
        <div className="modal-backdrop" onClick={() => setFullscreenOpen(false)}>
          <div
            className="soar-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 860,
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: '1.5px solid var(--border-strong)',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '16px 22px',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="apple-icon-squircle" style={{ width: 32, height: 32, borderRadius: 9 }}>
                  <KubaiIcon name={getModuleIconName(selectedNode.type)} size={17} />
                </span>
                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border)',
                    color: 'var(--ink-secondary)',
                    fontSize: 11.5,
                    fontWeight: 750,
                  }}
                >
                  {meta.badge}
                </span>
                <strong style={{ fontSize: 15.5 }}>
                  {selectedNode.data.label || meta.title} — {primaryMeta.label}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => setFullscreenOpen(false)}
                className="btn-pill btn-crimson btn-pill-sm"
                style={{ height: 34, padding: '0 14px', fontSize: 12.5 }}
              >
                <X size={14} /> Готово
              </button>
            </div>

            {/* Modal Split Body: Left Editor + Right Live Telegram Preview */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: 22,
                display: 'grid',
                gridTemplateColumns: primaryMeta.showTelegramPreview ? '1.35fr 1fr' : '1fr',
                gap: 20,
                minHeight: 420,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '7px 10px',
                    borderRadius: 12,
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <button
                      type="button"
                      onClick={() => insertAtCursor('', ['<b>', '</b>'], true)}
                      style={toolbarBtnStyle}
                    >
                      <Bold size={13} /> Жирный
                    </button>
                    <button
                      type="button"
                      onClick={() => insertAtCursor('', ['<tg-spoiler>', '</tg-spoiler>'], true)}
                      style={toolbarBtnStyle}
                    >
                      <EyeOff size={13} /> Спойлер
                    </button>
                    <button
                      type="button"
                      onClick={() => insertAtCursor('', ['<blockquote>', '</blockquote>'], true)}
                      style={toolbarBtnStyle}
                    >
                      <Quote size={13} /> Цитата
                    </button>
                    <button
                      type="button"
                      onClick={() => insertAtCursor(primaryMeta.varChip.snippet, undefined, true)}
                      style={toolbarBtnStyle}
                    >
                      {primaryMeta.varChip.label}
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <select
                      value={copyTone}
                      onChange={(e) => setCopyTone(e.target.value as AITone)}
                      style={{
                        height: 29,
                        borderRadius: 8,
                        border: '1px solid var(--border-strong)',
                        background: 'var(--bg-elevated)',
                        color: 'var(--ink)',
                        fontSize: 12,
                        fontWeight: 650,
                        padding: '0 8px',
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
                      disabled={copywriting}
                      onClick={handleCopywriteAI}
                      className="btn-pill btn-soft btn-pill-sm"
                      style={{ height: 29, padding: '0 11px', fontSize: 12 }}
                    >
                      <Sparkles size={12.5} />
                      <span>{copywriting ? 'Пишем...' : 'Тест-текст (ИИ)'}</span>
                    </button>
                  </div>
                </div>

                <textarea
                  ref={modalTextareaRef}
                  className="ide-textarea-lg"
                  style={{ flex: 1, minHeight: 360, fontSize: 15, lineHeight: 1.6 }}
                  placeholder={primaryMeta.placeholder}
                  value={primaryValue}
                  onChange={(e) =>
                    onUpdateNodeData({ [primaryMeta.field!]: e.target.value })
                  }
                />
              </div>

              {primaryMeta.showTelegramPreview && (
                <div
                  style={{
                    borderRadius: 18,
                    background: '#140e11',
                    color: '#f9f5f6',
                    padding: 18,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 750, color: '#fda4af' }}>
                    LIVE-ПРЕВЬЮ В TELEGRAM
                  </div>
                  <div
                    style={{
                      padding: '13px 15px',
                      borderRadius: '16px 16px 16px 4px',
                      background: '#24191e',
                      border: '1px solid rgba(255,255,255,0.08)',
                      fontSize: 14,
                      lineHeight: 1.55,
                    }}
                  >
                    <RichTelegramText html={primaryValue || 'Пустое сообщение...'} emojiLookup={emojiLookup} />
                  </div>
                  {selectedNode.type === 'message' &&
                    (selectedNode.data.buttons || []).length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {(selectedNode.data.buttons || []).map((b) => {
                          const em = b.icon_custom_emoji_id ? emojiLookup[b.icon_custom_emoji_id] : undefined;
                          const bg =
                            b.style === 'primary'
                              ? 'rgba(0, 141, 242, 0.85)'
                              : b.style === 'success'
                              ? 'rgba(48, 209, 88, 0.82)'
                              : b.style === 'danger'
                              ? 'rgba(225, 29, 72, 0.85)'
                              : 'rgba(255,255,255,0.12)';
                          return (
                            <div
                              key={b.id}
                              style={{
                                padding: '8px 12px',
                                borderRadius: 10,
                                background: bg,
                                color: '#ffffff',
                                textAlign: 'center',
                                fontSize: 12.5,
                                fontWeight: 650,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 6,
                              }}
                            >
                              {em?.thumb_url ? (
                                <img src={em.thumb_url} alt={em.emoji} style={{ width: 16, height: 16, objectFit: 'contain' }} />
                              ) : b.icon_emoji ? (
                                <span>{b.icon_emoji}</span>
                              ) : null}
                              <span>{b.text}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 11.5,
  fontWeight: 750,
  color: 'var(--ink-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.03em',
  marginBottom: 6,
};

const checkboxLabelStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
};

const toolbarBtnStyle: React.CSSProperties = {
  height: 27,
  padding: '0 8px',
  borderRadius: 8,
  border: '1px solid var(--border)',
  background: 'var(--bg-elevated)',
  color: 'var(--ink)',
  fontSize: 11.5,
  fontWeight: 700,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
};
