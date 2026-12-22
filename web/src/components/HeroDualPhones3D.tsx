import React, { useState } from 'react';
import { ArrowUpRight, Bot, Check, CreditCard, Globe, Send, Sparkles } from 'lucide-react';

interface DemoScenario {
  id: string;
  label: string;
  botHandle: string;
  userCmd: string;
  botTitle: string;
  botText: string;
  buttons: Array<{ text: string; tone: 'crimson' | 'green' | 'neutral' }>;
  latency: string;
  actionNote: string;
}

const SCENARIOS: DemoScenario[] = [
  {
    id: 'shop',
    label: 'Автошоп',
    botHandle: '@pulse_shop_bot',
    userCmd: '/start',
    botTitle: 'Магазин цифровых доступов',
    botText: 'Подписка на канал проверена. Выберите тариф — выдача ключа происходит сразу после оплаты.',
    buttons: [
      { text: 'Открыть витрину Mini App', tone: 'crimson' },
      { text: 'Оплатить · 299 ₽ / 149 ★', tone: 'green' },
      { text: 'Мои заказы и баланс', tone: 'neutral' },
    ],
    latency: '11 мс',
    actionNote: 'Оплата 0% · Автовыдача из БД',
  },
  {
    id: 'ai',
    label: 'ИИ-Агент',
    botHandle: '@assistant_ai_bot',
    userCmd: 'Какой тариф выбрать для 3 ботов?',
    botTitle: 'ИИ-консультант 24/7',
    botText: 'Подойдёт Pro (299 ₽/мес): до 5 активных ботов, цветные кнопки, таблицы клиентов и 0% комиссии.',
    buttons: [
      { text: 'Подключить Pro на 7 дней', tone: 'crimson' },
      { text: 'Сравнить с MiniApp Pro', tone: 'neutral' },
    ],
    latency: '14 мс',
    actionNote: 'База знаний · Автопродажи',
  },
  {
    id: 'miniapp',
    label: 'Mini App',
    botHandle: 'pulse.drendor.com',
    userCmd: 'Открыть каталог',
    botTitle: 'Встроенное приложение в Telegram',
    botText: 'Полноценная витрина на вашем поддомене с автоматическим HTTPS, корзиной и приёмом Stars, USDT и СБП.',
    buttons: [
      { text: 'Оформить подписку Pro', tone: 'crimson' },
      { text: 'Активировать промокод', tone: 'green' },
    ],
    latency: '9 мс',
    actionNote: 'Cloudflare Edge · Авто SSL',
  },
];

/**
 * Interactive Live Telegram Bot & Mini App Stage inside Hero.
 * Lets visitors click real scenario tabs & buttons directly in the hero.
 */
export const HeroDualPhones3D: React.FC = () => {
  const [activeId, setActiveId] = useState<string>('shop');
  const [clickedBtn, setClickedBtn] = useState<string | null>(null);

  const sc = SCENARIOS.find((s) => s.id === activeId) || SCENARIOS[0];

  const handleSelectScenario = (id: string) => {
    setActiveId(id);
    setClickedBtn(null);
  };

  return (
    <div className="aw-hero-demo">
      {/* Top Scenario Switcher Tabs */}
      <div className="aw-hero-demo-tabs" role="tablist" aria-label="Примеры работы Drendor">
        {SCENARIOS.map((item) => {
          const on = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => handleSelectScenario(item.id)}
              className={`aw-hero-demo-tab ${on ? 'is-active' : ''}`}
            >
              {item.id === 'shop' && <CreditCard size={13} />}
              {item.id === 'ai' && <Sparkles size={13} />}
              {item.id === 'miniapp' && <Globe size={13} />}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Live Interactive Telegram Preview Window */}
      <div className="aw-hero-demo-card">
        <div className="aw-hero-demo-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="aw-hero-demo-avatar">
              <Bot size={16} color="#ffffff" />
            </span>
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#f5f2ef', lineHeight: 1.2 }}>
                {sc.botHandle}
              </div>
              <div style={{ fontSize: 11.5, color: '#8f888c' }}>
                бот · отвечает за {sc.latency}
              </div>
            </div>
          </div>
          <span className="aw-hero-demo-live">
            <span className="aw-hero-demo-dot" />
            Онлайн
          </span>
        </div>

        <div className="aw-hero-demo-chat">
          {/* User bubble */}
          <div className="aw-hero-demo-user">{sc.userCmd}</div>

          {/* Bot reply bubble */}
          <div className="aw-hero-demo-bot">
            <div style={{ fontSize: 14, fontWeight: 700, color: '#ffffff', marginBottom: 5 }}>
              {sc.botTitle}
            </div>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: '#d0c9cd' }}>
              {sc.botText}
            </p>
          </div>

          {/* Interactive Telegram Inline Buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {sc.buttons.map((b) => {
              const pressed = clickedBtn === b.text;
              return (
                <button
                  key={b.text}
                  type="button"
                  onClick={() => setClickedBtn(b.text)}
                  className={`aw-hero-demo-btn is-${b.tone}`}
                >
                  {pressed ? <Check size={14} /> : <Send size={13} style={{ opacity: 0.8 }} />}
                  <span>{pressed ? `Выполнено: ${b.text}` : b.text}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="aw-hero-demo-foot">
          <span style={{ fontSize: 12, color: '#9b9498' }}>{sc.actionNote}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: '#ff6b86' }}>
            Живое превью <ArrowUpRight size={13} />
          </span>
        </div>
      </div>
    </div>
  );
};
