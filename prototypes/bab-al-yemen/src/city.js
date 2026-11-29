// Procedural Old-Sana'a blockout: Bab Al-Yemen, the city wall, tower houses, a souq street,
// the ArtiCode building and its office floor. Layout is an artistic composition, NOT a survey of the real district.
import * as THREE from 'three';
import * as TX from './textures.js';
import { AGENTS } from '../../../src/data/agents.ts';
import { DEPARTMENTS } from '../../../src/data/departments.ts';
import { ROOMS, desks, meetingHead, meetingSeats, seats } from '../../../src/data/layout.ts';

/** ArtiCode building: the existing 26 x 20 m office floor, rotated so the CEO corner overlooks the gate. */
export const HQ = { cx: 16.0, cz: -21.1, w: 21, d: 27, y0: 4.2 };
const FH = 3.1; // storey height

const WHITE = new THREE.Color(1, 1, 1);
const C = (h) => new THREE.Color(h);
const WOOD = C('#5a3b26'), BURLAP = C('#b79a6c');
const TINTS = ['#ffffff', '#f3e3d2', '#ead4be', '#fff2e2', '#dcc7b3', '#f7dcc4'].map(C);
const DRESS = ['#f2c230', '#e0731c', '#d92b2b', '#2456c9', '#1f9d4a', '#7a2fb5', '#e84f8a', '#19a7a0'].map(C);
const SPICE = ['#d9a321', '#b3361f', '#8a5a2b', '#5f7a2f', '#e0c9a0', '#c96f1e'];
const SHOPS = [
  { t: 'بهارات وعطارة', kind: 'spice', aw: '#b3361f' },
  { t: 'بن يمني', kind: 'coffee', aw: '#3d6b4f' },
  { t: 'عسل سدر', kind: 'honey', aw: '#c9962b' },
  { t: 'أقمشة ومعاوز', kind: 'cloth', aw: '#7b3fa0' },
  { t: 'جنابي وفضيات', kind: 'silver', aw: '#274c8f' },
  { t: 'زبيب ولوز', kind: 'spice', aw: '#a8442a' },
  { t: 'بخور ولبان', kind: 'honey', aw: '#5b6b2f' },
  { t: 'ملابس', kind: 'cloth', aw: '#c2410c' },
];

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
function mtx(x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 18),
  taper: new THREE.CylinderGeometry(0.36, 0.5, 1, 12),
  cone: new THREE.ConeGeometry(0.5, 1, 14),
  sph: new THREE.SphereGeometry(0.5, 16, 12),
  half: new THREE.CircleGeometry(1, 28, 0, Math.PI),
  plane: new THREE.PlaneGeometry(1, 1),
  merlon: (() => {
    const s = new THREE.Shape();
    s.moveTo(-0.5, 0);
    s.lineTo(0.5, 0);
    s.lineTo(0.5, 0.55);
    s.lineTo(0, 1);
    s.lineTo(-0.5, 0.55);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
    g.translate(0, 0, -0.5);
    return g;
  })(),
};

// ---------------------------------------------------------------- materials
/** Texture coordinates from world position, so one tiling texture fits boxes of any size. */
function boxMapped(mat, sx, sy = sx) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uBoxScale = { value: new THREE.Vector2(sx, sy) };
    sh.vertexShader =
      'uniform vec2 uBoxScale;\n' +
      sh.vertexShader.replace(
        /}\s*$/,
        `
  vec4 wpB = vec4(position, 1.0);
  vec3 wnB = normal;
  #ifdef USE_INSTANCING
    wpB = instanceMatrix * wpB;
    wnB = mat3(instanceMatrix) * wnB;
  #endif
  wpB = modelMatrix * wpB;
  wnB = normalize(mat3(modelMatrix) * wnB);
  vec2 buv = abs(wnB.y) > 0.6 ? wpB.xz : (abs(wnB.x) > abs(wnB.z) ? vec2(wpB.z, wpB.y) : vec2(wpB.x, wpB.y));
  #ifdef USE_MAP
    vMapUv = buv * uBoxScale;
  #endif
  #ifdef USE_BUMPMAP
    vBumpMapUv = buv * uBoxScale;
  #endif
}`,
      );
  };
  mat.customProgramCacheKey = () => 'boxmap';
  return mat;
}

/** Per-instance horizontal repeat (aRep = repeats along the box's x and z sides). */
function bandMapped(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader =
      'attribute vec2 aRep;\n' +
      sh.vertexShader.replace(
        /}\s*$/,
        `
  vec2 ruv = vec2(uv.x * (abs(normal.x) > 0.5 ? aRep.y : aRep.x), uv.y);
  #ifdef USE_MAP
    vMapUv = ruv;
  #endif
  #ifdef USE_EMISSIVEMAP
    vEmissiveMapUv = ruv;
  #endif
}`,
      );
  };
  mat.customProgramCacheKey = () => 'bandmap';
  return mat;
}

export function makeMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const brick = TX.brickTex(), stone = TX.stoneTex(), plaster = TX.plasterTex(), mud = TX.mudTex(), cobble = TX.cobbleTex(), tile = TX.tileTex();
  const rep = (t, x, y) => {
    const c = t.clone();
    c.repeat.set(x, y);
    c.needsUpdate = true;
    return c;
  };
  const qt = [0, 1, 2].map(TX.qamariyaTex);
  const winDay = TX.windowTex('day');
  return {
    brick: boxMapped(std({ map: brick.map, bumpMap: brick.bump, bumpScale: 1.4, roughness: 0.93 }), 0.5),
    stone: boxMapped(std({ map: stone.map, bumpMap: stone.bump, bumpScale: 1.8, roughness: 0.86 }), 1 / 3),
    plaster: boxMapped(std({ map: plaster.map, roughness: 0.82 }), 0.3),
    gate: boxMapped(std({ map: plaster.map, color: '#eadcc0', roughness: 0.85 }), 0.3),
    mud: boxMapped(std({ map: mud.map, bumpMap: mud.bump, bumpScale: 1.2, roughness: 0.97 }), 0.25),
    cobble: boxMapped(std({ map: cobble.map, bumpMap: cobble.bump, bumpScale: 1.0, roughness: 0.82 }), 1 / 3),
    plaza: boxMapped(std({ map: cobble.map, bumpMap: cobble.bump, bumpScale: 0.6, color: '#f3e4c8', roughness: 0.88 }), 0.22),
    tile: boxMapped(std({ map: tile.map, roughness: 0.55 }), 1 / 1.2),
    dust: std({ color: '#b59c78', roughness: 1 }),
    lod: boxMapped(std({ map: TX.lodTex(), roughness: 0.93 }), 1 / 5.4, 1 / FH),
    plasterFlat: std({ color: '#f1ebdd', roughness: 0.8 }),
    wood: std({ roughness: 0.72 }),
    paint: std({ roughness: 0.7 }),
    cloth: std({ roughness: 1 }),
    fabric: std({ roughness: 0.9, side: THREE.DoubleSide }),
    brass: std({ color: '#c9a24a', roughness: 0.32, metalness: 0.9 }),
    glass: std({ color: '#cfe6f2', roughness: 0.08, transparent: true, opacity: 0.16, depthWrite: false }),
    frieze: [0, 1, 2].map((k) => bandMapped(std({ map: TX.friezeTex(k), roughness: 0.86 }))),
    winDark: bandMapped(std({ map: TX.windowTex('dark'), roughness: 0.22, metalness: 0.15 })),
    winLit: bandMapped(std({ map: TX.windowTex('lit'), emissiveMap: TX.windowGlowTex(), emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.4 })),
    winDay: bandMapped(std({ map: winDay, emissiveMap: winDay, emissive: '#ffffff', emissiveIntensity: 0.8, roughness: 0.4 })),
    qam: qt.map((t) => std({ map: t, roughness: 0.5 })),
    qamLit: qt.map((t) => std({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.5 })),
    qamIn: qt.map((t) => std({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 1, roughness: 0.5 })),
    caustic: qt.map((t) => new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide })),
    door: bandMapped(std({ map: TX.doorTex(), roughness: 0.6 })),
    shop: [11, 12, 13].map((s) => {
      const t = TX.shopTex(s);
      return bandMapped(std({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.4, roughness: 0.9 }));
    }),
    awning: bandMapped(std({ map: TX.stripeTex(), roughness: 0.95, side: THREE.DoubleSide })),
    rug: bandMapped(std({ map: TX.rugTex(), roughness: 1 })),
    screen: new THREE.MeshBasicMaterial({ map: TX.dashTex() }),
    stoneCyl: std({ map: rep(stone.map, 10.5, 1.5), bumpMap: rep(stone.bump, 10.5, 1.5), bumpScale: 1.8, roughness: 0.86 }),
    mudCyl: std({ map: rep(mud.map, 7.5, 1.75), bumpMap: rep(mud.bump, 7.5, 1.75), bumpScale: 1.2, roughness: 0.97 }),
    friezeCyl: std({ map: rep(TX.friezeTex(0), 14, 1), roughness: 0.86 }),
    minaret: std({ map: rep(TX.minaretTex(), 3, 2), roughness: 0.9 }),
    flag: std({ map: TX.flagTex(), side: THREE.DoubleSide, roughness: 0.9 }),
    signMats: [],
  };
}

