// Characters, chairs, AI core and per-frame dynamic geometry.
import { AGENTS, type AgentDef, type AgentStatus } from '../data/agents';
import { DEPARTMENTS, WORK_DEPTS } from '../data/departments';
import { CEO_GUEST_SPOT, MEETING_ASSIGN, ROOMS, meetingHead, meetingSeats, seats, type Seat } from '../data/layout';
import type { SimState } from '../sim/types';
import { col } from './builder';
import { Effects } from './effects';
import { angleDamp, clamp, damp, lerp, mat4, mixColor, smoothstep, type Mat4, type Vec3 } from './math';
import type { OfficeInfo } from './office';
import { GEOM, MAT, type Layer, type PointLight } from './renderer';

export type Dest = { kind: 'seat'; seat: Seat } | { kind: 'spot'; x: number; z: number; yaw: number };
export type WalkTarget = Dest | 'home' | 'meeting' | 'ceo' | { near: string };

interface Char {
  def: AgentDef;
  x: number;
  z: number;
  yaw: number;
  sit: number;
  phase: 'seated' | 'standing' | 'leaving' | 'walking' | 'entering';
  seat: Seat | null;
  home: Seat;
  slide: { fx: number; fz: number; tx: number; tz: number; fyaw: number; tyaw: number; t: number; dur: number; sitFrom: number; sitTo: number } | null;
  path: [number, number][];
  pathI: number;
  dest: Dest | null;
  onArrive: (() => void) | null;
  walkPhase: number;
  walkAmt: number;
  seed: number;
  t: number;
  celebrate: number;
  blinkAt: number;
  // smoothed pose blends
  type: number;
  talk: number;
  think: number;
  /** on a phone call (sales, while working) */
  phone: number;
  /** hand-over gesture: seconds left, and how long it runs */
  give: number;
  giveDur: number;
  colors: {
    skin: Vec3; hair: Vec3; shirt: Vec3; pants: Vec3; blazer: Vec3 | null; shoe: Vec3; dept: Vec3; dark: Vec3;
  };
}

const WALK_SPEED = 1.75;
const m0 = mat4.create(), m1 = mat4.create(), m2 = mat4.create(), m3 = mat4.create(), mL = mat4.create(), mT = mat4.create();

function local(out: Mat4, parent: Mat4, tx: number, ty: number, tz: number, rx = 0, ry = 0, rz = 0) {
  mat4.fromRT(mL, tx, ty, tz, rx, ry, rz);
  return mat4.multiply(out, parent, mL);
}

export class World {
  chars = new Map<string, Char>();
  effects = new Effects();
  private office: OfficeInfo;
  time = 0;
  simTime = 0;

  constructor(office: OfficeInfo) {
    this.office = office;
    AGENTS.forEach((def, i) => {
      const home = seats[def.id];
      const L = def.look;
      this.chars.set(def.id, {
        def,
        x: home.x,
        z: home.z,
        yaw: home.yaw,
        sit: 1,
        phase: 'seated',
        seat: home,
        home,
        slide: null,
        path: [],
        pathI: 0,
        dest: null,
        onArrive: null,
        walkPhase: 0,
        walkAmt: 0,
        seed: i * 1.37 + 0.5,
        t: i,
        celebrate: 0,
        phone: 0,
        give: 0,
        giveDur: 1,
        blinkAt: 1 + i * 0.37,
        type: 0,
        talk: 0,
        think: 0,
        colors: {
          skin: col(L.skin),
          hair: col(L.hair),
          shirt: col(L.shirt),
          pants: col(L.pants),
          blazer: L.blazer ? col(L.blazer) : null,
          shoe: col('#1a1c22'),
          dept: col(DEPARTMENTS[def.dept].color),
          dark: col('#1b1b24'),
        },
      });
    });
  }

  reset() {
    for (const c of this.chars.values()) {
      c.x = c.home.x;
      c.z = c.home.z;
      c.yaw = c.home.yaw;
      c.sit = 1;
      c.phase = 'seated';
      c.seat = c.home;
      c.slide = null;
      c.path = [];
      c.dest = null;
      c.onArrive = null;
      c.walkAmt = 0;
      c.celebrate = 0;
    }
    this.reserved.clear();
    for (const ch of this.office.chairs) {
      ch.cx = ch.x;
      ch.cz = ch.z;
      ch.cyaw = ch.yaw;
    }
    this.effects.clear();
  }

  // ------------------------------------------------------------ movement API
  private reserved = new Map<string, string>();

  private meetingSeatFor(id: string): Seat {
    const free = (s: Seat) => {
      const r = this.reserved.get(s.id);
      return !r || r === id;
    };
    const pref = MEETING_ASSIGN[id];
    if (pref && free(pref)) return pref;
    if (id === 'nour' && free(meetingHead)) return meetingHead;
    const order = [6, 7, 4, 5, 2, 3, 0, 1].map((i) => meetingSeats[i]);
    return order.find(free) ?? meetingHead;
  }

