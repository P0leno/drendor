import React, { useState } from 'react';
import { BadgeCheck, Check, ChevronLeft, ChevronRight, MoreHorizontal, ShoppingBag, Sparkles, Star, Zap } from 'lucide-react';
import { DrendorStarIcon } from './SoarArtwork';

/**
 * Hardware-Grade Dual 3D Titanium iPhone Showcase.
 *
 * DROP-IN REAL TELEGRAM SCREENSHOTS:
 * Pass `botScreenshotSrc="/images/showcase/telegram-bot.webp"` and
 * `miniAppScreenshotSrc="/images/showcase/telegram-miniapp.webp"` to swap
 * either phone display with real Telegram captures at any time.
 */
interface HeroDualPhones3DProps {
  botScreenshotSrc?: string;
  miniAppScreenshotSrc?: string;
}

export const HeroDualPhones3D: React.FC<HeroDualPhones3DProps> = ({
  botScreenshotSrc,
  miniAppScreenshotSrc,
}) => {
  const [activeDevice, setActiveDevice] = useState<'app' | 'bot'>('app');
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setTilt({ rx: -ny * 3.8, ry: nx * 4.8 });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  return (
    <div
      className="aw-phones-stage"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label="Демонстрация Telegram-бота и Mini App на двух 3D-смартфонах"
    >
      {/* Mobile-only clean device switcher (prevents cramped overlapping on phones!) */}
      <div className="aw-phones-switcher" role="tablist" aria-label="Выбор экрана демонстрации">
        <button
          type="button"
          role="tab"
          aria-selected={activeDevice === 'bot'}
          onClick={() => setActiveDevice('bot')}
          className={`aw-phones-tab ${activeDevice === 'bot' ? 'is-active' : ''}`}
        >
          Telegram-бот
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeDevice === 'app'}
          onClick={() => setActiveDevice('app')}
          className={`aw-phones-tab ${activeDevice === 'app' ? 'is-active' : ''}`}
        >
          Mini App
        </button>
      </div>

      {/* 3D Perspective Hardware Rig */}
      <div className="aw-phones-perspective">
        <div
          className="aw-phones-rig"
          style={{
            transform: `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
          }}
        >
          {/* PHONE 1: Native Telegram Bot Chat */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Telegram-бот"
            onClick={() => setActiveDevice('bot')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveDevice('bot');
              }
            }}
            className={`aw-hw-phone aw-hw-phone-bot ${activeDevice === 'bot' ? 'is-active' : 'is-secondary'}`}
          >
            {/* Physical Titanium Side Buttons */}
            <span className="aw-hw-btn-left-1" aria-hidden="true" />
            <span className="aw-hw-btn-left-2" aria-hidden="true" />
            <span className="aw-hw-btn-right" aria-hidden="true" />

            <div className="aw-hw-chassis">
              <div className="aw-hw-glass">
                <div className="aw-hw-specular" aria-hidden="true" />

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
                    className="aw-hw-shot"
                  />
                ) : (
                  <div className="aw-tg-bot-ui">
                    <div className="aw-tg-header">
                      <ChevronLeft size={14} color="#ff4769" />
                      <div className="aw-tg-avatar">
                        <DrendorStarIcon size={11} color="#ffffff" />
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="aw-tg-name">
                          <span>Pulse Bot</span>
                          <BadgeCheck size={11} color="#ff4769" />
                        </div>
                        <div className="aw-tg-sub">бот · мгновенный ответ</div>
                      </div>
                    </div>

                    <div className="aw-tg-messages">
                      <div className="aw-tg-bubble-out">
                        <span>/start</span>
                        <span className="aw-tg-time">16:03</span>
                      </div>

                      <div className="aw-tg-bubble-in">
                        <div className="aw-tg-banner">
                          <span className="aw-tg-banner-tag">DRENDOR SHOP</span>
                          <span className="aw-tg-banner-val">+150 ₽ бонус</span>
                        </div>
                        <div className="aw-tg-msg-title">Доступ готов к запуску</div>
                        <p className="aw-tg-msg-body">
                          Выберите тариф в витрине Mini App или активируйте 3 дня бесплатно прямо здесь.
                        </p>
                        <div className="aw-tg-msg-meta">
                          <span>Stars · CryptoBot · СБП</span>
                          <span>16:04</span>
                        </div>
                      </div>

                      <div className="aw-tg-kbd">
                        <div className="aw-tg-kbd-btn is-crimson">
                          <ShoppingBag size={11} />
                          <span>Открыть витрину Mini App</span>
                        </div>
                        <div className="aw-tg-kbd-row">
                          <div className="aw-tg-kbd-btn is-green">
                            <Check size={11} />
                            <span>3 дня бесплатно</span>
                          </div>
                          <div className="aw-tg-kbd-btn">
                            <span>Поддержка</span>
                          </div>
                        </div>
                        <div className="aw-tg-kbd-btn">
                          <span>Профиль · Баланс 150 ₽</span>
                        </div>
                      </div>
                    </div>

                    <div className="aw-tg-composer">
                      <span className="aw-tg-menu-pill">Меню</span>
                      <span className="aw-tg-input-fake">Сообщение...</span>
                    </div>
                  </div>
                )}

                <div className="aw-ios-home-bar" aria-hidden="true" />
              </div>
            </div>
          </div>

          {/* PHONE 2: Native OLED Telegram Mini App */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Telegram Mini App"
            onClick={() => setActiveDevice('app')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveDevice('app');
              }
            }}
            className={`aw-hw-phone aw-hw-phone-app ${activeDevice === 'app' ? 'is-active' : 'is-secondary'}`}
          >
            {/* Physical Titanium Side Buttons */}
            <span className="aw-hw-btn-left-1" aria-hidden="true" />
            <span className="aw-hw-btn-left-2" aria-hidden="true" />
            <span className="aw-hw-btn-right" aria-hidden="true" />

            <div className="aw-hw-chassis">
              <div className="aw-hw-glass">
                <div className="aw-hw-specular" aria-hidden="true" />

                <div className="aw-ios-bar">
                  <span className="tabular-nums">16:04</span>
                  <span className="aw-ios-island" />
                  <span className="aw-ios-signal">5G</span>
                </div>

                {miniAppScreenshotSrc ? (
                  <img
                    src={miniAppScreenshotSrc}
                    alt="Скриншот Telegram Mini App"
                    className="aw-hw-shot"
                  />
                ) : (
                  <div className="aw-tma-ui">
                    <div className="aw-tma-topbar">
                      <span style={{ color: '#9b9498', fontSize: 10 }}>Закрыть</span>
                      <div style={{ textAlign: 'center', lineHeight: 1.15 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#f5f2ef' }}>Pulse Store</div>
                        <div style={{ fontSize: 8.5, color: '#8a8287' }}>pulse.drendor.com</div>
                      </div>
                      <MoreHorizontal size={14} color="#9b9498" />
                    </div>

                    <div className="aw-tma-body">
                      {/* Segmented Categories */}
                      <div className="aw-tma-cats">
                        <span className="is-on">Подписки</span>
                        <span>Ключи</span>
                        <span>Бонусы</span>
                      </div>

                      {/* Featured OLED Membership Card */}
                      <div className="aw-tma-hero-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <span className="aw-tma-chip">
                            <Sparkles size={9} />
                            <span>ВЫБОР КЛИЕНТОВ</span>
                          </span>
                          <span className="tabular-nums" style={{ fontSize: 10, color: '#ff90a4', fontWeight: 600 }}>
                            149 ★
                          </span>
                        </div>
                        <div style={{ fontFamily: 'var(--font-display)', fontSize: 13.5, fontWeight: 700, color: '#ffffff', lineHeight: 1.2 }}>
                          Подписка Pro
                        </div>
                        <div style={{ fontSize: 9.5, color: '#d5c9cd', marginTop: 4, lineHeight: 1.38 }}>
                          Мгновенная выдача · до 5 устройств · 24/7
                        </div>
                        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 9 }}>
                          <span className="tabular-nums" style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 700, color: '#ffffff' }}>
                            299 ₽
                          </span>
                          <span style={{ fontSize: 9, color: '#22c55e', fontWeight: 600 }}>● Мгновенно</span>
                        </div>
                      </div>

                      {/* Compact Tactile Rows */}
                      <div className="aw-tma-rows">
                        <div className="aw-tma-row">
                          <span className="aw-tma-tile-ico">
                            <Zap size={11} color="#ff4769" />
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="aw-tma-tile-title">Старт · 14 дней</div>
                            <div style={{ fontSize: 8.5, color: '#847c80' }}>Автовыдача ключа</div>
                          </div>
                          <span className="aw-tma-tile-price tabular-nums">149 ₽</span>
                          <ChevronRight size={11} color="#6c666a" />
                        </div>

                        <div className="aw-tma-row">
                          <span className="aw-tma-tile-ico">
                            <Star size={11} color="#ff4769" />
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="aw-tma-tile-title">Годовой Pro</div>
                            <div style={{ fontSize: 8.5, color: '#847c80' }}>Выгода 35%</div>
                          </div>
                          <span className="aw-tma-tile-price tabular-nums">1 990 ₽</span>
                          <ChevronRight size={11} color="#6c666a" />
                        </div>
                      </div>
                    </div>

                    <div className="aw-tma-footer">
                      <div className="aw-tma-mainbtn">Оплатить · 299 ₽</div>
                    </div>
                  </div>
                )}

                <div className="aw-ios-home-bar" aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
