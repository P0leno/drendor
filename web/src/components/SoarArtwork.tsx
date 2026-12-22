import React, { useMemo } from 'react';
import QRCode from 'qrcode';

/**
 * 4-pointed concave Soar star logo (`✦ drendor`)
 */
export const DrendorStarIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 24,
  color = 'currentColor',
}) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
    <path
      d="M14 1.5C14.85 9.8 18.2 13.15 26.5 14C18.2 14.85 14.85 18.2 14 26.5C13.15 18.2 9.8 14.85 1.5 14C9.8 13.15 13.15 9.8 14 1.5Z"
      fill={color}
    />
  </svg>
);

/**
 * Multi-layered soft volumetric clouds rising from the bottom of `.soar-sky-frame`
 */
export const VolumetricClouds: React.FC<{
  height?: number;
  foregroundMist?: boolean;
}> = ({ height = 290, foregroundMist = false }) => (
  <svg
    viewBox="0 0 1440 340"
    preserveAspectRatio="none"
    style={{
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: -2,
      width: '100%',
      height,
      pointerEvents: 'none',
      zIndex: foregroundMist ? 11 : 3,
      opacity: foregroundMist ? 0.88 : 1,
    }}
    aria-hidden="true"
  >
    <defs>
      <filter id={foregroundMist ? 'cloudBlurFg' : 'cloudBlurBg'} x="-10%" y="-30%" width="120%" height="160%">
        <feGaussianBlur stdDeviation={foregroundMist ? '16' : '12'} />
      </filter>
      <linearGradient id="cloudFadeWhite" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.0" />
        <stop offset="38%" stopColor="#fff7f9" stopOpacity="0.72" />
        <stop offset="78%" stopColor="#ffffff" stopOpacity="0.96" />
        <stop offset="100%" stopColor="var(--cloud-base)" stopOpacity="1" />
      </linearGradient>
      <linearGradient id="cloudPuffGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
        <stop offset="60%" stopColor="#fdf2f5" stopOpacity="0.96" />
        <stop offset="100%" stopColor="var(--cloud-base)" stopOpacity="1" />
      </linearGradient>
    </defs>

    {!foregroundMist && (
      <g filter="url(#cloudBlurBg)">
        {/* Distant atmospheric rose-white cloud shelf */}
        <ellipse cx="140" cy="185" rx="260" ry="110" fill="rgba(255,235,240,0.48)" />
        <ellipse cx="430" cy="175" rx="250" ry="105" fill="rgba(255,240,244,0.52)" />
        <ellipse cx="760" cy="160" rx="310" ry="120" fill="rgba(255,245,247,0.56)" />
        <ellipse cx="1090" cy="175" rx="260" ry="110" fill="rgba(255,238,242,0.5)" />
        <ellipse cx="1340" cy="180" rx="250" ry="115" fill="rgba(255,242,245,0.54)" />

        {/* Main fluffy cloud billows */}
        <circle cx="80" cy="245" r="145" fill="url(#cloudPuffGrad)" />
        <circle cx="255" cy="235" r="135" fill="url(#cloudPuffGrad)" />
        <circle cx="425" cy="250" r="130" fill="url(#cloudPuffGrad)" />
        <circle cx="600" cy="228" r="150" fill="url(#cloudPuffGrad)" />
        <circle cx="810" cy="236" r="155" fill="url(#cloudPuffGrad)" />
        <circle cx="1015" cy="242" r="140" fill="url(#cloudPuffGrad)" />
        <circle cx="1210" cy="230" r="145" fill="url(#cloudPuffGrad)" />
        <circle cx="1390" cy="242" r="150" fill="url(#cloudPuffGrad)" />
      </g>
    )}

    {foregroundMist && (
      <g filter="url(#cloudBlurFg)">
        <ellipse cx="190" cy="288" rx="230" ry="74" fill="url(#cloudPuffGrad)" />
        <ellipse cx="520" cy="296" rx="250" ry="68" fill="url(#cloudPuffGrad)" />
        <ellipse cx="720" cy="312" rx="290" ry="64" fill="url(#cloudPuffGrad)" />
        <ellipse cx="980" cy="294" rx="240" ry="72" fill="url(#cloudPuffGrad)" />
        <ellipse cx="1280" cy="288" rx="250" ry="78" fill="url(#cloudPuffGrad)" />
      </g>
    )}

    <rect x="0" y={foregroundMist ? '285' : '255'} width="1440" height="90" fill="url(#cloudFadeWhite)" />
  </svg>
);