  walkTo(id: string, dest: WalkTarget, onArrive?: () => void) {
    const c = this.chars.get(id);
    if (!c) return;
    for (const [k, v] of this.reserved) if (v === id) this.reserved.delete(k);
    let d: Dest;
    if (dest === 'home') d = { kind: 'seat', seat: c.home };
    else if (dest === 'meeting') d = { kind: 'seat', seat: this.meetingSeatFor(id) };
    else if (dest === 'ceo') d = { kind: 'spot', ...CEO_GUEST_SPOT };
    else if ('near' in dest) {
      const s = seats[dest.near];
      const yaw = Math.atan2(s.x - s.ax, s.z - s.az);
      d = { kind: 'spot', x: s.ax, z: s.az, yaw };
    } else d = dest;
    if (d.kind === 'seat') this.reserved.set(d.seat.id, id);
    if (d.kind === 'seat' && c.seat === d.seat && c.phase === 'seated') {
      onArrive?.();
      return;
    }
    c.dest = d;
    c.onArrive = onArrive ?? null;
    if (c.phase === 'seated' && c.seat) {
      const s = c.seat;
      c.phase = 'leaving';
      c.slide = { fx: c.x, fz: c.z, tx: s.ax, tz: s.az, fyaw: c.yaw, tyaw: Math.atan2(s.ax - c.x, s.az - c.z), t: 0, dur: 0.55, sitFrom: c.sit, sitTo: 0 };
    } else {
      this.planPath(c);
    }
  }

  isMoving(id: string) {
    const c = this.chars.get(id);
    return !!c && c.phase !== 'seated' && c.phase !== 'standing';
  }

  private planPath(c: Char) {
    const d = c.dest!;
    const tx = d.kind === 'seat' ? d.seat.ax : d.x;
    const tz = d.kind === 'seat' ? d.seat.az : d.z;
    c.path = this.office.nav.findPath(c.x, c.z, tx, tz);
    c.pathI = 1;
    c.phase = 'walking';
    c.seat = null;
  }

  private arrive(c: Char) {
    const d = c.dest!;
    if (d.kind === 'seat') {
      const s = d.seat;
      c.phase = 'entering';
      c.seat = s;
      c.slide = { fx: c.x, fz: c.z, tx: s.x, tz: s.z, fyaw: c.yaw, tyaw: s.yaw, t: 0, dur: 0.6, sitFrom: 0, sitTo: 1 };
    } else {
      c.phase = 'standing';
      c.slide = { fx: c.x, fz: c.z, tx: d.x, tz: d.z, fyaw: c.yaw, tyaw: d.yaw, t: 0, dur: 0.35, sitFrom: 0, sitTo: 0 };
      this.finishArrive(c);
    }
  }

  private finishArrive(c: Char) {
    c.dest = null;
    const cb = c.onArrive;
    c.onArrive = null;
    cb?.();
  }

  celebrate(id: string, dur = 1.6) {
    const c = this.chars.get(id);
    if (c) c.celebrate = dur;
  }

  /** The reach-out of someone handing work over: played when a task, brief or result leaves this person. */
  give(id: string, dur = 0.9) {
    const c = this.chars.get(id);
    if (!c) return;
    c.give = c.giveDur = dur;
  }

  /** world-space point above the head (for bubbles & orbs) */
  anchor(id: string, dy = 0): Vec3 {
    const c = this.chars.get(id);
    if (!c) return [0, 1, 0];
    const h = lerp(1.62, 1.48, c.sit);
    return [c.x, h + dy, c.z];
  }
  chest(id: string): Vec3 {
    const c = this.chars.get(id);
    if (!c) return [0, 1, 0];
    return [c.x, lerp(1.0, 0.95, c.sit), c.z];
  }

