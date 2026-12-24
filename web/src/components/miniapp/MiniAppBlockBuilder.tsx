import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Copy,
  LayoutGrid,
  MousePointerClick,
  Plus,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';

export type SiteBlockType = 'hero' | 'buttons' | 'cards' | 'text' | 'banner';

export interface SiteButtonItem {
  id: string;
  label: string;
  style: 'solid' | 'outline' | 'glass';
  url: string;
}

export interface SiteCardItem {
  id: string;
  title: string;
  price: string;
  badge: string;
}

export interface SiteBlock {
  id: string;
  type: SiteBlockType;
  align?: 'left' | 'center';
  badge?: string;
  title?: string;
  subtitle?: string;
  body?: string;
  ctaText?: string;
  ctaUrl?: string;
  ctaStyle?: 'solid' | 'outline' | 'glass';
  buttonLayout?: 'stack' | 'row' | 'grid2';
  buttons?: SiteButtonItem[];
  columns?: 1 | 2;
  cards?: SiteCardItem[];
}

export const DEFAULT_SITE_BLOCKS: SiteBlock[] = [
  {
    id: 'blk_hero',
    type: 'hero',
    align: 'left',
    badge: 'MINI APP',
    title: 'Магазин доступов',
    subtitle: 'Мгновенная выдача ключей и подписок прямо внутри Telegram.',
    ctaText: 'Открыть каталог',
    ctaUrl: '#catalog',
    ctaStyle: 'solid',
  },
  {
    id: 'blk_buttons',
    type: 'buttons',
    title: 'Быстрые действия',
    buttonLayout: 'grid2',
    buttons: [
      { id: 'bt1', label: 'Купить Pro', style: 'solid', url: 'https://t.me/' },
      { id: 'bt2', label: 'Поддержка', style: 'outline', url: 'https://t.me/' },
      { id: 'bt3', label: 'Мои заказы', style: 'glass', url: '#orders' },
      { id: 'bt4', label: 'Бонусы', style: 'glass', url: '#bonus' },
    ],
  },
  {
    id: 'blk_cards',
    type: 'cards',
    title: 'Тарифы и товары',
    columns: 2,
    cards: [
      { id: 'c1', title: 'Старт · 30 дней', price: '299 ₽', badge: 'Хит' },
      { id: 'c2', title: 'Pro · 90 дней', price: '690 ₽', badge: '−25%' },
    ],
  },
  {
    id: 'blk_banner',
    type: 'banner',
    title: 'Промокод START15',
    subtitle: 'Скидка 15% на первый заказ в Mini App.',
    ctaText: 'Активировать',
    ctaUrl: '#promo',
  },
];