/**
 * 5 Glossy Metallic Chrome & Ruby 3D Sculptures + Floating Soar Pills (matching soar_ref_desktop2.png)
 */
export const Hero3DCluster: React.FC<{
  onSelectPreset?: (presetId: string) => void;
}> = ({ onSelectPreset }) => {
  return (
    <div
      style={{
        position: 'relative',
        zIndex: 8,
        maxWidth: 1160,
        margin: '18px auto 0',
        height: 335,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '0 16px',
      }}
    >
      {/* 1. Far Left — 3D Brushed Chrome Scratch Puzzle Controller Block */}
      <div
        className="animate-float"
        style={{
          position: 'relative',
          width: 175,
          marginRight: -16,
          marginBottom: 88,
          transform: 'rotate(-10deg)',
          zIndex: 4,
          flexShrink: 0,
        }}
      >
        <svg viewBox="0 0 200 160" width="100%" style={{ overflow: 'visible', filter: 'drop-shadow(0 18px 26px rgba(52,4,14,0.28))' }}>
          <defs>
            <linearGradient id="chromeFace1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="38%" stopColor="#dfe3ea" />
              <stop offset="72%" stopColor="#b2bac6" />
              <stop offset="100%" stopColor="#f8fafc" />
            </linearGradient>
            <linearGradient id="chromeSide1" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3b0712" />
              <stop offset="55%" stopColor="#140408" />
              <stop offset="100%" stopColor="#6b0d20" />
            </linearGradient>
          </defs>
          {/* Extruded 3D dark chrome side */}
          <path
            d="M34 46 C34 32 45 22 58 22 H82 C85 10 105 10 108 22 H144 C158 22 168 32 168 46 V116 C168 130 156 140 142 140 H116 L104 118 H84 L72 140 H46 C32 140 22 130 22 116 Z"
            transform="translate(-9, 12)"
            fill="url(#chromeSide1)"
          />
          {/* Glossy chrome top face */}
          <path
            d="M34 46 C34 32 45 22 58 22 H82 C85 10 105 10 108 22 H144 C158 22 168 32 168 46 V116 C168 130 156 140 142 140 H116 L104 118 H84 L72 140 H46 C32 140 22 130 22 116 Z"
            fill="url(#chromeFace1)"
            stroke="#ffffff"
            strokeWidth="2.5"
          />
          {/* Tactile Plus Cross & Connector Ports */}
          <path d="M64 64 V92 M50 78 H78" stroke="#24070d" strokeWidth="9" strokeLinecap="round" />
          <circle cx="128" cy="68" r="9.5" fill="#c8102e" />
          <circle cx="144" cy="92" r="8.5" fill="#24070d" />
        </svg>
      </div>

      {/* 2. Mid-Left — Deep Ruby Faceted Gem / Incognito Diamond + Floating Pill */}
      <div
        className="animate-float-delayed"
        style={{
          position: 'relative',
          width: 230,
          marginRight: -28,
          marginBottom: 62,
          zIndex: 5,
          flexShrink: 0,
        }}
      >
        <svg viewBox="0 0 240 190" width="100%" style={{ filter: 'drop-shadow(0 22px 32px rgba(65,4,16,0.34))' }}>
          <defs>
            <linearGradient id="rubyTop" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ff5b7f" />
              <stop offset="45%" stopColor="#c8102e" />
              <stop offset="100%" stopColor="#690619" />
            </linearGradient>
            <linearGradient id="rubyFacetLeft" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#4c0412" />
            </linearGradient>
            <linearGradient id="rubyFacetRight" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="50%" stopColor="#9e0e29" />
              <stop offset="100%" stopColor="#3b030e" />
            </linearGradient>
          </defs>
          {/* 3D Extruded shadow base */}
          <polygon points="62,36 178,36 220,88 120,176 20,88" transform="translate(-8, 10)" fill="#240208" />
          {/* Faceted Ruby Gem */}
          <polygon points="62,36 178,36 220,88 120,176 20,88" fill="url(#rubyTop)" stroke="rgba(255,255,255,0.65)" strokeWidth="2" />
          <polygon points="62,36 120,36 92,88 20,88" fill="url(#rubyFacetLeft)" />
          <polygon points="120,36 178,36 220,88 148,88" fill="url(#rubyFacetRight)" />
          <polygon points="92,88 148,88 120,176" fill="#be123c" />
          <polygon points="20,88 92,88 120,176" fill="#590616" />
          <polygon points="148,88 220,88 120,176" fill="#880b23" />
          {/* Specular facet lines */}
          <polyline
            points="20,88 92,88 120,36 148,88 220,88"
            fill="none"
            stroke="rgba(255,225,232,0.75)"
            strokeWidth="2"
          />
        </svg>

        <button
          type="button"
          onClick={() => onSelectPreset?.('anon_reveal')}
          className="soar-float-tag"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 8,
            transform: 'translateX(-54%)',
            cursor: 'pointer',
          }}
        >
          <span>Анонимки</span>
          <span className="soar-float-chip">49 ⭐</span>
        </button>
      </div>

      {/* 3. Center Hero Centerpiece — Giant Bevelled Chrome & Crimson 3D Telegram Star */}
      <div
        style={{
          position: 'relative',
          width: 340,
          marginBottom: 8,
          zIndex: 9,
          flexShrink: 0,
        }}
      >
        <svg
          viewBox="0 0 340 310"
          width="100%"
          style={{
            overflow: 'visible',
            filter: 'drop-shadow(0 28px 44px rgba(56, 4, 15, 0.36))',
          }}
        >
          <defs>
            <linearGradient id="starExtrude" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#140307" />
              <stop offset="52%" stopColor="#4c0615" />
              <stop offset="100%" stopColor="#190409" />
            </linearGradient>
            <linearGradient id="starChrome" x1="0.15" y1="0.05" x2="0.85" y2="0.95">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="30%" stopColor="#f3eef0" />
              <stop offset="56%" stopColor="#cad0db" />
              <stop offset="78%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#d8c5cc" />
            </linearGradient>
            <linearGradient id="starStreak" x1="0" y1="0" x2="1" y2="0.4">
              <stop offset="0%" stopColor="#9e0e29" />
              <stop offset="100%" stopColor="#e11d48" />
            </linearGradient>
          </defs>

          {/* Deep 3D Extruded Back Rim (like Auto Stars Ultra in soar_ref_desktop2.png) */}
          <path
            d="M175 18 C184 18 191 24 196 35 L224 98 L292 106 C305 108 310 122 300 131 L248 178 L262 246 C265 259 252 269 240 262 L175 228 L110 262 C98 269 85 259 88 246 L102 178 L50 131 C40 122 45 108 58 106 L126 98 L154 35 C159 24 166 18 175 18 Z"
            transform="translate(-18, 14)"
            fill="url(#starExtrude)"
          />

          {/* Glossy Specular Chrome Front Star */}
          <path
            d="M175 18 C184 18 191 24 196 35 L224 98 L292 106 C305 108 310 122 300 131 L248 178 L262 246 C265 259 252 269 240 262 L175 228 L110 262 C98 269 85 259 88 246 L102 178 L50 131 C40 122 45 108 58 106 L126 98 L154 35 C159 24 166 18 175 18 Z"
            fill="url(#starChrome)"
            stroke="#ffffff"
            strokeWidth="3.5"
          />

          {/* Signature Telegram Star inner dynamic cutout */}
          <path
            d="M126 196 L186 146 L162 142 L206 108"
            fill="none"
            stroke="url(#starStreak)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Specular top bevel highlight */}
          <path
            d="M175 26 L218 104 L288 112"
            fill="none"
            stroke="#ffffff"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.9"
          />
        </svg>

        <button
          type="button"
          onClick={() => onSelectPreset?.('all_in_one')}
          className="soar-float-tag"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 18,
            transform: 'translateX(-50%)',
            zIndex: 14,
            cursor: 'pointer',
          }}
        >
          <span>Кубики + ИИ</span>
          <span className="soar-float-chip">0 кода</span>
        </button>
      </div>

      {/* 4. Mid-Right — 3D Brushed Chrome Hexagonal Mini App Frame + Floating Pill */}
      <div
        className="animate-float"
        style={{
          position: 'relative',
          width: 220,
          marginLeft: -24,
          marginBottom: 60,
          zIndex: 5,
          flexShrink: 0,
        }}
      >
        <svg viewBox="0 0 220 200" width="100%" style={{ filter: 'drop-shadow(0 20px 30px rgba(55,4,15,0.3))' }}>
          <defs>
            <linearGradient id="hexChrome" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="48%" stopColor="#cfd6e0" />
              <stop offset="100%" stopColor="#f8fafc" />
            </linearGradient>
          </defs>
          {/* Extruded dark rim */}
          <path
            d="M110 20 L186 64 V152 L110 192 L34 152 V64 Z"
            transform="translate(10, 10)"
            fill="#28040b"
          />
          {/* Outer Chrome Hex Ring */}
          <path
            d="M110 20 L186 64 V152 L110 192 L34 152 V64 Z"
            fill="url(#hexChrome)"
            stroke="#ffffff"
            strokeWidth="2.5"
          />
          {/* Inner Cutout + Core Square (like Auto Robux sculpture in soar_ref_desktop2.png) */}
          <path d="M110 46 L162 76 V138 L110 166 L58 138 V76 Z" fill="#7d0920" />
          <path d="M110 58 L150 82 V132 L110 154 L70 132 V82 Z" fill="url(#hexChrome)" />
          <rect x="92" y="90" width="36" height="36" rx="6" fill="#39030e" />
        </svg>

        <a
          href="/miniapps"
          className="soar-float-tag"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 8,
            transform: 'translateX(-46%)',
          }}
        >
          <span>Mini App</span>
          <span className="soar-float-chip">*.drendor.com</span>
        </a>
      </div>

      {/* 5. Far Right — Tilted 3D Chrome Telegram Emblem Disc */}
      <div
        className="animate-float-delayed"
        style={{
          position: 'relative',
          width: 170,
          marginLeft: -12,
          marginBottom: 92,
          transform: 'rotate(11deg)',
          zIndex: 4,
          flexShrink: 0,
        }}
      >
        <svg viewBox="0 0 180 180" width="100%" style={{ filter: 'drop-shadow(0 18px 28px rgba(55,4,15,0.28))' }}>
          <defs>
            <linearGradient id="discChrome" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="45%" stopColor="#c7cfd9" />
              <stop offset="80%" stopColor="#eef2f6" />
              <stop offset="100%" stopColor="#9aa4b2" />
            </linearGradient>
          </defs>
          <circle cx="96" cy="96" r="68" fill="#26030a" />
          <circle cx="88" cy="88" r="68" fill="url(#discChrome)" stroke="#ffffff" strokeWidth="2.5" />
          {/* Negative-space Paper Plane / Piston */}
          <path
            d="M52 88 L120 60 L102 122 L84 100 L68 112 L72 94 Z"
            fill="#4a0513"
          />
          <circle cx="114" cy="70" r="8" fill="#e11d48" />
        </svg>
      </div>
    </div>
  );
};