  // ------------------------------------------------------------ update
  update(dt: number, simDt: number, s: SimState) {
    this.time += dt;
    this.simTime += simDt;
    for (const c of this.chars.values()) {
      c.t += dt;
      const status = s.agents[c.def.id]?.status ?? 'idle';
      this.updateMove(c, simDt);
      const isType = status === 'working' ? 1 : status === 'reviewing' ? 0.5 : 0;
      const isTalk = status === 'talking' || (s.agents[c.def.id]?.bubble?.kind === 'say' && (s.agents[c.def.id]?.bubble?.until ?? 0) > s.simTime) ? 1 : 0;
      const isThink = status === 'thinking' || status === 'waiting' ? 1 : 0;
      c.type = damp(c.type, c.sit > 0.5 && c.seat === c.home ? isType : 0, 6, dt);
      c.talk = damp(c.talk, isTalk, 6, dt);
      c.think = damp(c.think, isThink && !isTalk ? 1 : 0, 5, dt);
      // sales people spend part of their working time on calls: in stretches, each on their own rhythm
      const onCall = status === 'working' && c.def.dept === 'sales' && c.sit > 0.5 && c.seat === c.home && (this.simTime * 0.05 + c.seed * 0.37) % 1 < 0.42;
      c.phone = damp(c.phone, onCall ? 1 : 0, 5, dt);
      if (c.give > 0) c.give = Math.max(0, c.give - simDt);
      if (c.celebrate > 0) c.celebrate = Math.max(0, c.celebrate - simDt);
    }
    // chairs follow occupants
    const occupied = new Map<string, Char>();
    for (const c of this.chars.values()) if (c.seat) occupied.set(c.seat.id, c);
    for (const ch of this.office.chairs) {
      const occ = occupied.get(ch.seatId);
      const k = occ ? occ.sit : 0;
      const back = 0.32 * (1 - k);
      const fx = Math.sin(ch.yaw), fz = Math.cos(ch.yaw);
      const tx = ch.x - fx * back, tz = ch.z - fz * back;
      const tyaw = ch.yaw + (1 - k) * (ch.style === 'meeting' ? 0.18 : 0.45);
      ch.cx = damp(ch.cx, tx, 8, simDt + dt * 0.2);
      ch.cz = damp(ch.cz, tz, 8, simDt + dt * 0.2);
      ch.cyaw = angleDamp(ch.cyaw, tyaw, 8, simDt + dt * 0.2);
    }
    this.effects.update(simDt);
  }

  private updateMove(c: Char, dt: number) {
    if (c.slide) {
      const sl = c.slide;
      sl.t = Math.min(1, sl.t + dt / sl.dur);
      const e = sl.t * sl.t * (3 - 2 * sl.t);
      c.x = lerp(sl.fx, sl.tx, e);
      c.z = lerp(sl.fz, sl.tz, e);
      let dy = sl.tyaw - sl.fyaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      c.yaw = sl.fyaw + dy * e;
      c.sit = lerp(sl.sitFrom, sl.sitTo, e);
      c.walkAmt = damp(c.walkAmt, c.phase === 'leaving' ? 0.4 : 0, 8, dt);
      c.walkPhase += dt * 6;
      if (sl.t >= 1) {
        c.slide = null;
        if (c.phase === 'leaving') this.planPath(c);
        else if (c.phase === 'entering') {
          c.phase = 'seated';
          this.finishArrive(c);
        }
      }
      return;
    }
    if (c.phase === 'walking') {
      const target = c.path[c.pathI];
      if (!target) {
        this.arrive(c);
        return;
      }
      const dx = target[0] - c.x, dz = target[1] - c.z;
      const dist = Math.hypot(dx, dz);
      const step = WALK_SPEED * dt;
      if (dist <= step) {
        c.x = target[0];
        c.z = target[1];
        c.pathI++;
        if (c.pathI >= c.path.length) this.arrive(c);
      } else {
        c.x += (dx / dist) * step;
        c.z += (dz / dist) * step;
      }
      if (dist > 0.01) c.yaw = angleDamp(c.yaw, Math.atan2(dx, dz), 10, dt);
      c.walkAmt = damp(c.walkAmt, 1, 8, dt);
      c.walkPhase += (step / 0.62) * Math.PI;
      return;
    }
    c.walkAmt = damp(c.walkAmt, 0, 8, dt);
  }

  // ------------------------------------------------------------ picking
  pick(px: number, py: number, project: (p: Vec3) => [number, number, number], pxPerUnit: number): string | null {
    let best: string | null = null;
    let bestD = Infinity;
    const r = Math.max(22, pxPerUnit * 0.45);
    for (const c of this.chars.values()) {
      for (const y of [0.55, 0.95, 1.25]) {
        const [sx, sy] = project([c.x, lerp(y, y - 0.08, c.sit), c.z]);
        const d = Math.hypot(sx - px, sy - py);
        if (d < r && d < bestD) {
          bestD = d;
          best = c.def.id;
        }
      }
    }
    return best;
  }

  // ------------------------------------------------------------ dynamic geometry
  build(opaque: Layer, glow: Layer, lights: PointLight[], s: SimState) {
    const t = this.time;
    this.buildChairs(opaque);
    for (const c of this.chars.values()) this.buildChar(opaque, c, s);
    this.buildScreens(opaque, s);
    this.buildGlows(glow, s, t);
    this.buildCore(opaque, glow, lights, s, t);
    this.effects.build(glow, opaque, lights);
  }

