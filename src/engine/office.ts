// Builds the static office diorama (floor, walls, rooms, furniture, props) and
// returns the dynamic "slots" (screens, chairs, signage) the world animates.
import { AGENT_BY_ID } from '../data/agents';
import { DEPARTMENTS, WORK_DEPTS, type DeptId } from '../data/departments';
import { FLOOR, ROOMS, desks, meetingHead, meetingSeats, seats } from '../data/layout';
import { Builder, Group, col } from './builder';
import { mat4, mixColor, mulberry32, type Mat4, type Vec3 } from './math';
import { NavGrid, type Rect } from './nav';
import { GEOM, MAT, type Layer, type PointLight } from './renderer';
import { CLASSIC_THEME, type OfficeTheme, type Piece } from './theme';

export interface ScreenSlot {
  m: Mat4;
  w: number;
  h: number;
  kind: number;
  seed: number;
  agentId: string;
  accent: string;
}
export interface ChairSlot {
  seatId: string;
  x: number;
  z: number;
  yaw: number;
  back: string | Vec3;
  /** seat and metal colours; the classic ones when left out */
  seat?: string | Vec3;
  frame?: string | Vec3;
  style: 'task' | 'exec' | 'meeting';
  // animated state
  cx: number;
  cz: number;
  cyaw: number;
}
export interface QuadSlot {
  key: 'logo' | 'logoCeo' | 'meeting';
  m: Mat4;
  w: number;
  h: number;
  emissive: number;
}
export interface OfficeInfo {
  screens: ScreenSlot[];
  chairs: ChairSlot[];
  quads: QuadSlot[];
  lights: PointLight[];
  leds: { x: number; y: number; z: number; color: string; seed: number }[];
  nav: NavGrid;
}

const C = {
  slab: '#111624',
  floor: '#353d52',
  wall: '#242b3e',
  wallTrim: '#38425e',
  skirting: '#171c2a',
  deskTop: '#e4e7ee',
  deskLeg: '#2a303d',
  monitor: '#141821',
  frame: '#aab4c8',
  glass: '#bfe3ff',
  pot: '#e9e5dd',
  potDark: '#3a3f4b',
  leaf1: '#2f9e5b',
  leaf2: '#45c27a',
  leaf3: '#22784a',
  wood: '#5d4434',
  walnut: '#3b2a21',
  white: '#eef0f4',
  sofa: '#3b4766',
};

