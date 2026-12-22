import React, { useState } from 'react';
import { MessageSquare, MousePointerClick, Play } from 'lucide-react';
import { CrimsonSilkShader } from './CrimsonSilkShader';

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
 * Live CrimsonSilkShader backdrop + subtle dot-grid + 3 frosted scenario cards
 * (Старт → Сообщение → Кнопки) connected by luminous Bezier curves
 * + Drendor Pearl-White & Crimson 3D robot mascot with signature ✦ star antenna.
 */
export const HeroDualPhones3D: React.FC = () => {
  const [activeNode, setActiveNode] = useState<ActiveNode>('message');
  const [pulseKey, setPulseKey] = useState(0);

  const handleSelect = (node: ActiveNode) => {
    setActiveNode(node);
    setPulseKey((k) => k + 1);
  };

  const content = MESSAGE_VARIANTS[activeNode];
  const eyeShiftX = activeNode === 'start' ? -3 : activeNode === 'buttons' ? -2 : 0;
  const eyeShiftY = activeNode === 'buttons' ? 2 : activeNode === 'start' ? -1 : 0;

  return (
    <div className="aw-flow-hero" role="region" aria-label="Схема сценария Telegram-бота">
      {/* Iconic Live Crimson Silk Shader Background */}
      <CrimsonSilkShader />
      <div className="aw-flow-silk-tint" aria-hidden="true" />
      <div className="aw-flow-dots" aria-hidden="true" />

      {/* Smooth Luminous Bezier Connectors + Port Dots (560 × 440) */}
      <svg
        className="aw-flow-svg"
        viewBox="0 0 560 440"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="drFlowStroke" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#ff8da3" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#ff385c" stopOpacity="0.95" />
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
          opacity="0.86"
        />
        <path
          key={`c1-${pulseKey}`}
          d="M 196 98 C 254 98, 224 198, 274 198"
          stroke="#ffffff"
          strokeWidth="3.4"
          strokeLinecap="round"
          className="aw-flow-pulse"
        />

        {/* Curve 2: Сообщение (bottom: 382, 266) → Кнопки (right: 282, 354) */}
        <path
          d="M 382 266 C 382 326, 326 304, 282 354"
          stroke="url(#drFlowStroke)"
          strokeWidth="2.6"
          strokeLinecap="round"
          opacity="0.86"
        />
        <path
          key={`c2-${pulseKey}`}
          d="M 382 266 C 382 326, 326 304, 282 354"
          stroke="#ffffff"
          strokeWidth="3.4"
          strokeLinecap="round"
          className="aw-flow-pulse aw-flow-pulse--d2"
        />

        {/* Luminous Connector Port Dots */}
        <circle cx="196" cy="98" r="5.5" fill="#ffffff" stroke="#ff385c" strokeWidth="2.5" filter="url(#drPortGlow)" />
        <circle cx="274" cy="198" r="5.5" fill="#ffffff" stroke="#ff385c" strokeWidth="2.5" filter="url(#drPortGlow)" />
        <circle cx="382" cy="266" r="5.5" fill="#ffffff" stroke="#ff385c" strokeWidth="2.5" filter="url(#drPortGlow)" />
        <circle cx="282" cy="354" r="5.5" fill="#ffffff" stroke="#ff385c" strokeWidth="2.5" filter="url(#drPortGlow)" />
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

      {/* Node 2: Сообщение + Drendor Pearl-White & Crimson 3D Mascot */}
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
        {/* Drendor Signature 3D Mascot (Pearl Ceramic + Crimson Visor + ✦ Star Antenna) */}
        <div className="aw-mascot-wrap" aria-hidden="true">
          <svg viewBox="0 0 136 112" width="124" height="102" fill="none">
            <defs>
              {/* Pearl Ceramic Shell */}
              <radialGradient id="drPearlShell" cx="34%" cy="18%" r="76%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="52%" stopColor="#f2eef2" />
                <stop offset="86%" stopColor="#d8cfd6" />
                <stop offset="100%" stopColor="#b8aab4" />
              </radialGradient>
              {/* Deep Smoked Ruby-Obsidian Visor */}
              <linearGradient id="drRubyVisor" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#1c0d13" />
                <stop offset="100%" stopColor="#0b0609" />
              </linearGradient>
              {/* Signal Crimson Accent */}
              <linearGradient id="drCrimsonAccent" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ff6b86" />
                <stop offset="50%" stopColor="#ff385c" />
                <stop offset="100%" stopColor="#c80e32" />
              </linearGradient>
              {/* Pearl Ceramic Paws */}
              <radialGradient id="drPearlPaw" cx="35%" cy="24%" r="72%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="64%" stopColor="#ebe4e9" />
                <stop offset="100%" stopColor="#c5b8c1" />
              </radialGradient>
              <filter id="drMascotGlow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="2.8" result="g" />
                <feMerge>
                  <feMergeNode in="g" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Sleek antenna stem + Drendor signature 4-point crimson star ✦ */}
            <rect x="75.5" y="18" width="3" height="11" rx="1.5" fill="#d9cfd6" />
            <path
              d="M 77 4 C 78.2 11.4 80.1 13.3 87.5 14.5 C 80.1 15.7 78.2 17.6 77 25 C 75.8 17.6 73.9 15.7 66.5 14.5 C 73.9 13.3 75.8 11.4 77 4 Z"
              fill="url(#drCrimsonAccent)"
              filter="url(#drMascotGlow)"
            />

            {/* Left & Right Crimson Metallic Earpieces */}
            <ellipse cx="22" cy="58" rx="6.5" ry="12" fill="url(#drCrimsonAccent)" />
            <ellipse cx="110" cy="58" rx="7.5" ry="14" fill="url(#drCrimsonAccent)" />
            <ellipse cx="111.5" cy="55" rx="2.2" ry="5" fill="#ffffff" opacity="0.45" />

            {/* Main Pearl-White Sculptural Head */}
            <rect x="22" y="25" width="88" height="69" rx="34.5" fill="url(#drPearlShell)" stroke="rgba(255,255,255,0.7)" strokeWidth="1.2" />

            {/* Top glossy ceramic highlight */}
            <path
              d="M 40 31 C 54 27, 78 27, 92 31"
              stroke="#ffffff"
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.9"
            />

            {/* Recessed Ruby-Obsidian Glass Visor */}
            <rect
              x="31"
              y="37"
              width="68"
              height="45"
              rx="22.5"
              fill="url(#drRubyVisor)"
              stroke="rgba(255,56,92,0.38)"
              strokeWidth="1.2"
            />
            {/* Subtle glass reflection arc inside visor */}
            <path
              d="M 41 44 C 52 40, 72 40, 84 43"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1.8"
              strokeLinecap="round"
            />

            {/* Expressive Luminous Crimson-Rose Eyes + Smile */}
            <g transform={`translate(${eyeShiftX}, ${eyeShiftY})`} className="aw-mascot-face">
              <rect x="46" y="49" width="9.5" height="17.5" rx="4.75" fill="#ff4769" filter="url(#drMascotGlow)" />
              <rect x="74" y="49" width="9.5" height="17.5" rx="4.75" fill="#ff4769" filter="url(#drMascotGlow)" />
              {/* Crisp white sparkle catchlights */}
              <circle cx="49" cy="53" r="2" fill="#ffffff" />
              <circle cx="77" cy="53" r="2" fill="#ffffff" />
              {/* Friendly smile */}
              <path
                d="M 60 66 Q 65 71 70 66"
                stroke="#ff859b"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
                filter="url(#drMascotGlow)"
              />
            </g>

            {/* Two Pearl-Ceramic Paws with subtle crimson rim resting on card edge */}
            <ellipse cx="34" cy="94" rx="14.5" ry="8.5" fill="url(#drPearlPaw)" stroke="rgba(255,255,255,0.65)" strokeWidth="1" />
            <ellipse cx="100" cy="91" rx="14" ry="8" fill="url(#drPearlPaw)" stroke="rgba(255,255,255,0.65)" strokeWidth="1" />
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
