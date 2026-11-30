import { AGENTS } from '../data/agents';
import { DEPARTMENTS, WORK_DEPTS } from '../data/departments';
import { SanaaRenderer } from '../engine3/sanaa';
import { Director } from '../sim/director';
import { store } from '../sim/store';
import { SHELL_BLOCKS } from '../world/shell';
import { IsoCamera } from './camera';
import { clamp, damp, type Vec3 } from './math';
import { buildOffice, type OfficeInfo } from './office';
import { Layer, Renderer, type PointLight, type TexturedQuad } from './renderer';
import { drawLogo, drawMeetingScreen } from './textures';
import { sanaaTheme } from './theme';
import { World } from './world';

type FrameCb = (e: OfficeEngine) => void;

/** `sanaa`: the office inside the Bab Al-Yemen world (Three.js). `classic`: the original neon office (own WebGL2 renderer). */
export type SceneKind = 'sanaa' | 'classic';

/**
 * Where the camera rests when nobody is steering it. `office` is the classic overview. The other two exist in the
 * Sana'a world only: `district` shows Bab Al-Yemen from outside the wall (the approved diorama concept), `street`
 * looks at the building's souq facade with the office behind it. Zoom is given for wide, square-ish and tall frames.
 */
export type RestView = 'office' | 'district' | 'street';
const VIEWS = {
  district: { target: [-9.1, 0.6, -9] as Vec3, yaw: -Math.PI / 4, pitch: 0.594, zoom: [31, 40, 54] },
  street: { target: [-0.4, 0.5, -2.6] as Vec3, yaw: (5 * Math.PI) / 4, pitch: 0.6, zoom: [13.6, 15.5, 19.5] },
};

export class OfficeEngine {
  renderer: Renderer | SanaaRenderer;
  private classic: Renderer | null = null;
  private sanaa: SanaaRenderer | null = null;
  camera = new IsoCamera();
  world: World;
  director: Director;
  office: OfficeInfo;
  view: RestView = 'office';
  private layers = {
    sOpaque: new Layer(true),
    sGlass: new Layer(true),
    dOpaque: new Layer(false),
    dGlow: new Layer(false),
  };
  private quads: TexturedQuad[] = [];
  private meetingCanvas = document.createElement('canvas');
  private meetingTex: WebGLTexture | null = null;
  private meetingAt = 0;
  private frameCbs = new Set<FrameCb>();
  private raf = 0;
  private last = 0;
  time = 0;
  cssW = 1;
  cssH = 1;
  fps = 60;
  hovered: string | null = null;

  // auto-focus
  private focusSeq = -1;
  private focusAgent: string | null = null;
  private focusUntil = 0;
  private lastSwitch = -10;
  private lastUser = -10;
  private overviewApplied = '';
  private glideUntil = 0;
  private introAt = 0;
  // adaptive quality (Sana'a world): measured frame time decides whether to step the quality down
  private renderScale = 1;
  private perf = { start: 0, sum: 0, n: 0, bad: 0, steps: 0, last: 0 };
  /** `?adapt=0` pins the chosen quality (for measuring, or when a recording must not change look mid-take) */
  private adaptive = !/[?&]adapt=0(&|$)/.test(location.search);