export function buildOffice(opaque: Layer, glass: Layer, theme: OfficeTheme = CLASSIC_THEME): OfficeInfo {
  const b = new Builder(opaque, theme.tone);
  const gb = new Builder(glass, theme.tone);
  const untoned = new Builder(opaque); // the AI core keeps its own light in every theme
  /** false for furniture the scene draws in its own style; its floor space is reserved all the same */
  const keep = (p: Piece) => !theme.replaced.has(p);
  const nav = new NavGrid(FLOOR.minX, FLOOR.minZ, FLOOR.maxX, FLOOR.maxZ);
  const block = (r: Rect, inf?: number) => nav.block(r, inf);
  const rnd = mulberry32(11);
  const screens: ScreenSlot[] = [];
  const chairs: ChairSlot[] = [];
  const quads: QuadSlot[] = [];
  const lights: PointLight[] = [];
  const leds: OfficeInfo['leds'] = [];
  const light = (x: number, y: number, z: number, hex: string, intensity: number, radius: number) => {
    const c = col(hex);
    lights.push({ pos: [x, y, z], radius, color: [c[0] * intensity, c[1] * intensity, c[2] * intensity] });
  };
  const dim = (hex: string, amt: number, base = '#1b2133'): Vec3 => mixColor(col(hex), col(theme.tone(base)), amt);

  // ------------------------------------------------------------------ floor slab, walls, windows
  if (theme.shell) {
  const SX = 26.6, SZ = 20.6;
  b.part(GEOM.box, 0, -0.33, 0, SX, 0.62, SZ, C.slab);
  b.part(GEOM.box, 0, -0.012, 0, SX, 0.024, SZ, C.floor, { mat: MAT.floor });
  // glowing rim on the open edges
  b.part(GEOM.box, 0, -0.05, SZ / 2 + 0.005, SX, 0.035, 0.03, '#22d3ee', { emissive: 3 });
  b.part(GEOM.box, SX / 2 + 0.005, -0.05, 0, 0.03, 0.035, SZ, '#22d3ee', { emissive: 3 });
  b.part(GEOM.box, 0, -0.6, SZ / 2 + 0.003, SX, 0.02, 0.02, '#a78bfa', { emissive: 2 });
  b.part(GEOM.box, SX / 2 + 0.003, -0.6, 0, 0.02, 0.02, SZ, '#a78bfa', { emissive: 2 });

  // ------------------------------------------------------------------ walls
  const WH = 3.0;
  b.part(GEOM.box, -0.15, WH / 2, -10.15, SX + 0.3, WH, 0.3, C.wall);
  b.part(GEOM.box, -13.15, WH / 2, 0, 0.3, WH, SZ, C.wall);
  b.part(GEOM.box, -0.15, WH + 0.03, -10.15, SX + 0.3, 0.06, 0.34, C.wallTrim);
  b.part(GEOM.box, -13.15, WH + 0.03, 0, 0.34, 0.06, SZ, C.wallTrim);
  b.part(GEOM.box, 0, 0.06, -9.99, SX, 0.12, 0.04, C.skirting);
  b.part(GEOM.box, -12.99, 0.06, 0, 0.04, 0.12, SZ, C.skirting);
  // neon line along the top inside edge
  b.part(GEOM.box, 0, WH - 0.04, -9.985, SX, 0.025, 0.02, '#7dd3fc', { emissive: 1.8 });
  b.part(GEOM.box, -12.985, WH - 0.04, 0, 0.02, 0.025, SZ, '#7dd3fc', { emissive: 1.8 });

  const windowBack = (x: number, w: number, y = 1.75, h = 1.7, seed = 1) => {
    b.part(GEOM.quad, x, y, -9.975, w, h, 0, '#ffffff', { mat: MAT.window, seed });
    b.part(GEOM.box, x, y + h / 2, -9.96, w + 0.1, 0.06, 0.06, C.frame);
    b.part(GEOM.box, x, y - h / 2, -9.94, w + 0.14, 0.08, 0.1, C.frame);
    for (let i = 0; i <= Math.round(w / 1.2); i++) {
      const xx = x - w / 2 + (i * w) / Math.round(w / 1.2);
      b.part(GEOM.box, xx, y, -9.96, 0.05, h, 0.05, C.frame);
    }
  };
  const windowLeft = (z: number, w: number, y = 1.75, h = 1.7, seed = 2) => {
    b.part(GEOM.quad, -12.975, y, z, w, h, 0, '#ffffff', { mat: MAT.window, seed, ry: Math.PI / 2 });
    b.part(GEOM.box, -12.96, y + h / 2, z, 0.06, 0.06, w + 0.1, C.frame);
    b.part(GEOM.box, -12.94, y - h / 2, z, 0.1, 0.08, w + 0.14, C.frame);
    for (let i = 0; i <= Math.round(w / 1.2); i++) {
      const zz = z - w / 2 + (i * w) / Math.round(w / 1.2);
      b.part(GEOM.box, -12.96, y, zz, 0.05, h, 0.05, C.frame);
    }
  };
  windowBack(-2.55, 4.4, 1.8, 1.6, 3);
  windowLeft(-7.9, 2.6, 1.8, 1.6, 4);
  windowLeft(2.7, 1.9, 1.75, 1.7, 5);
  windowLeft(5.6, 2.2, 1.75, 1.7, 6);
  windowLeft(8.4, 2.2, 1.75, 1.7, 7);
  }

  // ------------------------------------------------------------------ helpers
  const plant = (x: number, z: number, s = 1, tall = false) => {
    b.part(GEOM.cyl, x, 0.22 * s, z, 0.42 * s, 0.44 * s, 0.42 * s, rnd() > 0.5 ? C.pot : C.potDark);
    b.part(GEOM.cyl, x, 0.45 * s, z, 0.38 * s, 0.03, 0.38 * s, '#3b2b20');
    const n = tall ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd();
      const rr = (tall ? 0.16 : 0.13) * s;
      const hy = (tall ? 0.75 + (i / n) * 0.9 : 0.62 + rnd() * 0.22) * s;
      const sz = (tall ? 0.42 : 0.36) * s * (0.8 + rnd() * 0.4);
      b.part(GEOM.sphere, x + Math.cos(a) * rr, hy, z + Math.sin(a) * rr, sz, sz * 0.9, sz, [C.leaf1, C.leaf2, C.leaf3][i % 3]);
    }
    if (tall) b.part(GEOM.cyl, x, 0.8 * s, z, 0.05, 0.8 * s, 0.05, '#4a3626');
    block({ x0: x - 0.25 * s, z0: z - 0.25 * s, x1: x + 0.25 * s, z1: z + 0.25 * s }, 0.15);
  };

  const glassWall = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const ry = alongX ? 0 : Math.PI / 2;
    const H = 2.55;
    gb.part(GEOM.box, cx, H / 2 + 0.05, cz, len, H, 0.04, C.glass, { mat: MAT.glass, alpha: 0.1, ry });
    b.part(GEOM.box, cx, 0.05, cz, alongX ? len : 0.09, 0.1, alongX ? 0.09 : len, C.frame);
    b.part(GEOM.box, cx, H + 0.08, cz, alongX ? len : 0.07, 0.06, alongX ? 0.07 : len, C.frame);
    const n = Math.max(1, Math.round(len / 1.5));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      b.part(GEOM.box, x0 + (x1 - x0) * t, H / 2 + 0.05, z0 + (z1 - z0) * t, 0.05, H, 0.05, C.frame);
    }
    block({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) }, 0.22);
  };

  const sub = (g: Group, lx: number, lz: number, ry = 0) => {
    const [wx, wz] = g.at(lx, lz);
    return new Group(b, wx, g.y, wz, g.yaw + ry);
  };
  const addScreen = (g: Group, lx: number, ly: number, lz: number, w: number, h: number, kind: number, agentId: string, accent: string, ry = Math.PI, rx = 0) => {
    const [wx, wz] = g.at(lx, lz);
    const m = mat4.create();
    mat4.fromRT(m, wx, g.y + ly, wz, rx, g.yaw + ry, 0);
    screens.push({ m, w, h, kind, seed: rnd() * 50, agentId, accent });
  };

  const monitor = (g: Group, lx: number, lz: number, kind: number, agentId: string, accent: string, wide = 1, ry = 0) => {
    const W = 0.74 * wide;
    // monitor faces the seated person (local -z)
    const mg = sub(g, lx, lz, ry);
    mg.part(GEOM.rbox, 0, 0.765, 0.03, 0.26, 0.02, 0.18, '#2b3140', { r: 0.01 });
    mg.part(GEOM.box, 0, 0.88, 0.06, 0.05, 0.24, 0.035, '#2b3140');
    mg.part(GEOM.rbox, 0, 1.13, 0.04, W + 0.05, 0.47, 0.045, C.monitor, { r: 0.02 });
    // little glowing logo on the back
    mg.part(GEOM.box, 0, 1.2, 0.066, 0.08, 0.08, 0.004, accent, { emissive: 1.4 });
    addScreen(mg, 0, 1.13, 0.012, W - 0.02, 0.41, kind, agentId, accent);
  };

  const addChair = (seatId: string, x: number, z: number, yaw: number, back: string | Vec3, style: ChairSlot['style'], head = false) => {
    const look = theme.chair(style, head);
    chairs.push({ seatId, x, z, yaw, back: look.back ?? back, seat: look.seat, frame: look.frame, style, cx: x, cz: z, cyaw: yaw });
  };

  // ------------------------------------------------------------------ department pods
  for (const dept of WORK_DEPTS) {
    const D = DEPARTMENTS[dept];
    const [cx, cz] = D.center;
    if (theme.rugs) {
      const rugCol = dim(D.color, 0.84);
      b.part(GEOM.rbox, cx, 0.012, cz, 5.6, 0.02, 4.6, rugCol, { r: 0.3 });
      const inset = 0.12;
      const bw = 5.6 - inset * 2, bd = 4.6 - inset * 2;
      b.part(GEOM.box, cx, 0.026, cz - bd / 2, bw - 0.5, 0.01, 0.035, D.color, { emissive: 1.6 });
      b.part(GEOM.box, cx, 0.026, cz + bd / 2, bw - 0.5, 0.01, 0.035, D.color, { emissive: 1.6 });
      b.part(GEOM.box, cx - bw / 2, 0.026, cz, 0.035, 0.01, bd - 0.5, D.color, { emissive: 1.6 });
      b.part(GEOM.box, cx + bw / 2, 0.026, cz, 0.035, 0.01, bd - 0.5, D.color, { emissive: 1.6 });
    }
    // divider between facing rows
    if (keep('dividers')) b.part(GEOM.rbox, cx, 0.92, cz, 3.34, 0.36, 0.05, '#2b3246', { r: 0.02 });
    b.part(GEOM.box, cx, 1.105, cz, 3.34, 0.018, 0.06, D.color, { emissive: 2.2 });
    light(cx, 2.4, cz, D.color, 0.55, 6.8);
  }
  for (const desk of desks) {
    const a = AGENT_BY_ID[desk.seatId];
    const D = DEPARTMENTS[desk.dept];
    const seat = seats[desk.seatId];
    const g = new Group(b, desk.x, 0, desk.z, desk.yaw);
    if (desk.seatId === 'ceo' || desk.seatId === 'nour') continue; // custom below
    g.part(GEOM.rbox, 0, 0.72, 0, desk.w, 0.045, desk.d, C.deskTop, { r: 0.015 });
    g.part(GEOM.box, -desk.w / 2 + 0.04, 0.35, 0, 0.05, 0.7, desk.d - 0.08, C.deskLeg);
    g.part(GEOM.box, desk.w / 2 - 0.04, 0.35, 0, 0.05, 0.7, desk.d - 0.08, C.deskLeg);
    g.part(GEOM.box, 0, 0.5, desk.d / 2 - 0.05, desk.w - 0.12, 0.34, 0.025, dim(D.color, 0.55, '#2a3040'));
    // keyboard + mouse
    g.part(GEOM.rbox, 0, 0.752, -0.19, 0.44, 0.018, 0.14, '#3a4152', { r: 0.008 });
    g.part(GEOM.box, 0, 0.762, -0.19, 0.4, 0.006, 0.11, '#c7cedb');
    g.part(GEOM.rbox, 0.33, 0.755, -0.17, 0.065, 0.028, 0.1, '#3a4152', { r: 0.02 });
    if (desk.manager) {
      monitor(g, -0.34, 0.2, D.screen, a.id, D.color);
      monitor(g, 0.44, 0.17, D.screen === 0 ? 2 : D.screen, a.id, D.color, 0.85, -0.38);
      // manager badge stand
      g.part(GEOM.box, -0.66, 0.79, -0.18, 0.22, 0.08, 0.04, '#0f131c', { rx: -0.3 });
      g.part(GEOM.box, -0.66, 0.79, -0.2, 0.18, 0.04, 0.005, D.color, { emissive: 2, rx: -0.3 });
    } else {
      monitor(g, 0, 0.2, D.screen, a.id, D.color);
    }
    // mug / accessories
    const mug = ['#f8fafc', D.color, '#fca5a5', '#fde68a'][Math.floor(rnd() * 4)];
    g.part(GEOM.cyl, -0.62, 0.8, 0.02, 0.085, 0.11, 0.085, mug);
    if (rnd() > 0.5) {
      g.part(GEOM.cyl, 0.62, 0.79, 0.18, 0.13, 0.1, 0.13, C.pot);
      g.part(GEOM.sphere, 0.62, 0.9, 0.18, 0.2, 0.17, 0.2, C.leaf2);
    } else {
      g.part(GEOM.box, 0.6, 0.76, 0.15, 0.24, 0.03, 0.3, ['#f472b6', '#60a5fa', '#fbbf24'][Math.floor(rnd() * 3)], { ry: 0.2 });
    }
    block(g.rect(0, 0, desk.w, desk.d), 0.2);
    addChair(seat.id, seat.x, seat.z, seat.yaw, dim(D.color, 0.45, '#1c2130'), 'task');
  }

  // department props
  {
    // Engineering: server racks along the left wall
    for (let i = 0; i < 3; i++) {
      const z = -1.0 + i * 0.82;
      b.part(GEOM.rbox, -12.55, 1.05, z, 0.8, 2.1, 0.76, '#161b27', { r: 0.03 });
      b.part(GEOM.box, -12.14, 1.05, z, 0.02, 1.9, 0.62, '#0b0e15');
      for (let r = 0; r < 9; r++) {
        const y = 0.3 + r * 0.2;
        b.part(GEOM.box, -12.125, y, z - 0.18, 0.012, 0.03, 0.18, '#1f2533');
        const c = ['#22d3ee', '#34d399', '#22d3ee', '#fbbf24'][Math.floor(rnd() * 4)];
        leds.push({ x: -12.11, y, z: z + 0.12 + (rnd() - 0.5) * 0.15, color: c, seed: rnd() * 10 });
      }
      block({ x0: -12.95, z0: z - 0.4, x1: -12.15, z1: z + 0.4 }, 0.2);
    }
    // Design: mood-board easel
    const dg = new Group(b, -11.4, 0, 6.9, Math.PI / 2);
    dg.part(GEOM.box, 0, 0.9, 0, 1.7, 1.15, 0.06, '#f5f3ef');
    dg.part(GEOM.box, -0.6, 0.45, -0.05, 0.05, 0.9, 0.05, '#4a3a2e', { rx: 0.15 });
    dg.part(GEOM.box, 0.6, 0.45, -0.05, 0.05, 0.9, 0.05, '#4a3a2e', { rx: 0.15 });
    const sw = ['#f472b6', '#a78bfa', '#22d3ee', '#fbbf24', '#34d399', '#fb7185', '#f97316', '#e879f9'];
    for (let i = 0; i < 8; i++) {
      const rx = -0.6 + (i % 4) * 0.4, ry = 1.2 - Math.floor(i / 4) * 0.42;
      dg.part(GEOM.box, rx, ry, 0.035, 0.32, 0.32, 0.01, sw[i]);
    }
    block(dg.rect(0, 0, 1.8, 0.4), 0.2);
    plant(-11.9, 9.2, 1.2, true);
    // Marketing: standing campaign display
    const mg = new Group(b, 4.4, 0, 0.9, Math.PI / 2 + 0.35);
    mg.part(GEOM.box, 0, 0.04, 0, 0.7, 0.08, 0.45, '#20263a');
    mg.part(GEOM.box, 0, 0.6, 0, 0.08, 1.1, 0.08, '#2b3246');
    mg.part(GEOM.rbox, 0, 1.45, 0, 1.6, 0.95, 0.07, C.monitor, { r: 0.03 });
    addScreen(mg, 0, 1.45, 0.04, 1.5, 0.85, 2, 'salma', DEPARTMENTS.marketing.color, 0);
    block(mg.rect(0, 0, 1.0, 0.5), 0.2);
    // Sales: pipeline whiteboard + deal bell
    const sg = new Group(b, 4.4, 0, 6.9, Math.PI / 2 + 0.35);
    sg.part(GEOM.box, 0, 1.2, 0, 1.8, 1.05, 0.05, '#f8fafc');
    sg.part(GEOM.box, 0, 1.2, -0.02, 1.88, 1.12, 0.03, '#94a3b8');
    sg.part(GEOM.box, -0.75, 0.35, 0, 0.05, 0.7, 0.3, '#475569');
    sg.part(GEOM.box, 0.75, 0.35, 0, 0.05, 0.7, 0.3, '#475569');
    const stick = ['#fde68a', '#bbf7d0', '#bae6fd', '#fbcfe8'];
    for (let c = 0; c < 4; c++) {
      sg.part(GEOM.box, -0.66 + c * 0.44, 1.64, 0.03, 0.38, 0.05, 0.005, '#334155');
      const n = 3 - Math.floor(c / 2) + (c === 3 ? 1 : 0);
      for (let r = 0; r < n; r++) sg.part(GEOM.box, -0.66 + c * 0.44, 1.48 - r * 0.2, 0.03, 0.3, 0.15, 0.006, stick[(c + r) % 4], { rz: (rnd() - 0.5) * 0.12 });
    }
    block(sg.rect(0, 0, 1.9, 0.4), 0.2);
    b.part(GEOM.cyl, 3.9, 0.5, 8.9, 0.1, 1.0, 0.1, '#64748b');
    b.part(GEOM.sphere, 3.9, 1.08, 8.9, 0.26, 0.22, 0.26, '#fbbf24', { emissive: 0.15 });
    plant(-1.6, 9.3, 1.0);
    plant(-5.4, -1.6, 0.9);
    plant(3.6, -1.6, 0.9);
  }

  // ------------------------------------------------------------------ CEO office
  {
    const R = ROOMS.ceo;
    if (theme.rugs) {
      b.part(GEOM.box, (R.minX + R.maxX) / 2, 0.006, (R.minZ + R.maxZ) / 2, R.maxX - R.minX, 0.014, R.maxZ - R.minZ, C.wood, { mat: MAT.floor });
      b.part(GEOM.rbox, -9.4, 0.02, -7.1, 4.0, 0.02, 3.0, '#2a2340', { r: 0.12 });
    }
    glassWall(R.minX, R.maxZ, R.maxX, R.maxZ);
    glassWall(R.maxX, R.minZ, R.maxX, R.doorZ[0]);
    glassWall(R.maxX, R.doorZ[1], R.maxX, R.maxZ);
    // door frame
    b.part(GEOM.box, R.maxX, 2.62, (R.doorZ[0] + R.doorZ[1]) / 2, 0.09, 0.08, R.doorZ[1] - R.doorZ[0], C.frame);
    b.part(GEOM.box, R.maxX, 2.72, (R.doorZ[0] + R.doorZ[1]) / 2, 0.05, 0.12, 0.9, '#fbbf24', { emissive: 1.5 });

    // executive desk
    const g = new Group(b, -9.2, 0, -7.45, 0);
    g.part(GEOM.rbox, 0, 0.75, 0, 2.7, 0.07, 1.1, C.walnut, { r: 0.03 });
    g.part(GEOM.box, 0, 0.715, 0.56, 2.66, 0.02, 0.02, '#fbbf24', { emissive: 2.2 });
    g.part(GEOM.rbox, -1.02, 0.36, 0, 0.55, 0.72, 1.0, '#2a1f19', { r: 0.03 });
    g.part(GEOM.rbox, 1.02, 0.36, 0, 0.55, 0.72, 1.0, '#2a1f19', { r: 0.03 });
    g.part(GEOM.box, 0, 0.45, 0.45, 1.5, 0.5, 0.04, '#2a1f19');
    monitor(g, 0.1, 0.22, 4, 'ceo', '#fbbf24', 1.35);
    g.part(GEOM.rbox, 0, 0.79, -0.2, 0.44, 0.02, 0.14, '#3a3a40', { r: 0.008 });
    // laptop
    g.part(GEOM.rbox, -0.85, 0.795, -0.05, 0.42, 0.02, 0.3, '#9ca3af', { r: 0.01 });
    g.part(GEOM.rbox, -0.85, 0.93, 0.1, 0.42, 0.28, 0.015, '#9ca3af', { r: 0.01, rx: 0.28 });
    addScreen(sub(g, -0.85, 0.09), 0, 0.93, 0, 0.38, 0.24, 2, 'ceo', '#fbbf24', Math.PI, -0.3);
    // desk lamp
    g.part(GEOM.cyl, 1.0, 0.795, -0.1, 0.16, 0.02, 0.16, '#d4d4d8');
    g.part(GEOM.box, 1.0, 1.0, -0.05, 0.025, 0.42, 0.025, '#d4d4d8', { rx: 0.25 });
    g.part(GEOM.cyl, 1.0, 1.2, 0.06, 0.18, 0.08, 0.18, '#fbbf24', { emissive: 2.5 });
    // name plate
    g.part(GEOM.box, 0.55, 0.8, 0.42, 0.36, 0.08, 0.05, '#0f0f12', { rx: -0.35 });
    g.part(GEOM.box, 0.55, 0.8, 0.445, 0.3, 0.03, 0.005, '#fbbf24', { emissive: 2, rx: -0.35 });
    block(g.rect(0, 0, 2.7, 1.1), 0.2);
    addChair('ceo', seats.ceo.x, seats.ceo.z, seats.ceo.yaw, '#0f1116', 'exec');
    // guest chairs (static)
    for (const gx of [-10.4, -9.4]) {
      const cg = new Group(b, gx, 0, -6.3, Math.PI);
      cg.part(GEOM.rbox, 0, 0.44, 0, 0.5, 0.09, 0.48, '#4b3a5c', { r: 0.04 });
      cg.part(GEOM.rbox, 0, 0.74, -0.23, 0.5, 0.52, 0.08, '#4b3a5c', { r: 0.04 });
      for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) cg.part(GEOM.box, lx, 0.2, lz, 0.04, 0.4, 0.04, '#c8a96a');
      block(cg.rect(0, 0, 0.5, 0.5), 0.12);
    }
    // sofa + coffee table
    const sg = new Group(b, -12.35, 0, -5.4, Math.PI / 2);
    if (keep('ceoLounge')) {
      sg.part(GEOM.rbox, 0, 0.26, 0, 2.2, 0.32, 0.8, '#2f3852', { r: 0.08 });
      sg.part(GEOM.rbox, 0, 0.6, -0.32, 2.2, 0.5, 0.18, '#2f3852', { r: 0.08 });
      sg.part(GEOM.rbox, -1.02, 0.45, 0, 0.18, 0.4, 0.8, '#2f3852', { r: 0.06 });
      sg.part(GEOM.rbox, 1.02, 0.45, 0, 0.18, 0.4, 0.8, '#2f3852', { r: 0.06 });
      sg.part(GEOM.rbox, -0.5, 0.48, -0.05, 0.6, 0.16, 0.5, '#3b4666', { r: 0.07 });
      sg.part(GEOM.rbox, 0.5, 0.48, -0.05, 0.6, 0.16, 0.5, '#3b4666', { r: 0.07 });
      sg.part(GEOM.rbox, -0.6, 0.72, -0.18, 0.38, 0.3, 0.12, '#fbbf24', { r: 0.06, rx: -0.2 });
      b.part(GEOM.cyl, -11.3, 0.35, -5.4, 0.8, 0.04, 0.8, '#1c1c22');
      b.part(GEOM.cyl, -11.3, 0.17, -5.4, 0.1, 0.34, 0.1, '#c8a96a');
      b.part(GEOM.cyl, -11.3, 0.4, -5.3, 0.1, 0.08, 0.1, '#f8fafc');
    }
    block(sg.rect(0, 0, 2.3, 0.9), 0.15);
    block({ x0: -11.7, z0: -5.8, x1: -10.9, z1: -5.0 }, 0.12);
    // bookshelf
    b.part(GEOM.box, -12.1, 1.1, -9.78, 1.5, 2.2, 0.4, '#2a1f19');
    for (let s = 0; s < 4; s++) {
      const y = 0.35 + s * 0.52;
      b.part(GEOM.box, -12.1, y - 0.05, -9.7, 1.4, 0.03, 0.34, '#4a3628');
      let x = -12.75;
      while (x < -11.5) {
        const w = 0.05 + rnd() * 0.06, h = 0.24 + rnd() * 0.16;
        b.part(GEOM.box, x + w / 2, y - 0.035 + h / 2, -9.66, w, h, 0.24, ['#fbbf24', '#22d3ee', '#f472b6', '#e2e8f0', '#a78bfa', '#ef4444'][Math.floor(rnd() * 6)]);
        x += w + 0.01;
      }
    }
    block({ x0: -12.9, z0: -10, x1: -11.3, z1: -9.5 }, 0.15);
    // ArtiCode plate on the CEO back wall
    b.part(GEOM.rbox, -9.2, 2.0, -9.98, 3.5, 1.25, 0.05, '#2a1f19', { r: 0.03 });
    b.part(GEOM.box, -9.2, 1.36, -9.95, 3.3, 0.025, 0.02, '#fbbf24', { emissive: 2 });
    const lm = mat4.create();
    mat4.fromRT(lm, -9.2, 2.04, -9.945, 0, 0, 0);
    quads.push({ key: 'logoCeo', m: lm, w: 3.1, h: 0.97, emissive: 0.6 });
    // floor lamp
    if (keep('ceoLamp')) {
      b.part(GEOM.cyl, -12.4, 0.02, -9.0, 0.36, 0.04, 0.36, '#d4d4d8');
      b.part(GEOM.cyl, -12.4, 0.8, -9.0, 0.035, 1.6, 0.035, '#d4d4d8');
      b.part(GEOM.cyl, -12.4, 1.65, -9.0, 0.42, 0.28, 0.42, '#fde68a', { emissive: 1.6 });
    }
    light(-12.3, 1.6, -8.8, '#ffb36b', 1.1, 4.5);
    light(-9.2, 2.2, -6.8, '#ffd59a', 0.55, 5);
    plant(-6.0, -9.5, 1.1, true);
  }

  // ------------------------------------------------------------------ Executive assistant
  {
    if (theme.rugs) {
      b.part(GEOM.rbox, -2.55, 0.012, -7.35, 4.4, 0.02, 3.8, dim('#fbbf24', 0.82), { r: 0.3 });
      b.part(GEOM.box, -2.55, 0.026, -5.55, 3.6, 0.01, 0.035, '#fbbf24', { emissive: 1.6 });
      b.part(GEOM.box, -2.55, 0.026, -9.15, 3.6, 0.01, 0.035, '#fbbf24', { emissive: 1.6 });
    }
    const g = new Group(b, -2.6, 0, -7.25, 0);
    g.part(GEOM.rbox, 0, 0.74, 0, 2.3, 0.06, 0.95, C.white, { r: 0.03 });
    g.part(GEOM.rbox, 0, 0.55, 0.5, 2.4, 1.1, 0.08, '#1e2436', { r: 0.03 });
    g.part(GEOM.box, 0, 0.82, 0.545, 2.3, 0.03, 0.01, '#fbbf24', { emissive: 2.4 });
    g.part(GEOM.box, 0, 0.3, 0.545, 2.3, 0.02, 0.01, '#fbbf24', { emissive: 1.2 });
    g.part(GEOM.rbox, -1.1, 0.36, 0, 0.08, 0.72, 0.85, '#1e2436', { r: 0.02 });
    g.part(GEOM.rbox, 1.1, 0.36, 0, 0.08, 0.72, 0.85, '#1e2436', { r: 0.02 });
    monitor(g, -0.45, 0.18, 4, 'nour', '#fbbf24', 0.95, 0.15);
    monitor(g, 0.45, 0.18, 3, 'nour', '#fbbf24', 0.95, -0.15);
    g.part(GEOM.rbox, 0, 0.78, -0.22, 0.44, 0.018, 0.14, '#3a4152', { r: 0.008 });
    // headset stand + tablet
    g.part(GEOM.rbox, 0.9, 0.785, -0.15, 0.3, 0.015, 0.22, '#111827', { r: 0.01, ry: -0.3 });
    block(g.rect(0, 0.05, 2.4, 1.1), 0.2);
    addChair('nour', seats.nour.x, seats.nour.z, seats.nour.yaw, dim('#fbbf24', 0.5, '#1c2130'), 'task');
    plant(-4.9, -9.4, 1.0, true);
    plant(-0.05, -9.4, 0.9);
    light(-2.6, 2.1, -7.4, '#fbbf24', 0.5, 5.5);
  }

  // ------------------------------------------------------------------ Meeting room
  {
    const R = ROOMS.meeting, T = ROOMS.table;
    if (theme.rugs) b.part(GEOM.box, (R.minX + R.maxX) / 2, 0.006, (R.minZ + R.maxZ) / 2, R.maxX - R.minX, 0.014, R.maxZ - R.minZ, '#273150');
    glassWall(R.minX, R.minZ, R.minX, R.maxZ);
    glassWall(R.maxX, R.minZ, R.maxX, R.maxZ);
    glassWall(R.minX, R.maxZ, R.doorX[0], R.maxZ);
    glassWall(R.doorX[1], R.maxZ, R.maxX, R.maxZ);
    b.part(GEOM.box, (R.doorX[0] + R.doorX[1]) / 2, 2.62, R.maxZ, R.doorX[1] - R.doorX[0], 0.08, 0.09, C.frame);
    b.part(GEOM.box, (R.doorX[0] + R.doorX[1]) / 2, 2.72, R.maxZ, 0.9, 0.12, 0.05, '#a78bfa', { emissive: 1.5 });
    // table
    b.part(GEOM.rbox, T.x, 0.74, T.z, T.w, 0.07, T.d, '#eceef3', { r: 0.08 });
    b.part(GEOM.box, T.x, 0.78, T.z, T.w - 0.8, 0.006, 0.09, '#22d3ee', { emissive: 2.5 });
    b.part(GEOM.rbox, T.x - 1.6, 0.36, T.z, 0.35, 0.72, 0.9, '#2a3042', { r: 0.04 });
    b.part(GEOM.rbox, T.x + 1.6, 0.36, T.z, 0.35, 0.72, 0.9, '#2a3042', { r: 0.04 });
    block({ x0: T.x - T.w / 2, z0: T.z - T.d / 2, x1: T.x + T.w / 2, z1: T.z + T.d / 2 }, 0.2);
    // laptops on the table
    for (const [lx, lz, ry] of [[-1.85, -0.45, 0], [0.62, -0.45, 0], [-0.62, 0.45, Math.PI], [1.85, 0.45, Math.PI]]) {
      const lg = new Group(b, T.x + lx, 0, T.z + lz, ry);
      lg.part(GEOM.rbox, 0, 0.785, 0, 0.36, 0.016, 0.25, '#9ca3af', { r: 0.008 });
      lg.part(GEOM.rbox, 0, 0.9, 0.13, 0.36, 0.24, 0.012, '#9ca3af', { r: 0.008, rx: 0.3 });
    }
    // pendant light bar
    if (keep('pendant')) {
      b.part(GEOM.rbox, T.x, 2.55, T.z, 4.2, 0.06, 0.22, '#e2e8f0', { r: 0.03, emissive: 1.2 });
      b.part(GEOM.box, T.x - 1.8, 2.8, T.z, 0.015, 0.5, 0.015, '#94a3b8');
      b.part(GEOM.box, T.x + 1.8, 2.8, T.z, 0.015, 0.5, 0.015, '#94a3b8');
    }
    light(T.x, 2.3, T.z, '#dbeafe', 0.75, 6.5);
    // wall display
    b.part(GEOM.rbox, T.x, 1.75, -9.97, 4.05, 2.32, 0.06, '#0b0e15', { r: 0.03 });
    const mm = mat4.create();
    mat4.fromRT(mm, T.x, 1.75, -9.935, 0, 0, 0);
    quads.push({ key: 'meeting', m: mm, w: 3.86, h: 2.17, emissive: 0.1 });
    if (keep('credenza')) {
      b.part(GEOM.box, T.x, 0.32, -9.72, 3.2, 0.64, 0.45, '#20263a');
      b.part(GEOM.box, T.x, 0.645, -9.72, 3.2, 0.01, 0.45, '#a78bfa', { emissive: 0.8 });
    }
    block({ x0: T.x - 1.6, z0: -10, x1: T.x + 1.6, z1: -9.45 }, 0.15);
    plant(R.minX + 0.45, R.minZ + 0.45, 1.0, true);
    plant(R.maxX - 0.45, R.minZ + 0.45, 1.0, true);
    for (const s of meetingSeats) addChair(s.id, s.x, s.z, s.yaw, '#e5e7eb', 'meeting');
    addChair(meetingHead.id, meetingHead.x, meetingHead.z, meetingHead.yaw, '#fbbf24', 'meeting', true);
  }

  // ------------------------------------------------------------------ Lounge with the big neon logo
  {
    if (theme.rugs) b.part(GEOM.rbox, 11.0, 0.012, -7.4, 3.8, 0.02, 4.4, '#252d48', { r: 0.25 });
    b.part(GEOM.rbox, 11.0, 2.05, -9.97, 3.8, 1.45, 0.05, '#0c1020', { r: 0.04 });
    const lm = mat4.create();
    mat4.fromRT(lm, 11.0, 2.05, -9.94, 0, 0, 0);
    quads.push({ key: 'logo', m: lm, w: 3.55, h: 1.11, emissive: 1.2 });
    const sg = new Group(b, 11.0, 0, -9.25, 0);
    if (keep('loungeSeating')) {
      sg.part(GEOM.rbox, 0, 0.26, 0, 2.6, 0.32, 0.8, C.sofa, { r: 0.08 });
      sg.part(GEOM.rbox, 0, 0.6, -0.32, 2.6, 0.5, 0.18, C.sofa, { r: 0.08 });
      sg.part(GEOM.rbox, -1.22, 0.45, 0, 0.18, 0.4, 0.8, C.sofa, { r: 0.06 });
      sg.part(GEOM.rbox, 1.22, 0.45, 0, 0.18, 0.4, 0.8, C.sofa, { r: 0.06 });
      sg.part(GEOM.rbox, -0.6, 0.48, -0.03, 0.9, 0.16, 0.55, '#4a5a82', { r: 0.07 });
      sg.part(GEOM.rbox, 0.6, 0.48, -0.03, 0.9, 0.16, 0.55, '#4a5a82', { r: 0.07 });
      sg.part(GEOM.rbox, 0.8, 0.72, -0.18, 0.38, 0.3, 0.12, '#22d3ee', { r: 0.06, rx: -0.2 });
      b.part(GEOM.rbox, 11.0, 0.36, -7.9, 1.4, 0.05, 0.7, '#e2e8f0', { r: 0.05 });
      b.part(GEOM.box, 11.0, 0.17, -7.9, 1.2, 0.34, 0.5, '#2a3042');
      b.part(GEOM.cyl, 10.7, 0.44, -7.9, 0.1, 0.1, 0.1, '#f472b6');
    }
    block(sg.rect(0, 0, 2.7, 0.9), 0.15);
    block({ x0: 10.3, z0: -8.25, x1: 11.7, z1: -7.55 }, 0.12);
    plant(9.5, -9.45, 1.0, true);
    plant(12.55, -9.45, 1.0, true);
    plant(12.6, -4.6, 0.85);
    light(11.0, 2.2, -7.5, '#c4b5fd', 0.6, 5.5);
  }

  // ------------------------------------------------------------------ AI core
  {
    const { x, z } = ROOMS.aiCore;
    b.part(GEOM.cyl, x, 0.05, z, 3.3, 0.1, 3.3, '#151a2b');
    untoned.part(GEOM.cyl, x, 0.11, z, 3.0, 0.02, 3.0, '#22d3ee', { emissive: 1.0 });
    b.part(GEOM.cyl, x, 0.14, z, 2.86, 0.06, 2.86, '#1b2136');
    b.part(GEOM.cyl, x, 0.25, z, 1.7, 0.2, 1.7, '#232a42');
    untoned.part(GEOM.cyl, x, 0.36, z, 1.5, 0.02, 1.5, '#a78bfa', { emissive: 1.4 });
    b.part(GEOM.cyl, x, 0.62, z, 0.5, 0.5, 0.5, '#2f3756');
    untoned.part(GEOM.cyl, x, 0.88, z, 0.56, 0.04, 0.56, '#22d3ee', { emissive: 2.5 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const px = x + Math.cos(a) * 1.3, pz = z + Math.sin(a) * 1.3;
      b.part(GEOM.rbox, px, 0.65, pz, 0.12, 1.1, 0.12, '#2a3150', { r: 0.03 });
      b.part(GEOM.sphere, px, 1.25, pz, 0.12, 0.12, 0.12, '#67e8f9', { emissive: 3 });
    }
    block({ x0: x - 1.6, z0: z - 1.6, x1: x + 1.6, z1: z + 1.6 }, 0.1);
  }

  // ------------------------------------------------------------------ Coffee corner
  {
    if (theme.rugs) b.part(GEOM.rbox, 8.6, 0.012, 7.4, 4.6, 0.02, 3.6, '#2b2a3f', { r: 0.3 });
    // counter along the right edge
    b.part(GEOM.rbox, 12.55, 0.5, 6.9, 0.75, 1.0, 4.2, '#262c3e', { r: 0.04 });
    b.part(GEOM.rbox, 12.5, 1.02, 6.9, 0.85, 0.05, 4.3, '#e7e2d8', { r: 0.02 });
    b.part(GEOM.box, 12.16, 0.95, 6.9, 0.01, 0.03, 4.1, '#fbbf24', { emissive: 1.8 });
    b.part(GEOM.rbox, 12.6, 1.3, 5.6, 0.42, 0.5, 0.42, '#15181f', { r: 0.04 });
    b.part(GEOM.box, 12.38, 1.38, 5.6, 0.01, 0.06, 0.06, '#ef4444', { emissive: 3 });
    b.part(GEOM.cyl, 12.45, 1.1, 6.3, 0.09, 0.11, 0.09, '#f8fafc');
    b.part(GEOM.cyl, 12.6, 1.1, 6.5, 0.09, 0.11, 0.09, '#22d3ee');
    b.part(GEOM.rbox, 12.6, 1.2, 7.8, 0.5, 0.3, 0.4, '#f1f5f9', { r: 0.06 });
    for (let i = 0; i < 3; i++) {
      const fz = 8.0 + i * 0.25;
      b.part(GEOM.sphere, 12.6, 1.12, fz - 0.6, 0.12, 0.12, 0.12, ['#f97316', '#ef4444', '#facc15'][i]);
    }
    block({ x0: 12.15, z0: 4.8, x1: 13, z1: 9.0 }, 0.15);
    for (const sz of [5.8, 6.9, 8.0]) {
      if (keep('stools')) {
        b.part(GEOM.cyl, 11.75, 0.38, sz, 0.06, 0.76, 0.06, '#9ca3af');
        b.part(GEOM.cyl, 11.75, 0.02, sz, 0.36, 0.03, 0.36, '#9ca3af');
        b.part(GEOM.cyl, 11.75, 0.78, sz, 0.4, 0.07, 0.4, '#f472b6');
      }
      block({ x0: 11.55, z0: sz - 0.2, x1: 11.95, z1: sz + 0.2 }, 0.1);
    }
    // sofa set
    const seating = keep('coffeeSeating');
    const sg = new Group(b, 8.6, 0, 8.75, Math.PI);
    if (seating) {
      sg.part(GEOM.rbox, 0, 0.26, 0, 2.4, 0.32, 0.8, '#3c3a5e', { r: 0.08 });
      sg.part(GEOM.rbox, 0, 0.6, -0.32, 2.4, 0.5, 0.18, '#3c3a5e', { r: 0.08 });
      sg.part(GEOM.rbox, -1.12, 0.45, 0, 0.18, 0.4, 0.8, '#3c3a5e', { r: 0.06 });
      sg.part(GEOM.rbox, 1.12, 0.45, 0, 0.18, 0.4, 0.8, '#3c3a5e', { r: 0.06 });
      sg.part(GEOM.rbox, 0, 0.48, -0.03, 2.0, 0.16, 0.55, '#4d4a77', { r: 0.07 });
    }
    block(sg.rect(0, 0, 2.5, 0.9), 0.15);
    for (const [ax, yaw] of [[6.8, Math.PI / 2], [10.4, -Math.PI / 2]] as const) {
      const ag = new Group(b, ax, 0, 7.3, yaw);
      if (seating) {
        ag.part(GEOM.rbox, 0, 0.28, 0, 0.8, 0.34, 0.8, '#7c3aed', { r: 0.1 });
        ag.part(GEOM.rbox, 0, 0.6, -0.32, 0.8, 0.45, 0.16, '#7c3aed', { r: 0.08 });
      }
      block(ag.rect(0, 0, 0.85, 0.85), 0.12);
    }
    if (seating) {
      b.part(GEOM.cyl, 8.6, 0.34, 7.3, 1.1, 0.05, 1.1, '#e2e8f0');
      b.part(GEOM.cyl, 8.6, 0.17, 7.3, 0.16, 0.34, 0.16, '#334155');
      b.part(GEOM.cyl, 8.4, 0.42, 7.2, 0.09, 0.11, 0.09, '#fbbf24');
    }
    block({ x0: 8.05, z0: 6.75, x1: 9.15, z1: 7.85 }, 0.12);
    plant(6.3, 9.4, 1.0, true);
    plant(12.6, 9.5, 0.9);
    plant(6.1, 4.9, 0.85);
    light(10.0, 2.2, 7.4, '#ffb36b', 0.65, 6);
  }

  for (const r of theme.blocks) block(r, 0.1);
  return { screens, chairs, quads, lights, leds, nav };
}

export const DEPT_LABEL_POS: { dept: DeptId; x: number; y: number; z: number }[] = [
  ...WORK_DEPTS.map((d) => ({ dept: d, x: DEPARTMENTS[d].center[0], y: 2.35, z: DEPARTMENTS[d].center[1] })),
];
