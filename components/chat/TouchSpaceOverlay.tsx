// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// WebGL ripple & skin surface adapted from https://github.com/sibylsea-hub/touch-space (web/touch-surface.js)
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Eye, EyeSlash, HandPalm, Lightning, PaperPlaneTilt, Trash, Waves, X } from '@phosphor-icons/react';
import {
  describeTouchBatch,
  readTouchSpacePrefs,
  saveTouchSpacePrefs,
  TOUCH_ZONE_BANDS,
  type TouchEffectId,
  type TouchMapId,
  type TouchSpacePrefs,
  type TouchStroke,
} from '../../utils/touchSpaceTranslate';

interface TouchSpaceOverlayProps {
  open: boolean;
  onClose: () => void;
  /** Non-realtime mode: attach translated <touch> packet into the chat input draft. */
  onAttach: (packet: string) => void;
  /** Realtime mode: auto-send translated <touch> packet immediately (or queue while AI is replying). */
  onRealtimeBatch: (packet: string) => void;
  /** Whether the character is currently replying (used for realtime status feedback). */
  isReplying?: boolean;
  /** Number of realtime touch batches queued waiting for the current reply to finish. */
  queuedCount?: number;
  /** Character name for gentle contextual hint. */
  charName?: string;
}

const MAX_DROPS = 40;
const MAX_F = 5;

const VS = 'attribute vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }';
const FS = `
precision highp float;
uniform vec2 uRes; uniform float uTime, uMode, uDpr, uAmp;
uniform vec4 uDrops[${MAX_DROPS}];
uniform vec4 uF[${MAX_F}];
uniform vec2 uO[${MAX_F}];
uniform vec3 uWarm;
void main(){
  vec2 p = gl_FragCoord.xy;
  if (uMode < .5) {
    vec2 disp = vec2(0.); float light = 0.;
    for (int i = 0; i < ${MAX_DROPS}; i++) {
      vec4 d = uDrops[i]; float age = uTime - d.z;
      if (d.w <= 0. || age < 0. || age > 1.6) continue;
      float lam = (22. + 18. * age) * uDpr, w = lam * .55;
      vec2 v = p - d.xy; float r = length(v) + .001; float x = r - age * 150. * uDpr;
      float env = exp(-x * x / (w * w)) * exp(-age * 2.2) * d.w / (1. + r / (140. * uDpr));
      env *= smoothstep(0., 16. * uDpr, r);
      float ph = x * 6.2831 / lam; disp += v / r * sin(ph) * env; light += cos(ph) * env;
    }
    float energy = clamp((abs(light) * .55 + length(disp) * .45) * uAmp, 0., .65);
    vec3 col = light >= 0. ? vec3(1.) : vec3(.08, .16, .28);
    float alpha = energy * (light >= 0. ? .72 : .48);
    gl_FragColor = vec4(col * alpha, alpha);
  } else {
    vec2 L = normalize(vec2(-.55, .8));
    float shade = 0., hi = 0., darkEdge = 0., warm = 0.;
    for (int i = 0; i < ${MAX_F}; i++) {
      vec4 f = uF[i];
      if (abs(f.z) < 1e-4 && dot(uO[i], uO[i]) < 1e-4) continue;
      float R = (38. + 10. * f.w) * uDpr;
      vec2 v = p - (f.xy + uO[i] * .45);
      float r2 = dot(v, v);
      float fa = exp(-r2 / (R * R));
      float depth = max(f.z, 0.);
      vec2 g = v / R * 2. * depth * fa;
      float rim = dot(g, L) * uAmp;
      shade += depth * fa * .22 * uAmp;
      hi += max(rim, 0.) * .42;
      darkEdge += max(-rim, 0.) * .34;
      warm += f.w * depth * fa * .55;
    }
    float shadowA = clamp(shade + darkEdge, 0., .42);
    float hiA = clamp(hi, 0., .45);
    float warmA = clamp(warm, 0., .45);
    float alpha = clamp(shadowA + hiA + warmA, 0., .62);
    vec3 col = (vec3(.22, .15, .13) * shadowA + vec3(1., .98, .96) * hiA + uWarm * warmA) / max(alpha, 1e-4);
    gl_FragColor = vec4(col * alpha, alpha);
  }
}`;