// ---------------------------------------------------------------- instanced batches
class Batch {
  constructor(geo, mat, o = {}) {
    this.geo = geo;
    this.mat = mat;
    this.o = o;
    this.m = [];
    this.c = [];
    this.r = [];
  }
  add(x, y, z, sx, sy, sz, ry = 0, color = null, rep = null, rx = 0, rz = 0) {
    const e = mtx(x, y, z, sx, sy, sz, ry, rx, rz).elements;
    for (let i = 0; i < 16; i++) this.m.push(e[i]);
    if (this.o.color) {
      const k = color ?? WHITE;
      this.c.push(k.r, k.g, k.b);
    }
    if (this.o.rep) this.r.push(rep ? rep[0] : 1, rep ? rep[1] : 1);
  }
  build(parent) {
    const n = this.m.length / 16;
    if (!n) return;
    const geo = this.o.rep ? this.geo.clone() : this.geo;
    if (this.o.rep) geo.setAttribute('aRep', new THREE.InstancedBufferAttribute(new Float32Array(this.r), 2));
    const mesh = new THREE.InstancedMesh(geo, this.mat, n);
    mesh.instanceMatrix.array.set(this.m);
    if (this.o.color) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.c), 3);
    mesh.castShadow = this.o.cast !== false;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    parent.add(mesh);
  }
}

function makeBatches(M) {
  const b = (geo, mat, o) => new Batch(geo, mat, o);
  return {
    brick: b(G.box, M.brick, { color: true }),
    lod: b(G.box, M.lod, { color: true }),
    stone: b(G.box, M.stone),
    plaster: b(G.box, M.plaster),
    mud: b(G.box, M.mud),
    tile: b(G.box, M.tile),
    wood: b(G.box, M.wood, { color: true }),
    paint: b(G.box, M.paint, { color: true }),
    cyl: b(G.cyl, M.paint, { color: true }),
    sph: b(G.sph, M.paint, { color: true }),
    sack: b(G.cyl, M.cloth, { color: true }),
    cone: b(G.cone, M.cloth, { color: true }),
    fabric: b(G.box, M.fabric, { color: true }),
    brassCyl: b(G.cyl, M.brass),
    brassSph: b(G.sph, M.brass),
    brassCone: b(G.cone, M.brass),
    frieze: M.frieze.map((m) => b(G.box, m, { rep: true })),
    winDark: b(G.box, M.winDark, { rep: true }),
    winLit: b(G.box, M.winLit, { rep: true }),
    winDay: b(G.box, M.winDay, { rep: true, cast: false }),
    door: b(G.box, M.door, { rep: true }),
    shop: M.shop.map((m) => b(G.box, m, { rep: true, cast: false })),
    awning: b(G.box, M.awning, { color: true, rep: true }),
    rug: b(G.box, M.rug, { rep: true, cast: false }),
    arch: b(G.half, M.plasterFlat, { cast: false }),
    qam: M.qam.map((m) => b(G.half, m, { cast: false })),
    qamLit: M.qamLit.map((m) => b(G.half, m, { cast: false })),
    qamIn: M.qamIn.map((m) => b(G.half, m, { cast: false })),
    caustic: M.caustic.map((m) => b(G.half, m, { cast: false })),
    merlon: b(G.merlon, M.plaster),
    glass: b(G.box, M.glass, { cast: false }),
    screen: b(G.box, M.screen, { color: true, cast: false }),
  };
}
function finish(B, parent) {
  for (const v of Object.values(B)) (Array.isArray(v) ? v : [v]).forEach((x) => x.build(parent));
}