const esc = (s: string | undefined) =>
  (s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function compileSiteBlocksToHtml(
  blocks: SiteBlock[],
  opts: {
    brand: string;
    accent: string;
    surface: 'oled' | 'light';
    cardStyle?: 'glass' | 'bento' | 'paper';
    fx?: 'aurora' | 'snow' | 'grain' | 'clean';
    radius?: 'sharp' | 'soft' | 'pill';
    font?: 'sans' | 'display' | 'mono';
    customCss?: string;
  }
): string {
  const dark = opts.surface !== 'light';
  const cardStyle = opts.cardStyle || 'glass';
  const fx = opts.fx || 'aurora';
  const radiusMode = opts.radius || 'soft';
  const fontMode = opts.font || 'sans';
  const accent = opts.accent || '#e11d48';

  const bg =
    cardStyle === 'paper'
      ? dark
        ? '#121010'
        : '#f6f3ee'
      : dark
        ? '#080709'
        : '#f5f6f8';
  const card =
    cardStyle === 'glass'
      ? dark
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(255,255,255,0.78)'
      : cardStyle === 'paper'
        ? dark
          ? '#1a1716'
          : '#fffdf9'
        : dark
          ? '#141216'
          : '#ffffff';
  const subtle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(11,11,14,0.05)';
  const ink = dark ? '#f5f2ef' : '#0b0b0e';
  const muted = dark ? '#a19aa0' : '#52525b';
  const border =
    cardStyle === 'paper'
      ? dark
        ? 'rgba(255,244,230,0.14)'
        : 'rgba(24,20,16,0.14)'
      : dark
        ? 'rgba(255,255,255,0.11)'
        : 'rgba(11,11,14,0.08)';

  const radCard = radiusMode === 'sharp' ? 10 : radiusMode === 'pill' ? 26 : 18;
  const radBtn = radiusMode === 'sharp' ? 8 : radiusMode === 'pill' ? 999 : 13;
  const glassCss =
    cardStyle === 'glass'
      ? 'backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:inset 0 1px 0 rgba(255,255,255,0.12),0 10px 28px rgba(0,0,0,0.18);'
      : cardStyle === 'paper'
        ? 'box-shadow:0 2px 0 rgba(0,0,0,0.06);'
        : 'box-shadow:0 6px 20px rgba(0,0,0,0.10);';

  const fontImport =
    fontMode === 'display'
      ? `<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;700&family=Onest:wght@400;600;700&display=swap" rel="stylesheet" />`
      : fontMode === 'mono'
        ? `<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&display=swap" rel="stylesheet" />`
        : `<link href="https://fonts.googleapis.com/css2?family=Onest:wght@400;600;700;800&display=swap" rel="stylesheet" />`;

  const bodyFont =
    fontMode === 'mono'
      ? "'JetBrains Mono', ui-monospace, monospace"
      : "'Onest', -apple-system, BlinkMacSystemFont, Inter, sans-serif";
  const headFont =
    fontMode === 'display'
      ? "'Unbounded', 'Onest', sans-serif"
      : bodyFont;

  const fxCss =
    fx === 'aurora'
      ? `background-image:radial-gradient(ellipse 85% 45% at 50% -10%, ${accent}38, transparent 70%);`
      : fx === 'grain'
        ? `background-image:radial-gradient(${dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)'} 1px, transparent 1px);background-size:18px 18px;`
        : fx === 'snow'
          ? `background-image:radial-gradient(circle at 18% 12%, ${accent}26, transparent 42%),radial-gradient(circle at 86% 24%, rgba(255,255,255,0.12), transparent 36%);`
          : '';

  const btnStyleCss = (st: 'solid' | 'outline' | 'glass' = 'solid') => {
    if (st === 'solid') return `background:${accent};color:#fff;border:1px solid ${accent};`;
    if (st === 'outline') return `background:transparent;color:${ink};border:1px solid ${border};`;
    return `background:${subtle};color:${ink};border:1px solid ${border};backdrop-filter:blur(12px);`;
  };

  const renderedBlocks = blocks
    .map((b) => {
      if (b.type === 'hero') {
        const align = b.align === 'center' ? 'center' : 'left';
        return `
        <section class="blk blk-hero" style="text-align:${align};">
          ${b.badge ? `<span class="badge">${esc(b.badge)}</span>` : ''}
          <h1>${esc(b.title)}</h1>
          ${b.subtitle ? `<p class="sub">${esc(b.subtitle)}</p>` : ''}
          ${
            b.ctaText
              ? `<a class="btn" style="${btnStyleCss(b.ctaStyle)}" href="${esc(b.ctaUrl || '#')}" onclick="tgTap('${esc(b.ctaText)}')">${esc(b.ctaText)}</a>`
              : ''
          }
        </section>`;
      }
      if (b.type === 'buttons') {
        const layout =
          b.buttonLayout === 'row'
            ? 'display:flex;flex-wrap:wrap;gap:8px;'
            : b.buttonLayout === 'grid2'
              ? 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;'
              : 'display:flex;flex-direction:column;gap:8px;';
        const btns = (b.buttons || [])
          .map(
            (btn) =>
              `<a class="btn" style="${btnStyleCss(btn.style)}width:${b.buttonLayout === 'row' ? 'auto' : '100%'};" href="${esc(btn.url || '#')}" onclick="tgTap('${esc(btn.label)}')">${esc(btn.label)}</a>`
          )
          .join('');
        return `
        <section class="blk">
          ${b.title ? `<div class="sec-title">${esc(b.title)}</div>` : ''}
          <div style="${layout}">${btns}</div>
        </section>`;
      }
      if (b.type === 'cards') {
        const cols = b.columns === 1 ? '1fr' : 'repeat(2,minmax(0,1fr))';
        const cards = (b.cards || [])
          .map(
            (c) => `
          <div class="item-card" onclick="tgTap('${esc(c.title)}')">
            ${c.badge ? `<span class="item-badge">${esc(c.badge)}</span>` : ''}
            <div class="item-title">${esc(c.title)}</div>
            <div class="item-price">${esc(c.price)}</div>
          </div>`
          )
          .join('');
        return `
        <section class="blk" id="catalog">
          ${b.title ? `<div class="sec-title">${esc(b.title)}</div>` : ''}
          <div style="display:grid;grid-template-columns:${cols};gap:10px;">${cards}</div>
        </section>`;
      }
      if (b.type === 'text') {
        const align = b.align === 'center' ? 'center' : 'left';
        return `
        <section class="blk blk-card" style="text-align:${align};">
          ${b.title ? `<div class="sec-title" style="margin-bottom:6px;">${esc(b.title)}</div>` : ''}
          <p class="sub" style="margin:0;">${esc(b.body)}</p>
        </section>`;
      }
      return `
      <section class="blk blk-banner" id="promo">
        <div>
          <div style="font-weight:700;font-size:15px;color:#fff;">${esc(b.title)}</div>
          ${b.subtitle ? `<div style="font-size:12.5px;color:rgba(255,255,255,.82);margin-top:3px;">${esc(b.subtitle)}</div>` : ''}
        </div>
        ${
          b.ctaText
            ? `<button class="btn-white" type="button" onclick="tgTap('${esc(b.ctaText)}')">${esc(b.ctaText)}</button>`
            : ''
        }
      </section>`;
    })
    .join('\n');

  const safeCustomCss = (opts.customCss || '').replace(/<\/style/gi, '');

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
<title>${esc(opts.brand)}</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
${fontImport}
<style>
:root{--accent:${accent};--bg:${bg};--card:${card};--ink:${ink};--muted:${muted};--border:${border};--radius:${radCard}px;}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}
body{margin:0;min-height:100dvh;padding:16px 14px calc(28px + env(safe-area-inset-bottom,0px));background-color:${bg};${fxCss}color:${ink};font-family:${bodyFont};-webkit-font-smoothing:antialiased;}
.topbar{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;}
.brand{display:flex;align-items:center;gap:8px;font-weight:700;font-size:14px;font-family:${headFont};}
.dot{width:8px;height:8px;border-radius:50%;background:${accent};box-shadow:0 0 10px ${accent};}
.blk{margin-bottom:14px;}
.blk-hero{padding:20px 18px;border-radius:${radCard}px;background:${card};border:1px solid ${border};${glassCss}}
.blk-card{padding:16px;border-radius:${radCard}px;background:${card};border:1px solid ${border};${glassCss}}
.blk-banner{padding:16px 18px;border-radius:${radCard}px;background:linear-gradient(135deg,${accent},#4a0715);display:flex;align-items:center;justify-content:space-between;gap:12px;box-shadow:0 12px 28px ${accent}33;}
.badge{display:inline-block;padding:3px 9px;border-radius:999px;font-size:10.5px;font-weight:700;letter-spacing:.04em;background:${subtle};color:${accent};margin-bottom:10px;}
h1{margin:0 0 6px;font-size:21px;line-height:1.18;letter-spacing:-.02em;font-family:${headFont};}
.sub{margin:0 0 14px;font-size:13px;line-height:1.45;color:${muted};}
.sec-title{font-size:13px;font-weight:700;margin-bottom:8px;color:${ink};font-family:${headFont};}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:0 16px;border-radius:${radBtn}px;font-size:13px;font-weight:600;text-decoration:none;transition:transform 120ms ease;}
.btn:active{transform:scale(.97);}
.btn-white{border:0;border-radius:${Math.min(radBtn, 14)}px;padding:9px 14px;background:#fff;color:#0b0b0e;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;}
.item-card{padding:14px;border-radius:${Math.max(10, radCard - 2)}px;background:${card};border:1px solid ${border};${glassCss}cursor:pointer;display:flex;flex-direction:column;gap:6px;transition:transform 120ms ease;}
.item-card:active{transform:scale(.98);}
.item-badge{align-self:flex-start;font-size:10px;font-weight:700;padding:2px 7px;border-radius:6px;background:${subtle};color:${accent};}
.item-title{font-size:13px;font-weight:600;line-height:1.3;}
.item-price{font-size:15px;font-weight:800;color:${accent};}
.toast{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);background:${ink};color:${bg};padding:8px 14px;border-radius:999px;font-size:12px;font-weight:600;opacity:0;pointer-events:none;transition:opacity 180ms ease;}
.toast.show{opacity:1;}
${safeCustomCss}
</style>
</head>
<body>
  <div class="topbar">
    <div class="brand"><span class="dot"></span>${esc(opts.brand)}</div>
    <span style="font-size:11px;color:${muted};">Online</span>
  </div>
  ${renderedBlocks}
  <div id="toast" class="toast"></div>
<script>
if(window.Telegram&&window.Telegram.WebApp){window.Telegram.WebApp.ready();window.Telegram.WebApp.expand();}
function tgTap(label){
  try{window.Telegram.WebApp.HapticFeedback.impactOccurred('light');}catch(e){}
  var t=document.getElementById('toast');t.textContent='Нажато: '+label;t.classList.add('show');
  clearTimeout(window._tt);window._tt=setTimeout(function(){t.classList.remove('show');},1500);
}
</script>
</body>
</html>`;
}

const BLOCK_LABELS: Record<SiteBlockType, string> = {
  hero: 'Hero-баннер',
  buttons: 'Кнопки',
  cards: 'Карточки / товары',
  text: 'Текст',
  banner: 'Акция-баннер',
};

interface Props {
  blocks: SiteBlock[];
  onChange: (next: SiteBlock[]) => void;
}

export const MiniAppBlockBuilder: React.FC<Props> = ({ blocks, onChange }) => {
  const [expandedId, setExpandedId] = useState<string>(blocks[0]?.id || '');

  const addBlock = (type: SiteBlockType) => {
    const id = `blk_${Date.now()}`;
    let block: SiteBlock;
    if (type === 'hero') {
      block = {
        id,
        type,
        align: 'center',
        badge: 'НОВИНКА',
        title: 'Главный заголовок',
        subtitle: 'Короткое описание предложения',
        ctaText: 'Перейти',
        ctaStyle: 'solid',
      };
    } else if (type === 'buttons') {
      block = {
        id,
        type,
        title: 'Кнопки меню',
        buttonLayout: 'grid2',
        buttons: [
          { id: `b_${Date.now()}_1`, label: 'Кнопка 1', style: 'solid', url: '#' },
          { id: `b_${Date.now()}_2`, label: 'Кнопка 2', style: 'outline', url: '#' },
        ],
      };
    } else if (type === 'cards') {
      block = {
        id,
        type,
        title: 'Каталог',
        columns: 2,
        cards: [
          { id: `c_${Date.now()}_1`, title: 'Товар 1', price: '490 ₽', badge: 'Хит' },
          { id: `c_${Date.now()}_2`, title: 'Товар 2', price: '990 ₽', badge: 'Pro' },
        ],
      };
    } else if (type === 'text') {
      block = {
        id,
        type,
        align: 'left',
        title: 'О сервисе',
        body: 'Добавьте подробности, условия доставки или контакты поддержки.',
      };
    } else {
      block = {
        id,
        type: 'banner',
        title: 'Спецпредложение',
        subtitle: 'Скидка 20% при оплате в Telegram Stars.',
        ctaText: 'Получить',
      };
    }
    onChange([...blocks, block]);
    setExpandedId(id);
  };

  const updateBlock = (id: string, patch: Partial<SiteBlock>) => {
    onChange(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    onChange(copy);
  };

  const duplicateBlock = (idx: number) => {
    const src = blocks[idx];
    const cloned: SiteBlock = {
      ...src,
      id: `blk_${Date.now()}`,
      buttons: src.buttons?.map((bt, i) => ({ ...bt, id: `bt_${Date.now()}_${i}` })),
      cards: src.cards?.map((c, i) => ({ ...c, id: `cd_${Date.now()}_${i}` })),
    };
    const copy = [...blocks];
    copy.splice(idx + 1, 0, cloned);
    onChange(copy);
    setExpandedId(cloned.id);
  };

  const removeBlock = (id: string) => {
    onChange(blocks.filter((b) => b.id !== id));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Add Section Bar */}
      <div>
        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--label-3)', marginBottom: 8 }}>
          Добавить блок на экран
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(
            [
              { type: 'hero' as const, label: 'Hero', icon: <Sparkles size={12} /> },
              { type: 'buttons' as const, label: 'Кнопки', icon: <MousePointerClick size={12} /> },
              { type: 'cards' as const, label: 'Карточки', icon: <LayoutGrid size={12} /> },
              { type: 'text' as const, label: 'Текст', icon: <Type size={12} /> },
              { type: 'banner' as const, label: 'Баннер', icon: <Plus size={12} /> },
            ]
          ).map((a) => (
            <button
              key={a.type}
              type="button"
              onClick={() => addBlock(a.type)}
              className="adm-btn adm-btn--sm"
              style={{ fontSize: 12 }}
            >
              {a.icon}
              <span>{a.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Ordered Visual Blocks List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {blocks.map((b, idx) => {
          const open = expandedId === b.id;
          return (
            <div
              key={b.id}
              style={{
                borderRadius: 12,
                border: `1px solid ${open ? 'var(--crimson-soft-strong)' : 'var(--separator)'}`,
                background: 'var(--bg-subtle)',
                overflow: 'hidden',
              }}
            >
              {/* Block Header + Up/Down/Duplicate/Delete */}
              <div
                style={{
                  padding: '9px 10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                }}
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(open ? '' : b.id)}
                  style={{
                    border: 0,
                    background: 'transparent',
                    color: 'var(--label)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    cursor: 'pointer',
                    flex: 1,
                    minWidth: 0,
                    textAlign: 'left',
                    padding: 0,
                  }}
                >
                  <span className="adm-mono-tag" style={{ fontSize: 10.5 }}>
                    {idx + 1}
                  </span>
                  <span style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {BLOCK_LABELS[b.type]}
                    {b.title ? ` · ${b.title}` : ''}
                  </span>
                  {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>

                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <button type="button" onClick={() => moveBlock(idx, -1)} disabled={idx === 0} className="adm-icon-del" title="Выше">
                    <ArrowUp size={13} />
                  </button>
                  <button type="button" onClick={() => moveBlock(idx, 1)} disabled={idx === blocks.length - 1} className="adm-icon-del" title="Ниже">
                    <ArrowDown size={13} />
                  </button>
                  <button type="button" onClick={() => duplicateBlock(idx)} className="adm-icon-del" title="Дублировать">
                    <Copy size={13} />
                  </button>
                  <button type="button" onClick={() => removeBlock(b.id)} className="adm-icon-del" title="Удалить">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {/* Inline Block Editor */}
              {open && (
                <div
                  style={{
                    padding: '10px 12px 12px',
                    borderTop: '1px solid var(--separator)',
                    background: 'var(--bg-cell)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {(b.type === 'hero' || b.type === 'text') && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => updateBlock(b.id, { align: 'left' })}
                        className={`adm-btn adm-btn--sm ${b.align !== 'center' ? 'pnl-bot-pill--active' : ''}`}
                      >
                        <AlignLeft size={13} /> Слева
                      </button>
                      <button
                        type="button"
                        onClick={() => updateBlock(b.id, { align: 'center' })}
                        className={`adm-btn adm-btn--sm ${b.align === 'center' ? 'pnl-bot-pill--active' : ''}`}
                      >
                        <AlignCenter size={13} /> По центру
                      </button>
                    </div>
                  )}

                  {b.type === 'hero' && (
                    <>
                      <input
                        className="adm-input"
                        placeholder="Заголовок"
                        value={b.title || ''}
                        onChange={(e) => updateBlock(b.id, { title: e.target.value })}
                      />
                      <textarea
                        rows={2}
                        className="adm-textarea"
                        placeholder="Подзаголовок"
                        value={b.subtitle || ''}
                        onChange={(e) => updateBlock(b.id, { subtitle: e.target.value })}
                      />
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                        <input
                          className="adm-input"
                          placeholder="Текст кнопки"
                          value={b.ctaText || ''}
                          onChange={(e) => updateBlock(b.id, { ctaText: e.target.value })}
                        />
                        <select
                          className="adm-input"
                          value={b.ctaStyle || 'solid'}
                          onChange={(e) => updateBlock(b.id, { ctaStyle: e.target.value as any })}
                        >
                          <option value="solid">Заливка</option>
                          <option value="outline">Контур</option>
                          <option value="glass">Стекло</option>
                        </select>
                      </div>
                    </>
                  )}

                  {b.type === 'buttons' && (
                    <>
                      <input
                        className="adm-input"
                        placeholder="Заголовок секции кнопок"
                        value={b.title || ''}
                        onChange={(e) => updateBlock(b.id, { title: e.target.value })}
                      />
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {(
                          [
                            { id: 'stack' as const, label: 'Столбец' },
                            { id: 'grid2' as const, label: '2 колонки' },
                            { id: 'row' as const, label: 'В ряд' },
                          ]
                        ).map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => updateBlock(b.id, { buttonLayout: l.id })}
                            className={`adm-btn adm-btn--sm ${b.buttonLayout === l.id ? 'pnl-bot-pill--active' : ''}`}
                          >
                            {l.label}
                          </button>
                        ))}
                      </div>

                      {(b.buttons || []).map((btn, bi) => (
                        <div key={btn.id} style={{ display: 'grid', gridTemplateColumns: '1fr 92px 26px', gap: 6, alignItems: 'center' }}>
                          <input
                            className="adm-input"
                            style={{ padding: '6px 9px', fontSize: 12.5 }}
                            value={btn.label}
                            placeholder="Название кнопки"
                            onChange={(e) => {
                              const next = [...(b.buttons || [])];
                              next[bi] = { ...btn, label: e.target.value };
                              updateBlock(b.id, { buttons: next });
                            }}
                          />
                          <select
                            className="adm-input"
                            style={{ padding: '6px 6px', fontSize: 12 }}
                            value={btn.style}
                            onChange={(e) => {
                              const next = [...(b.buttons || [])];
                              next[bi] = { ...btn, style: e.target.value as any };
                              updateBlock(b.id, { buttons: next });
                            }}
                          >
                            <option value="solid">Заливка</option>
                            <option value="outline">Контур</option>
                            <option value="glass">Стекло</option>
                          </select>
                          <button
                            type="button"
                            className="adm-icon-del"
                            onClick={() =>
                              updateBlock(b.id, {
                                buttons: (b.buttons || []).filter((x) => x.id !== btn.id),
                              })
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}

                      <button
                        type="button"
                        className="adm-btn adm-btn--sm"
                        style={{ justifyContent: 'center' }}
                        onClick={() =>
                          updateBlock(b.id, {
                            buttons: [
                              ...(b.buttons || []),
                              { id: `bt_${Date.now()}`, label: 'Новая кнопка', style: 'glass', url: '#' },
                            ],
                          })
                        }
                      >
                        <Plus size={13} /> Добавить кнопку
                      </button>
                    </>
                  )}

                  {b.type === 'cards' && (
                    <>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          className="adm-input"
                          placeholder="Заголовок сетки"
                          value={b.title || ''}
                          onChange={(e) => updateBlock(b.id, { title: e.target.value })}
                        />
                        <select
                          className="adm-input"
                          style={{ width: 96, flexShrink: 0 }}
                          value={b.columns || 2}
                          onChange={(e) => updateBlock(b.id, { columns: Number(e.target.value) as 1 | 2 })}
                        >
                          <option value={2}>2 кол.</option>
                          <option value={1}>1 кол.</option>
                        </select>
                      </div>
                      {(b.cards || []).map((c, ci) => (
                        <div key={c.id} style={{ display: 'grid', gridTemplateColumns: '1fr 82px 26px', gap: 6, alignItems: 'center' }}>
                          <input
                            className="adm-input"
                            style={{ padding: '6px 9px', fontSize: 12.5 }}
                            value={c.title}
                            onChange={(e) => {
                              const next = [...(b.cards || [])];
                              next[ci] = { ...c, title: e.target.value };
                              updateBlock(b.id, { cards: next });
                            }}
                          />
                          <input
                            className="adm-input"
                            style={{ padding: '6px 8px', fontSize: 12.5 }}
                            value={c.price}
                            onChange={(e) => {
                              const next = [...(b.cards || [])];
                              next[ci] = { ...c, price: e.target.value };
                              updateBlock(b.id, { cards: next });
                            }}
                          />
                          <button
                            type="button"
                            className="adm-icon-del"
                            onClick={() =>
                              updateBlock(b.id, {
                                cards: (b.cards || []).filter((x) => x.id !== c.id),
                              })
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        className="adm-btn adm-btn--sm"
                        style={{ justifyContent: 'center' }}
                        onClick={() =>
                          updateBlock(b.id, {
                            cards: [
                              ...(b.cards || []),
                              { id: `cd_${Date.now()}`, title: 'Новый товар', price: '490 ₽', badge: 'New' },
                            ],
                          })
                        }
                      >
                        <Plus size={13} /> Добавить карточку
                      </button>
                    </>
                  )}

                  {b.type === 'text' && (
                    <>
                      <input
                        className="adm-input"
                        placeholder="Заголовок"
                        value={b.title || ''}
                        onChange={(e) => updateBlock(b.id, { title: e.target.value })}
                      />
                      <textarea
                        rows={3}
                        className="adm-textarea"
                        placeholder="Текст блока"
                        value={b.body || ''}
                        onChange={(e) => updateBlock(b.id, { body: e.target.value })}
                      />
                    </>
                  )}

                  {b.type === 'banner' && (
                    <>
                      <input
                        className="adm-input"
                        placeholder="Заголовок баннера"
                        value={b.title || ''}
                        onChange={(e) => updateBlock(b.id, { title: e.target.value })}
                      />
                      <input
                        className="adm-input"
                        placeholder="Описание"
                        value={b.subtitle || ''}
                        onChange={(e) => updateBlock(b.id, { subtitle: e.target.value })}
                      />
                      <input
                        className="adm-input"
                        placeholder="Текст кнопки"
                        value={b.ctaText || ''}
                        onChange={(e) => updateBlock(b.id, { ctaText: e.target.value })}
                      />
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