  private buildChairs(L: Layer) {
    const rb = L.get(GEOM.rbox), bx = L.get(GEOM.box), cy = L.get(GEOM.cyl);
    const metal = col('#9aa3b5'), dark = col('#1f2433');
    for (const ch of this.office.chairs) {
      const backC = col(ch.back);
      const seatC = ch.seat ? col(ch.seat) : ch.style === 'meeting' ? col('#f1f2f6') : ch.style === 'exec' ? col('#15171d') : dark;
      const frameC = ch.frame ? col(ch.frame) : metal;
      mat4.fromRT(m0, ch.cx, 0, ch.cz, 0, ch.cyaw, 0);
      const big = ch.style === 'exec' ? 1.15 : 1;
      // base star
      local(m1, m0, 0, 0.05, 0, 0, 0, 0);
      bx.push(m1, 0.54 * big, 0.04, 0.06, frameC, 1, 0, MAT.std, 0, 0, 0, 0, 0);
      local(m1, m0, 0, 0.05, 0, 0, Math.PI / 2, 0);
      bx.push(m1, 0.54 * big, 0.04, 0.06, frameC, 1, 0, MAT.std, 0, 0, 0, 0, 0);
      local(m1, m0, 0, 0.24, 0, 0, 0, 0);
      cy.push(m1, 0.06, 0.36, 0.06, frameC, 1, 0, MAT.std, 0, 0, 0, 0, 0);
      local(m1, m0, 0, 0.44, 0, 0, 0, 0);
      rb.push(m1, 0.48 * big, 0.08, 0.46 * big, seatC, 1, 0.035, MAT.std, 0, 0, 0, 0, 0);
      local(m1, m0, 0, 0.78 * big, -0.23 * big, -0.12, 0, 0);
      rb.push(m1, 0.46 * big, (ch.style === 'exec' ? 0.78 : 0.52), 0.08, ch.style === 'meeting' ? backC : backC, 1, 0.035, MAT.std, 0, 0, 0, 0, 0);
      if (ch.style !== 'meeting') {
        for (const sx of [-1, 1]) {
          local(m1, m0, sx * 0.25 * big, 0.6, 0.02, 0, 0, 0);
          rb.push(m1, 0.05, 0.04, 0.26, dark, 1, 0.015, MAT.std, 0, 0, 0, 0, 0);
          local(m1, m0, sx * 0.25 * big, 0.52, -0.06, 0, 0, 0);
          bx.push(m1, 0.03, 0.14, 0.03, frameC, 1, 0, MAT.std, 0, 0, 0, 0, 0);
        }
      }
    }
  }

