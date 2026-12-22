import React from 'react';
import { ArrowRight, Copy, Plus, Trash2 } from 'lucide-react';
import {
  CryptoAsset,
  FlowButton,
  FlowEdge,
  FlowGraph,
  FlowNode,
  FlowNodeType,
} from '../../api/types';
import { getModuleIconName, KubaiIcon } from '../KubaiIcon';
import {
  ARROW_COLOR_PRESETS,
  BLOCK_CATEGORIES,
  computeBfsAutoLayout,
  createDefaultFlowNode,
  getNodeOutputPorts,
  NODE_META,
} from './flowMeta';

interface SimpleStepsEditorProps {
  flow: FlowGraph;
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
  onChangeFlow: (nextFlow: FlowGraph) => void;
}

export const SimpleStepsEditor: React.FC<SimpleStepsEditorProps> = ({
  flow,
  selectedNodeId,
  onSelectNode,
  onChangeFlow,
}) => {
  const updateNodeData = (nodeId: string, patch: Partial<FlowNode['data']>) => {
    onChangeFlow({
      ...flow,
      nodes: flow.nodes.map((n) =>
        n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n
      ),
    });
  };

  const findEdge = (source: string, handle: string): FlowEdge | undefined =>
    flow.edges.find((e) => e.source === source && (e.sourceHandle || 'out') === handle);

  const handleSetTarget = (
    sourceNode: FlowNode,
    handle: string,
    portColor: string,
    value: string
  ) => {
    // Remove old edge if disconnected
    if (!value) {
      onChangeFlow({
        ...flow,
        edges: flow.edges.filter(
          (e) => !(e.source === sourceNode.id && (e.sourceHandle || 'out') === handle)
        ),
      });
      return;
    }

    // Create new step right from dropdown (`new:message`, `new:payment`, etc.)
    if (value.startsWith('new:')) {
      const newType = value.slice(4) as FlowNodeType;
      const created = createDefaultFlowNode(newType, {
        x: sourceNode.position.x + 390,
        y: sourceNode.position.y + 40,
      });
      const existing = findEdge(sourceNode.id, handle);
      const nextEdges: FlowEdge[] = [
        ...flow.edges.filter(
          (e) => !(e.source === sourceNode.id && (e.sourceHandle || 'out') === handle)
        ),
        {
          id: `e_${Date.now().toString(36)}`,
          source: sourceNode.id,
          sourceHandle: handle,
          target: created.id,
          color: existing?.color || portColor || '#E11D48',
          pathStyle: 'smoothstep',
          strokeWidth: 2.5,
        },
      ];
      const nextFlow = computeBfsAutoLayout({
        nodes: [...flow.nodes, created],
        edges: nextEdges,
      });
      onChangeFlow(nextFlow);
      onSelectNode(created.id);
      return;
    }

    // Connect to existing target nodeId
    const existing = findEdge(sourceNode.id, handle);
    const nextEdges: FlowEdge[] = [
      ...flow.edges.filter(
        (e) => !(e.source === sourceNode.id && (e.sourceHandle || 'out') === handle)
      ),
      {
        id: existing?.id || `e_${Date.now().toString(36)}`,
        source: sourceNode.id,
        sourceHandle: handle,
        target: value,
        color: existing?.color || portColor || '#E11D48',
        pathStyle: existing?.pathStyle || 'smoothstep',
        animated: existing?.animated,
        label: existing?.label,
        strokeWidth: existing?.strokeWidth || 2.5,
      },
    ];
    onChangeFlow({ ...flow, edges: nextEdges });
  };

  const cycleEdgeColor = (edge: FlowEdge) => {
    const idx = ARROW_COLOR_PRESETS.findIndex(
      (c) => c.hex.toLowerCase() === (edge.color || '#e11d48').toLowerCase()
    );
    const nextHex = ARROW_COLOR_PRESETS[(idx + 1) % ARROW_COLOR_PRESETS.length].hex;
    onChangeFlow({
      ...flow,
      edges: flow.edges.map((e) => (e.id === edge.id ? { ...e, color: nextHex } : e)),
    });
  };

  const handleDuplicate = (node: FlowNode) => {
    const clone: FlowNode = {
      ...node,
      id: `n_${node.type}_${Date.now().toString(36)}`,
      position: { x: node.position.x + 60, y: node.position.y + 80 },
      data: {
        ...JSON.parse(JSON.stringify(node.data)),
        label: `${node.data.label || NODE_META[node.type].title} (копия)`,
      },
    };
    onChangeFlow({ ...flow, nodes: [...flow.nodes, clone] });
    onSelectNode(clone.id);
  };

  const handleDelete = (nodeId: string) => {
    onChangeFlow({
      nodes: flow.nodes.filter((n) => n.id !== nodeId),
      edges: flow.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
    });
  };

  const handleAddStep = (type: FlowNodeType) => {
    const created = createDefaultFlowNode(type, {
      x: 420,
      y: 120 + flow.nodes.length * 160,
    });
    const nextFlow = computeBfsAutoLayout({
      ...flow,
      nodes: [...flow.nodes, created],
    });
    onChangeFlow(nextFlow);
    onSelectNode(created.id);
  };

  return (
    <div
      style={{
        flex: 1,
        overflowY: 'auto',
        padding: '24px 28px 64px',
        background: 'var(--bg)',
      }}
    >
      <div style={{ maxWidth: 860, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Calm Minimal Step Mode Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '4px 2px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span className="apple-icon-squircle" style={{ width: 32, height: 32, borderRadius: 9 }}>
              <KubaiIcon name="ui-modules" size={16} />
            </span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>Пошаговый редактор</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                Все изменения автоматически синхронизируются с Холстом
              </div>
            </div>
          </div>
          <span style={{ fontSize: 12.5, fontWeight: 650, color: 'var(--ink-muted)' }}>
            {flow.nodes.length} шагов
          </span>
        </div>

        {/* Ordered Step Cards */}
        {flow.nodes.map((node, idx) => {
          const meta = NODE_META[node.type];
          const ports = getNodeOutputPorts(node);
          const isSelected = selectedNodeId === node.id;

          return (
            <div
              key={node.id}
              onClick={() => onSelectNode(node.id)}
              className="soar-card"
              style={{
                padding: 22,
                border: isSelected ? '2px solid var(--crimson-500)' : '1px solid var(--border-strong)',
              }}
            >
              {/* Step Header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBottom: 14,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, flex: 1 }}>
                  <span
                    className={`apple-icon-squircle ${isSelected ? 'active' : ''}`}
                    style={{ width: 34, height: 34 }}
                  >
                    <KubaiIcon name={getModuleIconName(node.type)} size={18} />
                  </span>
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: 999,
                      background: 'var(--bg-subtle)',
                      color: 'var(--ink-secondary)',
                      fontWeight: 750,
                      fontSize: 12,
                    }}
                  >
                    Шаг {idx + 1}
                  </span>
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: 999,
                      background: isSelected ? 'var(--crimson-soft)' : 'var(--bg-muted)',
                      border: '1px solid var(--border)',
                      color: isSelected ? 'var(--crimson-600)' : 'var(--ink-secondary)',
                      fontWeight: 750,
                      fontSize: 12,
                    }}
                  >
                    {meta.badge}
                  </span>
                  <input
                    className="soar-input"
                    style={{ maxWidth: 280, padding: '6px 10px', fontWeight: 750, fontSize: 14 }}
                    value={node.data.label || meta.title}
                    onChange={(e) => updateNodeData(node.id, { label: e.target.value })}
                  />
                </div>

                {node.type !== 'start' && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleDuplicate(node);
                      }}
                      className="btn-pill btn-surface btn-pill-sm"
                      style={{ height: 32, padding: '0 10px', fontSize: 12 }}
                    >
                      <Copy size={13} /> Копия
                    </button>
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleDelete(node.id);
                      }}
                      className="btn-pill btn-surface btn-pill-sm"
                      style={{ height: 32, padding: '0 10px', fontSize: 12, color: '#e11d48' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
              </div>

              {/* Inline Primary Field Editor */}
              {node.type === 'message' && (
                <div style={{ marginBottom: 14 }}>
                  <textarea
                    rows={2}
                    className="soar-textarea"
                    value={node.data.text || ''}
                    onChange={(e) => updateNodeData(node.id, { text: e.target.value })}
                    placeholder="Текст сообщения..."
                  />
                  <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {(node.data.buttons || []).map((btn, bIdx) => (
                      <div
                        key={btn.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '4px 8px',
                          borderRadius: 10,
                          background: 'var(--bg-muted)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <input
                          value={btn.text}
                          onChange={(e) => {
                            const nextBtns: FlowButton[] = [...(node.data.buttons || [])];
                            nextBtns[bIdx] = { ...btn, text: e.target.value };
                            updateNodeData(node.id, { buttons: nextBtns });
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--ink)',
                            fontSize: 12.5,
                            fontWeight: 700,
                            width: 150,
                            outline: 'none',
                          }}
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        updateNodeData(node.id, {
                          buttons: [
                            ...(node.data.buttons || []),
                            { id: `b_${Date.now().toString(36)}`, text: 'Новая кнопка', kind: 'next' },
                          ],
                        })
                      }
                      className="btn-pill btn-soft btn-pill-sm"
                      style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                    >
                      + Добавить кнопку
                    </button>
                  </div>
                </div>
              )}

              {node.type === 'input' && (
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10, marginBottom: 14 }}>
                  <input
                    className="soar-input"
                    value={node.data.prompt_text || ''}
                    onChange={(e) => updateNodeData(node.id, { prompt_text: e.target.value })}
                    placeholder="Текст вопроса пользователю..."
                  />
                  <input
                    className="soar-input"
                    value={node.data.variable || 'answer'}
                    onChange={(e) => updateNodeData(node.id, { variable: e.target.value })}
                    placeholder="Имя переменной"
                  />
                </div>
              )}

              {node.type === 'payment' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 0.9fr 0.9fr 0.9fr 0.9fr', gap: 8, marginBottom: 14 }}>
                  <input
                    className="soar-input"
                    value={node.data.product_title || ''}
                    onChange={(e) => updateNodeData(node.id, { product_title: e.target.value })}
                    placeholder="Название товара"
                  />
                  <input
                    type="number"
                    className="soar-input"
                    value={node.data.stars_amount ?? 99}
                    onChange={(e) => updateNodeData(node.id, { stars_amount: Number(e.target.value) })}
                    placeholder="Stars ⭐"
                  />
                  <input
                    className="soar-input"
                    value={node.data.crypto_amount ?? '2.5'}
                    onChange={(e) => updateNodeData(node.id, { crypto_amount: e.target.value })}
                    placeholder="Крипто"
                  />
                  <select
                    className="soar-select"
                    value={node.data.crypto_asset || 'USDT'}
                    onChange={(e) =>
                      updateNodeData(node.id, { crypto_asset: e.target.value as CryptoAsset })
                    }
                  >
                    <option value="USDT">USDT</option>
                    <option value="TON">TON</option>
                    <option value="BTC">BTC</option>
                    <option value="NOT">NOT</option>
                    <option value="TRX">TRX</option>
                  </select>
                  <input
                    type="number"
                    className="soar-input"
                    value={node.data.rub_amount ?? 199}
                    onChange={(e) => updateNodeData(node.id, { rub_amount: Number(e.target.value) })}
                    placeholder="Рубли ₽"
                  />
                </div>
              )}

              {node.type === 'delay' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <span style={{ fontSize: 13, fontWeight: 650 }}>Ждать секунд:</span>
                  <input
                    type="number"
                    min={1}
                    className="soar-input"
                    style={{ width: 110 }}
                    value={node.data.delay_seconds ?? 5}
                    onChange={(e) => updateNodeData(node.id, { delay_seconds: Number(e.target.value) })}
                  />
                </div>
              )}

              {node.type === 'db_action' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.2fr', gap: 10, marginBottom: 14 }}>
                  <input
                    className="soar-input"
                    value={node.data.db_table || 'submissions'}
                    onChange={(e) => updateNodeData(node.id, { db_table: e.target.value })}
                    placeholder="Таблица (submissions)"
                  />
                  <select
                    className="soar-select"
                    value={node.data.db_op || 'insert'}
                    onChange={(e) =>
                      updateNodeData(node.id, {
                        db_op: e.target.value as 'insert' | 'find_latest' | 'count',
                      })
                    }
                  >
                    <option value="insert">Записать</option>
                    <option value="find_latest">Прочитать в {'{db_result}'}</option>
                    <option value="count">Посчитать</option>
                  </select>
                  <input
                    className="soar-input"
                    value={node.data.db_field_value || '{user_answer}'}
                    onChange={(e) => updateNodeData(node.id, { db_field_value: e.target.value })}
                    placeholder="{user_answer}"
                  />
                </div>
              )}

              {node.type === 'channel_post' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
                  <input
                    className="soar-input"
                    value={node.data.channel_target || '@drendor_news'}
                    onChange={(e) => updateNodeData(node.id, { channel_target: e.target.value })}
                    placeholder="@канал"
                  />
                  <select
                    className="soar-select"
                    value={node.data.post_mode || 'moderation'}
                    onChange={(e) =>
                      updateNodeData(node.id, {
                        post_mode: e.target.value as 'moderation' | 'direct',
                      })
                    }
                  >
                    <option value="moderation">Через модерацию админа</option>
                    <option value="direct">Сразу публиковать в канал</option>
                  </select>
                </div>
              )}

              {/* Branch Routing Dropdowns: Куда ведёт кнопка / ветка */}
              <div
                style={{
                  padding: 12,
                  borderRadius: 14,
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--ink-muted)' }}>
                  КУДА ВЕДУТ КНОПКИ И ВЕТКИ ЭТОГО ШАГА:
                </div>

                {ports.map((port) => {
                  const edge = findEdge(node.id, port.handle);
                  return (
                    <div
                      key={port.handle}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 190 }}>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            background: port.color,
                            display: 'inline-block',
                          }}
                        />
                        <span style={{ fontSize: 13, fontWeight: 700 }}>{port.label}</span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, maxWidth: 420 }}>
                        <ArrowRight size={15} color={edge?.color || 'var(--ink-muted)'} />
                        <select
                          className="soar-select"
                          style={{ padding: '7px 10px', fontSize: 13, fontWeight: 650 }}
                          value={edge?.target || ''}
                          onChange={(e) =>
                            handleSetTarget(node, port.handle, port.color, e.target.value)
                          }
                        >
                          <option value="">— Не подключено —</option>
                          <optgroup label="Существующие шаги сценария">
                            {flow.nodes
                              .filter((target) => target.id !== node.id && target.type !== 'start')
                              .map((target) => {
                                const tIdx = flow.nodes.findIndex((x) => x.id === target.id);
                                return (
                                  <option key={target.id} value={target.id}>
                                    Шаг {tIdx + 1}: [{NODE_META[target.type].badge}]{' '}
                                    {target.data.label || NODE_META[target.type].title}
                                  </option>
                                );
                              })}
                          </optgroup>
                          <optgroup label="+ Создать и сразу подключить новый шаг">
                            <option value="new:message">+ Новый шаг: Сообщение + Медиа</option>
                            <option value="new:input">+ Новый шаг: Вопрос / Анкета</option>
                            <option value="new:db_action">+ Новый шаг: База данных бота</option>
                            <option value="new:channel_post">+ Новый шаг: Пост в канал / Предложка</option>
                            <option value="new:payment">+ Новый шаг: Оплата (Stars / Крипто / СБП)</option>
                            <option value="new:delivery">+ Новый шаг: Автовыдача товаров</option>
                            <option value="new:condition">+ Новый шаг: Условие Да / Нет</option>
                            <option value="new:delay">+ Новый шаг: Таймер / Пауза</option>
                            <option value="new:ai">+ Новый шаг: ИИ-Агент (API)</option>
                          </optgroup>
                        </select>

                        {edge && (
                          <button
                            type="button"
                            onClick={() => cycleEdgeColor(edge)}
                            title="Сменить цвет этой стрелочки"
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: '50%',
                              border: '2px solid #ffffff',
                              boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
                              background: edge.color || '#E11D48',
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Add New Step Bar */}
        <div className="soar-card" style={{ padding: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 10 }}>
            <Plus size={14} style={{ verticalAlign: -2 }} /> Добавить новый шаг в сценарий:
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {BLOCK_CATEGORIES.flatMap((c) => c.types)
              .filter((t) => t !== 'start')
              .map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleAddStep(t)}
                  className="btn-pill btn-surface btn-pill-sm"
                  style={{ height: 36, fontSize: 12.5, padding: '0 13px', gap: 7 }}
                >
                  <KubaiIcon name={getModuleIconName(t)} size={16} />
                  <span>{NODE_META[t].title}</span>
                </button>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
};