function mesh(parent, geo, mat, x, y, z, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------- tower houses
/** One facade of a box footprint: `at(u, out)` = point u metres along it, `out` metres proud of the wall. */
function frame(x, z, w, d, ry, i) {
  const yaw = ry + (i * Math.PI) / 2, nx = Math.sin(yaw), nz = Math.cos(yaw), tx = Math.cos(yaw), tz = -Math.sin(yaw);
  const half = i % 2 === 0 ? d / 2 : w / 2, len = i % 2 === 0 ? w : d;
  return { yaw, len, at: (u, out) => [x + nx * (half + out) + tx * u, z + nz * (half + out) + tz * u] };
}

/** A row of windows: timber casement in a gypsum surround, with a qamariya fanlight above. */
function windowRow(B, f, yBase, grand, R, o) {
  const n = Math.max(1, Math.floor(f.len / (grand ? 2.3 : 2.7)));
  const ww = grand ? 1.2 : 0.95, wh = grand ? 1.36 : 1.3, yc = yBase + 0.55 + wh / 2, r = ww / 2 + 0.12, qy = yc + wh / 2 + 0.2;
  for (let j = 0; j < n; j++) {
    const u = -f.len / 2 + ((j + 0.5) * f.len) / n;
    let [x, z] = f.at(u, 0.03);
    B.plaster.add(x, yc, z, ww + 0.34, wh + 0.3, 0.08, f.yaw);
    [x, z] = f.at(u, 0.06);
    const lit = R() < (o.lit ?? 0.4);
    (lit ? B.winLit : B.winDark).add(x, yc, z, ww, wh, 0.06, f.yaw);
    [x, z] = f.at(u, 0.045);
    B.arch.add(x, qy - 0.03, z, r + 0.15, r + 0.15, 1, f.yaw);
    [x, z] = f.at(u, 0.075);
    (lit ? B.qamLit : B.qam)[((o.qv ?? 0) + j + (grand ? 1 : 0)) % 3].add(x, qy, z, r, r, 1, f.yaw);
    if (!grand && R() < 0.07) {
      // projecting timber cooling box (shubbak)
      [x, z] = f.at(u, 0.3);
      B.wood.add(x, yc - 0.12, z, ww + 0.25, 1.0, 0.55, f.yaw, WOOD);
      B.plaster.add(x, yc + 0.42, z, ww + 0.36, 0.1, 0.66, f.yaw);
    }
  }
}

function goods(B, kind, at, yaw, y0, R) {
  const ty = y0 + 0.84;
  if (kind === 'spice' || kind === 'coffee') {
    const tone = (i) => C(kind === 'coffee' ? (i % 2 ? '#4a2c1a' : '#6b4226') : SPICE[(i + ((R() * 3) | 0)) % SPICE.length]);
    for (let i = 0; i < 5; i++) {
      const [x, z] = at(-0.8 + i * 0.4, 1.2 + (R() - 0.5) * 0.25);
      B.sack.add(x, ty + 0.15, z, 0.36, 0.3, 0.36, 0, BURLAP);
      B.cone.add(x, ty + 0.38, z, 0.33, 0.2, 0.33, 0, tone(i));
    }
    for (const du of [-1.45, 1.45]) {
      const [x, z] = at(du, 1.3);
      B.sack.add(x, y0 + 0.4, z, 0.6, 0.8, 0.6, 0, BURLAP);
      B.cone.add(x, y0 + 0.9, z, 0.54, 0.24, 0.54, 0, tone((R() * 6) | 0));
    }
  } else if (kind === 'honey') {
    for (let i = 0; i < 12; i++) {
      const [x, z] = at(-0.85 + (i % 6) * 0.34, 1.05 + ((i / 6) | 0) * 0.3);
      B.cyl.add(x, ty + 0.13, z, 0.2, 0.26, 0.2, 0, C(i % 3 ? '#c8841a' : '#8a4f12'));
      B.cyl.add(x, ty + 0.28, z, 0.21, 0.04, 0.21, 0, C('#d9c9a0'));
    }
  } else if (kind === 'cloth') {
    for (let i = 0; i < 6; i++) {
      const [x, z] = at(-0.8 + (i % 3) * 0.8, 1.05 + ((i / 3) | 0) * 0.3), hh = 0.1 + R() * 0.25;
      B.fabric.add(x, ty + hh / 2, z, 0.6, hh, 0.26, yaw, DRESS[(R() * DRESS.length) | 0]);
    }
    for (let i = 0; i < 6; i++) {
      const [x, z] = at(-1.25 + i * 0.5, 1.72), hh = 1.1 + R() * 0.25;
      B.fabric.add(x, y0 + 2.32 - hh / 2, z, 0.4, hh, 0.1, yaw, DRESS[(R() * DRESS.length) | 0]);
    }
  } else {
    const [x, z] = at(0, 1.2);
    B.paint.add(x, ty + 0.3, z, 1.7, 0.62, 0.08, yaw, C('#5b1620'), null, -0.5);
    for (let i = 0; i < 6; i++) {
      const [px, pz] = at(-0.7 + i * 0.28, 1.24);
      B.paint.add(px, ty + 0.32, pz, 0.07, 0.34, 0.1, yaw, C(i % 2 ? '#c9a24a' : '#cfd3d6'), null, -0.5);
    }
  }
}

function doorAt(B, f, u, y0) {
  let [x, z] = f.at(u, 0.05);
  B.door.add(x, y0 + 1.2, z, 1.3, 2.4, 0.12, f.yaw);
  [x, z] = f.at(u, 0.09);
  B.arch.add(x, y0 + 2.42, z, 0.86, 0.86, 1, f.yaw);
  [x, z] = f.at(u, 0.12);
  B.qam[1].add(x, y0 + 2.46, z, 0.66, 0.66, 1, f.yaw);
  [x, z] = f.at(u, 0.3);
  B.stone.add(x, y0 + 0.08, z, 1.9, 0.16, 0.6, f.yaw);
}

function entranceAt(ctx, B, f, u, y0) {
  let [x, z] = f.at(u, 0.04);
  B.plaster.add(x, y0 + 1.3, z, 2.6, 2.6, 0.1, f.yaw);
  [x, z] = f.at(u, 0.06);
  B.door.add(x, y0 + 1.25, z, 2.0, 2.5, 0.14, f.yaw);
  [x, z] = f.at(u, 0.1);
  B.arch.add(x, y0 + 2.56, z, 1.3, 1.08, 1, f.yaw);
  [x, z] = f.at(u, 0.13);
  B.qamLit[0].add(x, y0 + 2.6, z, 1.05, 0.9, 1, f.yaw);
  [x, z] = f.at(u, 0.24);
  ctx.logo(x, y0 + 4.2, z, 4.6, 1.15, f.yaw);
  [x, z] = f.at(u, 0.5);
  B.stone.add(x, y0 + 0.1, z, 3.2, 0.2, 1.0, f.yaw);
  ctx.entrance = f.at(u, 2.4);
}

function shopRow(ctx, B, f, y0, R, entrance) {
  const n = Math.max(1, Math.floor(f.len / 3.7));
  for (let j = 0; j < n; j++) {
    const u = -f.len / 2 + ((j + 0.5) * f.len) / n;
    if (entrance && j === n >> 1) {
      entranceAt(ctx, B, f, u, y0);
      continue;
    }
    const S = SHOPS[(R() * SHOPS.length) | 0];
    let [x, z] = f.at(u, -0.04);
    B.shop[(R() * 3) | 0].add(x, y0 + 1.42, z, 2.5, 2.7, 0.3, f.yaw);
    [x, z] = f.at(u, 0.12);
    B.plaster.add(x, y0 + 2.92, z, 2.9, 0.2, 0.16, f.yaw);
    [x, z] = f.at(u, 0.2);
    ctx.sign(S.t, x, y0 + 3.3, z, 2.3, 0.5, f.yaw, 'shop', (R() * 5) | 0);
    [x, z] = f.at(u, 1.0);
    B.awning.add(x, y0 + 2.62, z, 2.9, 0.05, 1.75, f.yaw, C(S.aw), [4, 1], 0.3);
    [x, z] = f.at(u, 1.2);
    B.wood.add(x, y0 + 0.42, z, 2.1, 0.84, 0.75, f.yaw, WOOD);
    goods(B, S.kind, (du, out) => f.at(u + du, out), f.yaw, y0, R);
    ctx.keepers.push({ p: f.at(u + (R() - 0.5) * 0.8, 0.5), yaw: f.yaw });
  }
}

/**
 * Sana'ani tower house: stone ground storey, burnt-brick upper storeys, a gypsum frieze at every floor line,
 * qamariya windows and a crenellated white parapet. Options let the same routine build the ArtiCode shell in parts.
 */
function buildHouse(ctx, B, o, R) {
  const { x, z, w, d, floors } = o, ry = o.ry ?? 0, y0 = o.y0 ?? 0, baseH = o.baseH ?? 3.6;
  const yb = y0 + baseH, top = yb + floors * FH, faces = o.faces ?? [0, 1, 2, 3], hasBase = baseH > 0 && o.base !== false;
  if (hasBase) B.stone.add(x, y0 + baseH / 2, z, w + 0.14, baseH, d + 0.14, ry);
  if (o.body !== false) B.brick.add(x, yb + (floors * FH) / 2, z, w, floors * FH, d, ry, o.tint);
  for (const k of o.bands ?? [...Array(floors + 1).keys()]) {
    const last = k === floors;
    B.frieze[(k + (o.fk ?? 0)) % 3].add(x, yb + k * FH - (last ? 0.2 : 0), z, w + 0.16, last ? 0.5 : 0.36, d + 0.16, ry, null, [w / 1.4, d / 1.4]);
  }
  const cap = o.cap !== false;
  if (cap) {
    B.plaster.add(x, top + 0.2, z, w + 0.22, 0.3, d + 0.22, ry);
    B.mud.add(x, top + 0.36, z, w - 0.5, 0.04, d - 0.5, ry);
  }
  for (let i = 0; i < 4; i++) {
    const f = frame(x, z, w, d, ry, i);
    if (cap) {
      const nm = Math.max(2, Math.round(f.len / 0.78));
      for (let j = 0; j < nm; j++) {
        const [px, pz] = f.at(-f.len / 2 + ((j + 0.5) * f.len) / nm, 0.02);
        B.merlon.add(px, top + 0.35, pz, 0.44, 0.52, 0.16, f.yaw);
      }
      const [cx, cz] = f.at(f.len / 2, 0);
      B.plaster.add(cx, top + 0.72, cz, 0.36, 0.95, 0.36, ry);
    }
    if (!faces.includes(i)) continue;
    if (o.walls) {
      const [wx, wz] = f.at(0, -0.25);
      B.brick.add(wx, yb + (floors * FH) / 2, wz, f.len, floors * FH, 0.5, f.yaw, o.tint);
    }
    for (let k = 0; k < floors; k++) windowRow(B, f, yb + k * FH, o.grand || (floors > 1 && k === floors - 1), R, o);
    if (hasBase) {
      if (o.shops?.includes(i)) shopRow(ctx, B, f, y0, R, o.entrance === i);
      else if (o.door === i) doorAt(B, f, 0, y0);
    }
  }
  if (o.roofRoom) {
    const c = Math.cos(ry), s = Math.sin(ry), lx = -w * 0.18, lz = -d * 0.14;
    buildHouse(ctx, B, { x: x + lx * c + lz * s, z: z - lx * s + lz * c, w: w * 0.52, d: d * 0.56, y0: top + 0.3, baseH: 0, floors: 1, ry, tint: o.tint, grand: true, lit: 0.7, qv: o.qv }, R);
  }
  return top;
}

/** Houses packed along a street edge, heading north (-z). `dir` -1 = west side, +1 = east side. */
function row(ctx, o) {
  const R = TX.rng(o.seed);
  let z = o.z0;
  while (z > o.z1 + 6) {
    const d = 6.5 + R() * 4.5, w = 8 + R() * 3.4;
    if (z - d < o.z1) break;
    const x = o.edge + o.dir * (w / 2 + R() * 0.6), zc = z - d / 2, streetFace = o.dir < 0 ? 1 : 3;
    const ne = x - HQ.cx - (zc - HQ.cz) > 4;
    buildHouse(
      ctx,
      ne ? ctx.Bne : ctx.B,
      {
        x, z: zc, w, d,
        floors: 4 + ((R() * 4) | 0),
        ry: (R() - 0.5) * 0.06,
        tint: TINTS[(R() * TINTS.length) | 0],
        shops: o.shops ? [streetFace] : null,
        door: o.shops ? null : streetFace,
        roofRoom: R() < 0.45,
        fk: (R() * 3) | 0,
        qv: (R() * 3) | 0,
      },
      R,
    );
    z -= d + (R() < 0.18 ? 1.8 + R() * 1.2 : 0.15);
  }
}

// ---------------------------------------------------------------- Bab Al-Yemen + city wall
function ringOfMerlons(B, x, y, z, r, n, sx, sy, sz) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    B.merlon.add(x + Math.sin(a) * r, y, z + Math.cos(a) * r, sx, sy, sz, a);
  }
}