  private buildChar(L: Layer, c: Char, s: SimState) {
    const rb = L.get(GEOM.rbox), sp = L.get(GEOM.sphere), bx = L.get(GEOM.box), cy = L.get(GEOM.cyl);
    const C = c.colors;
    const t = c.t;
    const sit = c.sit;
    const walk = c.walkAmt * (1 - sit);
    const ph = c.walkPhase;
    const celebrating = c.celebrate > 0 ? 1 : 0;
    const look = c.def.look;

    // root: seated characters scoot forward toward the desk
    const fwd = 0.1 * sit;
    const rx = c.x + Math.sin(c.yaw) * fwd, rz = c.z + Math.cos(c.yaw) * fwd;
    const bob = Math.abs(Math.sin(ph)) * 0.035 * walk + (celebrating ? Math.abs(Math.sin(t * 9)) * 0.08 * (1 - sit) : 0);
    mat4.fromRT(m0, rx, bob, rz, 0, c.yaw, 0);

    const H = 0.5;
    const breathe = Math.sin(t * 1.8 + c.seed) * 0.008;
    const lean = lerp(0.02, 0.1, sit) * (1 - celebrating) + c.type * 0.06 - c.think * 0.03 + walk * 0.05;

    // ---- legs
    for (const side of [-1, 1]) {
      const swing = Math.sin(ph + (side > 0 ? 0 : Math.PI)) * 0.55 * walk;
      const thigh = lerp(0, -Math.PI / 2 + 0.12, sit) + swing;
      const knee = lerp(0, Math.PI / 2 - 0.08, sit) + Math.max(0, -Math.sin(ph + (side > 0 ? 0 : Math.PI) + 0.6)) * 0.7 * walk;
      local(m1, m0, side * 0.1, H, 0, thigh, 0, 0);
      local(m2, m1, 0, -0.12, 0);
      rb.push(m2, 0.14, 0.26, 0.15, C.pants, 1, 0.05, MAT.std, 0, 0, 0, 0, 0);
      local(m2, m1, 0, -0.24, 0, knee, 0, 0);
      local(m3, m2, 0, -0.12, 0);
      rb.push(m3, 0.12, 0.25, 0.13, C.pants, 1, 0.045, MAT.std, 0, 0, 0, 0, 0);
      local(m3, m2, 0, -0.255, 0.04, -(thigh + knee), 0, 0);
      rb.push(m3, 0.13, 0.07, 0.22, C.shoe, 1, 0.03, MAT.std, 0, 0, 0, 0, 0);
    }

    // ---- torso
    local(m1, m0, 0, H, 0, lean, 0, 0); // chest frame (at hips)
    local(m2, m1, 0, 0.24 + breathe, 0);
    const torsoC = C.blazer ?? C.shirt;
    rb.push(m2, 0.4, 0.48, 0.25, torsoC, 1, 0.1, MAT.std, 0, 0, 0, 0, 0);
    if (C.blazer) {
      // shirt + collar visible in the front
      local(m3, m1, 0, 0.36, 0.118);
      bx.push(m3, 0.12, 0.22, 0.02, C.shirt, 1, 0, MAT.std, 0, 0, 0, 0, 0);
      local(m3, m1, 0, 0.33, 0.13);
      bx.push(m3, 0.035, 0.16, 0.01, col('#7f1d1d'), 1, 0, MAT.std, 0, 0, 0, 0, 0);
    } else {
      // department colour stripe / badge
      local(m3, m1, 0.1, 0.38, 0.126);
      rb.push(m3, 0.07, 0.07, 0.015, C.dept, 1, 0.01, MAT.std, 0, 0, c.def.kind === 'human' ? 0 : 1.6, 0, 0);
    }
    // belt
    local(m3, m1, 0, 0.03, 0);
    rb.push(m3, 0.41, 0.06, 0.26, mixColor(C.pants, [0, 0, 0], 0.4), 1, 0.03, MAT.std, 0, 0, 0, 0, 0);

    // ---- arms
    const typeA = -0.6, typeB = -1.05;
    for (const side of [-1, 1]) {
      const isR = side < 0; // character's right is -x local
      let a = lerp(0.06, -0.4, sit), b = lerp(-0.12, -1.0, sit), rzA = side * 0.1;
      // walking swing (opposite to legs)
      a += Math.sin(ph + (side > 0 ? Math.PI : 0)) * 0.5 * walk;
      // typing
      a = lerp(a, typeA + Math.sin(t * 8 + side) * 0.03, c.type);
      b = lerp(b, typeB + Math.sin(t * 17 + side * 1.9) * 0.13, c.type);
      // talking: right arm gestures
      if (isR) {
        a = lerp(a, -0.75 + Math.sin(t * 3.1 + c.seed) * 0.28, c.talk);
        b = lerp(b, -0.95 + Math.sin(t * 4.3) * 0.25, c.talk);
        // thinking: hand to chin
        a = lerp(a, -1.25, c.think);
        b = lerp(b, -1.95, c.think);
        rzA = lerp(rzA, side * 0.32, c.think);
        // on a call: phone held to the ear
        // (upper arm raised level, forearm folded up and back: the hand ends beside the ear, not at the chin)
        a = lerp(a, -1.5, c.phone);
        b = lerp(b, -2.15, c.phone);
        rzA = lerp(rzA, side * 0.2, c.phone);
        // handing work over: the arm reaches out and comes back
        if (c.give > 0) {
          const g = Math.sin(Math.PI * (1 - c.give / c.giveDur));
          a = lerp(a, -1.5, g);
          b = lerp(b, -0.25, g);
          rzA = lerp(rzA, side * 0.05, g);
        }
      }
      if (celebrating) {
        a = -2.75 + Math.sin(t * 12 + side) * 0.15;
        b = -0.25;
        rzA = side * 0.25;
      }
      local(m2, m1, side * 0.245, 0.42, 0, a, 0, rzA);
      local(m3, m2, 0, -0.11, 0);
      rb.push(m3, 0.11, 0.24, 0.12, torsoC, 1, 0.05, MAT.std, 0, 0, 0, 0, 0);
      local(m3, m2, 0, -0.22, 0, b, 0, 0);
      local(mT, m3, 0, -0.1, 0);
      rb.push(mT, 0.1, 0.22, 0.105, C.blazer ? C.blazer : mixColor(torsoC, [0, 0, 0], 0.12), 1, 0.045, MAT.std, 0, 0, 0, 0, 0);
      local(mT, m3, 0, -0.225, 0);
      sp.push(mT, 0.11, 0.11, 0.11, C.skin, 1, 0, MAT.std, 0, 0, 0, 0, 0);
      if (isR && c.phone > 0.5) {
        local(mT, m3, 0.035, -0.25, 0);
        rb.push(mT, 0.03, 0.15, 0.075, C.dark, 1, 0.01, MAT.std, 0, 0, 0, 0, 0);
      }
    }

    // ---- head
    const headYaw =
      Math.sin(t * 0.37 + c.seed) * 0.35 * (1 - c.type) * (1 - walk) * (1 - c.think) + Math.sin(t * 2.2) * 0.05 * c.talk;
    const headPitch = c.type * 0.12 * (1 - c.phone) + c.think * -0.12 + Math.sin(t * 4.5) * 0.06 * c.talk - celebrating * 0.2;
    local(m2, m1, 0, 0.53, 0); // neck
    cy.push(m2, 0.12, 0.08, 0.12, C.skin, 1, 0, MAT.std, 0, 0, 0, 0, 0);
    local(m2, m1, 0, 0.7, 0.01, headPitch - lean * 0.6, headYaw, c.think * 0.12 - c.phone * 0.14);
    sp.push(m2, 0.42, 0.4, 0.4, C.skin, 1, 0, MAT.std, 0, 0, 0, 0, 0);
    // eyes (blink)
    let blink = 1;
    const bt = (t + c.seed * 3) % 4.2;
    if (bt < 0.12) blink = 0.15;
    for (const side of [-1, 1]) {
      local(m3, m2, side * 0.082, 0.02, 0.183);
      sp.push(m3, 0.055, 0.075 * blink, 0.035, C.dark, 1, 0, MAT.std, 0, 0, 0, 0, 0);
      local(m3, m2, side * 0.082 + 0.012, 0.035, 0.2);
      if (blink > 0.5) sp.push(m3, 0.016, 0.02, 0.01, [1, 1, 1], 1, 0, MAT.std, 0, 0, 1, 0, 0);
      // cheeks
      local(m3, m2, side * 0.125, -0.055, 0.155);
      sp.push(m3, 0.06, 0.035, 0.03, mixColor(C.skin, col('#f87171'), 0.35), 1, 0, MAT.std, 0, 0, 0, 0, 0);
    }
    // mouth
    // someone on a call speaks in phrases, with pauses to listen
    const speaking = Math.max(c.talk, c.phone * (Math.sin(t * 0.9 + c.seed) > -0.2 ? 0.8 : 0));
    const mouthOpen = speaking * (0.5 + 0.5 * Math.abs(Math.sin(t * 11)));
    local(m3, m2, 0, -0.085, 0.188);
    rb.push(m3, 0.08 - mouthOpen * 0.02, 0.018 + mouthOpen * 0.03, 0.02, col('#5b1f24'), 1, 0.008, MAT.std, 0, 0, 0, 0, 0);
    this.hair(L, m2, look.hairStyle, C.hair, look.beard ?? false);
    if (look.glasses) {
      local(m3, m2, 0, 0.025, 0.205);
      bx.push(m3, 0.28, 0.018, 0.012, C.dark, 1, 0, MAT.std, 0, 0, 0, 0, 0);
      for (const side of [-1, 1]) {
        local(m3, m2, side * 0.082, 0.02, 0.205);
        rb.push(m3, 0.095, 0.075, 0.012, mixColor(C.dark, col('#60a5fa'), 0.25), 1, 0.02, MAT.std, 0, 0, 0.15, 0, 0);
      }
    }
    if (look.headset) {
      local(m3, m2, 0, 0.215, -0.01);
      rb.push(m3, 0.44, 0.035, 0.06, C.dark, 1, 0.015, MAT.std, 0, 0, 0, 0, 0);
      for (const side of [-1, 1]) {
        local(m3, m2, side * 0.215, 0.0, 0, 0, 0, Math.PI / 2);
        cy.push(m3, 0.12, 0.05, 0.12, C.dark, 1, 0, MAT.std, 0, 0, 0, 0, 0);
      }
      local(m3, m2, 0.17, -0.1, 0.12, 0, -0.6, 0);
      bx.push(m3, 0.018, 0.018, 0.16, C.dark, 1, 0, MAT.std, 0, 0, 0, 0, 0);
      local(m3, m2, 0.1, -0.11, 0.19);
      sp.push(m3, 0.035, 0.035, 0.035, C.dept, 1, 0, MAT.std, 0, 0, 1.5, 0, 0);
    }

    // ---- AI diamond indicator
    if (c.def.kind !== 'human') {
      const st = s.agents[c.def.id]?.status ?? 'idle';
      const active = st === 'working' || st === 'thinking' || st === 'talking' || st === 'reviewing';
      const y = lerp(1.98, 1.84, sit) + Math.sin(t * 2 + c.seed) * 0.04;
      mat4.fromRT(m3, c.x, y + bob, c.z, Math.PI / 4, t * (active ? 2.4 : 0.8), Math.PI / 4);
      const sz = active ? 0.13 : 0.1;
      bx.push(m3, sz, sz, sz, C.dept, 1, 0, MAT.std, 0, 0, active ? 3.2 : 1.4, 0, 0);
    } else {
      // CEO: small golden crown ring
      const y = lerp(1.95, 1.82, sit) + Math.sin(t * 1.6) * 0.03;
      mat4.fromRT(m3, c.x, y, c.z, 0, t * 0.8, 0);
      cy.push(m3, 0.22, 0.05, 0.22, col('#fbbf24'), 1, 0, MAT.std, 0, 0, 1.8, 0, 0);
    }
  }

