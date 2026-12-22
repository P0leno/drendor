/**
 * appleMotion.ts
 * Typed TypeScript port of apple-com-web production engines:
 * - initAppleHtmlFlags()    : Progressive enhancement matrix on <html>
 * - raf                     : Strict update (DOM read) / draw (DOM write) RAFEmitter
 * - Eases & closedFormSpring: Exact AnimSystem polynomial & spring(m,k,c,v0) easings
 * - SpringSimulator         : Fixed-timestep Euler physics + sub-frame render interpolation
 * - ScrollInertia           : Exponential scroll damping + adaptive epsilon auto-idle
 * - attachStaggeredFadeIn   : t - 85vh dual-duration decoupled entrance (0.7s Y / 0.9s opacity)
 * - attachWillChangeGuard   : [t - 100vh, b] dynamic GPU layer lifecycle
 * - GLGradientReveal        : WebGL Inigo Quilez SDF elliptical scrim shader
 */

export interface AppleHtmlFlags {
  reduced: boolean;
  touch: boolean;
  safari: boolean;
  enhanced: boolean;
}

export function initAppleHtmlFlags(): AppleHtmlFlags {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { reduced: false, touch: false, safari: false, enhanced: true };
  }
  const cl = document.documentElement.classList;
  cl.remove('no-js');
  cl.add('js');

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  cl.toggle('reduced-motion', reduced);
  cl.toggle('no-reduced-motion', !reduced);

  const retina = window.devicePixelRatio > 1;
  cl.toggle('retina', retina);
  cl.toggle('no-retina', !retina);

  const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  cl.toggle('touch', touch);
  cl.toggle('no-touch', !touch);

  const safari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  cl.toggle('safari', safari);
  cl.toggle('no-safari', !safari);

  const enhanced = !reduced;
  cl.toggle('enhanced', enhanced);
  cl.toggle('no-enhanced', !enhanced);

  return { reduced, touch, safari, enhanced };
}

class RAFScheduler {
  private reads = new Set<(ts: number) => void>();
  private writes = new Set<(ts: number) => void>();
  private scheduled = false;

  read(fn: (ts: number) => void) {
    this.reads.add(fn);
    this.kick();
  }

  write(fn: (ts: number) => void) {
    this.writes.add(fn);
    this.kick();
  }

  private kick() {
    if (!this.scheduled) {
      this.scheduled = true;
      requestAnimationFrame(this.flush);
    }
  }

  private flush = (ts: number) => {
    this.scheduled = false;
    const reads = [...this.reads];
    this.reads.clear();
    const writes = [...this.writes];
    this.writes.clear();
    for (const fn of reads) fn(ts);
    for (const fn of writes) fn(ts);
  };
}

export const raf = new RAFScheduler();

export const Eases = {
  linear: (t: number) => t,
  easeInOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  easeOutCubic: (t: number) => 1 + --t * t * t,
  easeInOutCubic: (t: number) =>
    t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1,
  // Apple's mid-flight interruption override!
  easeOutQuint: (t: number) => 1 + --t * t * t * t * t,
};

export function closedFormSpring(
  mass = 1.5,
  stiffness = 28,
  damping = 28,
  initialVelocity = 1
): (p: number) => number {
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const wd = zeta < 1 ? w0 * Math.sqrt(1 - zeta * zeta) : 0;
  const A = 1;
  const B = zeta < 1 ? (zeta * w0 - initialVelocity) / wd : w0 - initialVelocity;

  const solve = (t: number) => {
    const val =
      zeta < 1
        ? Math.exp(-t * zeta * w0) * (A * Math.cos(wd * t) + B * Math.sin(wd * t))
        : (A + B * t) * Math.exp(-t * w0);
    return 1 - val;
  };

  let t = 0;
  let settled = 0;
  const dt = 1 / 60;
  while (settled < 16 && t < 10) {
    t += dt;
    settled = Math.abs(1 - solve(t)) < 0.001 ? settled + 1 : 0;
  }
  const duration = t;
  return (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : solve(p * duration));
}

export class SpringSimulator {
  private mass: number;
  private stiffness: number;
  private damping: number;
  private dt: number;
  private onRender?: (pos: number, vel: number) => void;
  private curr: { position: number; velocity: number };
  private prev: { position: number; velocity: number };
  private target: number;
  private acc = 0;
  private lastTs = 0;
  private rafId = 0;

