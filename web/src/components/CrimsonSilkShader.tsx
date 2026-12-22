import React, { useEffect, useRef } from 'react';

interface CrimsonSilkShaderProps {
  paused?: boolean;
  className?: string;
}

/**
 * Custom GLSL WebGL1 Crimson Obsidian Silk-Fold Shader (1 WebGL context, DPR <= 1.5,
 * smooth pointer drift, instant CSS fallback under prefers-reduced-motion or no WebGL).
 */
export const CrimsonSilkShader: React.FC<CrimsonSilkShaderProps> = ({
  paused = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!gl) return;

    const vsSrc = `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = aPos * 0.5 + 0.5;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;

    // Pure obsidian + ruby-crimson silk folds (strictly zero violet/purple!)
    const fsSrc = `
      precision mediump float;
      varying vec2 vUv;
      uniform float uTime;
      uniform vec2 uRes;
      uniform vec2 uMouse;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.02;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 uv = vUv;
        float aspect = uRes.x / max(uRes.y, 1.0);
        vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

        float t = uTime * 0.14;
        vec2 m = (uMouse - 0.5) * vec2(aspect, 1.0) * 0.28;

        vec2 q = vec2(
          fbm(p * 1.45 + vec2(t * 0.6, -t * 0.4) + m * 0.6),
          fbm(p * 1.45 + vec2(-t * 0.5, t * 0.7) + vec2(3.1, 1.7))
        );

        float f = fbm(p * 1.9 + 1.85 * q + vec2(t * 0.35, -t * 0.25));
        float ridge = 1.0 - abs(f * 2.0 - 1.0);
        ridge = pow(clamp(ridge, 0.0, 1.0), 2.1);

        // Obsidian carbon ground -> deep burgundy -> luminous signal crimson -> warm vermilion glint
        vec3 colObsidian = vec3(0.031, 0.027, 0.031);
        vec3 colBurgundy = vec3(0.32, 0.025, 0.075);
        vec3 colCrimson  = vec3(0.882, 0.114, 0.282);
        vec3 colGlint    = vec3(1.0, 0.34, 0.38);

        float spot = exp(-length(p - vec2(0.18, -0.05) - m * 0.5) * 1.45);
        vec3 col = mix(colObsidian, colBurgundy, smoothstep(0.18, 0.72, f));
        col = mix(col, colCrimson, clamp(ridge * 0.78 + spot * 0.28, 0.0, 1.0));
        col += colGlint * pow(ridge, 4.5) * 0.36;

        // Subtle warm vignette to frame live UI cleanly
        float vig = smoothstep(1.35, 0.18, length(p * vec2(0.82, 1.05)));
        col *= mix(0.45, 1.05, vig);

        // Micro editorial film grain (zero banding)
        float grain = (hash(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) * 0.022;
        gl_FragColor = vec4(clamp(col + grain, 0.0, 1.0), 1.0);
      }
    `;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uMouse = gl.getUniformLocation(prog, 'uMouse');

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const w = Math.max(1, Math.floor(rect.width * dpr * 0.75));
      const h = Math.max(1, Math.floor(rect.height * dpr * 0.75));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let mx = 0.55;
    let my = 0.48;
    let tx = 0.55;
    let ty = 0.48;
    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        tx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        ty = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    let inView = true;
    const io = new IntersectionObserver(
      (entries) => {
        inView = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.01 }
    );
    io.observe(canvas);

    let rafId = 0;
    let elapsed = 0;
    let lastTs = performance.now();

    const draw = (ts: number) => {
      const dt = Math.min((ts - lastTs) / 1000, 0.05);
      lastTs = ts;
      if (inView && !pausedRef.current) {
        elapsed += dt;
        mx += (tx - mx) * 0.06;
        my += (ty - my) * 0.06;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(prog);
        gl.uniform1f(uTime, elapsed);
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform2f(uMouse, mx, my);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      rafId = requestAnimationFrame(draw);
    };

    // Draw initial crisp frame immediately so first paint is never empty
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(prog);
    gl.uniform1f(uTime, 1.4);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform2f(uMouse, mx, my);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        display: 'block',
        background:
          'radial-gradient(90% 80% at 72% 42%, rgba(225, 29, 72, 0.42) 0%, rgba(92, 10, 28, 0.34) 42%, #080708 100%)',
      }}
    />
  );
};