  private hair(L: Layer, head: Mat4, style: string, hc: Vec3, beard: boolean) {
    const sp = L.get(GEOM.sphere), rb = L.get(GEOM.rbox);
    switch (style) {
      case 'short':
        local(m3, head, 0, 0.075, -0.035);
        sp.push(m3, 0.45, 0.36, 0.44, hc, 1, 0, MAT.std, 0, 0, 0, 0, 0);
        local(m3, head, 0.06, 0.15, 0.1, 0.3, 0, -0.3);
        sp.push(m3, 0.2, 0.1, 0.16, hc, 1, 0, MAT.std, 0, 0, 0, 0, 0);
        break;
      case 'fade':
        local(m3, head, 0, 0.1, -0.03);
        sp.push(m3, 0.43, 0.3, 0.42, hc, 1, 0, MAT.std, 0, 0, 0, 0, 0);
        break;
      case 'curly':
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          local(m3, head, Math.cos(a) * 0.13, 0.14 + Math.sin(a * 2) * 0.02, Math.sin(a) * 0.12 - 0.04);
          sp.push(m3, 0.19, 0.17, 0.19, hc, 1, 0, MAT.std, 0, 0, 0, 0, 0);
        }
        local(m3, head, 0, 0.16, -0.04);
        sp.push(m3, 0.3, 0.2, 0.3, hc, 1, 0, MAT.std, 0, 0, 0, 0, 0);
        break;
      case 'long':
        local(m3, head, 0, 0.07, -0.035);
        sp.push(m3, 0.46, 0.37, 0.45, hc, 1, 0, MAT.std, 0, 0, 0, 0, 0);
        local(m3, head, 0, -0.14, -0.12);
        rb.push(m3, 0.42, 0.42, 0.18, hc, 1, 0.08, MAT.std, 0, 0, 0, 0, 0);
        break;
      case 'bun':
        local(m3, head, 0, 0.075, -0.035);
        sp.push(m3, 0.45, 0.35, 0.44, hc, 1, 0, MAT.std, 0, 0, 0, 0, 0);
        local(m3, head, 0, 0.22, -0.12);
        sp.push(m3, 0.18, 0.17, 0.18, hc, 1, 0, MAT.std, 0, 0, 0, 0, 0);
        break;
      case 'hijab':
        local(m3, head, 0, 0.015, -0.055);
        sp.push(m3, 0.48, 0.47, 0.46, hc, 1, 0, MAT.std, 0, 0, 0, 0, 0);
        local(m3, head, 0, -0.24, -0.04);
        rb.push(m3, 0.46, 0.26, 0.36, hc, 1, 0.12, MAT.std, 0, 0, 0, 0, 0);
        local(m3, head, 0, 0.17, 0.1);
        sp.push(m3, 0.36, 0.12, 0.2, hc, 1, 0, MAT.std, 0, 0, 0, 0, 0);
        break;
      default:
        break;
    }
    if (beard) {
      local(m3, head, 0, -0.125, 0.07);
      sp.push(m3, 0.3, 0.15, 0.25, hc, 1, 0, MAT.std, 0, 0, 0, 0, 0);
    }
  }

  private buildScreens(L: Layer, s: SimState) {
    const q = L.get(GEOM.quad);
    for (const sc of this.office.screens) {
      const st: AgentStatus = s.agents[sc.agentId]?.status ?? 'idle';
      const c = this.chars.get(sc.agentId);
      const present = !c || c.seat === c.home;
      const act = st === 'working' ? 1 : st === 'thinking' || st === 'reviewing' ? 0.7 : present ? 0.35 : 0.2;
      q.push(sc.m, sc.w, sc.h, 0, col(sc.accent), 1, 0, MAT.screen, sc.kind, 0, 0.9, sc.seed, act);
    }
  }

  private buildGlows(G: Layer, s: SimState, t: number) {
    const q = G.get(GEOM.quad);
    // department light pools
    for (const d of WORK_DEPTS) {
      const D = DEPARTMENTS[d];
      const members = AGENTS.filter((a) => a.dept === d);
      const busy = members.filter((a) => s.agents[a.id]?.status === 'working').length / members.length;
      mat4.fromRT(m0, D.center[0], 0.035, D.center[1], -Math.PI / 2, 0, 0);
      q.push(m0, 5.8, 4.8, 0, col(D.color), 0.05 + busy * 0.2 + Math.sin(t * 2) * 0.03 * busy, 0, MAT.glow, 0, 2, 0, 0, 0);
    }
    // per-agent status rings / selection
    for (const c of this.chars.values()) {
      const st = s.agents[c.def.id]?.status ?? 'idle';
      const sel = s.selected === c.def.id;
      const fx = c.x + Math.sin(c.yaw) * 0.1 * c.sit, fz = c.z + Math.cos(c.yaw) * 0.1 * c.sit;
      if (st === 'working' || st === 'thinking' || st === 'waiting' || sel) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 4 + c.seed);
        mat4.fromRT(m0, fx, 0.04, fz, -Math.PI / 2, 0, 0);
        const colr = sel ? col('#ffffff') : st === 'waiting' ? col('#f97316') : c.colors.dept;
        const size = sel ? 1.25 : 1.05 + pulse * 0.12;
        q.push(m0, size, size, 0, colr, sel ? 0.9 : 0.45 + pulse * 0.25, 0, MAT.glow, 0, 1, 0, 0, 0);
        if (sel) {
          mat4.fromRT(m0, fx, 0.03, fz, -Math.PI / 2, 0, 0);
          q.push(m0, 1.4, 1.4, 0, c.colors.dept, 0.5, 0, MAT.glow, 0, 0, 0, 0, 0);
        }
      }
    }
    // server LEDs
    for (const l of this.office.leds) {
      const on = Math.sin(t * (2 + l.seed) + l.seed * 7) > -0.2 ? 1 : 0.15;
      mat4.fromRT(m0, l.x, l.y, l.z);
      q.push(m0, 0.09, 0.09, 0, col(l.color), on, 0, MAT.glow, 1, 0, 0, 0, 0);
    }
  }

  private buildCore(L: Layer, G: Layer, lights: PointLight[], s: SimState, t: number) {
    const { x, z } = ROOMS.aiCore;
    const pulse = this.effects.corePulse;
    const busy = Object.values(s.agents).filter((a) => a.status === 'working').length;
    const energy = clamp(0.35 + busy * 0.06 + pulse * 0.8, 0, 1.6);
    const y = 1.55 + Math.sin(t * 1.4) * 0.06;
    mat4.fromRT(m0, x, y, z, t * 0.6, t * 0.9, 0);
    L.get(GEOM.sphere).push(m0, 0.5, 0.5, 0.5, col('#67e8f9'), 1, 0, MAT.std, 0, 0, 2.2 + energy * 2, 0, 0);
    mat4.fromRT(m0, x, y, z, Math.PI / 4, t * -1.2, Math.PI / 4);
    L.get(GEOM.box).push(m0, 0.22, 0.22, 0.22, col('#ffffff'), 1, 0, MAT.std, 0, 0, 3, 0, 0);
    const q = G.get(GEOM.quad);
    mat4.fromRT(m0, x, y, z);
    q.push(m0, 2.0 + energy, 2.0 + energy, 0, col('#22d3ee'), 0.55 + energy * 0.3, 0, MAT.glow, 1, 0, 0, 0, 0);
    // orbiting rings
    for (let i = 0; i < 3; i++) {
      mat4.fromRT(m0, x, y, z, Math.PI / 2 + Math.sin(t * 0.7 + i * 2) * 0.6, t * (0.5 + i * 0.3) + i, 0);
      const r = 1.2 + i * 0.32;
      q.push(m0, r, r, 0, col(i === 1 ? '#a78bfa' : '#22d3ee'), 0.7, 0, MAT.glow, 0, 1, 0, 0, 0);
    }
    // base halo
    mat4.fromRT(m0, x, 0.13, z, -Math.PI / 2, 0, 0);
    q.push(m0, 3.6, 3.6, 0, col('#22d3ee'), 0.35 + pulse * 0.5, 0, MAT.glow, 0, 0, 0, 0, 0);
    // rising particles column
    for (let i = 0; i < 8; i++) {
      const k = (t * 0.35 + i / 8) % 1;
      const a = i * 2.4 + t * 0.3;
      mat4.fromRT(m0, x + Math.cos(a) * 0.55, 0.4 + k * 2.2, z + Math.sin(a) * 0.55);
      q.push(m0, 0.12, 0.12, 0, col('#a5f3fc'), (1 - k) * 0.8, 0, MAT.glow, 1, 0, 0, 0, 0);
    }
    const lc = col('#22d3ee');
    lights.push({ pos: [x, 1.6, z], radius: 5.5, color: [lc[0] * (0.8 + energy), lc[1] * (0.8 + energy), lc[2] * (0.8 + energy)] });
    if (s.alert) {
      const [ex, ez] = DEPARTMENTS.engineering.center;
      const k = 0.5 + 0.5 * Math.sin(t * 6);
      lights.push({ pos: [ex, 2.2, ez], radius: 7, color: [2.2 * k, 0.1 * k, 0.08 * k] });
      mat4.fromRT(m0, ex, 2.6, ez);
      q.push(m0, 1.2, 1.2, 0, col('#ef4444'), 0.5 + 0.5 * k, 0, MAT.glow, 1, 0, 0, 0, 0);
    }
    void smoothstep;
  }
}