function buildGate(ctx) {
  const { B, M, group } = ctx;
  const W = 15, H = 12.5, D = 5.5, aw = 3.2, sp = 5.4;
  const s = new THREE.Shape();
  s.moveTo(-W / 2, 0);
  s.lineTo(W / 2, 0);
  s.lineTo(W / 2, H);
  s.lineTo(-W / 2, H);
  s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-aw, 0);
  hole.lineTo(-aw, sp);
  hole.absarc(0, sp, aw, Math.PI, 0, true);
  hole.lineTo(aw, 0);
  hole.closePath();
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false, curveSegments: 28 });
  g.translate(0, 0, -D / 2);
  mesh(group, g, M.gate, 0, 0, 0);

  // raised white moulding around the arch, both faces
  const ring = new THREE.Shape(), ro = aw + 0.6;
  ring.moveTo(-ro, 0);
  ring.lineTo(-ro, sp);
  ring.absarc(0, sp, ro, Math.PI, 0, true);
  ring.lineTo(ro, 0);
  ring.lineTo(aw, 0);
  ring.lineTo(aw, sp);
  ring.absarc(0, sp, aw, 0, Math.PI, false);
  ring.lineTo(-aw, 0);
  ring.closePath();
  const rg = new THREE.ExtrudeGeometry(ring, { depth: 0.24, bevelEnabled: false, curveSegments: 28 });
  mesh(group, rg, M.plasterFlat, 0, 0, D / 2);
  mesh(group, rg, M.plasterFlat, 0, 0, -D / 2 - 0.24);

  for (const sx of [-1, 1]) B.stone.add(sx * (aw + (W / 2 - aw) / 2), 0.9, 0, W / 2 - aw + 0.1, 1.8, D + 0.16);
  B.frieze[0].add(0, 9.5, 0, W + 0.16, 0.6, D + 0.16, 0, null, [W / 2.2, D / 2.2]);
  B.frieze[1].add(0, 11.5, 0, W + 0.16, 0.6, D + 0.16, 0, null, [W / 2.2, D / 2.2]);
  B.plaster.add(0, H + 0.15, 0, W + 0.3, 0.3, D + 0.3);
  B.mud.add(0, H + 0.31, 0, W - 0.9, 0.04, D - 0.9);
  for (const sz of [-1, 1]) for (let i = 0; i < 10; i++) B.merlon.add(-W / 2 + 0.75 + i * 1.5, H + 0.3, sz * (D / 2 - 0.05), 0.95, 1.05, 0.34, 0);
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) B.merlon.add(sx * (W / 2 - 0.05), H + 0.3, -1.6 + i * 1.6, 0.95, 1.05, 0.34, Math.PI / 2);
  B.plaster.add(0, H + 1.1, D / 2 - 0.5, 4.4, 1.6, 0.9);
  ctx.sign('باب اليمن', 0, 10.5, D / 2 + 0.07, 3.9, 1.1, 0, 'plaque');
  B.plaster.add(0, 9.05, 0, W + 0.2, 0.14, D + 0.2);
  B.plaster.add(0, 12.0, 0, W + 0.2, 0.14, D + 0.2);
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
    // small gallery windows in the piers, each under its own qamariya
    const z = sz * (D / 2), yaw = sz > 0 ? 0 : Math.PI, x = sx * 5.45;
    B.plaster.add(x, 6.5, z + sz * 0.03, 1.5, 1.9, 0.1, yaw);
    B.winDark.add(x, 6.5, z + sz * 0.07, 1.1, 1.5, 0.06, yaw);
    B.arch.add(x, 7.5, z + sz * 0.06, 0.82, 0.82, 1, yaw);
    B.qam[sx > 0 ? 0 : 1].add(x, 7.54, z + sz * 0.09, 0.66, 0.66, 1, yaw);
  }
  B.cyl.add(0, H + 4.2, D / 2 - 0.5, 0.1, 4.6, 0.1, 0, C('#3a3a3a'));
  const flag = mesh(group, new THREE.PlaneGeometry(2.4, 1.5, 12, 1), M.flag, 1.3, H + 5.6, D / 2 - 0.5, false);
  ctx.flag = flag;
  // timber leaves folded back against the passage walls
  for (const sx of [-1, 1]) B.door.add(sx * (aw - 0.16), 3.6, -0.9, 3.2, 7.2, 0.22, Math.PI / 2);

  // twin round defence towers
  for (const sx of [-1, 1]) {
    const x = sx * 11.0, z = 1.6;
    mesh(group, new THREE.CylinderGeometry(5.0, 5.25, 4.5, 44), M.stoneCyl, x, 2.25, z);
    mesh(group, new THREE.CylinderGeometry(4.6, 5.0, 7.0, 44), M.mudCyl, x, 8.0, z);
    mesh(group, new THREE.CylinderGeometry(4.68, 4.74, 0.75, 44, 1, true), M.friezeCyl, x, 10.35, z, false);
    mesh(group, new THREE.CylinderGeometry(4.78, 4.72, 0.34, 44), M.plasterFlat, x, 11.67, z);
    mesh(group, new THREE.CylinderGeometry(4.3, 4.3, 0.06, 44), M.dust, x, 11.86, z, false);
    ringOfMerlons(B, x, 11.84, z, 4.55, 22, 0.85, 0.95, 0.3);
  }

  // curtain wall with half-round bastions
  for (const sx of [-1, 1]) {
    const x0 = 15.4, x1 = 170, mid = (sx * (x0 + x1)) / 2, len = x1 - x0;
    B.mud.add(mid, 4.3, 0, len, 8.6, 3.0);
    B.stone.add(mid, 0.85, 0, len, 1.7, 3.2);
    B.plaster.add(mid, 8.7, 0, len, 0.2, 3.1);
    for (let x = x0 + 0.8; x < x1; x += 1.7) for (const sz of [-1, 1]) B.merlon.add(sx * x, 8.8, sz * 1.38, 1.0, 1.0, 0.3, 0);
    for (const bx of [44, 78, 114, 150]) {
      mesh(group, new THREE.CylinderGeometry(3.3, 3.7, 9.6, 30), M.mudCyl, sx * bx, 4.8, 1.6);
      mesh(group, new THREE.CylinderGeometry(3.75, 3.85, 1.7, 30), M.stoneCyl, sx * bx, 0.85, 1.6);
      ringOfMerlons(B, sx * bx, 9.6, 1.6, 3.2, 16, 0.85, 0.9, 0.28);
    }
  }
}

function minaret(ctx, x, z, h) {
  const { group, M } = ctx;
  mesh(group, new THREE.BoxGeometry(3.2, 6, 3.2), M.stone, x, 3, z);
  mesh(group, new THREE.CylinderGeometry(1.0, 1.25, h, 8), M.minaret, x, 6 + h / 2, z);
  mesh(group, new THREE.CylinderGeometry(1.65, 1.25, 0.55, 8), M.plasterFlat, x, 6.2 + h, z);
  mesh(group, new THREE.CylinderGeometry(0.68, 0.8, h * 0.3, 8), M.minaret, x, 6.45 + h * 1.15, z);
  const dome = mesh(group, new THREE.SphereGeometry(0.9, 18, 12), M.plasterFlat, x, 6.5 + h * 1.3 + 0.35, z);
  dome.scale.y = 1.3;
  mesh(group, new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6), M.brass, x, 6.5 + h * 1.3 + 2.1, z, false);
}

function dabab(B, x, z, yaw, stripe) {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  B.paint.add(x, 1.12, z, 1.9, 1.5, 4.5, yaw, C('#ecebe6'));
  B.paint.add(x, 1.5, z, 1.93, 0.5, 3.7, yaw, C('#1b2128'));
  B.paint.add(x, 0.92, z, 1.94, 0.14, 4.52, yaw, C(stripe));
  for (const lx of [-0.92, 0.92]) for (const lz of [-1.4, 1.4]) {
    const [wx, wz] = at(lx, lz);
    B.cyl.add(wx, 0.36, wz, 0.72, 0.24, 0.72, yaw, C('#17181a'), null, 0, Math.PI / 2);
  }
}

