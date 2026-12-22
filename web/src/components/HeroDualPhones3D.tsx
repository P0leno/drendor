import React, { useState } from 'react';
import { Check, ChevronLeft, MoreHorizontal, ShoppingBag, Sparkles, Star, Zap } from 'lucide-react';
import { DrendorStarIcon } from './SoarArtwork';

/**
 * Dual 3D Titanium iPhone Showcase inside Hero Crimson Silk Stage.
 *
 * DROP-IN REAL TELEGRAM SCREENSHOTS:
 * To replace either built-in live Telegram mockup with real screenshots from Telegram,
 * simply save images to:
 *   - web/public/images/showcase/telegram-bot.webp
 *   - web/public/images/showcase/telegram-miniapp.webp
 * and pass `botScreenshotSrc` / `miniAppScreenshotSrc` props (or set the constants below).
 */
interface HeroDualPhones3DProps {
  botScreenshotSrc?: string;
  miniAppScreenshotSrc?: string;
}

export const HeroDualPhones3D: React.FC<HeroDualPhones3DProps> = ({
  botScreenshotSrc,
  miniAppScreenshotSrc,
}) => {
  const [focused, setFocused] = useState<'app' | 'bot'>('app');
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setTilt({ rx: -ny * 4.5, ry: nx * 5.5 });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  return (
    <div
      className="aw-phones-scene"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label="Демонстрация Telegram-бота и Mini App на двух смартфонах"
    >
      <div
        className="aw-phones-rig"
        style={{
          transform: `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
        }}
      >
        {/* PHONE 1 (Left-Back): Telegram Bot Native Chat Showcase */}
        <div
          role="button"
          tabIndex={0}
          aria-label="Показать Telegram-бота на переднем плане"
          onClick={() => setFocused('bot')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setFocused('bot');
            }
          }}
          className={`aw-phone-3d aw-phone-bot ${focused === 'bot' ? 'is-front' : 'is-back'}`}
        >
          <div className="aw-phone-bezel">
            <div className="aw-phone-screen">
              {/* iOS Status Bar + Dynamic Island */}
              <div className="aw-ios-bar">
                <span className="tabular-nums">16:04</span>
                <span className="aw-ios-island" />
                <span className="aw-ios-signal">5G</span>
              </div>

              {botScreenshotSrc ? (
                <img
                  src={botScreenshotSrc}
                  alt="Скриншот Telegram-бота"
                  style={{ width: '100%', height: 'calc(100% - 26px)', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <div className="aw-tg-bot-ui">
                  {/* Native Telegram Chat Header */}
                  <div className="aw-tg-header">
                    <ChevronLeft size={15} color="#ff4769" />
                    <div className="aw-tg-avatar">
                      <DrendorStarIcon size={12} color="#ffffff" />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="aw-tg-name">Pulse Store Bot</div>
                      <div className="aw-tg-sub">бот</div>
                    </div>
                  </div>

                  {/* Telegram Chat Body */}
                  <div className="aw-tg-messages">
                    <div className="aw-tg-bubble-out">
                      <span>/start</span>
                      <span className="aw-tg-time">16:03</span>
                    </div>

                    <div className="aw-tg-bubble-in">
                      <div className="aw-tg-msg-title">Добро пожаловать в Pulse</div>
                      <p className="aw-tg-msg-body">
                        Подписка активна, бонус +150 ₽ уже на счёте. Откройте каталог или продлите доступ в один клик.
                      </p>
                      <div className="aw-tg-msg-meta">
                        <span>Оплата: Stars · СБП · USDT</span>
                        <span>16:04</span>
                      </div>
                    </div>

                    {/* Native Telegram Inline Keyboard */}
                    <div className="aw-tg-kbd">
                      <div className="aw-tg-kbd-btn is-crimson">
                        <ShoppingBag size={11} />
                        <span>Открыть магазин Mini App</span>
                      </div>
                      <div className="aw-tg-kbd-row">
                        <div className="aw-tg-kbd-btn is-green">
                          <Check size={11} />
                          <span>Тест 3 дня</span>
                        </div>
                        <div className="aw-tg-kbd-btn">
                          <span>Поддержка</span>
                        </div>
                      </div>
                      <div className="aw-tg-kbd-btn">
                        <span>Мой кабинет · Баланс 150 ₽</span>
                      </div>
                    </div>
                  </div>

                  {/* Native Telegram Bottom Bar */}
                  <div className="aw-tg-composer">
                    <span className="aw-tg-menu-pill">Меню</span>
                    <span className="aw-tg-input-fake">Сообщение...</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* PHONE 2 (Right-Front): Telegram Mini App Storefront Showcase */}
        <div
          role="button"
          tabIndex={0}
          aria-label="Показать Mini App на переднем плане"
          onClick={() => setFocused('app')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setFocused('app');
            }
          }}
          className={`aw-phone-3d aw-phone-app ${focused === 'app' ? 'is-front' : 'is-back'}`}
        >
          <div className="aw-phone-bezel">
            <div className="aw-phone-screen">
              {/* iOS Status Bar + Dynamic Island */}
              <div className="aw-ios-bar">
                <span className="tabular-nums">16:04</span>
                <span className="aw-ios-island" />
                <span className="aw-ios-signal">5G</span>
              </div>

              {miniAppScreenshotSrc ? (
                <img
                  src={miniAppScreenshotSrc}
                  alt="Скриншот Telegram Mini App"
                  style={{ width: '100%', height: 'calc(100% - 26px)', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <div className="aw-tma-ui">
                  {/* Native Telegram Mini App Top Sheet Bar */}
                  <div className="aw-tma-topbar">
                    <span style={{ color: '#9b9498', fontSize: 10 }}>Закрыть</span>
                    <div style={{ textAlign: 'center', lineHeight: 1.15 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#f5f2ef' }}>Pulse Store</div>
                      <div style={{ fontSize: 8.5, color: '#8a8287' }}>pulse.drendor.com</div>
                    </div>
                    <MoreHorizontal size={14} color="#9b9498" />
                  </div>

                  {/* Mini App Content */}
                  <div className="aw-tma-body">
                    {/* Hero Featured Card */}
                    <div className="aw-tma-hero-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 }}>
                        <span className="aw-tma-chip">
                          <Sparkles size={9} />
                          <span>ХИТ МЕСЯЦА</span>
                        </span>
                        <span className="tabular-nums" style={{ fontSize: 10, color: '#ff90a4', fontWeight: 600 }}>
                          149 ★
                        </span>
                      </div>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 13.5, fontWeight: 700, color: '#ffffff', lineHeight: 1.2 }}>
                        Подписка Pro
                      </div>
                      <div style={{ fontSize: 10, color: '#d5c9cd', marginTop: 4, lineHeight: 1.35 }}>
                        Мгновенная выдача доступа · до 5 устройств · поддержка 24/7
                      </div>
                      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 10 }}>
                        <span className="tabular-nums" style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 700, color: '#ffffff' }}>
                          299 ₽
                        </span>
                        <span style={{ fontSize: 9.5, color: '#22c55e', fontWeight: 600 }}>● В наличии</span>
                      </div>
                    </div>

                    {/* 2-Column Catalog Mini Cards */}
                    <div className="aw-tma-grid">
                      <div className="aw-tma-tile">
                        <div className="aw-tma-tile-ico">
                          <Zap size={11} color="#ff4769" />
                        </div>
                        <div className="aw-tma-tile-title">Старт · 14 дн.</div>
                        <div className="aw-tma-tile-price tabular-nums">149 ₽</div>
                      </div>
                      <div className="aw-tma-tile">
                        <div className="aw-tma-tile-ico">
                          <Star size={11} color="#ff4769" />
                        </div>
                        <div className="aw-tma-tile-title">Годовой Pro</div>
                        <div className="aw-tma-tile-price tabular-nums">1 990 ₽</div>
                      </div>
                    </div>

                    {/* Status row */}
                    <div className="aw-tma-order-row">
                      <span>Выдача после оплаты</span>
                      <span style={{ color: '#22c55e', fontWeight: 600 }}>Автоматически</span>
                    </div>
                  </div>

                  {/* Native Telegram MainButton */}
                  <div className="aw-tma-footer">
                    <div className="aw-tma-mainbtn">Оплатить · 299 ₽</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