  // pointer state
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; sx: number; sy: number; mode: 'pan' | 'rotate'; moved: boolean } | null = null;
  private pinch: { d: number } | null = null;

  constructor(public canvas: HTMLCanvasElement, public kind: SceneKind = 'classic') {
    const L = this.layers;
    this.office = buildOffice(L.sOpaque, L.sGlass, kind === 'sanaa' ? sanaaTheme(SHELL_BLOCKS) : undefined);
    this.world = new World(this.office);
    this.director = new Director(this.world);
    drawMeetingScreen(this.meetingCanvas, this.meetingData(), 0);

    if (kind === 'sanaa') {
      const source = { logo: drawLogo(false, true), logoCeo: drawLogo(true, true), meeting: this.meetingCanvas };
      const r = (this.sanaa = new SanaaRenderer(
        canvas,
        { staticOpaque: L.sOpaque, staticGlass: L.sGlass, opaque: L.dOpaque, glow: L.dGlow },
        this.office.quads.map((slot) => ({ slot, source: source[slot.key] })),
      ));
      this.renderer = r;
      (document as any).fonts?.ready?.then(() => {
        r.updateQuad('logo', drawLogo(false, true));
        r.updateQuad('logoCeo', drawLogo(true, true));
      });
      // integrated graphics cannot carry the full preset: start them on the balanced one instead of a slideshow
      const dbg = r.gl.getExtension('WEBGL_debug_renderer_info');
      const card = dbg ? String(r.gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      if (this.adaptive && /Intel(?!.*Arc)|SwiftShader|llvmpipe|Basic Render/i.test(card)) store.ui({ quality: 'balanced' });
      // room to pan out to the gate, the souq street and the plaza
      this.camera.bounds = { minX: -80, maxX: 60, minZ: -70, maxZ: 45 };
      this.camera.maxZoom = 58;
    } else {
      const r = (this.classic = new Renderer(canvas));
      this.renderer = r;
      const logoTex = r.createTexture(drawLogo(false));
      const logoCeoTex = r.createTexture(drawLogo(true));
      this.meetingTex = r.createTexture(this.meetingCanvas, false);
      const texFor = { logo: logoTex, logoCeo: logoCeoTex, meeting: this.meetingTex };
      for (const q of this.office.quads)
        this.quads.push({ tex: texFor[q.key], m: q.m, w: q.w, h: q.h, tint: [1, 1, 1], alpha: 1, emissive: q.emissive });
      // redraw text textures once web fonts are ready
      (document as any).fonts?.ready?.then(() => {
        r.updateTexture(logoTex, drawLogo(false));
        r.updateTexture(logoCeoTex, drawLogo(true));
      });
    }

    this.camera.goal.target = [-0.5, 0.5, -0.4];
    if (this.sanaa) {
      // open on the district, then glide into the office
      this.restOn('district', true);
      this.introAt = 2.2;
    } else this.applyOverview(true);
    this.bindInput();
  }

  /** true while the Sana'a world shows the building closed (camera far out): people and labels are hidden then */
  get exterior() {
    return this.sanaa?.exterior ?? false;
  }

  onFrame(cb: FrameCb) {
    this.frameCbs.add(cb);
    return () => {
      this.frameCbs.delete(cb);
    };
  }

  start() {
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.unbind();
    this.sanaa?.dispose();
  }

  setViewport(w: number, h: number) {
    this.cssW = w;
    this.cssH = h;
    const q = store.get().ui.quality;
    if (this.sanaa) {
      this.sanaa.setQuality(q, this.renderScale);
      this.sanaa.resize(w, h, window.devicePixelRatio || 1);
    } else if (this.classic) {
      const dpr = Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : 1.25);
      this.classic.setShadowSize(q === 'high' ? 2048 : 1024);
      this.classic.resize(w, h, dpr);
    }
    this.camera.aspect = w / h;
    // the very first call comes before the first frame: frame the opening shot at once, do not glide to it
    this.restOn(this.view, this.view !== 'office' && this.time < 0.5);
  }

  // ------------------------------------------------------------------ camera helpers
  private overviewZoom() {
    const a = this.camera.aspect;
    const rec = store.get().ui.recording;
    if (a < 0.8) return 16.5;
    if (a < 1.3) return 13.5;
    return rec ? 10.8 : 12.2;
  }
  /** Slow the camera down for a few seconds: used when it travels between the district and the office. */
  private glide() {
    this.glideUntil = this.time + 3.4;
  }
  /** Chooses the resting view. An explicit choice ends the opening shot. */
  applyView(view: RestView, snap = false) {
    this.introAt = 0;
    this.restOn(view, snap);
  }
  applyOverview(snap = false) {
    this.applyView('office', snap);
  }
  /** Sends the camera to a resting view (without touching the opening shot's timer). */
  private restOn(view: RestView, snap: boolean) {
    if (!this.sanaa) view = 'office';
    if (view !== this.view) this.glide();
    this.view = view;
    const g = this.camera.goal, a = this.camera.aspect;
    if (view === 'office') {
      g.target = a < 0.8 ? [-0.8, 0.5, -0.6] : store.get().ui.recording ? [-0.6, 0.5, -0.4] : [-0.9, 0.5, -0.2];
      g.zoom = this.overviewZoom();
      g.yaw = Math.PI / 4;
      g.pitch = 0.62;
    } else {
      const v = VIEWS[view];
      g.target = [...v.target] as Vec3;
      g.zoom = v.zoom[a < 0.8 ? 2 : a < 1.3 ? 1 : 0];
      g.yaw = v.yaw;
      g.pitch = v.pitch;
    }
    if (snap) this.camera.snap();
    this.focusAgent = null;
  }
  focusZoom() {
    return this.camera.aspect < 0.8 ? 6.2 : 4.9;
  }
  focusOnAgent(id: string, hold = 6) {
    if (this.view === 'district') {
      // the action is in the office, and from out here nobody inside can be seen: come back in
      this.glide();
      this.view = 'office';
      this.camera.goal.yaw = Math.PI / 4;
      this.camera.goal.pitch = 0.62;
    }
    const p = this.world.anchor(id);
    this.camera.focusOn([p[0], 0.9, p[2]], this.focusZoom());
    this.focusAgent = id;
    this.focusUntil = this.time + hold;
    this.lastSwitch = this.time;
  }
  private markUser() {
    this.lastUser = this.time;
    this.focusAgent = null;
    this.introAt = 0;
    this.glideUntil = 0;
  }
  private pickAt(x: number, y: number) {
    return this.exterior ? null : this.world.pick(x, y, (p) => this.project(p), this.pxPerUnit());
  }

  project(p: Vec3) {
    return this.camera.project(p, this.cssW, this.cssH);
  }
  pxPerUnit() {
    return this.cssH / (this.camera.zoom * 2);
  }

  private meetingData() {
    const s = store.get();
    const done = s.tasks.filter((t) => t.status === 'done').length;
    const total = s.tasks.length;
    return {
      title: s.scenarioTitle || 'ArtiCode — غرفة العمليات',
      subtitle: s.phase,
      progress: total ? done / total : 0,
      tasksDone: done,
      tasksTotal: total,
      phase: s.runState === 'paused' ? 'متوقف مؤقتاً' : s.runState === 'finished' ? 'مكتمل' : s.runState === 'running' ? 'قيد التنفيذ' : 'جاهز',
      depts: WORK_DEPTS.map((d) => {
        const ts = s.tasks.filter((t) => t.dept === d);
        const v = ts.length ? ts.reduce((a, t) => a + (t.status === 'done' ? 1 : t.progress * 0.9), 0) / ts.length : 0;
        return { name: DEPARTMENTS[d].short, color: DEPARTMENTS[d].color, value: v };
      }),
      modeLabel: s.mode === 'live' ? 'وضع الذكاء الحي — نتائج حقيقية' : 'وضع العرض — محاكاة توضيحية',
    };
  }

  /** Advance the simulation without rendering (used by automated tests / skip-ahead). */
  advance(simSeconds: number, step = 0.05) {
    let left = simSeconds;
    while (left > 0) {
      const d = Math.min(step, left);
      left -= d;
      const s = store.get();
      if (s.runState === 'paused') break;
      this.director.tick(d);
      this.world.update(d, d, store.get());
    }
  }

  // ------------------------------------------------------------------ frame
  private frame(now: number) {
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    this.time += dt;
    this.fps = damp(this.fps, 1 / Math.max(dt, 1e-3), 2, dt);
    let s = store.get();
    // paused freezes everything; after a run (idle/finished) ambient motion continues at 1×
    const simDt = s.runState === 'paused' ? 0 : s.runState === 'running' ? dt * s.speed : dt;
    this.director.tick(simDt);
    s = store.get();
    this.world.update(dt, simDt, s);
    if (this.introAt && this.time > this.introAt) {
      this.introAt = 0;
      if (this.view === 'district') this.applyOverview(false);
    }
    this.updateCamera(dt, s);
    this.renderer.alert = damp(this.renderer.alert, s.alert ? 0.6 + 0.4 * Math.sin(this.time * 5) : 0, 4, dt);

    const { dOpaque, dGlow, sOpaque, sGlass } = this.layers;
    dOpaque.clear();
    dGlow.clear();
    // daylight fills the Sana'a office; only the moving lights (AI core, task orbs, incident) are kept there
    const lights: PointLight[] = this.sanaa ? [] : [...this.office.lights];
    this.world.build(dOpaque, dGlow, lights, s);

    if (this.time - this.meetingAt > 0.25) {
      this.meetingAt = this.time;
      drawMeetingScreen(this.meetingCanvas, this.meetingData(), this.time);
      if (this.classic && this.meetingTex) this.classic.updateTexture(this.meetingTex, this.meetingCanvas, false);
      else this.sanaa?.updateQuad('meeting');
    }

    if (this.sanaa) {
      this.sanaa.render(this.camera, lights, this.time, dt);
      this.adaptQuality(now);
    } else this.classic?.render(this.camera.state, { opaque: [sOpaque, dOpaque], glass: [sGlass], glow: [dGlow] }, this.quads, lights, this.time);
    for (const cb of this.frameCbs) cb(this);
  }

  /**
   * The Sana'a world is far heavier than the classic office. If this machine cannot hold a usable frame rate,
   * step down once to the balanced preset and then reduce the render resolution, instead of leaving it stuttering.
   */
  private adaptQuality(now: number) {
    // wall-clock throughout: on a slow card the engine's own clock runs slow too
    const p = this.perf, gap = (now - p.last) / 1000;
    p.last = now;
    if (!p.start) p.start = now + 1500; // shaders compile and textures upload in the first frames
    if (!this.adaptive || p.steps >= 3 || now < p.start || document.visibilityState !== 'visible' || gap > 1.5) return;
    p.sum += gap;
    if (++p.n < 90 && p.sum < 1.6) return;
    const avg = p.sum / p.n;
    p.sum = p.n = 0;
    // two slow windows in a row, so one hiccup (a tab waking up, a font loading) does not cost the quality
    p.bad = avg < 1 / 26 ? 0 : p.bad + 1;
    if (p.bad < 2) return;
    p.bad = 0;
    p.steps++;
    p.start = now + 1200; // let the change settle before measuring again
    if (store.get().ui.quality === 'high') store.ui({ quality: 'balanced' });
    else {
      this.renderScale *= 0.7;
      this.sanaa?.setQuality('balanced', this.renderScale);
    }
    console.info(`[articode] ${(1 / avg).toFixed(0)} fps: quality stepped down (${store.get().ui.quality}, render scale ${this.renderScale.toFixed(2)})`);
  }

  private updateCamera(dt: number, s: ReturnType<typeof store.get>) {
    const cam = this.camera;
    const key = `${s.ui.recording}-${s.ui.aspect}-${cam.aspect.toFixed(2)}`;
    if (key !== this.overviewApplied) {
      this.overviewApplied = key;
      if (!this.focusAgent) {
        this.restOn(this.view, false);
      }
    }
    const userIdle = this.time - this.lastUser > 5;
    if (s.ui.autoFocus && userIdle) {
      const gap = s.ui.recording ? 2.2 : 1.8;
      if (s.focus && s.focus.seq !== this.focusSeq && this.time - this.lastSwitch > gap) {
        this.focusSeq = s.focus.seq;
        this.focusOnAgent(s.focus.agentId, s.ui.recording ? 4.2 : 3.6);
      }
      if (this.focusAgent) {
        if (this.time < this.focusUntil) {
          const p = this.world.anchor(this.focusAgent);
          cam.goal.target = [p[0], 0.9, p[2]];
        } else {
          this.restOn(this.view, false);
        }
      } else if (s.ui.recording) {
        // slow cinematic drift on the overview
        cam.goal.yaw = (this.view === 'office' ? Math.PI / 4 : VIEWS[this.view].yaw) + Math.sin(this.time * 0.12) * 0.07;
      }
    }
    cam.smoothing = this.time < this.glideUntil ? 1.5 : s.ui.recording ? 2.6 : 4.2;
    cam.update(dt);
  }

  // ------------------------------------------------------------------ input
  private handlers: [string, any, any?][] = [];
  private bindInput() {
    const c = this.canvas;
    const on = (type: string, fn: any, opts?: any) => {
      c.addEventListener(type, fn, opts);
      this.handlers.push([type, fn, opts]);
    };
    on('contextmenu', (e: Event) => e.preventDefault());
    on('pointerdown', (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) };
        this.drag = null;
        return;
      }
      const mode = e.button === 2 || e.shiftKey || e.ctrlKey ? 'rotate' : 'pan';
      this.drag = { x: e.offsetX, y: e.offsetY, sx: e.offsetX, sy: e.offsetY, mode, moved: false };
    });
    on('pointermove', (e: PointerEvent) => {
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (this.pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.camera.goal.zoom *= this.pinch.d / Math.max(1, d);
        this.pinch.d = d;
        this.markUser();
        return;
      }
      const d = this.drag;
      if (d) {
        const dx = e.offsetX - d.x, dy = e.offsetY - d.y;
        if (!d.moved && Math.hypot(e.offsetX - d.sx, e.offsetY - d.sy) > 4) d.moved = true;
        if (d.moved) {
          if (d.mode === 'pan') this.camera.panBy(dx, dy, this.cssH);
          else {
            this.camera.goal.yaw -= dx * 0.006;
            this.camera.goal.pitch = clamp(this.camera.goal.pitch + dy * 0.003, 0.38, 1.05);
          }
          this.markUser();
        }
        d.x = e.offsetX;
        d.y = e.offsetY;
      } else {
        const id = this.pickAt(e.offsetX, e.offsetY);
        if (id !== this.hovered) {
          this.hovered = id;
          c.style.cursor = id ? 'pointer' : 'grab';
        }
      }
    });
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      const d = this.drag;
      this.drag = null;
      if (d && !d.moved && e.button === 0) {
        const id = this.pickAt(e.offsetX, e.offsetY);
        store.set({ selected: id });
        if (id) {
          this.focusOnAgent(id, 8);
          this.lastUser = this.time;
        }
      }
    };
    on('pointerup', up);
    on('pointercancel', up);
    on('dblclick', (e: MouseEvent) => {
      const id = this.pickAt(e.offsetX, e.offsetY);
      if (!id) {
        this.applyOverview(false);
        this.markUser();
      }
    });
    on(
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault();
        const k = Math.exp(e.deltaY * 0.0012);
        const g = this.camera.goal;
        const before = g.zoom;
        g.zoom = clamp(g.zoom * k, this.camera.minZoom, this.camera.maxZoom);
        // zoom toward the cursor
        const ground = this.groundAt(e.offsetX, e.offsetY);
        if (ground) {
          const f = 1 - g.zoom / before;
          g.target[0] += (ground[0] - g.target[0]) * f;
          g.target[2] += (ground[2] - g.target[2]) * f;
        }
        this.markUser();
      },
      { passive: false },
    );
  }

  private unbind() {
    for (const [t, fn, o] of this.handlers) this.canvas.removeEventListener(t, fn, o);
    this.handlers = [];
  }

  /** Ray from a screen pixel to the ground plane (y = 0.5). */
  groundAt(px: number, py: number): Vec3 | null {
    const cam = this.camera;
    const nx = (px / this.cssW) * 2 - 1, ny = 1 - (py / this.cssH) * 2;
    const h = cam.zoom, w = h * cam.aspect;
    const r = cam.state.right, u = cam.state.up, d = cam.state.viewDir;
    const t = cam.target;
    const o: Vec3 = [t[0] + r[0] * nx * w + u[0] * ny * h, t[1] + r[1] * nx * w + u[1] * ny * h, t[2] + r[2] * nx * w + u[2] * ny * h];
    if (Math.abs(d[1]) < 1e-3) return null;
    const k = (o[1] - 0.5) / d[1];
    return [o[0] - d[0] * k, 0.5, o[2] - d[2] * k];
  }

  /** Agents on screen (for UI) */
  agentScreen(id: string, dy = 0) {
    return this.project(this.world.anchor(id, dy));
  }
}

export const ALL_AGENT_IDS = AGENTS.map((a) => a.id);