// ---------------------------------------------------------------- ArtiCode building
function buildHQ(ctx) {
  const { M } = ctx, o = { x: HQ.cx, z: HQ.cz, w: HQ.w, d: HQ.d, baseH: HQ.y0, floors: 1, body: false, walls: true, qv: 1, lit: 0.85, grand: true, tint: TINTS[3] };
  const R = TX.rng(404), back = new THREE.Group(), front = new THREE.Group(), top = new THREE.Group();
  const Bb = makeBatches(M), Bf = makeBatches(M), Bt = makeBatches(M);
  // stone ground storey with shops, plus the two walls the isometric camera looks at (west = street, south = gate side)
  buildHouse(ctx, Bb, { ...o, faces: [0, 3], bands: [0], cap: false, shops: [0, 3], entrance: 3 }, R);
  buildHouse(ctx, Bf, { ...o, faces: [1, 2], bands: [], cap: false, base: false }, R);
  buildHouse(ctx, Bt, { ...o, faces: [], bands: [1], walls: false, base: false }, R);
  Bt.mud.add(HQ.cx, HQ.y0 + FH + 0.02, HQ.cz, HQ.w - 0.4, 0.3, HQ.d - 0.4);
  // tower wing over the CEO corner: gives the building the Sana'ani skyline silhouette
  buildHouse(ctx, Bt, { x: HQ.cx - HQ.w / 2 + 4.7, z: HQ.cz + HQ.d / 2 - 4.7, w: 9.2, d: 9.2, y0: HQ.y0 + FH + 0.15, baseH: 0, floors: 4, tint: TINTS[1], roofRoom: true, lit: 0.8, qv: 0, fk: 1 }, R);
  // roof terrace with a view over the old city
  const tx = HQ.cx + 3.5, tz = HQ.cz - 6.5, ty = HQ.y0 + FH + 0.4;
  for (const [dx, dz] of [[-2.6, -2], [2.6, -2], [-2.6, 2], [2.6, 2]]) Bt.wood.add(tx + dx, ty + 1.2, tz + dz, 0.14, 2.4, 0.14, 0, WOOD);
  for (let i = 0; i < 7; i++) Bt.wood.add(tx, ty + 2.44, tz - 2.1 + i * 0.7, 5.6, 0.08, 0.16, 0, WOOD);
  Bt.rug.add(tx, ty + 0.02, tz, 4.6, 0.03, 3.4, 0, null, [2, 1]);
  Bt.rug.add(tx, ty + 0.17, tz - 1.45, 4.4, 0.3, 0.6, 0, null, [3, 1]);
  Bt.rug.add(tx - 1.95, ty + 0.17, tz + 0.2, 2.6, 0.3, 0.6, Math.PI / 2, null, [2, 1]);
  Bt.brassCyl.add(tx + 0.4, ty + 0.3, tz + 0.3, 0.8, 0.04, 0.8);
  Bt.cyl.add(tx + 0.4, ty + 0.15, tz + 0.3, 0.3, 0.28, 0.3, 0, C('#3b2619'));
  for (const [dx, dz] of [[-3.4, -2.6], [3.4, -2.6], [3.4, 2.6], [-3.4, 2.6], [6.2, 5.5], [-6, 9]]) {
    Bt.cyl.add(tx + dx, ty + 0.28, tz + dz, 0.56, 0.56, 0.56, 0, C('#a8552f'));
    Bt.sph.add(tx + dx, ty + 1.0, tz + dz, 0.95, 1.1, 0.95, 0, C('#3f8a52'));
  }
  finish(Bb, back);
  finish(Bf, front);
  finish(Bt, top);
  const interior = buildInterior(ctx);
  ctx.group.add(back, front, top, interior);
  return { back, front, top, interior };
}

function seated(B, a, s) {
  const L = a.look, sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), fx = s.x + sn * 0.1, fz = s.z + cs * 0.1;
  B.paint.add(s.x, 0.45, s.z, 0.48, 0.08, 0.46, s.yaw, C('#1f2433'));
  B.paint.add(s.x - sn * 0.25, 0.8, s.z - cs * 0.25, 0.46, 0.58, 0.07, s.yaw, C('#2a3040'));
  B.cyl.add(s.x, 0.22, s.z, 0.07, 0.4, 0.07, 0, C('#9aa3b5'));
  B.paint.add(fx + sn * 0.16, 0.56, fz + cs * 0.16, 0.34, 0.14, 0.42, s.yaw, C(L.pants));
  B.paint.add(fx, 0.94, fz, 0.4, 0.5, 0.25, s.yaw, C(L.blazer ?? L.shirt));
  B.sph.add(fx + sn * 0.02, 1.37, fz + cs * 0.02, 0.3, 0.3, 0.3, 0, C(L.skin));
  if (L.hairStyle === 'hijab') {
    B.sph.add(fx - sn * 0.035, 1.38, fz - cs * 0.035, 0.36, 0.37, 0.34, 0, C(L.hair));
    B.paint.add(fx, 1.17, fz, 0.34, 0.12, 0.26, s.yaw, C(L.hair));
  } else if (L.hairStyle !== 'bald') B.sph.add(fx - sn * 0.03, 1.45, fz - cs * 0.03, 0.31, 0.2, 0.31, 0, C(L.hair));
}