  constructor(opts: {
    mass?: number;
    stiffness?: number;
    damping?: number;
    initial?: number;
    stepHz?: number;
    onRender?: (pos: number, vel: number) => void;
  }) {
    this.mass = opts.mass ?? 1;
    this.stiffness = opts.stiffness ?? 220;
    this.damping = opts.damping ?? 24;
    this.dt = 1 / (opts.stepHz ?? 120);
    this.onRender = opts.onRender;
    const init = opts.initial ?? 0;
    this.curr = { position: init, velocity: 0 };
    this.prev = { position: init, velocity: 0 };
    this.target = init;
  }

  setTarget(target: number) {
    this.target = target;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.curr.position = target;
      this.curr.velocity = 0;
      this.onRender?.(target, 0);
      return;
    }
    if (!this.rafId) {
      this.lastTs = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (ts: number) => {
    const frameDt = Math.min((ts - this.lastTs) / 1000, 0.05);
    this.lastTs = ts;
    this.acc += frameDt;
    while (this.acc >= this.dt) {
      this.prev.position = this.curr.position;
      this.prev.velocity = this.curr.velocity;
      const force =
        -this.stiffness * (this.curr.position - this.target) -
        this.damping * this.curr.velocity;
      this.curr.velocity += (force / this.mass) * this.dt;
      this.curr.position += this.curr.velocity * this.dt;
      this.acc -= this.dt;
    }
    const alpha = this.acc / this.dt;
    const renderPos = this.curr.position * alpha + this.prev.position * (1 - alpha);
    this.onRender?.(renderPos, this.curr.velocity);

    const resting =
      Math.abs(this.curr.position - this.target) < 0.001 &&
      Math.abs(this.curr.velocity) < 0.001;
    if (resting) {
      this.curr.position = this.target;
      this.curr.velocity = 0;
      this.onRender?.(this.target, 0);
      this.rafId = 0;
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }
}

export class ScrollInertia {
  private from: number;
  private to: number;
  private ease: number;
  private epsilon: number;
  private current: number;
  private target: number;
  private onDraw: (v: number) => void;
  private running = false;
  private lastTs = 0;
  private rafId = 0;

  constructor(opts: {
    from?: number;
    to?: number;
    ease?: number;
    defaultEpsilon?: number;
    onDraw: (v: number) => void;
  }) {
    this.from = opts.from ?? 0;
    this.to = opts.to ?? 1;
    this.ease = opts.ease ?? 0.1;
    const span = Math.abs(this.to - this.from);
    this.epsilon = Math.max(
      Math.min(0.001 * span, opts.defaultEpsilon ?? 0.05, 0.05),
      0.001
    );
    this.current = this.from;
    this.target = this.from;
    this.onDraw = opts.onDraw;
  }

  setProgress(p: number) {
    const clamped = Math.max(0, Math.min(1, p));
    this.target = this.from + clamped * (this.to - this.from);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.current = this.target;
      this.onDraw(this.current);
      return;
    }
    if (!this.running) {
      this.running = true;
      this.lastTs = performance.now();
      this.loop(this.lastTs);
    }
  }

  private loop = (ts: number) => {
    const dt = Math.min((ts - this.lastTs) / 1000, 0.05) || 1 / 60;
    this.lastTs = ts;
    const factor = this.ease >= 1 ? 1 : 1 - Math.pow(1 - this.ease, dt * 60);
    this.current += (this.target - this.current) * factor;
    if (Math.abs(this.current - this.target) < this.epsilon) {
      this.current = this.target;
      this.onDraw(this.current);
      this.running = false;
      this.rafId = 0;
      return;
    }
    this.onDraw(this.current);
    this.rafId = requestAnimationFrame(this.loop);
  };

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.running = false;
    this.rafId = 0;
  }
}

