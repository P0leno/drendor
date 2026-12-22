import React, { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { FlowNodeType } from '../../api/types';
import { getModuleIconName, KubaiIcon } from '../KubaiIcon';
import { BLOCK_CATEGORIES, NODE_META } from './flowMeta';

interface ModulesPanelProps {
  onAddModule: (type: FlowNodeType) => void;
  editorMode: 'canvas' | 'simple';
}

const SHORT_GROUP_LABELS: Record<string, string> = {
  commands: 'Логика',
  messages: 'Сообщения',
  payments: 'Оплата',
  data: 'БД и CRM',
  integrations: 'Каналы и ИИ',
};

export const ModulesPanel: React.FC<ModulesPanelProps> = ({
  onAddModule,
  editorMode,
}) => {
  const [query, setQuery] = useState<string>('');
  const [activeCat, setActiveCat] = useState<string>('all');

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BLOCK_CATEGORIES.filter((g) => activeCat === 'all' || g.id === activeCat)
      .map((group) => {
        const types = group.types.filter((t) => {
          if (!q) return true;
          const m = NODE_META[t];
          return (
            m.title.toLowerCase().includes(q) ||
            m.badge.toLowerCase().includes(q) ||
            m.hint4.toLowerCase().includes(q) ||
            group.title.toLowerCase().includes(q) ||
            t.toLowerCase().includes(q)
          );
        });
        return { ...group, types };
      })
      .filter((g) => g.types.length > 0);
  }, [query, activeCat]);

  const handleDragStart = (e: React.DragEvent, type: FlowNodeType) => {
    e.dataTransfer.setData('application/drendor-node-type', type);
    e.dataTransfer.setData('text/plain', type);
    e.dataTransfer.effectAllowed = 'move';
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* Compact Search + Category Pills */}
      <div
        style={{
          padding: '10px 12px 9px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          flexShrink: 0,
        }}
      >
        <div style={{ position: 'relative' }}>
          <Search
            size={13.5}
            color="var(--ink-muted)"
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              pointerEvents: 'none',
            }}
          />
          <input
            className="soar-input"
            style={{
              padding: '7px 30px 7px 30px',
              fontSize: 12.5,
              borderRadius: 11,
            }}
            placeholder="Поиск модуля (оплата, БД, ИИ, канал)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Очистить поиск"
              style={{
                position: 'absolute',
                right: 7,
                top: '50%',
                transform: 'translateY(-50%)',
                border: 'none',
                background: 'transparent',
                color: 'var(--ink-muted)',
                cursor: 'pointer',
                display: 'inline-flex',
                padding: 3,
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Fast 1-Click Category Filter Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {[{ id: 'all', label: 'Все' }, ...BLOCK_CATEGORIES.map((g) => ({
            id: g.id,
            label: SHORT_GROUP_LABELS[g.id] || g.title,
          }))].map((cat) => {
            const active = activeCat === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCat(cat.id)}
                style={{
                  height: 25,
                  padding: '0 9px',
                  borderRadius: 999,
                  border: active
                    ? '1px solid var(--crimson-500)'
                    : '1px solid var(--border)',
                  background: active ? 'var(--crimson-soft)' : 'transparent',
                  color: active ? 'var(--crimson-600)' : 'var(--ink-secondary)',
                  fontSize: 11.5,
                  fontWeight: active ? 650 : 550,
                  cursor: 'pointer',
                  transition: 'all 0.14s ease',
                }}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Clean Module List */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '10px 12px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        {filteredGroups.length === 0 ? (
          <div
            style={{
              padding: 22,
              borderRadius: 13,
              background: 'var(--bg-muted)',
              border: '1px solid var(--border)',
              textAlign: 'center',
              color: 'var(--ink-muted)',
              fontSize: 12.5,
            }}
          >
            Ничего не найдено по «{query}»
          </div>
        ) : (
          filteredGroups.map((group) => (
            <section key={group.id} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--ink-muted)',
                  letterSpacing: '0.02em',
                  paddingLeft: 2,
                }}
              >
                {group.title}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {group.types.map((type) => {
                  const meta = NODE_META[type];
                  return (
                    <div
                      key={type}
                      role="button"
                      tabIndex={0}
                      draggable={editorMode === 'canvas'}
                      onDragStart={(e) => handleDragStart(e, type)}
                      onClick={() => onAddModule(type)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onAddModule(type);
                        }
                      }}
                      className="module-drag-card"
                      style={{ padding: '7px 9px', borderRadius: 12 }}
                      title={
                        editorMode === 'canvas'
                          ? `Кликните или перетащите «${meta.title}» на холст`
                          : `Добавить шаг «${meta.title}»`
                      }
                    >
                      <div
                        className="apple-icon-squircle"
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 9,
                        }}
                      >
                        <KubaiIcon name={getModuleIconName(type)} size={17} />
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 12.5,
                            fontWeight: 650,
                            color: 'var(--ink)',
                            lineHeight: 1.25,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {meta.title}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--ink-muted)',
                            marginTop: 1,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {meta.hint4}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onAddModule(type);
                        }}
                        className="module-drag-add-btn"
                        style={{ width: 26, height: 26, borderRadius: 8 }}
                        aria-label={`Добавить ${meta.title}`}
                        title="Добавить на холст"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
};