/** Office floor in the engine's own coordinates (same seats, desks and rooms as src/data/layout.ts). */
function buildInterior(ctx) {
  const { M } = ctx, g = new THREE.Group(), B = makeBatches(M);
  g.position.set(HQ.cx, HQ.y0 + 0.19, HQ.cz); // clear of the frieze slab that rings the floor line
  g.rotation.y = Math.PI / 2;
  const P = (x, y, z, sx, sy, sz, col, ry = 0) => B.paint.add(x, y, z, sx, sy, sz, ry, C(col));
  const Wd = (x, y, z, sx, sy, sz, col = '#6b4a32', ry = 0) => B.wood.add(x, y, z, sx, sy, sz, ry, C(col));

  B.tile.add(0, -0.05, 0, 26, 0.16, 20);
  B.plaster.add(0, 1.55, -9.96, 26, 3.1, 0.08);
  B.plaster.add(-12.96, 1.55, 0, 0.08, 3.1, 20);
  // carved gypsum shelf line that runs round a Sana'ani room
  B.plaster.add(0, 2.62, -9.9, 26, 0.07, 0.14);
  B.plaster.add(-12.9, 2.62, 0, 0.14, 0.07, 20);

  // windows on the two solid walls, each with a qamariya and its pool of coloured light on the floor
  const win = (wx, wz, yaw, big = 1, v = 0) => {
    const nx = Math.sin(yaw), nz = Math.cos(yaw);
    B.winDay.add(wx + nx * 0.06, 1.3, wz + nz * 0.06, 1.0 * big, 1.5, 0.05, yaw);
    B.arch.add(wx + nx * 0.09, 2.14, wz + nz * 0.09, 0.72 * big, 0.72 * big, 1, yaw);
    B.qamIn[v % 3].add(wx + nx * 0.11, 2.17, wz + nz * 0.11, 0.6 * big, 0.6 * big, 1, yaw);
    B.caustic[v % 3].add(wx + nx * 0.5, 0.075, wz + nz * 0.5, 0.75 * big, 2.3 * big, 1, yaw, null, null, Math.PI / 2);
  };
  [-11.8, -4.75, -0.45, 1.5, 8.3, 10.6, 12.2].forEach((x, i) => win(x, -9.96, 0, 1, i));
  [-8.9, -5.2, -1.5, 0.9, 3.3, 5.7, 8.1].forEach((z, i) => win(-12.96, z, Math.PI / 2, 1, i + 1));
  win(-12.96, -7.05, Math.PI / 2, 1.9, 0); // the CEO's large qamariya, facing Bab Al-Yemen

  // glazed partitions: low plaster wall, timber rail, glass above
  const part = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, ry = Math.atan2(-(z1 - z0), x1 - x0);
    B.plaster.add(mx, 0.55, mz, len, 1.1, 0.14, ry);
    B.wood.add(mx, 1.13, mz, len + 0.04, 0.06, 0.2, ry, WOOD);
    B.glass.add(mx, 2.0, mz, len, 1.7, 0.05, ry);
    B.wood.add(mx, 2.88, mz, len + 0.04, 0.08, 0.16, ry, WOOD);
  };
  const ceo = ROOMS.ceo, mt = ROOMS.meeting;
  part(ceo.minX, ceo.maxZ, ceo.maxX, ceo.maxZ);
  part(ceo.maxX, ceo.minZ, ceo.maxX, ceo.doorZ[0]);
  part(ceo.maxX, ceo.doorZ[1], ceo.maxX, ceo.maxZ);
  part(mt.minX, mt.minZ, mt.minX, mt.maxZ);
  part(mt.maxX, mt.minZ, mt.maxX, mt.maxZ);
  part(mt.minX, mt.maxZ, mt.doorX[0], mt.maxZ);
  part(mt.doorX[1], mt.maxZ, mt.maxX, mt.maxZ);

  // desks, monitors, chairs and the 18 employees at their real seats
  for (const d of desks) {
    const sn = Math.sin(d.yaw), cs = Math.cos(d.yaw), exec = d.dept === 'exec', col = DEPARTMENTS[d.dept].color;
    Wd(d.x, 0.73, d.z, d.w, 0.06, d.d, exec ? '#4a2f1f' : '#7a5638', d.yaw);
    Wd(d.x, 0.36, d.z, d.w - 0.16, 0.7, 0.05, exec ? '#3b2619' : '#5a3b26', d.yaw);
    for (const k of exec ? [-0.42, 0.42] : [0]) {
      const mx = d.x + sn * (d.d / 2 - 0.2) + cs * k, mz = d.z + cs * (d.d / 2 - 0.2) - sn * k;
      P(mx, 0.86, mz, 0.08, 0.2, 0.06, '#1b1f29', d.yaw);
      P(mx, 1.1, mz, 0.66, 0.4, 0.035, '#141821', d.yaw);
      B.screen.add(mx - sn * 0.022, 1.1, mz - cs * 0.022, 0.6, 0.34, 0.01, d.yaw, C(col));
    }
  }
  for (const a of AGENTS) seated(B, a, seats[a.id]);
  for (const id of ['engineering', 'design', 'marketing', 'sales']) {
    const [cx, cz] = DEPARTMENTS[id].center;
    B.rug.add(cx, 0.045, cz, 5.4, 0.02, 4.4, 0, null, [2, 1]);
  }

  // CEO office: walnut desk, logo, flag, bookshelf, map frame
  B.rug.add(-9.2, 0.045, -7.2, 5.2, 0.02, 3.6, 0, null, [2, 1]);
  ctx.logo(-9.2, 2.0, -9.9, 2.6, 0.65, 0, g);
  ctx.sign('خريطة اليمن', -6.9, 1.75, -9.9, 1.5, 0.42, 0, 'plaque', 0, g);
  P(-6.9, 1.2, -9.92, 1.5, 0.62, 0.03, '#c9b48c');
  B.cyl.add(-12.2, 1.2, -9.3, 0.05, 2.4, 0.05, 0, C('#c9a24a'));
  mesh(g, new THREE.PlaneGeometry(0.95, 0.62), M.flag, -11.7, 2.05, -9.3, false);
  Wd(-6.05, 0.6, -8.4, 0.4, 1.2, 2.4, '#4a2f1f');
  ['#7a1f1f', '#1f3560', '#e8c877', '#3d6b4f', '#f1e6cf', '#5b1620'].forEach((c, i) => P(-5.86, 0.5 + (i % 2) * 0.42, -9.3 + i * 0.36, 0.05, 0.3, 0.28, c));

  // meeting room: table and seats as in the engine, mafraj cushions along the wall, wall screen
  const T = ROOMS.table;
  Wd(T.x, 0.74, T.z, T.w, 0.07, T.d, '#4a2f1f');
  Wd(T.x, 0.36, T.z, T.w - 1.2, 0.7, 0.5, '#3b2619');
  for (const s of [...meetingSeats, meetingHead]) {
    P(s.x, 0.45, s.z, 0.46, 0.08, 0.44, '#efe9dc', s.yaw);
    P(s.x - Math.sin(s.yaw) * 0.24, 0.78, s.z - Math.cos(s.yaw) * 0.24, 0.44, 0.52, 0.07, '#9d201d', s.yaw);
    B.cyl.add(s.x, 0.22, s.z, 0.06, 0.4, 0.06, 0, C('#9aa3b5'));
  }
  P(T.x, 1.85, -9.9, 3.5, 1.9, 0.05, '#141821');
  B.screen.add(T.x, 1.85, -9.87, 3.3, 1.72, 0.01, 0, C('#9fe3ff'));
  B.rug.add(8.55, 0.2, -7, 5.2, 0.3, 0.62, Math.PI / 2, null, [4, 1]);
  B.rug.add(8.86, 0.55, -7, 5.2, 0.5, 0.2, Math.PI / 2, null, [4, 1]);
  B.rug.add(T.x, 0.045, T.z, 6.6, 0.02, 3.6, 0, null, [2, 1]);

  // AI core: racks around a light glyph drawn from qamariya geometry
  const core = new THREE.Group();
  core.position.set(ROOMS.aiCore.x, 1.55, ROOMS.aiCore.z);
  const rosette = TX.rosetteTex();
  const glyph = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: rosette, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  glyph.scale.set(2.2, 2.2, 1);
  const ringMat = new THREE.MeshStandardMaterial({ color: '#c9a24a', metalness: 0.9, roughness: 0.3, emissive: '#7fe3ff', emissiveIntensity: 0.5 });
  const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.03, 8, 4), ringMat), r2 = r1.clone();
  r2.rotation.z = Math.PI / 4;
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#7fe3ff', emissiveIntensity: 3 }));
  core.add(glyph, r1, r2, orb);
  g.add(core);
  ctx.core = { core, glyph, r1, r2, orb, ringMat };
  const halo = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: rosette, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 }));
  halo.rotation.x = -Math.PI / 2;
  halo.scale.set(3.4, 3.4, 1);
  halo.position.set(ROOMS.aiCore.x, 0.08, ROOMS.aiCore.z);
  g.add(halo);
  for (let i = 0; i < 4; i++) {
    const rx = 10.3 + (i % 2) * 1.9, rz = 0.5 + ((i / 2) | 0) * 3.4;
    P(rx, 1.0, rz, 0.8, 2.0, 0.9, '#171b24');
    for (let k = 0; k < 6; k++) B.screen.add(rx + 0.41, 0.4 + k * 0.27, rz, 0.01, 0.05, 0.6, 0, C(k % 3 ? '#35e0c8' : '#ffc45a'));
  }

  // Yemeni coffee corner
  const cf = ROOMS.coffee;
  Wd(cf.x, 0.45, cf.z + 1.5, 2.6, 0.9, 0.7, '#5a3b26');
  Wd(cf.x, 0.93, cf.z + 1.5, 2.8, 0.06, 0.8, '#3b2619');
  B.brassCone.add(cf.x - 0.7, 1.16, cf.z + 1.5, 0.22, 0.4, 0.22);
  B.brassSph.add(cf.x - 0.7, 1.06, cf.z + 1.5, 0.26, 0.24, 0.26);
  B.brassCone.add(cf.x - 0.2, 1.11, cf.z + 1.5, 0.16, 0.3, 0.16);
  B.brassSph.add(cf.x - 0.2, 1.03, cf.z + 1.5, 0.19, 0.18, 0.19);
  for (let i = 0; i < 5; i++) B.cyl.add(cf.x + 0.3 + i * 0.17, 1.0, cf.z + 1.45, 0.09, 0.09, 0.09, 0, C('#f1e6cf'));
  for (let i = 0; i < 3; i++) {
    B.sack.add(cf.x + 1.75, 0.38, cf.z + 0.2 + i * 0.75, 0.62, 0.76, 0.62, 0, BURLAP);
    B.cone.add(cf.x + 1.75, 0.86, cf.z + 0.2 + i * 0.75, 0.55, 0.22, 0.55, 0, C(i % 2 ? '#4a2c1a' : '#6b4226'));
  }
  for (let i = 0; i < 4; i++) B.sph.add(cf.x - 1.0 + i * 0.5, 1.35 + (i % 2) * 0.02, cf.z + 2.2, 0.3, 0.36, 0.3, 0, C(i % 2 ? '#a8552f' : '#8f4526'));
  Wd(cf.x - 0.25, 1.14, cf.z + 2.2, 2.3, 0.05, 0.4, '#5a3b26');
  B.rug.add(cf.x - 0.3, 0.045, cf.z - 0.3, 3.0, 0.02, 2.2, 0, null, [1, 1]);
  B.rug.add(cf.x - 1.3, 0.16, cf.z - 0.3, 1.9, 0.3, 0.6, Math.PI / 2, null, [1.5, 1]);
  B.rug.add(cf.x + 0.7, 0.16, cf.z - 0.3, 1.9, 0.3, 0.6, Math.PI / 2, null, [1.5, 1]);
  B.brassCyl.add(cf.x - 0.3, 0.33, cf.z - 0.3, 0.75, 0.04, 0.75);
  B.cyl.add(cf.x - 0.3, 0.16, cf.z - 0.3, 0.3, 0.3, 0.3, 0, C('#3b2619'));

  // Nour's side: task boards on the wall behind her
  for (const k of [-0.75, 0.75]) {
    P(-2.6 + k, 2.0, -9.9, 1.3, 0.8, 0.04, '#141821');
    B.screen.add(-2.6 + k, 2.0, -9.87, 1.2, 0.7, 0.01, 0, C('#ffd27a'));
  }
  // plants in clay pots
  for (const [px, pz] of [[-4.6, -4.6], [-0.2, -9.2], [12.2, -9.2], [12.3, 4.6], [-12.2, 9.3], [-4.4, 9.3], [5.2, 9.3]]) {
    B.cyl.add(px, 0.24, pz, 0.46, 0.48, 0.46, 0, C('#a8552f'));
    B.sph.add(px, 0.95, pz, 0.8, 1.0, 0.8, 0, C('#3f8a52'));
    B.sph.add(px + 0.18, 1.3, pz - 0.1, 0.5, 0.6, 0.5, 0, C('#55a866'));
  }

  finish(B, g);
  ctx.roomLights = [[-8.2, 2.7, 3.9], [1.0, 2.7, 3.9], [-9.2, 2.7, -7], [4.9, 2.7, -7], [9.2, 2.7, 3]].map(([x, y, z]) => {
    const l = new THREE.PointLight('#ffd9a8', 0, 13, 1.8);
    l.position.set(x, y, z);
    g.add(l);
    return l;
  });
  return g;
}

// ---------------------------------------------------------------- street life
const SKIN = ['#c98e66', '#b77b57', '#d7a27b', '#a86f4c', '#e0ac85'];
const pick = (R, a) => a[(R() * a.length) | 0];