/**
 * Glossy 3D Metallic Chrome Key (matching soar_ref_login2.png)
 */
export const Key3DSculpture: React.FC = () => (
  <svg
    width="118"
    height="84"
    viewBox="0 0 150 105"
    fill="none"
    style={{ filter: 'drop-shadow(0 12px 20px rgba(48, 5, 14, 0.18))' }}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="keyMetalTop" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#ffffff" />
        <stop offset="35%" stopColor="#d8dee7" />
        <stop offset="70%" stopColor="#9ea7b5" />
        <stop offset="100%" stopColor="#f8fafc" />
      </linearGradient>
      <linearGradient id="keyExtrude" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#1c050a" />
        <stop offset="60%" stopColor="#4f0716" />
        <stop offset="100%" stopColor="#120407" />
      </linearGradient>
    </defs>
    {/* 3D Extruded Dark Rim */}
    <path
      d="M52 16 C28 16 12 31 12 50 C12 69 28 84 52 84 C65 84 76 78 83 69 L98 76 L104 68 L116 74 L122 86 L142 78 L138 60 L90 38 C87 25 71 16 52 16 Z"
      transform="translate(0, 10)"
      fill="url(#keyExtrude)"
    />
    {/* Glossy Metallic Top Face */}
    <path
      d="M52 16 C28 16 12 31 12 50 C12 69 28 84 52 84 C65 84 76 78 83 69 L98 76 L104 68 L116 74 L122 86 L142 78 L138 60 L90 38 C87 25 71 16 52 16 Z"
      fill="url(#keyMetalTop)"
      stroke="#ffffff"
      strokeWidth="2"
    />
    {/* Keyhole Ring */}
    <ellipse cx="48" cy="50" rx="17" ry="14" fill="#2c060e" />
    <ellipse cx="49" cy="52" rx="14" ry="11" fill="#ffffff" />
  </svg>
);

