import React, { useState } from 'react';
import { MessageSquare, MousePointerClick, Play } from 'lucide-react';

type ActiveNode = 'start' | 'message' | 'buttons';

const MESSAGE_VARIANTS: Record<ActiveNode, { greeting: string; sub: string; buttons: string[] }> = {
  start: {
    greeting: 'Здравствуйте!',
    sub: 'Чем могу помочь?',
    buttons: ['Цены', 'Контакты'],
  },
  message: {
    greeting: 'Здравствуйте!',
    sub: 'Чем могу помочь?',
    buttons: ['Цены', 'Контакты'],
  },
  buttons: {
    greeting: 'Отличный выбор!',
    sub: 'Открываю прайс и контакты.',
    buttons: ['Цены', 'Контакты'],
  },
};

/**
 * Interactive Visual Bot Flow Stage in Hero:
 * Dot-grid canvas + 3 rounded scenario cards (Старт → Сообщение → Кнопки)
 * connected by smooth crimson Bezier curves + peeking 3D Drendor bot mascot.
 * Adapts natively to both Dark and Crisp Light themes.
 */
export const HeroDualPhones3D: React.FC = () => {
  const [activeNode, setActiveNode] = useState<ActiveNode>('message');
  const [pulseKey, setPulseKey] = useState(0);

  const handleSelect = (node: ActiveNode) => {
    setActiveNode(node);
    setPulseKey((k) => k + 1);
  };

  const content = MESSAGE_VARIANTS[activeNode];

  // Subtle eye shift toward the clicked node
  const eyeShiftX = activeNode === 'start' ? -3 : activeNode === 'buttons' ? -2 : 0;
  const eyeShiftY = activeNode === 'buttons' ? 2 : activeNode === 'start' ? -1 : 0;

  return (
    <div className="aw-flow-hero" role="region" aria-label="Схема сценария Telegram-бота">
      {/* Dot-grid backdrop */}
      <div className="aw-flow-dots" aria-hidden="true" />
      <div className="aw-flow-glow" aria-hidden="true" />

      {/* Smooth Bezier Connectors + Port Dots (560 × 440 virtual coordinate space) */}
      <svg
        className="aw-flow-svg"
        viewBox="0 0 560 440"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="drFlowStroke" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ff385c" />
            <stop offset="100%" stopColor="#e11d48" />
          </linearGradient>
          <filter id="drPortGlow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Curve 1: Старт (right: 196, 98) → Сообщение (left: 274, 198) */}
        <path
          d="M 196 98 C 254 98, 224 198, 274 198"
          stroke="url(#drFlowStroke)"
          strokeWidth="2.6"
          strokeLinecap="round"
          opacity="0.82"
        />
        <path
          key={`c1-${pulseKey}`}
          d="M 196 98 C 254 98, 224 198, 274 198"
          stroke="#ff859b"
          strokeWidth="3.2"
          strokeLinecap="round"
          className="aw-flow-pulse"
        />

        {/* Curve 2: Сообщение (bottom: 382, 266) → Кнопки (right: 282, 354) */}
        <path
          d="M 382 266 C 382 326, 326 304, 282 354"
          stroke="url(#drFlowStroke)"
          strokeWidth="2.6"
          strokeLinecap="round"
          opacity="0.82"
        />
        <path
          key={`c2-${pulseKey}`}
          d="M 382 266 C 382 326, 326 304, 282 354"
          stroke="#ff859b"
          strokeWidth="3.2"
          strokeLinecap="round"
          className="aw-flow-pulse aw-flow-pulse--d2"
        />

        {/* Connector port dots */}
        <circle cx="196" cy="98" r="6" fill="#ff385c" filter="url(#drPortGlow)" />
        <circle cx="274" cy="198" r="6" fill="#ff385c" filter="url(#drPortGlow)" />
        <circle cx="382" cy="266" r="6" fill="#ff385c" filter="url(#drPortGlow)" />
        <circle cx="282" cy="354" r="6" fill="#ff385c" filter="url(#drPortGlow)" />
      </svg>

      {/* Node 1: Старт (top-left) */}
      <button
        type="button"
        onClick={() => handleSelect('start')}
        className={`aw-flow-node aw-flow-node--start ${activeNode === 'start' ? 'is-active' : ''}`}
      >
        <span className="aw-flow-badge">
          <Play size={16} strokeWidth={2.2} />
        </span>
        <span className="aw-flow-title">Старт</span>
      </button>

      {/* Node 2: Сообщение + Peeking 3D Mascot (middle-right) */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => handleSelect('message')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleSelect('message');
          }
        }}
        className={`aw-flow-node aw-flow-node--message ${activeNode === 'message' ? 'is-active' : ''}`}
      >
        {/* 3D Glossy Peeking Bot Mascot */}
        <div className="aw-mascot-wrap" aria-hidden="true">
          <svg viewBox="0 0 132 104" width="118" height="93" fill="none">
            <defs>
              <radialGradient id="drHeadShell" cx="38%" cy="22%" r="72%">
                <stop offset="0%" stopColor="#464b56" />
                <stop offset="48%" stopColor="#1e222a" />
                <stop offset="100%" stopColor="#0d0e12" />
              </radialGradient>
              <linearGradient id="drVisor" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#0c0d11" />
                <stop offset="100%" stopColor="#171920" />
              </linearGradient>
              <radialGradient id="drCrimsonGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ff6b86" />
                <stop offset="65%" stopColor="#ff385c" />
                <stop offset="100%" stopColor="#e11d48" />
              </radialGradient>
              <radialGradient id="drPawGrad" cx="35%" cy="28%" r="70%">
                <stop offset="0%" stopColor="#434853" />
                <stop offset="60%" stopColor="#1d2028" />
                <stop offset="100%" stopColor="#0d0e12" />
              </radialGradient>
              <filter id="drEyeGlow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="3.2" result="g" />
                <feMerge>
                  <feMergeNode in="g" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Antenna stem + glowing crimson orb */}
            <rect x="75" y="13" width="3" height="10" rx="1.5" fill="#2e323c" />
            <circle cx="76.5" cy="11" r="6" fill="url(#drCrimsonGlow)" filter="url(#drEyeGlow)" />

            {/* Right crimson earpiece */}
            <ellipse cx="107" cy="52" rx="7.5" ry="13.5" fill="url(#drCrimsonGlow)" />

            {/* Main 3D rounded head */}
            <rect x="20" y="20" width="88" height="68" rx="34" fill="url(#drHeadShell)" />
            {/* Top specular rim light */}
            <path
              d="M 38 25 C 52 21, 76 21, 90 25"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="2.2"
              strokeLinecap="round"
            />

            {/* Recessed dark glass visor */}
            <rect x="29" y="32" width="66" height="44" rx="22" fill="url(#drVisor)" stroke="rgba(255,255,255,0.1)" strokeWidth="1" />

            {/* Glowing crimson eyes + cute smile */}
            <g transform={`translate(${eyeShiftX}, ${eyeShiftY})`} className="aw-mascot-face">
              <rect x="43" y="45" width="9.5" height="18" rx="4.75" fill="#ff4769" filter="url(#drEyeGlow)" />
              <rect x="71" y="45" width="9.5" height="18" rx="4.75" fill="#ff4769" filter="url(#drEyeGlow)" />
              {/* Tiny white specular dots inside eyes */}
              <circle cx="46" cy="49" r="1.6" fill="#ffffff" opacity="0.85" />
              <circle cx="74" cy="49" r="1.6" fill="#ffffff" opacity="0.85" />
              {/* Smile */}
              <path
                d="M 57 62 Q 62 67 67 62"
                stroke="#ff6b86"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
                filter="url(#drEyeGlow)"
              />
            </g>

            {/* Two little glossy paws resting over the card edge */}
            <ellipse cx="32" cy="87" rx="14" ry="8.5" fill="url(#drPawGrad)" />
            <ellipse cx="98" cy="83" rx="13.5" ry="8" fill="url(#drPawGrad)" />
          </svg>
        </div>

        <div className="aw-flow-node-head">
          <span className="aw-flow-badge">
            <MessageSquare size={16} strokeWidth={2.1} />
          </span>
          <span className="aw-flow-title">Сообщение</span>
        </div>
        <div className="aw-flow-copy">
          <div>{content.greeting}</div>
          <div>{content.sub}</div>
        </div>
      </div>

      {/* Node 3: Кнопки (bottom-left) */}
      <button
        type="button"
        onClick={() => handleSelect('buttons')}
        className={`aw-flow-node aw-flow-node--buttons ${activeNode === 'buttons' ? 'is-active' : ''}`}
      >
        <div className="aw-flow-node-head">
          <span className="aw-flow-badge">
            <MousePointerClick size={16} strokeWidth={2.1} />
          </span>
          <span className="aw-flow-title">Кнопки</span>
        </div>
        <div className="aw-flow-copy">
          {content.buttons.join(' · ')}
        </div>
      </button>
    </div>
  );
};