/** Placeholder figures: thobe + jacket + jambiya, ma'awaz, modern dress, balto / sitara, children. */
function figure(R, forced) {
  const parts = [], k = forced ?? R(), skin = pick(R, SKIN);
  const add = (g, x, y, z, sx, sy, sz, col) => parts.push({ g, l: [x, y, z], s: [sx, sy, sz], c: C(col) });
  let scale = 0.95 + R() * 0.12;
  if (k < 0.34) {
    add('taper', 0, 0.66, 0, 0.56, 1.32, 0.46, pick(R, ['#f2efe6', '#e6e2d6', '#d9dde2', '#cfc7b4', '#b9c4cc']));
    if (R() < 0.7) add('box', 0, 1.14, 0, 0.46, 0.5, 0.27, pick(R, ['#2b2f3a', '#3a3f33', '#4a3b2e', '#1f2a3c', '#55585c']));
    add('cyl', 0, 0.9, 0, 0.47, 0.09, 0.4, pick(R, ['#3f6b3a', '#8a6a2a', '#5b1620']));
    add('box', 0, 0.88, 0.21, 0.07, 0.24, 0.06, '#26221f');
    add('box', 0, 1.0, 0.21, 0.1, 0.08, 0.07, '#c9a44a');
    add('sph', 0, 1.53, 0.01, 0.23, 0.25, 0.23, skin);
    if (R() < 0.75) add('sph', 0, 1.62, -0.01, 0.27, 0.15, 0.27, pick(R, ['#f4f4f0', '#b43a3a', '#d8d0c0', '#6d6f73']));
    else add('sph', 0, 1.6, -0.02, 0.24, 0.16, 0.24, '#1d1a1a');
    if (R() < 0.35) add('box', 0.13, 1.37, 0, 0.13, 0.07, 0.32, pick(R, ['#b43a3a', '#e8dcc0', '#3d5a45']));
  } else if (k < 0.52) {
    add('taper', 0, 0.42, 0, 0.5, 0.84, 0.4, pick(R, ['#2f4a7a', '#5a2f3a', '#3d5a45', '#6b5a2a']));
    add('box', 0, 1.1, 0, 0.44, 0.56, 0.25, pick(R, ['#eeeeea', '#cfd8e3', '#e8dcc0', '#9fb3c8']));
    add('sph', 0, 1.53, 0.01, 0.23, 0.25, 0.23, skin);
    if (R() < 0.5) add('cyl', 0, 1.66, 0, 0.2, 0.08, 0.2, '#f4f4f0');
    else add('sph', 0, 1.6, -0.02, 0.24, 0.16, 0.24, '#1d1a1a');
  } else if (k < 0.7) {
    const leg = pick(R, ['#2a3140', '#3b4a63', '#4a4038']);
    add('box', -0.09, 0.42, 0, 0.15, 0.84, 0.17, leg);
    add('box', 0.09, 0.42, 0, 0.15, 0.84, 0.17, leg);
    add('box', 0, 1.12, 0, 0.44, 0.56, 0.25, pick(R, ['#3a6ea5', '#8a3b3b', '#e0e0e0', '#2f6b4f', '#555a60']));
    add('sph', 0, 1.53, 0.01, 0.23, 0.25, 0.23, skin);
    add('sph', 0, 1.6, -0.02, 0.24, 0.16, 0.24, '#1d1a1a');
    if (R() < 0.3) scale = 0.6;
  } else {
    const sitara = R() < 0.22;
    add('taper', 0, 0.7, 0, 0.6, 1.4, 0.5, sitara ? pick(R, ['#a3272b', '#274a8f', '#8a2f5a']) : pick(R, ['#15151a', '#1c1a22', '#231c1c']));
    add('sph', 0, 1.5, 0.04, 0.22, 0.24, 0.22, skin);
    add('sph', 0, 1.5, -0.02, 0.29, 0.3, 0.28, sitara ? '#d9b23a' : pick(R, ['#101014', '#101014', '#7a2f4f', '#2f5a7a', '#c9b79c', '#5a3d7a']));
    scale *= 0.94;
  }
  return { parts, scale };
}

function polyline(pts) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, acc, total: acc[acc.length - 1] };
}

function buildPeople(ctx, low) {
  const R = TX.rng(909), people = [];
  const lanes = [-2.5, -1.4, -0.4, 0.7, 1.7, 2.6].map((lx) => polyline([[lx * 2.4, 42], [lx * 1.5, 16], [lx * 0.85, 4], [lx * 0.85, -4], [lx, -10], [lx, -36], [lx, -112]]));
  const cross = [-38.6, -37.4, -36.4].map((z) => polyline([[-52, z], [52, z]]));
  const plaza = [polyline([[-46, 14], [-12, 20], [14, 12], [48, 18]]), polyline([[-40, 30], [0, 26], [42, 32]]), polyline([[-30, 8], [30, 9]])];
  const walker = (path, n) => {
    for (let i = 0; i < n; i++) {
      const v = (0.8 + R() * 0.6) * (R() < 0.5 ? -1 : 1);
      people.push({ ...figure(R), path, s: R() * path.total, v, lat: (R() - 0.5) * 0.5, ph: R() * 6 });
    }
  };
  const k = low ? 0.5 : 1;
  lanes.forEach((p) => walker(p, Math.round(11 * k)));
  cross.forEach((p) => walker(p, Math.round(5 * k)));
  plaza.forEach((p) => walker(p, Math.round(7 * k)));
  // people standing in conversation
  for (const [gx, gz] of [[-5, 10], [6, 14], [-14, 22], [15, 24], [-1.5, -22], [1.8, -30], [-2, -52], [2, -66], [-20, -37.5], [24, -37.5], [9, 6]]) {
    const n = 2 + ((R() * 2) | 0), a0 = R() * 6;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI * 2;
      people.push({ ...figure(R), x: gx + Math.sin(a) * 0.55, z: gz + Math.cos(a) * 0.55, yaw: a + Math.PI, ph: R() * 6 });
    }
  }
  for (const kp of ctx.keepers) people.push({ ...figure(R, R() * 0.5), x: kp.p[0], z: kp.p[1], yaw: kp.yaw, ph: R() * 6 });

  const geos = { taper: G.taper, box: G.box, sph: G.sph, cyl: G.cyl }, count = { taper: 0, box: 0, sph: 0, cyl: 0 };
  for (const p of people) for (const part of p.parts) part.i = count[part.g]++;
  const meshes = {};
  for (const key of Object.keys(geos)) {
    const m = new THREE.InstancedMesh(geos[key], ctx.M.cloth, Math.max(1, count[key]));
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count[key]) * 3), 3);
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    meshes[key] = m;
    ctx.group.add(m);
  }
  for (const p of people) for (const part of p.parts) meshes[part.g].setColorAt(part.i, part.c);

  const place = (p, x, z, yaw, bob) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), k2 = p.scale;
    for (const part of p.parts) {
      const [lx, ly, lz] = part.l;
      meshes[part.g].setMatrixAt(part.i, mtx(x + (lx * c + lz * s) * k2, (ly + bob) * k2, z + (-lx * s + lz * c) * k2, part.s[0] * k2, part.s[1] * k2, part.s[2] * k2, yaw));
    }
  };
  const update = (dt, t) => {
    for (const p of people) {
      if (!p.path) {
        place(p, p.x, p.z, p.yaw + Math.sin(t * 0.7 + p.ph) * 0.12, 0);
        continue;
      }
      p.s += p.v * dt;
      if (p.s > p.path.total) {
        p.s = p.path.total;
        p.v = -Math.abs(p.v);
      } else if (p.s < 0) {
        p.s = 0;
        p.v = Math.abs(p.v);
      }
      const { pts, acc } = p.path;
      let i = 1;
      while (i < acc.length - 1 && acc[i] < p.s) i++;
      const f = (p.s - acc[i - 1]) / Math.max(1e-3, acc[i] - acc[i - 1]);
      const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1], len = Math.hypot(dx, dz) || 1, sg = Math.sign(p.v);
      const x = pts[i - 1][0] + dx * f + (dz / len) * p.lat, z = pts[i - 1][1] + dz * f - (dx / len) * p.lat;
      place(p, x, z, Math.atan2(dx * sg, dz * sg), Math.abs(Math.sin(t * 5.2 * Math.abs(p.v) + p.ph)) * 0.035);
    }
    for (const m of Object.values(meshes)) m.instanceMatrix.needsUpdate = true;
  };
  update(0, 0);
  return { update, count: people.length };
}