export function attachStaggeredFadeIn(container: HTMLElement): () => void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const items = Array.from(
    container.querySelectorAll<HTMLElement>('[data-staggered-item]')
  );
  if (!items.length || reduced) {
    items.forEach((el) => {
      el.style.opacity = '1';
      el.style.transform = '';
    });
    return () => {};
  }

  const cs = getComputedStyle(container);
  const delay = parseFloat(cs.getPropertyValue('--staggered-delay')) || 0.15;
  const yDur = parseFloat(cs.getPropertyValue('--staggered-translate-y-duration')) || 0.7;
  const oDur = parseFloat(cs.getPropertyValue('--staggered-opacity-duration')) || 0.9;
  const yDist = parseFloat(cs.getPropertyValue('--staggered-translate-y')) || 30;

  let rafId = 0;
  let triggered = false;

  const revealNow = () => {
    if (triggered) return;
    triggered = true;
    container.classList.add('staggered-start');
    const t0 = performance.now();
    const totalMs = ((items.length - 1) * delay + Math.max(yDur, oDur)) * 1000;

    const frame = (now: number) => {
      const elapsed = (now - t0) / 1000;
      items.forEach((el, i) => {
        const noY = el.hasAttribute('data-staggered-item-no-translate');
        const local = elapsed - i * delay;
        const py = Math.max(0, Math.min(1, local / yDur));
        const po = Math.max(0, Math.min(1, local / oDur));
        if (!noY) {
          el.style.transform = `translate3d(0, ${(1 - Eases.easeInOutQuad(py)) * yDist}px, 0)`;
        }
        el.style.opacity = String(Eases.easeInOutQuad(po));
      });
      if (now - t0 < totalMs) {
        rafId = requestAnimationFrame(frame);
      } else {
        items.forEach((el) => {
          el.style.opacity = '1';
          el.style.transform = '';
        });
        container.classList.remove('staggered-start');
        container.classList.add('staggered-end');
      }
    };
    rafId = requestAnimationFrame(frame);
  };

  // If already within viewport on initial load, reveal immediately without hiding
  const rect = container.getBoundingClientRect();
  if (rect.top < window.innerHeight * 0.92) {
    revealNow();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }

  items.forEach((el) => {
    el.style.opacity = '0';
    if (!el.hasAttribute('data-staggered-item-no-translate')) {
      el.style.transform = `translate3d(0, ${yDist}px, 0)`;
    }
  });

  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      revealNow();
    },
    { rootMargin: '0px 0px -15% 0px' } // Mirrors Apple's start: "t - 85vh"
  );

  io.observe(container);
  return () => {
    io.disconnect();
    if (rafId) cancelAnimationFrame(rafId);
  };
}

export function attachWillChangeGuard(elements: HTMLElement[]): () => void {
  if (!elements.length) return () => {};
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        e.target.classList.toggle('will-change', e.isIntersecting);
      }
    },
    { rootMargin: '100% 0px 100% 0px' }
  );
  elements.forEach((el) => io.observe(el));
  return () => io.disconnect();
}

export class GLGradientReveal {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null;
  private prog: WebGLProgram | null = null;
  private uniforms: Record<string, number | boolean>;

  constructor(canvas: HTMLCanvasElement, uniforms: Record<string, number | boolean> = {}) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true });
    this.uniforms = {
      progress: 0,
      centerX: 0.5,
      centerY: 0.5,
      width: 1.2,
      height: 1.5,
      opacity: 1,
      smoothness: 0.28,
      scrim: 0,
      opening: true,
      ...uniforms,
    };
    if (this.gl) this.init();
  }

  private init() {
    const gl = this.gl!;
    const vs = `attribute vec2 quad; varying vec2 vUV;
      void main(){ vUV=(quad*vec2(1.,-1.)+1.)/2.; gl_Position=vec4(quad,0.,1.); }`;
    const fs = `precision mediump float; varying vec2 vUV;
      uniform float progress,centerX,centerY,width,height,opacity,smoothness,scrim;
      uniform bool opening;
      float ellipse(vec2 c,vec2 uv,float a,float b){
        c=c-uv; a=1./a; b=1./b;
        return (length(c*vec2(a,b))-1.)/length(c*vec2(a*a,b*b));
      }
      void main(){
        float d=ellipse(vec2(centerX,centerY),vUV,width,height);
        float e=smoothstep(d-smoothness,d+smoothness,0.);
        vec4 col=(opening?e:1.-e)*vec4(0.,0.,0.,1.)*opacity;
        gl_FragColor=mix(col,vec4(0.,0.,0.,1.),scrim);
      }`;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    this.prog = gl.createProgram()!;
    gl.attachShader(this.prog, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(this.prog, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(this.prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, 'quad');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  draw(patch: Record<string, number | boolean> = {}) {
    if (!this.gl || !this.prog) return;
    Object.assign(this.uniforms, patch);
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.prog);
    for (const [k, v] of Object.entries(this.uniforms)) {
      const loc = gl.getUniformLocation(this.prog, k);
      if (loc === null) continue;
      if (k === 'opening') gl.uniform1i(loc, v ? 1 : 0);
      else gl.uniform1f(loc, Number(v));
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

/**
 * Scroll-lock without layout shift (compensates Chromium scrollbar width via padding-inline-end)
 */
export function lockAppleScroll(lock: boolean) {
  const html = document.documentElement;
  const body = document.body;
  if (lock) {
    const sbw = Math.max(0, window.innerWidth - html.clientWidth);
    html.style.setProperty('--localnav-scrollbar-width', `${sbw}px`);
    html.classList.add('apple-scroll-locked');
    body.style.paddingInlineEnd = `${sbw}px`;
  } else {
    html.classList.remove('apple-scroll-locked');
    body.style.paddingInlineEnd = '';
  }
}