const ramp = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface SkinSlot {
  id: number;
  active: boolean;
  downAt: number;
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  gx: number;
  gy: number;
  gvx: number;
  gvy: number;
  ox: number;
  oy: number;
  ovx: number;
  ovy: number;
  hold: number;
  depth: number;
  dv: number;
  warm: number;
}

const settled = (s: SkinSlot) =>
  Math.abs(s.depth) < 0.002 && Math.abs(s.dv) < 0.01 && Math.hypot(s.ox, s.oy) < 0.05 && Math.hypot(s.ovx, s.ovy) < 0.1 && s.warm < 0.01;

const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
];

function pressureOf(e: PointerEvent): number {
  if (e.pointerType === 'pen' && e.pressure > 0) return Math.min(1, e.pressure);
  if (e.pointerType === 'touch' && (e.width > 1 || e.height > 1)) {
    return Math.min(1, Math.max(0, (Math.max(e.width, e.height) / 2 - 12) / 32));
  }
  return 0.3;
}

interface SurfaceHandle {
  setEffect: (e: TouchEffectId) => void;
  setMap: (m: TouchMapId) => void;
  setSubtle: (s: boolean) => void;
  setPause: (ms: number | null) => void;
  flush: () => string | null;
  clear: () => void;
  destroy: () => void;
}

const MAP_OPTIONS: Array<{ id: TouchMapId; label: string }> = [
  { id: 'screen', label: '屏幕' },
  { id: 'body', label: '上半身' },
  { id: 'lower', label: '下半身' },
];

