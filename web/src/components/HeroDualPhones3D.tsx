import React, { useState } from 'react';

/**
 * Photorealistic Full-Bleed Hero Centerpiece:
 * Ultra-realistic matte-black aluminum & smoked ruby sapphire glass core
 * filling the stage edge-to-edge with subtle pointer-reactive parallax.
 */
export const HeroDualPhones3D: React.FC = () => {
  const [tilt, setTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: -nx * 14, y: -ny * 10 });
  };

  const handlePointerLeave = () => {
    setTilt({ x: 0, y: 0 });
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 3,
        overflow: 'hidden',
        borderRadius: 'inherit',
      }}
      aria-label="Drendor Hero 3D Render"
    >
      <img
        src="/images/awwwards/hero-crimson-core.jpg"
        alt="Drendor photorealistic ruby sapphire core"
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: 'block',
          transform: `translate3d(${tilt.x.toFixed(1)}px, ${tilt.y.toFixed(1)}px, 0) scale(1.06)`,
          transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
          maskImage: 'radial-gradient(ellipse 68% 72% at 50% 50%, #000 50%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 68% 72% at 50% 50%, #000 50%, transparent 100%)',
          userSelect: 'none',
          pointerEvents: 'none',
        }}
      />
    </div>
  );
};