// ---------------------------------------------------------------- whole scene
export function buildCity(scene, { low = false } = {}) {
  const M = makeMaterials(), group = new THREE.Group();
  scene.add(group);
  const signCache = new Map(), logoTex = TX.logoTex();
  const logoMat = new THREE.MeshStandardMaterial({ map: logoTex, emissiveMap: logoTex, emissive: '#ffffff', emissiveIntensity: 0.15, roughness: 0.6 });
  const ctx = {
    M, group, keepers: [],
    B: makeBatches(M), Bne: makeBatches(M),
    sign(text, x, y, z, w, h, yaw, style = 'shop', seed = 1, parent = group) {
      const key = text + style + seed;
      let mat = signCache.get(key);
      if (!mat) {
        const t = TX.signTex(text, style, seed);
        mat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.75 });
        signCache.set(key, mat);
        M.signMats.push(mat);
      }
      const m = mesh(parent, G.plane, mat, x, y, z, false);
      m.scale.set(w, h, 1);
      m.rotation.y = yaw;
    },
    logo(x, y, z, w, h, yaw, parent = group) {
      const m = mesh(parent, G.plane, logoMat, x, y, z, false);
      m.scale.set(w, h, 1);
      m.rotation.y = yaw;
    },
  };
  const { B } = ctx, R = TX.rng(2024);

  // ground
  const ground = mesh(group, new THREE.PlaneGeometry(520, 420), M.cobble, 0, 0, -207, false);
  ground.rotation.x = -Math.PI / 2;
  const plaza = mesh(group, new THREE.PlaneGeometry(520, 150), M.plaza, 0, 0, 78, false);
  plaza.rotation.x = -Math.PI / 2;
  const far = mesh(group, new THREE.CircleGeometry(1400, 48), M.dust, 0, -0.12, 0, false);
  far.rotation.x = -Math.PI / 2;

  buildGate(ctx);
  const hq = buildHQ(ctx);

  // souq street running north from the gate, a cross street behind the ArtiCode building
  const CROSS = [-34.6, -40.6], N = -122;
  for (const [edge, dir, shops, seed] of [[-5.2, -1, true, 11], [-17.8, -1, false, 12], [-30.4, -1, false, 13], [-43, -1, false, 14], [29.9, 1, false, 23], [42.5, 1, false, 24], [-55.6, -1, false, 15], [55.1, 1, false, 25]]) {
    row(ctx, { edge, dir, shops, seed, z0: -6.5, z1: CROSS[0] });
    row(ctx, { edge, dir, shops, seed: seed + 50, z0: CROSS[1], z1: N });
  }
  row(ctx, { edge: 5.2, dir: 1, shops: true, seed: 21, z0: CROSS[1], z1: N });
  row(ctx, { edge: 17.8, dir: 1, shops: false, seed: 22, z0: CROSS[1], z1: N });

  // distant fabric of the old city: two instances per house (level-of-detail stand-ins)
  for (let i = 0; i < (low ? 150 : 320); i++) {
    const x = (R() - 0.5) * 420, z = -8 - R() * 300;
    if ((Math.abs(x) < 70 && z > N - 4) || (Math.abs(x) < 26 && z > -175)) continue;
    const w = 7 + R() * 5, d = 7 + R() * 5, h = FH * (3 + ((R() * 5) | 0)), Bx = x - HQ.cx - (z - HQ.cz) > 4 ? ctx.Bne : B;
    Bx.lod.add(x, h / 2, z, w, h, d, 0, TINTS[(R() * TINTS.length) | 0]);
    const ry = (R() - 0.5) * 0.3;
    Bx.plaster.add(x, h + 0.25, z, w + 0.2, 0.5, d + 0.2, ry);
    Bx.mud.add(x, h + 0.51, z, w - 0.6, 0.04, d - 0.6, ry);
  }
  // modern low-rise outside the wall
  for (let i = 0; i < 70; i++) {
    const x = (R() - 0.5) * 460, z = 70 + R() * 150, w = 10 + R() * 10, h = 5 + R() * 9;
    B.paint.add(x, h / 2, z, w, h, 9 + R() * 8, (R() - 0.5) * 0.2, C(pick(R, ['#d8c9ae', '#cbb99a', '#e3d6bd', '#b9a888'])));
  }

  // minarets and a domed mosque on the skyline
  minaret(ctx, -46, -62, 20);
  minaret(ctx, 38, -112, 22);
  minaret(ctx, -92, -150, 19);
  minaret(ctx, 96, -70, 18);
  minaret(ctx, 7.5, -138, 21);
  B.plaster.add(-3, 5, -146, 30, 10, 16);
  B.stone.add(-3, 1, -146, 30.3, 2, 16.3);
  for (let i = 0; i < 3; i++) B.sph.add(-11 + i * 8, 10.2, -146, 7.4, 6, 7.4, 0, C('#f1ebdd'));
  B.door.add(-3, 2.2, -137.9, 2.6, 4.4, 0.2, 0);
  B.plaster.add(-58, 4.5, -64, 16, 9, 22);
  for (let i = 0; i < 3; i++) B.sph.add(-58, 9.2, -72 + i * 8, 7, 5.5, 7, 0, C('#f1ebdd'));

  // plaza: free-standing stalls, minibuses
  for (let i = 0; i < 9; i++) {
    const a = -1.1 + (i / 8) * 2.2, px = Math.sin(a) * 24, pz = 9 + Math.cos(a) * 11 + (i % 2) * 5, yaw = a + Math.PI;
    const S = SHOPS[i % SHOPS.length], c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (du, out) => [px + du * c + (out - 1.2) * s, pz - du * s + (out - 1.2) * c];
    B.wood.add(px, 0.42, pz, 2.1, 0.84, 0.75, yaw, WOOD);
    goods(B, S.kind === 'cloth' ? 'spice' : S.kind, at, yaw, 0, R);
    B.cyl.add(px, 1.3, pz, 0.07, 2.6, 0.07, 0, C('#4a3020'));
    B.cone.add(px, 2.75, pz, 3.4, 0.7, 3.4, 0, C(S.aw));
    ctx.keepers.push({ p: at((R() - 0.5) * 0.6, 0.45), yaw });
  }
  dabab(B, -30, 44, 1.45, '#2f6b4f');
  dabab(B, -22, 47, 1.52, '#274c8f');
  dabab(B, 28, 45, -1.5, '#b3361f');
  dabab(B, 40, 50, 1.6, '#2f6b4f');

  finish(ctx.B, group);
  const ne = new THREE.Group();
  group.add(ne);
  finish(ctx.Bne, ne);

  const people = buildPeople(ctx, low);

  // street lanterns (kept in the scene at zero power by day so shaders never recompile)
  const lanterns = [[-4.4, -12], [4.4, -26], [-4.4, -30], [4.4, -46], [-4.4, -58], [4.4, -72], [-6, 12], [7, 16], [-5.6, 5.4], [5.6, 5.4], [-24, 20], [22, 22], ctx.entrance ?? [7, -21]].map(([x, z]) => {
    const l = new THREE.PointLight('#ffb866', 0, 20, 1.9);
    l.position.set(x, 3.1, z);
    group.add(l);
    return l;
  });

  const glow = { win: [M.winLit], qam: M.qamLit, shop: M.shop, signs: M.signMats, logo: [logoMat], qamIn: M.qamIn, winDay: [M.winDay], caustic: M.caustic };
  return { group, hq, ne, people, lanterns, roomLights: ctx.roomLights, glow, core: ctx.core, flag: ctx.flag, M };
}

// ---------------------------------------------------------------- sky, stars, mountains
export function buildBackdrop(scene) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1600, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uTop: { value: C('#3f6fb5') }, uHorizon: { value: C('#f7c89a') }, uSun: { value: C('#ffd9a0') }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: 1 } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 uTop, uHorizon, uSun, uSunDir; uniform float uGlow; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 col = mix(uHorizon, uTop, pow(h, 0.5));
          float s = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSun * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.45 + pow(s, 4.0) * 0.16) * uGlow * smoothstep(-0.06, 0.02, d.y);
          col = mix(col, uHorizon * 0.9, smoothstep(0.0, -0.25, d.y));
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  sky.frustumCulled = false;
  scene.add(sky);

  const R = TX.rng(77), sp = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) {
    const a = R() * Math.PI * 2, e = 0.08 + R() * 1.45;
    sp.set([Math.cos(a) * Math.cos(e) * 1500, Math.sin(e) * 1500, Math.sin(a) * Math.cos(e) * 1500], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#dfe8ff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  stars.frustumCulled = false;
  scene.add(stars);

  // ridge silhouettes of the mountains that ring the Sana'a basin (Jabal Nuqum rises to the east)
  const ridges = [[640, 60, 120, '#a98a86', 5], [880, 110, 190, '#c7a996', 9]].map(([rad, base, amp, col, seed]) => {
    const n = 200, pos = new Float32Array((n + 1) * 6), idx = [], Rn = TX.rng(seed), ph = [Rn() * 6, Rn() * 6, Rn() * 6];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, east = Math.max(0, Math.cos(a)) ** 6;
      const h = base + amp * (0.5 + 0.28 * Math.sin(a * 3 + ph[0]) + 0.16 * Math.sin(a * 7 + ph[1]) + 0.08 * Math.sin(a * 17 + ph[2])) + east * amp * 0.9;
      pos.set([Math.cos(a) * rad, -5, Math.sin(a) * rad, Math.cos(a) * rad, h, Math.sin(a) * rad], i * 6);
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, fog: false }));
    m.frustumCulled = false;
    scene.add(m);
    return m;
  });
  return { sky, stars, ridges };
}