const TouchSpaceOverlay: React.FC<TouchSpaceOverlayProps> = ({
  open,
  onClose,
  onAttach,
  onRealtimeBatch,
  isReplying = false,
  queuedCount = 0,
  charName,
}) => {
  const [prefs, setPrefs] = useState<TouchSpacePrefs>(() => readTouchSpacePrefs());
  const [strokeCount, setStrokeCount] = useState(0);
  const [realtimeNotice, setRealtimeNotice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const surfaceRef = useRef<SurfaceHandle | null>(null);
  const onRealtimeBatchRef = useRef(onRealtimeBatch);
  onRealtimeBatchRef.current = onRealtimeBatch;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const noticeTimerRef = useRef<number | null>(null);

  const updatePrefs = useCallback((patch: Partial<TouchSpacePrefs>) => {
    setPrefs(prev => {
      const next = { ...prev, ...patch };
      saveTouchSpacePrefs(next);
      return next;
    });
  }, []);

  const flashNotice = useCallback((msg: string) => {
    setRealtimeNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setRealtimeNotice(null), 2200);
  }, []);

  useEffect(() => () => {
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
  }, []);

  useEffect(() => {
    if (!open) {
      setStrokeCount(0);
      setRealtimeNotice(null);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initial = prefsRef.current;
    let mode = initial.effect === 'skin' ? 1 : 0;
    let currentMap: TouchMapId = initial.map;
    let currentSubtle = initial.lowerSubtle;
    let pauseMs: number | null = initial.realtime ? 2000 : null;

    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const buzz = (ms: number) => {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(ms);
        }
      } catch {
        // ignore unsupported browsers
      }
    };

    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
    const U: Record<string, WebGLUniformLocation | null> = {};
    let glReady = false;

    if (gl) {
      try {
        const sh = (type: number, src: string) => {
          const s = gl.createShader(type);
          if (!s) throw new Error('shader failed');
          gl.shaderSource(s, src);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'compile error');
          return s;
        };
        const prog = gl.createProgram();
        if (!prog) throw new Error('program failed');
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
        gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(prog) || 'link error');
        }
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const a = gl.getAttribLocation(prog, 'a');
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        for (const n of ['uRes', 'uTime', 'uMode', 'uDpr', 'uAmp', 'uDrops', 'uF', 'uO', 'uWarm']) {
          U[n] = gl.getUniformLocation(prog, n);
        }
        gl.uniform3fv(U.uWarm, hexToRgb('#e98870'));
        gl.clearColor(0, 0, 0, 0);
        glReady = true;
      } catch {
        glReady = false;
      }
    }

    // 同一个 canvas 一旦拿到 WebGL 上下文，就无法再获取 2D 上下文；
    // 若设备支持 WebGL 但着色器编译/链接失败，新建一张透明 2D 备用画布叠在上方。
    let fallbackCanvas: HTMLCanvasElement | null = null;
    let fallbackCtx: CanvasRenderingContext2D | null = null;
    if (!glReady) {
      if (!gl) {
        fallbackCtx = canvas.getContext('2d');
      } else if (canvas.parentElement) {
        fallbackCanvas = document.createElement('canvas');
        fallbackCanvas.style.position = 'absolute';
        fallbackCanvas.style.inset = '0';
        fallbackCanvas.style.width = '100%';
        fallbackCanvas.style.height = '100%';
        fallbackCanvas.style.pointerEvents = 'none';
        canvas.parentElement.appendChild(fallbackCanvas);
        fallbackCtx = fallbackCanvas.getContext('2d');
      }
    }
    let W = 1;
    let H = 1;
    let dpr = 1;

    const t0 = performance.now();
    const now = () => (performance.now() - t0) / 1000;
    const drops: Array<{ x: number; y: number; t: number; amp: number }> = [];
    let dropHead = 0;
    const slots: SkinSlot[] = [];
    const fingers = new Map<number, {
      stroke: TouchStroke;
      lx: number;
      ly: number;
      lt: number;
      ex: number;
      ey: number;
      travel: number;
      slot?: SkinSlot;
    }>();

    let running = false;
    let lastTs = 0;
    let alive = true;
    const dropArr = new Float32Array(MAX_DROPS * 4);
    const fArr = new Float32Array(MAX_F * 4);
    const oArr = new Float32Array(MAX_F * 2);

    const draw = () => {
      if (gl && glReady) {
        gl.clear(gl.COLOR_BUFFER_BIT);
        dropArr.fill(0);
        fArr.fill(0);
        oArr.fill(0);
        drops.forEach((d, i) => dropArr.set([d.x * dpr, (H - d.y) * dpr, d.t, d.amp], i * 4));
        slots.forEach((s, i) => {
          fArr.set([s.cx * dpr, (H - s.cy) * dpr, s.depth, s.warm], i * 4);
          oArr.set([s.ox * dpr, -s.oy * dpr], i * 2);
        });
        gl.uniform1f(U.uTime, now());
        gl.uniform1f(U.uMode, mode);
        gl.uniform1f(U.uAmp, reduced ? 0.5 : 1);
        gl.uniform4fv(U.uDrops, dropArr);
        gl.uniform4fv(U.uF, fArr);
        gl.uniform2fv(U.uO, oArr);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else if (fallbackCtx) {
        fallbackCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        fallbackCtx.clearRect(0, 0, W, H);
        const cur = now();
        for (const d of drops) {
          const age = cur - d.t;
          if (age < 0 || age > 1.2) continue;
          fallbackCtx.beginPath();
          fallbackCtx.arc(d.x, d.y, 12 + age * 90, 0, Math.PI * 2);
          fallbackCtx.strokeStyle = `rgba(255, 255, 255, ${(1 - age / 1.2) * 0.45})`;
          fallbackCtx.lineWidth = 1.5;
          fallbackCtx.stroke();
        }
      }
    };

    const busy = () =>
      fingers.size > 0 || (mode === 0 ? drops.some(d => now() - d.t < 1.6) : slots.some(s => s.active || !settled(s)));

    const stepSlot = (s: SkinSlot, h: number) => {
      if (s.active) s.hold += h;
      const hr = ramp(s.hold, 0.35, 2.6);
      if (s.active) {
        s.cx = s.fx;
        s.cy = s.fy;
        const k = 40;
        const c = 2 * Math.sqrt(k);
        s.gvx += (k * (s.fx - s.gx) - c * s.gvx) * h;
        s.gvy += (k * (s.fy - s.gy) - c * s.gvy) * h;
        s.gx += s.gvx * h;
        s.gy += s.gvy * h;
        const dx = s.fx - s.gx;
        const dy = s.fy - s.gy;
        const L = Math.hypot(dx, dy);
        const M = 24;
        const f = L > 0 ? (M * Math.tanh(L / M)) / L : 0;
        s.ox = dx * f;
        s.oy = dy * f;
        s.ovx = 0;
        s.ovy = 0;
        s.warm += (hr - s.warm) * Math.min(1, h * 1.5);
      } else {
        const k = 110;
        const c = 7;
        s.ovx += (-k * s.ox - c * s.ovx) * h;
        s.ovy += (-k * s.oy - c * s.ovy) * h;
        s.ox += s.ovx * h;
        s.oy += s.ovy * h;
        s.warm -= s.warm * Math.min(1, h * 0.45);
      }
      const target = s.active ? 0.55 + 0.45 * hr : 0;
      s.dv += (220 * (target - s.depth) - 15 * s.dv) * h;
      s.depth += s.dv * h;
    };

    const frame = (ts: number) => {
      if (!alive) {
        running = false;
        return;
      }
      const dt = Math.min((ts - lastTs) / 1000, 1 / 20);
      lastTs = ts;
      if (mode === 1) {
        const steps = Math.max(1, Math.round(dt * 240));
        for (let i = 0; i < steps; i++) {
          for (const s of slots) stepSlot(s, dt / steps);
        }
      }
      draw();
      if (busy()) requestAnimationFrame(frame);
      else {
        running = false;
        draw();
      }
    };

    const wake = () => {
      if (!running && alive && (glReady || fallbackCtx)) {
        running = true;
        lastTs = performance.now();
        requestAnimationFrame(frame);
      }
    };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(1, r.width);
      H = Math.max(1, r.height);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      if (fallbackCanvas) {
        fallbackCanvas.width = canvas.width;
        fallbackCanvas.height = canvas.height;
      }
      if (gl && glReady) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(U.uRes, canvas.width, canvas.height);
        gl.uniform1f(U.uDpr, dpr);
      }
      wake();
    };

    const emitDrop = (x: number, y: number, amp: number) => {
      const d = { x, y, t: now(), amp };
      if (drops.length < MAX_DROPS) drops.push(d);
      else {
        drops[dropHead] = d;
        dropHead = (dropHead + 1) % MAX_DROPS;
      }
    };

    const newSlot = (id: number, x: number, y: number): SkinSlot => {
      let s = slots.find(item => !item.active && settled(item));
      if (!s) {
        if (slots.length < MAX_F) {
          s = {
            id, active: true, downAt: now(), fx: x, fy: y, cx: x, cy: y,
            gx: x, gy: y, gvx: 0, gvy: 0, ox: 0, oy: 0, ovx: 0, ovy: 0,
            hold: 0, depth: 0, dv: 0, warm: 0,
          };
          slots.push(s);
          return s;
        }
        s = slots.reduce((a, b) => (a.downAt < b.downAt ? a : b));
      }
      Object.assign(s, {
        id, active: true, downAt: now(), fx: x, fy: y, cx: x, cy: y,
        gx: x, gy: y, gvx: 0, gvy: 0, ox: 0, oy: 0, ovx: 0, ovy: 0, hold: 0,
      });
      return s;
    };

    let strokes: TouchStroke[] = [];
    let pauseTimer: number | null = null;
    const at = (e: PointerEvent): [number, number] => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };

    const flushInternal = (triggerRealtimeCallback: boolean): string | null => {
      if (pauseTimer !== null) {
        window.clearTimeout(pauseTimer);
        pauseTimer = null;
      }
      if (!strokes.length) return null;
      for (const f of fingers.values()) {
        f.stroke.end = f.stroke.samples[f.stroke.samples.length - 1].t;
      }
      const batch = strokes;
      strokes = [];
      setStrokeCount(0);
      const text = describeTouchBatch(batch, { w: W, h: H }, currentMap, { subtle: currentSubtle });
      if (triggerRealtimeCallback && text) {
        onRealtimeBatchRef.current(text);
        flashNotice(`已触发发送（${batch.length} 笔）`);
      }
      return text;
    };

    const down = (e: PointerEvent) => {
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      if (pauseTimer !== null) {
        window.clearTimeout(pauseTimer);
        pauseTimer = null;
      }
      const [x, y] = at(e);
      const p = pressureOf(e);
      const t = e.timeStamp / 1000;
      const stroke: TouchStroke = { samples: [{ x, y, t, p }], start: t, end: t, ended: false };
      strokes.push(stroke);
      setStrokeCount(strokes.length);
      const f: {
        stroke: TouchStroke;
        lx: number;
        ly: number;
        lt: number;
        ex: number;
        ey: number;
        travel: number;
        slot?: SkinSlot;
      } = { stroke, lx: x, ly: y, lt: now(), ex: x, ey: y, travel: 0 };
      fingers.set(e.pointerId, f);
      if (mode === 0) emitDrop(x, y, 1);
      else f.slot = newSlot(e.pointerId, x, y);
      buzz(Math.round(8 + 25 * p));
      wake();
    };

    const move = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      const [x, y] = at(e);
      const p = pressureOf(e);
      const t = now();
      const dt = Math.max(t - f.lt, 1 / 240);
      const step = Math.hypot(x - f.lx, y - f.ly);
      const sp = step / dt;
      f.lx = x;
      f.ly = y;
      f.lt = t;
      f.travel += step;
      const lastS = f.stroke.samples[f.stroke.samples.length - 1];
      if (Math.hypot(x - lastS.x, y - lastS.y) >= 1.5) {
        const ts = e.timeStamp / 1000;
        f.stroke.samples.push({ x, y, t: ts, p });
        f.stroke.end = ts;
      }
      if (mode === 0 && Math.hypot(x - f.ex, y - f.ey) > 22) {
        emitDrop(x, y, 0.35 + Math.min(sp / 2200, 0.5));
        f.ex = x;
        f.ey = y;
      }
      if (mode === 1 && f.slot && f.slot.id === e.pointerId) {
        f.slot.fx = x;
        f.slot.fy = y;
      }
      if (f.travel > 60) {
        f.travel = 0;
        buzz(Math.round(5 + 15 * p));
      }
      wake();
    };

    const up = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      f.stroke.end = e.timeStamp / 1000;
      f.stroke.ended = true;
      if (f.slot && f.slot.id === e.pointerId) f.slot.active = false;
      fingers.delete(e.pointerId);
      if (!fingers.size && pauseMs !== null && strokes.length > 0) {
        pauseTimer = window.setTimeout(() => {
          flushInternal(true);
        }, pauseMs);
      }
      wake();
    };

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
    resize();

    surfaceRef.current = {
      setEffect(e) {
        mode = e === 'skin' ? 1 : 0;
        drops.length = 0;
        slots.length = 0;
        wake();
      },
      setMap(m) {
        currentMap = m;
      },
      setSubtle(s) {
        currentSubtle = s;
      },
      setPause(ms) {
        pauseMs = ms;
        if (pauseTimer !== null) {
          window.clearTimeout(pauseTimer);
          pauseTimer = null;
        }
        if (ms !== null && !fingers.size && strokes.length > 0) {
          pauseTimer = window.setTimeout(() => {
            flushInternal(true);
          }, ms);
        }
      },
      flush() {
        return flushInternal(false);
      },
      clear() {
        if (pauseTimer !== null) {
          window.clearTimeout(pauseTimer);
          pauseTimer = null;
        }
        strokes = [];
        setStrokeCount(0);
      },
      destroy() {
        alive = false;
        if (pauseTimer !== null) window.clearTimeout(pauseTimer);
        ro.disconnect();
        canvas.removeEventListener('pointerdown', down);
        canvas.removeEventListener('pointermove', move);
        canvas.removeEventListener('pointerup', up);
        canvas.removeEventListener('pointercancel', up);
        if (fallbackCanvas && fallbackCanvas.parentElement) {
          fallbackCanvas.parentElement.removeChild(fallbackCanvas);
          fallbackCanvas = null;
        }
      },
    };

    return () => {
      surfaceRef.current?.destroy();
      surfaceRef.current = null;
    };
  }, [open, flashNotice]);

  useEffect(() => {
    surfaceRef.current?.setEffect(prefs.effect);
  }, [prefs.effect]);

  useEffect(() => {
    surfaceRef.current?.setMap(prefs.map);
  }, [prefs.map]);

  useEffect(() => {
    surfaceRef.current?.setSubtle(prefs.lowerSubtle);
  }, [prefs.lowerSubtle]);

  useEffect(() => {
    surfaceRef.current?.setPause(prefs.realtime ? 2000 : null);
  }, [prefs.realtime]);

  if (!open || typeof document === 'undefined') return null;

  const bands = TOUCH_ZONE_BANDS[prefs.map];

  const handleConfirmAttach = () => {
    const packet = surfaceRef.current?.flush();
    if (packet) {
      onAttach(packet);
      onClose();
    }
  };

  const handleRealtimeSendNow = () => {
    const packet = surfaceRef.current?.flush();
    if (packet) {
      onRealtimeBatch(packet);
      flashNotice('已立即发送');
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[95] select-none overflow-hidden bg-transparent text-slate-800"
      style={{ colorScheme: 'light' }}
      data-touch-space-overlay="true"
    >
      <canvas
        ref={canvasRef}
        aria-label="触感空间触摸区域"
        className="block w-full h-full touch-none bg-transparent"
      />

      {/* 极淡部位提示层（不拦截任何触摸事件） */}
      {prefs.showGuides && (
        <div
          className="pointer-events-none fixed inset-0 overflow-hidden"
          aria-hidden="true"
        >
          {bands.map((band, idx) => (
            <div
              key={`${prefs.map}-${idx}`}
              className="absolute inset-x-0 grid grid-cols-3 items-center text-center border-b border-dashed border-stone-500/20 last:border-b-0 px-3"
              style={{ top: `${band.topPct}%`, height: `${band.heightPct}%` }}
            >
              <span className="text-[11px] font-medium tracking-wide text-stone-700/50 [text-shadow:0_1px_2px_rgba(255,255,255,0.75)]">{band.left || ''}</span>
              <span className="text-[11px] font-medium tracking-wide text-stone-800/55 [text-shadow:0_1px_2px_rgba(255,255,255,0.75)]">{band.center}</span>
              <span className="text-[11px] font-medium tracking-wide text-stone-700/50 [text-shadow:0_1px_2px_rgba(255,255,255,0.75)]">{band.right || ''}</span>
            </div>
          ))}
        </div>
      )}

      {/* 顶部控制条 */}
      <div
        className="fixed top-0 inset-x-0 z-10 px-3 pb-2 flex flex-col gap-2 pointer-events-none"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 10px)' }}
      >
        <div className="flex items-center justify-between gap-2 pointer-events-auto">
          <div className="inline-flex items-center rounded-full bg-white/80 backdrop-blur-md border border-stone-300/70 p-0.5 shadow-sm">
            {MAP_OPTIONS.map(opt => {
              const active = prefs.map === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updatePrefs({ map: opt.id })}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                    active ? 'bg-stone-800 text-white shadow-sm' : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭触感空间"
            className="w-8 h-8 rounded-full bg-white/80 backdrop-blur-md border border-stone-300/70 shadow-sm flex items-center justify-center text-stone-700 active:scale-95 transition"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        <div className="flex items-center flex-wrap gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={() => updatePrefs({ effect: prefs.effect === 'skin' ? 'ripple' : 'skin' })}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/80 backdrop-blur-md border border-stone-300/70 text-stone-700 shadow-sm active:scale-95 transition"
          >
            {prefs.effect === 'skin' ? <HandPalm size={13} weight="duotone" /> : <Waves size={13} weight="duotone" />}
            <span>{prefs.effect === 'skin' ? '皮肤' : '水纹'}</span>
          </button>

          <button
            type="button"
            onClick={() => updatePrefs({ showGuides: !prefs.showGuides })}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium backdrop-blur-md border shadow-sm active:scale-95 transition ${
              prefs.showGuides
                ? 'bg-stone-800/85 border-stone-800 text-white'
                : 'bg-white/80 border-stone-300/70 text-stone-600'
            }`}
          >
            {prefs.showGuides ? <Eye size={13} /> : <EyeSlash size={13} />}
            <span>部位提示</span>
          </button>

          <button
            type="button"
            onClick={() => updatePrefs({ realtime: !prefs.realtime })}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium backdrop-blur-md border shadow-sm active:scale-95 transition ${
              prefs.realtime
                ? 'bg-rose-500 border-rose-500 text-white'
                : 'bg-white/80 border-stone-300/70 text-stone-600'
            }`}
          >
            <Lightning size={13} weight={prefs.realtime ? 'fill' : 'regular'} />
            <span>{prefs.realtime ? '实时 · 停手2秒自动发' : '实时：关'}</span>
          </button>

          {prefs.map === 'lower' && (
            <button
              type="button"
              onClick={() => updatePrefs({ lowerSubtle: !prefs.lowerSubtle })}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium backdrop-blur-md border shadow-sm active:scale-95 transition ${
                prefs.lowerSubtle
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white/80 border-stone-300/70 text-stone-600'
              }`}
            >
              <span>{prefs.lowerSubtle ? '隐晦模式：开' : '隐晦模式：关'}</span>
            </button>
          )}
        </div>
      </div>

      {/* 底部操作条 */}
      <div
        className="fixed bottom-0 inset-x-0 z-10 px-4 pt-2 pointer-events-none"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 14px)' }}
      >
        {realtimeNotice && (
          <div className="mb-2 flex justify-center">
            <span className="px-3 py-1 rounded-full bg-stone-900/80 text-white text-[11px] shadow-sm">
              {realtimeNotice}
            </span>
          </div>
        )}

        <div className="pointer-events-auto rounded-2xl bg-white/85 backdrop-blur-md border border-stone-300/70 shadow-lg px-3.5 py-2.5 flex items-center justify-between gap-2">
          {prefs.realtime ? (
            <>
              <div className="min-w-0 flex-1 text-xs text-stone-700 leading-snug">
                {isReplying ? (
                  <span>
                    {charName ? `${charName}正在回复` : '角色正在回复'}
                    {queuedCount > 0 ? `，已暂存 ${queuedCount} 批` : '，继续摸会自动暂存'}
                  </span>
                ) : strokeCount > 0 ? (
                  <span>已记录 <strong>{strokeCount}</strong> 笔 · 停手 2 秒自动发送</span>
                ) : (
                  <span className="text-stone-500">轻触屏幕，停手 2 秒自动发给{charName || '对方'}</span>
                )}
              </div>
              {strokeCount > 0 && (
                <button
                  type="button"
                  onClick={handleRealtimeSendNow}
                  className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500 text-white text-xs font-medium active:scale-95 transition shadow-sm"
                >
                  <PaperPlaneTilt size={13} weight="fill" />
                  <span>立即发</span>
                </button>
              )}
            </>
          ) : (
            <>
              <div className="min-w-0 flex-1 text-xs text-stone-700">
                {strokeCount > 0 ? (
                  <span>已记录 <strong>{strokeCount}</strong> 笔触摸</span>
                ) : (
                  <span className="text-stone-500">在屏幕上轻触或滑动，摸完放进输入框</span>
                )}
              </div>
              <div className="shrink-0 flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={strokeCount === 0}
                  onClick={() => surfaceRef.current?.clear()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-stone-100 text-stone-600 text-xs font-medium disabled:opacity-40 active:scale-95 transition"
                >
                  <Trash size={13} />
                  <span>清空</span>
                </button>
                <button
                  type="button"
                  disabled={strokeCount === 0}
                  onClick={handleConfirmAttach}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-stone-800 text-white text-xs font-medium disabled:opacity-40 active:scale-95 transition shadow-sm"
                >
                  <Check size={13} weight="bold" />
                  <span>放入输入框</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default TouchSpaceOverlay;