/**
 * Two 3D Cloud Server Nodes (matching soar_ref_plans2.png in Crimson & Brushed Silver)
 */
export const Hosting3DBoxes: React.FC = () => (
  <div
    style={{
      position: 'relative',
      zIndex: 8,
      maxWidth: 640,
      margin: '16px auto -8px',
      display: 'flex',
      justifyContent: 'center',
    }}
  >
    <svg
      viewBox="0 0 580 280"
      width="100%"
      style={{ filter: 'drop-shadow(0 26px 40px rgba(52, 4, 14, 0.34))' }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="rubyNodeTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ff6b8b" />
          <stop offset="48%" stopColor="#d91638" />
          <stop offset="100%" stopColor="#880b23" />
        </linearGradient>
        <linearGradient id="rubyNodeLeft" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7f0921" />
          <stop offset="100%" stopColor="#2e030b" />
        </linearGradient>
        <linearGradient id="rubyNodeRight" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#9e0e29" />
          <stop offset="100%" stopColor="#3c040f" />
        </linearGradient>
        <linearGradient id="silverNodeTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#dce2ea" />
          <stop offset="100%" stopColor="#b8c1ce" />
        </linearGradient>
        <linearGradient id="silverNodeSide" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#7b8494" />
          <stop offset="100%" stopColor="#48505e" />
        </linearGradient>
      </defs>

      {/* Left Larger Crimson Anodized Cloud Node */}
      <g transform="translate(36, 18)">
        {/* Left & Right Extruded Walls */}
        <path
          d="M24 88 L142 146 L264 84 L264 176 C264 188 256 196 244 202 L152 248 C142 252 132 252 122 247 L34 202 C26 196 24 188 24 176 Z"
          fill="url(#rubyNodeRight)"
        />
        <path
          d="M24 88 L138 146 L138 250 L34 202 C26 196 24 188 24 176 Z"
          fill="url(#rubyNodeLeft)"
        />
        {/* Isometric Top Lid */}
        <path
          d="M144 26 L254 78 C266 84 266 94 254 100 L152 150 C142 155 132 155 122 150 L32 100 C20 94 20 84 32 78 L126 26 C132 23 138 23 144 26 Z"
          fill="url(#rubyNodeTop)"
          stroke="rgba(255,255,255,0.7)"
          strokeWidth="2"
        />
        {/* Chrome Star Emblem on Top */}
        <path
          d="M142 56 C146 76 156 84 184 88 C156 92 146 100 142 120 C138 100 128 92 100 88 C128 84 138 76 142 56 Z"
          fill="#ffffff"
        />
        {/* Side Vent Perforation Matrix + Status LED */}
        {[0, 1, 2, 3, 4].map((col) =>
          [0, 1, 2].map((row) => (
            <circle
              key={`${col}-${row}`}
              cx={50 + col * 15}
              cy={132 + col * 7 + row * 16}
              r="3.6"
              fill="#190206"
            />
          ))
        )}
        <circle cx="44" cy="192" r="4.2" fill="#6ee7b7" />
      </g>

      {/* Right Brushed Silver Mini App / Edge Node */}
      <g transform="translate(284, 72)">
        <path
          d="M20 72 L120 120 L226 70 L226 140 C226 150 220 156 210 162 L130 200 C120 204 112 204 102 199 L30 162 C22 156 20 150 20 140 Z"
          fill="url(#silverNodeSide)"
        />
        <path
          d="M124 22 L218 66 C228 71 228 79 218 84 L130 126 C120 130 112 130 102 126 L28 84 C18 79 18 71 28 66 L108 22 C114 19 118 19 124 22 Z"
          fill="url(#silverNodeTop)"
          stroke="#ffffff"
          strokeWidth="2"
        />
        {/* Crimson Star Emblem on Silver Lid */}
        <path
          d="M122 46 C125 63 134 70 158 73 C134 76 125 83 122 100 C119 83 110 76 86 73 C110 70 119 63 122 46 Z"
          fill="#d91638"
        />
        {/* Status LED & Ports */}
        <circle cx="38" cy="148" r="3.8" fill="#6ee7b7" />
        <rect x="56" y="154" width="18" height="4" rx="2" transform="skewY(25)" fill="#1f242d" />
        <rect x="82" y="154" width="12" height="4" rx="2" transform="skewY(25)" fill="#1f242d" />
      </g>
    </svg>
  </div>
);

/**
 * Pure Inline SVG QR Code Generator with optional centered Drendor Logo Badge (zero external APIs!)
 * Uses errorCorrectionLevel 'H' (30% recovery) whenever showLogo is enabled for 100% reliable scanning.
 */
export const QrCodeSvg: React.FC<{
  value: string;
  size?: number;
  accentColor?: string;
  showLogo?: boolean;
}> = ({ value, size = 216, accentColor = '#0b0a0b', showLogo = true }) => {
  const matrix = useMemo(() => {
    try {
      const qr = QRCode.create(value || 'https://t.me/maintestksdcjsdbjbot', {
        errorCorrectionLevel: showLogo ? 'H' : 'M',
      });
      return {
        size: qr.modules.size,
        data: qr.modules.data,
      };
    } catch {
      return { size: 25, data: new Uint8Array(25 * 25) };
    }
  }, [value, showLogo]);

  const count = matrix.size;
  const center = count / 2;
  const logoModules = Math.max(5.8, count * 0.22);
  const logoHalf = logoModules / 2;

  const isFinderZone = (r: number, c: number) => {
    const topLeft = r < 7 && c < 7;
    const topRight = r < 7 && c >= count - 7;
    const bottomLeft = r >= count - 7 && c < 7;
    return topLeft || topRight || bottomLeft;
  };

  const isLogoSafeZone = (r: number, c: number) => {
    if (!showLogo) return false;
    const mx = c + 0.5;
    const my = r + 0.5;
    return Math.abs(mx - center) < logoHalf + 0.45 && Math.abs(my - center) < logoHalf + 0.45;
  };

  const renderFinderEye = (x: number, y: number, key: string) => (
    <g key={key} transform={`translate(${x}, ${y})`}>
      <rect
        x="0.5"
        y="0.5"
        width="6"
        height="6"
        rx="1.65"
        fill="none"
        stroke={accentColor}
        strokeWidth="1"
      />
      <rect x="2" y="2" width="3" height="3" rx="0.85" fill={accentColor} />
    </g>
  );

  return (
    <svg
      width={size}
      height={size}
      viewBox={`-1 -1 ${count + 2} ${count + 2}`}
      shapeRendering="geometricPrecision"
      role="img"
      aria-label="QR код для входа в Telegram"
    >
      <rect x="-1" y="-1" width={count + 2} height={count + 2} rx="2" fill="#ffffff" />
      {Array.from({ length: count }).map((_, r) =>
        Array.from({ length: count }).map((__, c) => {
          if (isFinderZone(r, c) || isLogoSafeZone(r, c)) return null;
          const dark = Boolean(matrix.data[r * count + c]);
          if (!dark) return null;
          return (
            <rect
              key={`${r}-${c}`}
              x={c + 0.1}
              y={r + 0.1}
              width={0.8}
              height={0.8}
              rx={0.28}
              fill="#0b0a0b"
            />
          );
        })
      )}
      {renderFinderEye(0, 0, 'tl')}
      {renderFinderEye(count - 7, 0, 'tr')}
      {renderFinderEye(0, count - 7, 'bl')}

      {showLogo && (
        <g transform={`translate(${center - logoHalf}, ${center - logoHalf})`}>
          <rect
            x={-0.35}
            y={-0.35}
            width={logoModules + 0.7}
            height={logoModules + 0.7}
            rx={logoModules * 0.3}
            fill="#ffffff"
          />
          <rect
            x={0.15}
            y={0.15}
            width={logoModules - 0.3}
            height={logoModules - 0.3}
            rx={logoModules * 0.25}
            fill="#0d0b0d"
          />
          <svg
            x={logoModules * 0.17}
            y={logoModules * 0.17}
            width={logoModules * 0.66}
            height={logoModules * 0.66}
            viewBox="0 0 28 28"
          >
            <path
              d="M14 1.5C14.85 9.8 18.2 13.15 26.5 14C18.2 14.85 14.85 18.2 14 26.5C13.15 18.2 9.8 14.85 1.5 14C9.8 13.15 13.15 9.8 14 1.5Z"
              fill="#e11d48"
            />
          </svg>
        </g>
      )}
    </svg>
  );
};
