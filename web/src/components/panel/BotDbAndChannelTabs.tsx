import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  EyeOff,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import { BotChannelPost, BotDbTable } from '../../api/types';
import { useToast } from '../../context/ToastContext';
import { KubaiIcon } from '../KubaiIcon';
import { RichTelegramText } from '../RichTelegramText';

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Tab: 🗄 База данных бота (Airtable / Notion style visual table viewer & editor)
 */
export const BotDatabaseTab: React.FC<{ botId: string; botUsername: string }> = ({
  botId,
  botUsername,
}) => {
  const { pushToast } = useToast();
  const [tables, setTables] = useState<BotDbTable[]>([]);
  const [activeTableName, setActiveTableName] = useState<string>('submissions');
  const [loading, setLoading] = useState<boolean>(true);

  // Create new table inline
  const [newTableInput, setNewTableInput] = useState<string>('');
  const [customCols, setCustomCols] = useState<string[]>([]);
  const [newColInput, setNewColInput] = useState<string>('');
  const [draftRow, setDraftRow] = useState<Record<string, string>>({});
  const [inserting, setInserting] = useState<boolean>(false);

  const fetchDb = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.getBotDb(botId);
      setTables(list);
      if (list.length > 0 && !list.some((t) => t.name === activeTableName)) {
        setActiveTableName(list[0].name);
      }
    } catch {
      setTables([
        {
          name: 'submissions',
          row_count: 0,
          columns: ['author', 'text', 'status'],
          rows: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  }, [botId, activeTableName]);

  useEffect(() => {
    fetchDb();
  }, [fetchDb]);

  const activeTable: BotDbTable = useMemo(() => {
    const found = tables.find((t) => t.name === activeTableName);
    if (found) return found;
    return {
      name: activeTableName || 'submissions',
      row_count: 0,
      columns: ['author', 'text', 'status'],
      rows: [],
    };
  }, [tables, activeTableName]);

  const columns = useMemo(() => {
    const set = new Set<string>(activeTable.columns.length ? activeTable.columns : ['text']);
    for (const r of activeTable.rows) {
      for (const k of Object.keys(r.data || {})) set.add(k);
    }
    for (const c of customCols) set.add(c);
    return Array.from(set);
  }, [activeTable, customCols]);

  const handleCreateTable = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTableInput.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!clean) return;
    if (!tables.some((t) => t.name === clean)) {
      setTables((prev) => [
        ...prev,
        { name: clean, row_count: 0, columns: ['title', 'value', 'status'], rows: [] },
      ]);
    }
    setActiveTableName(clean);
    setCustomCols([]);
    setNewTableInput('');
    pushToast(`Открыта таблица «${clean}» — добавьте первую запись`);
  };

  const handleInsertRow = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Record<string, string> = {};
    for (const col of columns) {
      payload[col] = draftRow[col] || '';
    }
    if (Object.values(payload).every((v) => !v.trim())) {
      pushToast('Заполните хотя бы одно поле новой строки', 'info');
      return;
    }
    setInserting(true);
    try {
      await api.insertBotDbRow(botId, activeTable.name, payload);
      setDraftRow({});
      pushToast(`Строка добавлена в таблицу «${activeTable.name}»!`);
      await fetchDb();
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка записи в таблицу', 'error');
    } finally {
      setInserting(false);
    }
  };

  const handleUpdateCell = async (
    rowId: string,
    existingData: Record<string, string>,
    col: string,
    val: string
  ) => {
    if ((existingData[col] || '') === val) return;
    const nextData = { ...existingData, [col]: val };
    try {
      await api.updateBotDbRow(botId, activeTable.name, rowId, nextData);
      setTables((prev) =>
        prev.map((t) =>
          t.name === activeTable.name
            ? {
                ...t,
                rows: t.rows.map((r) => (r.id === rowId ? { ...r, data: nextData } : r)),
              }
            : t
        )
      );
    } catch {
      // ignore
    }
  };

  const handleDeleteRow = async (rowId: string) => {
    try {
      await api.deleteBotDbRow(botId, activeTable.name, rowId);
      setTables((prev) =>
        prev.map((t) =>
          t.name === activeTable.name
            ? {
                ...t,
                row_count: Math.max(0, t.row_count - 1),
                rows: t.rows.filter((r) => r.id !== rowId),
              }
            : t
        )
      );
      pushToast('Строка удалена', 'info');
    } catch (err: any) {
      pushToast(err?.message || 'Не удалось удалить строку', 'error');
    }
  };

  const handleExportJson = () => {
    downloadTextFile(
      `${botUsername}_${activeTable.name}.json`,
      JSON.stringify(activeTable.rows, null, 2),
      'application/json;charset=utf-8'
    );
    pushToast('JSON выгружен');
  };

  const handleExportCsv = () => {
    const header = ['id', 'user_name', ...columns, 'created_at'];
    const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      header.map(esc).join(','),
      ...activeTable.rows.map((r) =>
        [
          r.id,
          r.user_name || String(r.user_tg_id || ''),
          ...columns.map((c) => r.data?.[c] ?? ''),
          r.created_at,
        ]
          .map(esc)
          .join(',')
      ),
    ];
    downloadTextFile(
      `${botUsername}_${activeTable.name}.csv`,
      lines.join('\n'),
      'text/csv;charset=utf-8'
    );
    pushToast('CSV таблица скачана');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top Bar: Table Switcher + New Table + Export JSON/CSV */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Database size={18} color="#e11d48" />
          {(tables.length > 0
            ? tables
            : [{ name: 'submissions', row_count: 0, columns: [], rows: [] }]
          ).map((tbl) => {
            const active = tbl.name === activeTable.name;
            return (
              <button
                key={tbl.name}
                type="button"
                onClick={() => {
                  setActiveTableName(tbl.name);
                  setCustomCols([]);
                }}
                style={{
                  padding: '7px 14px',
                  borderRadius: 999,
                  border: active ? '1.5px solid #e11d48' : '1px solid var(--border-strong)',
                  background: active ? 'var(--crimson-soft)' : 'var(--bg-muted)',
                  color: active ? 'var(--crimson-600)' : 'var(--ink)',
                  fontSize: 12.5,
                  fontWeight: 750,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <KubaiIcon name="ui-database" size={14} />
                <span>
                  {tbl.name} ({tbl.rows.length})
                </span>
              </button>
            );
          })}

          <form onSubmit={handleCreateTable} style={{ display: 'inline-flex', gap: 5 }}>
            <input
              className="soar-input"
              style={{ width: 145, height: 33, padding: '0 10px', fontSize: 12 }}
              placeholder="+ Новая таблица"
              value={newTableInput}
              onChange={(e) => setNewTableInput(e.target.value)}
            />
            {newTableInput.trim() && (
              <button type="submit" className="btn-pill btn-crimson btn-pill-sm" style={{ height: 33, padding: '0 10px' }}>
                Создать
              </button>
            )}
          </form>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleExportCsv}
            className="btn-pill btn-surface btn-pill-sm"
            style={{ height: 34, fontSize: 12 }}
          >
            <Download size={13} /> CSV
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="btn-pill btn-surface btn-pill-sm"
            style={{ height: 34, fontSize: 12 }}
          >
            <Download size={13} /> JSON
          </button>
          <button
            type="button"
            onClick={fetchDb}
            className="btn-pill btn-surface btn-pill-sm"
            style={{ height: 34, padding: '0 10px' }}
            title="Обновить таблицу"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* Add Row Bar */}
      <form
        onSubmit={handleInsertRow}
        style={{
          padding: 14,
          borderRadius: 16,
          background: 'var(--bg-muted)',
          border: '1px solid var(--border)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
        }}
      >
        {columns.map((col) => (
          <input
            key={col}
            className="soar-input"
            style={{ flex: '1 1 150px', padding: '8px 11px', fontSize: 12.5, background: 'var(--bg-elevated)' }}
            placeholder={`Поле «${col}»...`}
            value={draftRow[col] || ''}
            onChange={(e) => setDraftRow({ ...draftRow, [col]: e.target.value })}
          />
        ))}

        <div style={{ display: 'inline-flex', gap: 4 }}>
          <input
            className="soar-input"
            style={{ width: 120, padding: '8px 10px', fontSize: 12, background: 'var(--bg-elevated)' }}
            placeholder="+ Колонка"
            value={newColInput}
            onChange={(e) => setNewColInput(e.target.value)}
          />
          {newColInput.trim() && (
            <button
              type="button"
              onClick={() => {
                const c = newColInput.trim().replace(/[^a-zA-Z0-9_а-яА-Я]/g, '');
                if (c) setCustomCols((prev) => [...prev, c]);
                setNewColInput('');
              }}
              className="btn-pill btn-soft btn-pill-sm"
              style={{ height: 35, padding: '0 10px', fontSize: 12 }}
            >
              +
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={inserting}
          className="btn-pill btn-crimson btn-pill-sm"
          style={{ height: 36 }}
        >
          <Plus size={14} /> {inserting ? '...' : 'Добавить строку'}
        </button>
      </form>

      {/* Airtable-like Editable Grid */}
      {loading ? (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-muted)' }}>
          Загрузка таблиц базы данных...
        </div>
      ) : activeTable.rows.length === 0 ? (
        <div
          style={{
            padding: 28,
            borderRadius: 16,
            background: 'var(--bg-muted)',
            textAlign: 'center',
            color: 'var(--ink-secondary)',
            fontSize: 13.5,
          }}
        >
          В таблице <strong>{activeTable.name}</strong> пока нет записей. Добавьте строку выше или подключите кубик <strong>База данных бота</strong> в Конструкторе!
        </div>
      ) : (
        <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 16 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: 'var(--bg-muted)', borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
                <th style={{ padding: '10px 12px', color: 'var(--ink-muted)', fontSize: 11.5 }}>ID</th>
                <th style={{ padding: '10px 12px', color: 'var(--ink-muted)', fontSize: 11.5 }}>ЮЗЕР</th>
                {columns.map((col) => (
                  <th key={col} style={{ padding: '10px 12px', color: 'var(--ink-muted)', fontSize: 11.5, textTransform: 'uppercase' }}>
                    {col}
                  </th>
                ))}
                <th style={{ padding: '10px 12px', color: 'var(--ink-muted)', fontSize: 11.5 }}>ДАТА</th>
                <th style={{ padding: '10px 12px', width: 44 }} />
              </tr>
            </thead>
            <tbody>
              {activeTable.rows.map((row) => (
                <tr key={row.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {row.id}
                  </td>
                  <td style={{ padding: '8px 12px', fontWeight: 650, fontSize: 12.5 }}>
                    {row.user_name || (row.user_tg_id ? `ID ${row.user_tg_id}` : '—')}
                  </td>
                  {columns.map((col) => (
                    <td key={col} style={{ padding: '6px 8px' }}>
                      <input
                        defaultValue={row.data?.[col] || ''}
                        onBlur={(e) => handleUpdateCell(row.id, row.data || {}, col, e.target.value)}
                        style={{
                          width: '100%',
                          minWidth: 120,
                          padding: '5px 8px',
                          borderRadius: 8,
                          border: '1px solid transparent',
                          background: 'transparent',
                          color: 'var(--ink)',
                          fontSize: 13,
                        }}
                        onFocus={(e) => {
                          e.currentTarget.style.borderColor = 'var(--crimson-500)';
                          e.currentTarget.style.background = 'var(--bg-muted)';
                        }}
                      />
                    </td>
                  ))}
                  <td style={{ padding: '8px 12px', fontSize: 11.5, color: 'var(--ink-muted)', whiteSpace: 'nowrap' }}>
                    {new Date(row.created_at).toLocaleString('ru-RU')}
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                    <button
                      type="button"
                      onClick={() => handleDeleteRow(row.id)}
                      style={{ border: 'none', background: 'transparent', color: '#e11d48', cursor: 'pointer' }}
                      title="Удалить строку"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

/**
 * Tab: 📢 Канал и Предложка (Direct Channel Composer + Moderation Queue)
 */
export const BotChannelModerationTab: React.FC<{
  botId: string;
  botUsername: string;
  defaultChannel?: string;
}> = ({ botId, botUsername, defaultChannel }) => {
  const { pushToast } = useToast();

  const [posts, setPosts] = useState<BotChannelPost[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'published' | 'rejected'>('all');
  const [moderatingId, setModeratingId] = useState<string | null>(null);

  // Composer state
  const [channel, setChannel] = useState<string>(defaultChannel || '@drendor_news');
  const [postText, setPostText] = useState<string>(
    '📢 <b>Свежий дайджест канала!</b>\nДелитесь вашими новостями и кейсами через кнопку предложки ниже 👇'
  );
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [btnText, setBtnText] = useState<string>('✍️ Предложить новость');
  const [btnUrl, setBtnUrl] = useState<string>(`https://t.me/${botUsername}`);
  const [publishing, setPublishing] = useState<boolean>(false);

  const fetchChannelPosts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getBotChannelPosts(botId);
      setPosts(res.posts);
      if (res.target_channel && !defaultChannel) {
        setChannel(res.target_channel);
      }
    } catch {
      setPosts([]);
    } finally {
      setLoading(false);
    }
  }, [botId, defaultChannel]);

  useEffect(() => {
    fetchChannelPosts();
  }, [fetchChannelPosts]);

  const handlePublishNow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel.trim() || !postText.trim()) {
      pushToast('Укажите @канал и текст поста', 'error');
      return;
    }
    setPublishing(true);
    try {
      const res = await api.publishBotChannelPost(botId, {
        channel: channel.trim(),
        text: postText.trim(),
        photo_url: photoUrl.trim() || undefined,
        button_text: btnText.trim() || undefined,
        button_url: btnUrl.trim() || undefined,
      });
      if (res.telegram_note) {
        pushToast(res.telegram_note, res.published_live ? 'success' : 'info');
      } else {
        pushToast(`Пост опубликован в ${channel}!`);
      }
      await fetchChannelPosts();
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка публикации в канал', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleModerate = async (
    post: BotChannelPost,
    action: 'approve' | 'approve_anon' | 'reject'
  ) => {
    setModeratingId(post.id);
    try {
      const res = await api.moderateBotChannelPost(botId, post.id, {
        action,
        channel: channel.trim() || post.channel,
      });
      if (res.telegram_note) {
        pushToast(res.telegram_note, res.published_live ? 'success' : 'info');
      } else {
        pushToast(
          action === 'reject'
            ? 'Пост отклонён'
            : action === 'approve_anon'
            ? 'Опубликовано анонимно в канал!'
            : 'Пост одобрен и опубликован в канал!'
        );
      }
      await fetchChannelPosts();
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка модерации поста', 'error');
    } finally {
      setModeratingId(null);
    }
  };

  const visiblePosts = useMemo(() => {
    if (statusFilter === 'all') return posts;
    return posts.filter((p) => p.status === statusFilter);
  }, [posts, statusFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* 1. COMPOSER: ОПУБЛИКОВАТЬ ПОСТ В СВОЙ @КАНАЛ */}
      <form
        onSubmit={handlePublishNow}
        style={{
          padding: 20,
          borderRadius: 18,
          background: 'var(--bg-muted)',
          border: '1px solid var(--border)',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 20,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span className="apple-icon-squircle" style={{ width: 32, height: 32, borderRadius: 9 }}>
              <KubaiIcon name="ui-channel" size={16} />
            </span>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 850 }}>
              Опубликовать пост в свой @канал
            </h3>
          </div>
          <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
            Добавьте <strong>@{botUsername}</strong> в администраторы вашего канала с правом публикации сообщений.
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 8 }}>
            <input
              className="soar-input"
              style={{ background: 'var(--bg-elevated)' }}
              placeholder="@drendor_news"
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
            />
            <input
              className="soar-input"
              style={{ background: 'var(--bg-elevated)' }}
              placeholder="URL фото (необязательно)"
              value={photoUrl}
              onChange={(e) => setPhotoUrl(e.target.value)}
            />
          </div>

          <textarea
            rows={3}
            className="soar-textarea"
            style={{ background: 'var(--bg-elevated)' }}
            value={postText}
            onChange={(e) => setPostText(e.target.value)}
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input
              className="soar-input"
              style={{ background: 'var(--bg-elevated)' }}
              placeholder="Текст кнопки под постом"
              value={btnText}
              onChange={(e) => setBtnText(e.target.value)}
            />
            <input
              className="soar-input"
              style={{ background: 'var(--bg-elevated)' }}
              placeholder="URL кнопки"
              value={btnUrl}
              onChange={(e) => setBtnUrl(e.target.value)}
            />
          </div>

          <button type="submit" disabled={publishing} className="btn-pill btn-crimson btn-pill-sm">
            <Send size={14} />
            <span>{publishing ? 'Публикуем...' : `Опубликовать в ${channel || '@канал'}`}</span>
          </button>
        </div>

        {/* Live Channel Bubble Preview */}
        <div
          style={{
            borderRadius: 18,
            background: '#171115',
            color: '#ffffff',
            padding: 18,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
          }}
        >
          <div style={{ fontSize: 11, color: '#fda4af', fontWeight: 750, marginBottom: 8 }}>
            КАК БУДЕТ ВЫГЛЯДЕТЬ В {channel.toUpperCase()}:
          </div>
          <div
            style={{
              padding: 14,
              borderRadius: 14,
              background: '#261c21',
              border: '1px solid rgba(255,255,255,0.08)',
              fontSize: 13.5,
              lineHeight: 1.48,
            }}
          >
            <RichTelegramText html={postText} />
          </div>
          {btnText && (
            <div
              style={{
                marginTop: 6,
                padding: '8px 12px',
                borderRadius: 10,
                background: 'rgba(255,255,255,0.1)',
                textAlign: 'center',
                fontSize: 12.5,
                fontWeight: 700,
              }}
            >
              {btnText}
            </div>
          )}
        </div>
      </form>

      {/* 2. MODERATION QUEUE */}
      <div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 850, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span className="apple-icon-squircle" style={{ width: 32, height: 32, borderRadius: 9 }}>
              <KubaiIcon name="ui-shield" size={16} />
            </span>
            <span>Очередь предложки подписчиков ({posts.length})</span>
          </h3>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {([
              { id: 'all' as const, label: 'Все' },
              { id: 'pending' as const, label: 'На модерации' },
              { id: 'published' as const, label: 'Опубликованы' },
              { id: 'rejected' as const, label: 'Отклонены' },
            ]).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 999,
                  border: statusFilter === f.id ? '1.5px solid #e11d48' : '1px solid var(--border-strong)',
                  background: statusFilter === f.id ? 'var(--crimson-soft)' : 'var(--bg-muted)',
                  color: statusFilter === f.id ? 'var(--crimson-600)' : 'var(--ink)',
                  fontSize: 12,
                  fontWeight: 750,
                  cursor: 'pointer',
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 20, color: 'var(--ink-muted)' }}>Загрузка очереди предложки...</div>
        ) : visiblePosts.length === 0 ? (
          <div
            style={{
              padding: 26,
              borderRadius: 16,
              background: 'var(--bg-muted)',
              textAlign: 'center',
              color: 'var(--ink-secondary)',
              fontSize: 13.5,
            }}
          >
            В выбранном фильтре нет предложенных постов. Добавьте кубик <strong>Пост в канал / Предложка</strong> в Конструкторе!
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {visiblePosts.map((p) => (
              <div
                key={p.id}
                style={{
                  padding: 16,
                  borderRadius: 16,
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                }}
              >
                <div style={{ flex: 1, minWidth: 250 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                    <span
                      className={`badge-pill ${
                        p.status === 'published'
                          ? 'badge-green'
                          : p.status === 'rejected'
                          ? 'badge-crimson'
                          : 'badge-amber'
                      }`}
                    >
                      {p.status === 'published'
                        ? p.is_anonymous
                          ? 'Опубликовано анонимно'
                          : 'Опубликовано'
                        : p.status === 'rejected'
                        ? 'Отклонено'
                        : 'На проверке'}
                    </span>
                    <strong style={{ fontSize: 13 }}>
                      {p.author_name || 'Подписчик'}{' '}
                      {p.author_username ? `(@${p.author_username})` : ''}
                    </strong>
                    <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>→ {p.channel}</span>
                  </div>

                  <div style={{ fontSize: 14.5, lineHeight: 1.48 }}>
                    <RichTelegramText html={p.text} />
                  </div>
                </div>

                {p.status === 'pending' && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <button
                      type="button"
                      disabled={moderatingId === p.id}
                      onClick={() => handleModerate(p, 'approve')}
                      className="btn-pill btn-crimson btn-pill-sm"
                      style={{ height: 34, padding: '0 12px', fontSize: 12 }}
                    >
                      <CheckCircle2 size={14} /> Опубликовать в канал
                    </button>
                    <button
                      type="button"
                      disabled={moderatingId === p.id}
                      onClick={() => handleModerate(p, 'approve_anon')}
                      className="btn-pill btn-soft btn-pill-sm"
                      style={{ height: 34, padding: '0 12px', fontSize: 12 }}
                    >
                      <EyeOff size={14} /> Анонимно в канал
                    </button>
                    <button
                      type="button"
                      disabled={moderatingId === p.id}
                      onClick={() => handleModerate(p, 'reject')}
                      className="btn-pill btn-surface btn-pill-sm"
                      style={{ height: 34, padding: '0 12px', fontSize: 12, color: '#e11d48' }}
                    >
                      <XCircle size={14} /> Отклонить
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
