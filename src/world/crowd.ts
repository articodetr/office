// Street life of the old city: people in Yemeni and modern dress who walk, stop at stalls, talk, sell and sit, and
// the traffic on the plaza road. It is independent of the office simulation (src/engine/world.ts and nav.ts):
// these figures follow fixed lanes outside the building and never enter it.
//
// Figures are procedural: a handful of boxes, cylinders and spheres per person, posed in code every frame. That
// keeps them in the same diorama style as the employees, needs no third-party models, and costs five draw calls
// for the whole crowd. Coordinates are city space (see city.js), a figure faces local +z, its right hand is at -x.
import * as THREE from 'three';

type GeoKey = 'box' | 'cyl' | 'taper' | 'sph' | 'cone';
const GEO_KEYS: GeoKey[] = ['box', 'cyl', 'taper', 'sph', 'cone'];

// joints: every part hangs from one and turns with it
const BODY = 0, LEG_L = 1, LEG_R = 2, ARM_L = 3, ARM_R = 4, HEAD = 5, FOOT_L = 6, FOOT_R = 7;
const HIP = 0.86, SHOULDER = 1.36, NECK = 1.46;
type V3 = [number, number, number];
const O: V3 = [0, 0, 0];

interface Part {
  g: GeoKey;
  j: number;
  /** joint pivot, and the part's centre measured from it */
  p: V3;
  o: V3;
  s: V3;
  c: THREE.Color;
  rx: number;
  rz: number;
  i: number;
}

type Mode = 'walk' | 'stand' | 'keeper' | 'sit' | 'drive' | 'still';

interface Path {
  pts: [number, number][];
  acc: number[];
  total: number;
}

interface Actor {
  parts: Part[];
  scale: number;
  mode: Mode;
  person: boolean;
  x: number;
  z: number;
  yaw: number;
  seed: number;
  /** legs hidden under a robe: only the feet step */
  robe: boolean;
  swing: number;
  /** fixed arm angles (left, right) for someone carrying or pushing something */
  hold: [number | null, number | null];
  // walking
  path?: Path;
  s: number;
  v: number;
  lat: number;
  phase: number;
  amt: number;
  wrap: boolean;
  // stopping at a stall
  stops: { s: number; yaw: number }[];
  next: number;
  wait: number;
}

const colours = new Map<string, THREE.Color>();
const C = (hex: string) => {
  let c = colours.get(hex);
  if (!c) colours.set(hex, (c = new THREE.Color(hex)));
  return c;
};

const SKIN = ['#c98e66', '#b77b57', '#d7a27b', '#a86f4c', '#e0ac85'];
const THOBE = ['#f2efe6', '#e6e2d6', '#d9dde2', '#cfc7b4', '#b9c4cc', '#eae6da'];
const JACKET = ['#2b2f3a', '#3a3f33', '#4a3b2e', '#1f2a3c', '#55585c', '#3b2f2f'];
const BELT = ['#3f6b3a', '#8a6a2a', '#5b1620', '#2f4a7a'];
const SHAWL = ['#f4f4f0', '#b43a3a', '#d8d0c0', '#6d6f73', '#e8dcc0', '#3d5a45'];
const FUTA = ['#2f4a7a', '#5a2f3a', '#3d5a45', '#6b5a2a', '#22303f', '#7a2f2f'];
const SHIRT = ['#eeeeea', '#cfd8e3', '#e8dcc0', '#9fb3c8', '#3a6ea5', '#8a3b3b', '#2f6b4f', '#555a60', '#c9b79c'];
const TROUSERS = ['#2a3140', '#3b4a63', '#4a4038', '#26282e', '#5a5347'];
const BALTO = ['#15151a', '#1c1a22', '#231c1c', '#1a1f2b'];
const HIJAB = ['#101014', '#101014', '#7a2f4f', '#2f5a7a', '#c9b79c', '#5a3d7a', '#1f6b5f', '#8a3b3b'];
const SITARA: [string, string][] = [['#a3272b', '#e8b530'], ['#274a8f', '#e8dcc0'], ['#8a2f5a', '#f2c230'], ['#1f7a52', '#e8dcc0']];
const DRESS = ['#f2c230', '#e0731c', '#d92b2b', '#2456c9', '#1f9d4a', '#7a2fb5', '#e84f8a', '#19a7a0'];
const DARK_HAIR = '#1d1a1a', LEATHER = '#3b2a1e', BURLAP = '#b79a6c', BRASS = '#c9a44a';

class Fig {
  parts: Part[] = [];
  scale = 1;
  robe = false;
  swing = 0.5;
  hold: [number | null, number | null] = [null, null];
  pace = 1;
  add(g: GeoKey, j: number, p: V3, o: V3, s: V3, col: string, rx = 0, rz = 0) {
    this.parts.push({ g, j, p, o, s, c: C(col), rx, rz, i: 0 });
  }
  body(g: GeoKey, o: V3, s: V3, col: string, rx = 0, rz = 0) {
    this.add(g, BODY, O, o, s, col, rx, rz);
  }
}

type Rand = () => number;
const pick = <T>(R: Rand, a: T[]): T => a[(R() * a.length) | 0];

function head(f: Fig, skin: string, beard: string | null = null) {
  f.add('sph', HEAD, [0, NECK, 0], [0, 0.1, 0.01], [0.23, 0.25, 0.23], skin);
  if (beard) f.add('sph', HEAD, [0, NECK, 0], [0, 0.035, 0.055], [0.21, 0.15, 0.17], beard);
}
function hair(f: Fig, col = DARK_HAIR) {
  f.add('sph', HEAD, [0, NECK, 0], [0, 0.16, -0.02], [0.245, 0.17, 0.245], col);
}
/** The mashadda: a shawl wound round the head, one end left hanging. */
function turban(f: Fig, col: string) {
  f.add('sph', HEAD, [0, NECK, 0], [0, 0.185, -0.005], [0.3, 0.17, 0.3], col);
  f.add('box', HEAD, [0, NECK, 0], [0.13, 0.04, -0.05], [0.06, 0.22, 0.12], col);
}
function cap(f: Fig) {
  f.add('cyl', HEAD, [0, NECK, 0], [0, 0.205, 0], [0.21, 0.085, 0.21], '#f4f4f0');
}
function arms(f: Fig, sleeve: string, skin: string) {
  for (const side of [-1, 1]) {
    const j = side < 0 ? ARM_R : ARM_L, p: V3 = [side * 0.255, SHOULDER, 0];
    f.add('box', j, p, [0, -0.25, 0], [0.11, 0.5, 0.125], sleeve);
    f.add('sph', j, p, [0, -0.54, 0], [0.1, 0.1, 0.1], skin);
  }
}
function feet(f: Fig, col = LEATHER) {
  f.add('box', FOOT_L, O, [0.1, 0.045, 0.07], [0.12, 0.07, 0.25], col);
  f.add('box', FOOT_R, O, [-0.1, 0.045, 0.07], [0.12, 0.07, 0.25], col);
}
/** Embroidered belt with the jambiya worn upright at the front, its sheath curving away at the tip. */
function jambiya(f: Fig, R: Rand, y = 0.9, front = 0.215) {
  f.body('cyl', [0, y, 0], [0.5, 0.1, front * 1.9], pick(R, BELT));
  f.body('cyl', [0, y + 0.05, 0], [0.505, 0.015, front * 1.92], BRASS);
  f.body('box', [0, y + 0.1, front], [0.09, 0.11, 0.06], '#3a2a1c');
  f.body('box', [0, y + 0.16, front], [0.12, 0.03, 0.07], BRASS);
  f.body('box', [0.005, y - 0.03, front], [0.075, 0.2, 0.055], '#3f6b3a');
  f.body('box', [0.065, y - 0.11, front], [0.15, 0.06, 0.05], BRASS, 0, 0.5);
}
function shoulderShawl(f: Fig, col: string) {
  f.body('box', [0.15, 1.385, 0], [0.14, 0.06, 0.34], col);
  f.body('box', [0.15, 1.22, 0.15], [0.13, 0.32, 0.045], col);
}

/** Thobe (zanna) under a suit jacket, belt and jambiya, shawl on the head or shoulder. */
function thobeMan(R: Rand, f: Fig, elder = false) {
  const skin = pick(R, SKIN), thobe = pick(R, THOBE), jacket = R() < 0.72 ? pick(R, JACKET) : null;
  f.robe = true;
  f.body('taper', [0, 0.72, 0], [0.54, 1.24, 0.42], thobe);
  f.body('box', [0, 1.2, 0], [0.44, 0.34, 0.25], thobe);
  if (jacket) {
    f.body('box', [0, 1.13, 0], [0.48, 0.52, 0.29], jacket);
    f.body('box', [0, 1.1, 0.147], [0.11, 0.46, 0.012], thobe);
  }
  jambiya(f, R);
  feet(f);
  arms(f, jacket ?? thobe, skin);
  head(f, skin, elder ? '#e8e4dc' : R() < 0.45 ? DARK_HAIR : null);
  const k = R();
  if (k < 0.55 || elder) turban(f, pick(R, SHAWL));
  else if (k < 0.75) cap(f);
  else hair(f);
  if (R() < 0.35) shoulderShawl(f, pick(R, SHAWL));
  if (elder) {
    f.add('cyl', ARM_R, [-0.255, SHOULDER, 0], [0, -0.96, 0.03], [0.03, 0.86, 0.03], '#4a3020');
    f.hold[1] = -0.22;
    f.pace = 0.6;
  }
}

/** Ma'awaz (the wrapped futa) with a shirt, bare shins and sandals. */
function futaMan(R: Rand, f: Fig) {
  const skin = pick(R, SKIN), futa = pick(R, FUTA), shirt = pick(R, SHIRT);
  f.swing = 0.42;
  f.body('taper', [0, 0.68, 0], [0.52, 0.52, 0.42], futa);
  f.body('cyl', [0, 0.47, 0], [0.535, 0.05, 0.43], pick(R, ['#e8dcc0', '#c9a44a', '#b43a3a']));
  for (const side of [-1, 1]) {
    const j = side < 0 ? LEG_R : LEG_L, p: V3 = [side * 0.09, 0.5, 0];
    f.add('box', j, p, [0, -0.21, 0], [0.11, 0.42, 0.12], skin);
    f.add('box', j, p, [0, -0.455, 0.04], [0.12, 0.05, 0.24], LEATHER);
  }
  f.body('box', [0, 1.14, 0], [0.44, 0.5, 0.26], shirt);
  if (R() < 0.45) jambiya(f, R, 0.93, 0.2);
  else f.body('cyl', [0, 0.92, 0], [0.5, 0.07, 0.4], LEATHER);
  arms(f, shirt, skin);
  head(f, skin, R() < 0.35 ? DARK_HAIR : null);
  if (R() < 0.6) turban(f, pick(R, SHAWL));
  else hair(f);
}

function trouserLegs(f: Fig, col: string, shoe = '#1d1d22') {
  f.body('box', [0, 0.9, 0], [0.4, 0.16, 0.24], col);
  for (const side of [-1, 1]) {
    const j = side < 0 ? LEG_R : LEG_L, p: V3 = [side * 0.1, HIP, 0];
    f.add('box', j, p, [0, -0.39, 0], [0.16, 0.78, 0.18], col);
    f.add('box', j, p, [0, -0.82, 0.04], [0.15, 0.08, 0.26], shoe);
  }
}

function modernMan(R: Rand, f: Fig) {
  const skin = pick(R, SKIN), shirt = pick(R, SHIRT);
  trouserLegs(f, pick(R, TROUSERS));
  f.body('box', [0, 1.17, 0], [0.44, 0.44, 0.26], shirt);
  const jacket = R() < 0.3 ? pick(R, JACKET) : null;
  if (jacket) {
    f.body('box', [0, 1.16, 0], [0.47, 0.48, 0.28], jacket);
    f.body('box', [0, 1.13, 0.142], [0.11, 0.4, 0.012], shirt);
  }
  arms(f, jacket ?? shirt, skin);
  head(f, skin, R() < 0.25 ? DARK_HAIR : null);
  if (R() < 0.2) cap(f);
  else hair(f);
}

/** Balto: the long black overcoat, with a headscarf; some wear the face veil. */
function baltoWoman(R: Rand, f: Fig) {
  const skin = pick(R, SKIN), balto = pick(R, BALTO), scarf = pick(R, HIJAB);
  f.robe = true;
  f.scale *= 0.94;
  f.body('taper', [0, 0.75, 0], [0.6, 1.34, 0.48], balto);
  f.body('box', [0, 1.22, 0], [0.42, 0.26, 0.26], balto);
  feet(f, '#1d1d22');
  arms(f, balto, skin);
  head(f, skin);
  f.add('sph', HEAD, [0, NECK, 0], [0, 0.1, -0.03], [0.3, 0.31, 0.29], scarf);
  f.body('box', [0, 1.36, 0.01], [0.34, 0.14, 0.27], scarf);
  if (R() < 0.35) f.add('box', HEAD, [0, NECK, 0], [0, 0.045, 0.105], [0.2, 0.13, 0.05], scarf);
  if (R() < 0.45) {
    f.add('box', ARM_L, [0.255, SHOULDER, 0], [0.05, -0.68, 0], [0.08, 0.2, 0.26], pick(R, ['#5b1620', '#3b2a1e', '#22303f', '#8a6a2a']));
    f.hold[0] = 0.04;
  }
}

/** Sitara: the printed Sana'ani cloak that covers head and body, worn with a dark face veil. */
function sitaraWoman(R: Rand, f: Fig) {
  const [base, band] = pick(R, SITARA), skin = pick(R, SKIN);
  f.robe = true;
  f.scale *= 0.92;
  f.pace = 0.8;
  f.body('taper', [0, 0.74, 0], [0.64, 1.36, 0.52], base);
  for (const [y, d] of [[0.2, 0.655], [0.62, 0.575], [1.02, 0.5]]) f.body('cyl', [0, y, 0], [d, 0.06, d * 0.82], band);
  f.body('cyl', [0, 0.41, 0], [0.62, 0.035, 0.5], '#161214');
  feet(f, '#1d1d22');
  head(f, skin);
  f.add('sph', HEAD, [0, NECK, 0], [0, 0.1, -0.02], [0.33, 0.33, 0.31], base);
  f.add('box', HEAD, [0, NECK, 0], [0, 0.07, 0.11], [0.2, 0.2, 0.05], '#161214');
  f.body('sph', [0.1, 1.12, 0.21], [0.1, 0.1, 0.1], skin); // one hand holds the cloak closed
}

function backpack(f: Fig, R: Rand) {
  f.body('box', [0, 1.15, -0.18], [0.27, 0.32, 0.13], pick(R, ['#2456c9', '#d92b2b', '#1f9d4a', '#3b2a1e', '#7a2fb5']));
}

function boy(R: Rand, f: Fig) {
  if (R() < 0.5) thobeMan(R, f);
  else modernMan(R, f);
  f.scale = 0.6 + R() * 0.16;
  f.pace = 1.05;
  if (R() < 0.5) backpack(f, R);
}

function girl(R: Rand, f: Fig) {
  const skin = pick(R, SKIN), dress = pick(R, DRESS);
  f.scale = 0.58 + R() * 0.15;
  f.swing = 0.4;
  f.body('taper', [0, 0.84, 0], [0.5, 0.82, 0.42], dress);
  f.body('box', [0, 1.22, 0], [0.38, 0.24, 0.24], dress);
  for (const side of [-1, 1]) {
    const j = side < 0 ? LEG_R : LEG_L, p: V3 = [side * 0.08, 0.46, 0];
    f.add('box', j, p, [0, -0.2, 0], [0.1, 0.4, 0.11], '#f1ede4');
    f.add('box', j, p, [0, -0.43, 0.03], [0.11, 0.06, 0.22], '#1d1d22');
  }
  arms(f, dress, skin);
  head(f, skin);
  if (R() < 0.5) {
    f.add('sph', HEAD, [0, NECK, 0], [0, 0.1, -0.03], [0.29, 0.3, 0.28], '#f4f4f0');
    f.body('box', [0, 1.36, 0.01], [0.32, 0.12, 0.26], '#f4f4f0');
  } else {
    hair(f);
    f.add('sph', HEAD, [0, NECK, 0], [0, 0.05, -0.15], [0.12, 0.2, 0.1], DARK_HAIR);
  }
  if (R() < 0.6) backpack(f, R);
}

/** A man carrying a sack of grain or coffee on his shoulder. */
function porter(R: Rand, f: Fig) {
  if (R() < 0.6) futaMan(R, f);
  else modernMan(R, f);
  f.body('cyl', [-0.2, 1.56, 0], [0.32, 0.68, 0.32], BURLAP, Math.PI / 2);
  f.hold[1] = -2.75;
  f.pace = 0.85;
}

/** A seller pushing a hand cart of fruit through the souq. */
function cartSeller(R: Rand, f: Fig) {
  if (R() < 0.5) futaMan(R, f);
  else thobeMan(R, f);
  f.hold = [-1.0, -1.0];
  f.pace = 0.5;
  const wood = '#6b4a32';
  f.body('box', [0, 0.6, 1.15], [0.86, 0.1, 1.3], wood);
  for (const sx of [-1, 1]) {
    f.body('box', [sx * 0.41, 0.7, 1.15], [0.04, 0.14, 1.3], wood);
    f.body('box', [sx * 0.3, 0.74, 0.34], [0.04, 0.04, 0.5], wood);
    f.body('cyl', [sx * 0.46, 0.3, 1.25], [0.6, 0.06, 0.6], '#26221f', 0, Math.PI / 2);
  }
  f.body('box', [0, 0.3, 0.62], [0.05, 0.6, 0.05], wood);
  const fruit = pick(R, [['#e0731c', '#f2a03a'], ['#d92b2b', '#8a1f1f'], ['#f2c230', '#c9a021'], ['#5f7a2f', '#89a84a']]);
  for (let i = 0; i < 9; i++) f.body('sph', [-0.24 + (i % 3) * 0.24, 0.74 + ((i / 3) | 0) * 0.02, 0.75 + ((i / 3) | 0) * 0.36], [0.2, 0.19, 0.2], fruit[i % 2]);
}

/** A man sitting on a bench: the same thobe, folded at the hips and knees. */
function seatedMan(R: Rand, f: Fig) {
  const skin = pick(R, SKIN), thobe = pick(R, THOBE), jacket = R() < 0.7 ? pick(R, JACKET) : null, drop = 0.36;
  f.body('box', [0, 0.84, -0.02], [0.44, 0.66, 0.27], jacket ?? thobe);
  if (jacket) f.body('box', [0, 0.82, 0.118], [0.11, 0.56, 0.012], thobe);
  f.body('box', [0, 0.53, 0.2], [0.46, 0.17, 0.5], thobe);
  f.body('box', [0, 0.29, 0.43], [0.44, 0.5, 0.15], thobe);
  f.body('box', [0.1, 0.045, 0.5], [0.12, 0.07, 0.25], LEATHER);
  f.body('box', [-0.1, 0.045, 0.5], [0.12, 0.07, 0.25], LEATHER);
  for (const side of [-1, 1]) {
    const j = side < 0 ? ARM_R : ARM_L, p: V3 = [side * 0.255, SHOULDER - drop, 0];
    f.add('box', j, p, [0, -0.2, 0], [0.11, 0.4, 0.125], jacket ?? thobe);
    f.add('sph', j, p, [0, -0.44, 0], [0.1, 0.1, 0.1], skin);
  }
  f.hold = [-0.85, -0.85];
  const neck: V3 = [0, NECK - drop, 0];
  f.add('sph', HEAD, neck, [0, 0.1, 0.01], [0.23, 0.25, 0.23], skin);
  if (R() < 0.6) f.add('sph', HEAD, neck, [0, 0.035, 0.055], [0.21, 0.15, 0.17], R() < 0.5 ? '#e8e4dc' : DARK_HAIR);
  const shawl = pick(R, SHAWL);
  f.add('sph', HEAD, neck, [0, 0.185, -0.005], [0.3, 0.17, 0.3], shawl);
  f.add('box', HEAD, neck, [0.13, 0.04, -0.05], [0.06, 0.22, 0.12], shawl);
}

function wheels(f: Fig, x: number, y: number, zs: number[], d: number, w: number) {
  for (const sx of [-1, 1]) for (const z of zs) f.body('cyl', [sx * x, y, z], [d, w, d], '#17181a', 0, Math.PI / 2);
}
/** The dabab: Sana'a's white shared minibus with its coloured route stripe. */
function dabab(f: Fig, stripe: string) {
  f.body('box', [0, 1.12, 0], [1.9, 1.5, 4.5], '#ecebe6');
  f.body('box', [0, 1.5, 0], [1.93, 0.5, 3.7], '#1b2128');
  f.body('box', [0, 0.92, 0], [1.94, 0.14, 4.52], stripe);
  f.body('box', [0, 1.5, 2.24], [1.6, 0.46, 0.04], '#1b2128');
  wheels(f, 0.92, 0.36, [-1.4, 1.4], 0.72, 0.24);
}
function pickup(R: Rand, f: Fig) {
  const paint = pick(R, ['#f1ede4', '#8a8f96', '#2f4a7a', '#7a1f1f', '#c9b48c']);
  f.body('box', [0, 0.78, 0], [1.8, 0.56, 4.9], paint);
  f.body('box', [0, 1.36, 0.75], [1.72, 0.66, 1.7], paint);
  f.body('box', [0, 1.42, 0.75], [1.75, 0.4, 1.4], '#1b2128');
  f.body('box', [0, 1.42, 1.61], [1.5, 0.4, 0.04], '#1b2128');
  for (const sx of [-1, 1]) f.body('box', [sx * 0.86, 1.2, -1.3], [0.08, 0.3, 2.2], paint);
  f.body('box', [0, 1.2, -2.42], [1.8, 0.3, 0.08], paint);
  for (let i = 0; i < 5; i++) f.body('cyl', [-0.45 + (i % 2) * 0.9, 1.28, -0.55 - ((i / 2) | 0) * 0.72], [0.62, 0.5, 0.62], i % 2 ? '#a88d62' : BURLAP);
  wheels(f, 0.88, 0.4, [-1.55, 1.5], 0.8, 0.26);
}
function motorbike(R: Rand, f: Fig, rider: boolean) {
  const paint = pick(R, ['#8a1f1f', '#1f2a3c', '#26282e', '#2f6b4f']);
  f.body('box', [0, 0.58, 0], [0.2, 0.3, 1.05], paint);
  f.body('box', [0, 0.78, -0.2], [0.26, 0.1, 0.62], '#1d1d22');
  f.body('box', [0, 0.92, 0.42], [0.62, 0.05, 0.05], '#9aa3b5');
  f.body('box', [0, 0.76, 0.5], [0.07, 0.4, 0.07], '#9aa3b5', 0.35);
  for (const z of [-0.62, 0.66]) f.body('cyl', [0, 0.31, z], [0.62, 0.1, 0.62], '#17181a', 0, Math.PI / 2);
  if (!rider) return;
  const skin = pick(R, SKIN), shirt = pick(R, SHIRT), legs = pick(R, [...FUTA, ...TROUSERS]);
  f.body('box', [0, 1.14, -0.16], [0.42, 0.52, 0.26], shirt, 0.18);
  for (const sx of [-1, 1]) {
    f.body('box', [sx * 0.16, 0.8, 0.06], [0.15, 0.17, 0.46], legs);
    f.body('box', [sx * 0.17, 0.52, 0.24], [0.13, 0.46, 0.14], legs);
    f.body('box', [sx * 0.25, 1.1, 0.16], [0.1, 0.12, 0.52], shirt, 0.5);
  }
  f.body('sph', [0, 1.56, -0.1], [0.23, 0.25, 0.23], skin);
  f.body('sph', [0, 1.64, -0.11], [0.29, 0.17, 0.29], pick(R, SHAWL));
}

function polyline(pts: [number, number][]): Path {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, acc, total: acc[acc.length - 1] };
}

export interface CrowdOptions {
  low?: boolean;
  /** stall keepers' places: position and the way the stall faces */
  keepers: { p: number[]; yaw: number }[];
  geo: Record<GeoKey, THREE.BufferGeometry>;
  material: THREE.Material;
  rng: (seed: number) => Rand;
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

export function buildCrowd(parent: THREE.Object3D, o: CrowdOptions) {
  const R = o.rng(909), actors: Actor[] = [];
  const spawn = (f: Fig, mode: Mode, x: number, z: number, yaw: number, person = true): Actor => {
    const a: Actor = {
      parts: f.parts, scale: f.scale * (person ? 0.95 + R() * 0.1 : 1), mode, person, x, z, yaw, seed: R() * 100,
      robe: f.robe, swing: f.swing, hold: f.hold, s: 0, v: 0, lat: 0, phase: R() * 6, amt: 0, wrap: false, stops: [], next: 0, wait: 0,
    };
    actors.push(a);
    return a;
  };
  /** Who is out in the street: mostly men in thobe or futa, women in balto, children, a few porters. */
  const passerby = (): Fig => {
    const f = new Fig(), k = R();
    if (k < 0.27) thobeMan(R, f);
    else if (k < 0.41) futaMan(R, f);
    else if (k < 0.54) modernMan(R, f);
    else if (k < 0.59) thobeMan(R, f, true);
    else if (k < 0.63) porter(R, f);
    else if (k < 0.81) baltoWoman(R, f);
    else if (k < 0.86) sitaraWoman(R, f);
    else if (k < 0.93) boy(R, f);
    else girl(R, f);
    return f;
  };
  const man = (): Fig => {
    const f = new Fig(), k = R();
    if (k < 0.5) thobeMan(R, f);
    else if (k < 0.8) futaMan(R, f);
    else modernMan(R, f);
    return f;
  };
  const walker = (path: Path, f = passerby()) => {
    const a = spawn(f, 'walk', 0, 0, 0);
    a.path = path;
    a.s = R() * path.total;
    a.v = (0.8 + R() * 0.6) * f.pace * (R() < 0.5 ? -1 : 1);
    a.lat = (R() - 0.5) * 0.5;
    return a;
  };

  // lanes through the gate and up the souq street, the cross street behind the ArtiCode building, the plaza
  const lanes = [-2.5, -1.4, -0.4, 0.7, 1.7, 2.6].map((lx) => polyline([[lx * 2.4, 33], [lx * 1.5, 16], [lx * 0.85, 4], [lx * 0.85, -4], [lx, -10], [lx, -36], [lx, -112]]));
  const cross = [-38.6, -37.4, -36.4].map((z) => polyline([[-52, z], [52, z]]));
  const plaza = [polyline([[-46, 14], [-12, 20], [14, 12], [48, 18]]), polyline([[-40, 30], [0, 26], [42, 31]]), polyline([[-30, 8], [30, 9]])];
  const k = o.low ? 0.5 : 1;
  // shops along the street, by side: people in the outer lanes stop to look at them
  const shops = [-1, 1].map((side) => o.keepers.filter((kp) => kp.p[0] * side > 0 && Math.abs(kp.p[0]) < 9 && kp.p[1] < -10.5 && kp.p[1] > -111));
  lanes.forEach((path, i) => {
    const side = i < 2 ? 0 : i > 3 ? 1 : -1;
    for (let n = 0; n < Math.round(11 * k); n++) {
      const a = walker(path);
      if (side < 0 || !shops[side].length || R() < 0.35) continue;
      // two or three stalls this person will stop at; along the street the lane runs straight, so s follows z
      for (let j = 0; j < 2 + ((R() * 2) | 0); j++) {
        const shop = pick(R, shops[side]);
        a.stops.push({ s: path.acc[4] + (-10 - shop.p[1]) + (R() - 0.5) * 0.8, yaw: side ? Math.PI / 2 : -Math.PI / 2 });
      }
      a.next = (R() * a.stops.length) | 0;
    }
  });
  cross.forEach((p) => {
    for (let n = 0; n < Math.round(5 * k); n++) walker(p);
  });
  plaza.forEach((p) => {
    for (let n = 0; n < Math.round(7 * k); n++) walker(p);
  });
  for (let n = 0; n < (o.low ? 1 : 2); n++) {
    const f = new Fig();
    cartSeller(R, f);
    walker(lanes[n ? 3 : 2], f);
  }

  // people standing in conversation
  for (const [gx, gz] of [[-5, 10], [6, 14], [-14, 22], [15, 24], [-1.5, -22], [1.8, -30], [-2, -52], [2, -66], [-20, -37.5], [24, -37.5], [9, 6]]) {
    const n = 2 + ((R() * 2) | 0), a0 = R() * 6;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI * 2;
      spawn(R() < 0.7 ? man() : passerby(), 'stand', gx + Math.sin(a) * 0.6, gz + Math.cos(a) * 0.6, a + Math.PI);
    }
  }
  // shopkeepers behind their goods, and a customer at some of the stalls
  for (const kp of o.keepers) {
    spawn(man(), 'keeper', kp.p[0], kp.p[1], kp.yaw);
    if (kp.p[1] > 0 && R() < 0.6) {
      const out = 2.1 + R() * 0.4, side = (R() - 0.5) * 0.8;
      spawn(passerby(), 'stand', kp.p[0] + Math.sin(kp.yaw) * out + Math.cos(kp.yaw) * side, kp.p[1] + Math.cos(kp.yaw) * out - Math.sin(kp.yaw) * side, kp.yaw + Math.PI);
    }
  }
  // elders on benches inside the wall, either side of the gate
  for (const [bx, bz, yaw] of [[-20.5, -2.2, Math.PI], [-24.2, -2.2, Math.PI], [21.5, 3.4, 0]]) {
    const bench = new Fig();
    bench.body('box', [0, 0.4, -0.02], [2.5, 0.08, 0.5], '#5a3b26');
    for (const sx of [-1, 1]) bench.body('box', [sx * 1.1, 0.19, -0.02], [0.1, 0.38, 0.46], '#4a2f1f');
    spawn(bench, 'still', bx, bz, yaw, false);
    for (const dx of [-0.75, 0, 0.75]) {
      if (R() < 0.25) continue;
      const f = new Fig();
      seatedMan(R, f);
      spawn(f, 'sit', bx + Math.cos(yaw) * dx, bz - Math.sin(yaw) * dx, yaw);
    }
  }

  // traffic on the road across the plaza, and motorbikes left by the stalls
  const road = [polyline([[-190, 37.5], [190, 37.5]]), polyline([[190, 41], [-190, 41]])];
  const drive = (f: Fig, lane: number, v: number) => {
    const a = spawn(f, 'drive', 0, 0, 0, false);
    a.path = road[lane];
    a.s = R() * a.path.total;
    a.v = v;
    a.wrap = true;
  };
  ['#2f6b4f', '#274c8f', '#b3361f'].slice(0, o.low ? 2 : 3).forEach((stripe, i) => {
    const f = new Fig();
    dabab(f, stripe);
    drive(f, i % 2, 5 + R() * 2);
  });
  for (let i = 0; i < 2; i++) {
    const f = new Fig();
    pickup(R, f);
    drive(f, (i + 1) % 2, 5.5 + R() * 2);
  }
  for (let i = 0; i < (o.low ? 2 : 4); i++) {
    const f = new Fig();
    motorbike(R, f, true);
    drive(f, i % 2, 6.5 + R() * 3);
  }
  for (const [x, z, yaw] of [[-9.5, 9, 0.4], [-10.6, 9.4, 0.25], [13, 20, -1.2], [-27, 14, 1.9], [7.5, -4.6, 1.4]]) {
    const f = new Fig();
    motorbike(R, f, false);
    spawn(f, 'still', x, z, yaw, false);
  }

  // one instanced mesh per primitive for everything above
  const count: Record<GeoKey, number> = { box: 0, cyl: 0, taper: 0, sph: 0, cone: 0 };
  for (const a of actors) for (const part of a.parts) part.i = count[part.g]++;
  const meshes = {} as Record<GeoKey, THREE.InstancedMesh>;
  for (const key of GEO_KEYS) {
    const n = Math.max(1, count[key]), m = new THREE.InstancedMesh(o.geo[key], o.material, n);
    m.count = count[key];
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    meshes[key] = m;
    parent.add(m);
  }
  for (const a of actors) for (const part of a.parts) meshes[part.g].setColorAt(part.i, part.c);

  const ang = new Float32Array(8), lift = new Float32Array(8), fwd = new Float32Array(8);
  /** Writes one actor's parts for the pose in ang / lift / fwd. `bob`: vertical bounce, `turn`: head turn. */
  const place = (a: Actor, bob: number, turn: number) => {
    const c = Math.cos(a.yaw), s = Math.sin(a.yaw), k2 = a.scale;
    for (const part of a.parts) {
      // the joint swings the part about its pivot; the part's own tilt (rx) only turns it in place
      const j = part.j, ct = Math.cos(ang[j]), st = Math.sin(ang[j]);
      let lx = part.o[0], ly = part.o[1] * ct - part.o[2] * st, lz = part.o[1] * st + part.o[2] * ct;
      let yaw = a.yaw;
      if (j === HEAD && turn) {
        const ch = Math.cos(turn), sh = Math.sin(turn), x0 = lx;
        lx = x0 * ch + lz * sh;
        lz = -x0 * sh + lz * ch;
        yaw += turn;
      }
      lx += part.p[0];
      ly += part.p[1] + lift[j] + (j === FOOT_L || j === FOOT_R ? 0 : bob);
      lz += part.p[2] + fwd[j];
      _e.set(ang[j] + part.rx, yaw, part.rz, 'YXZ');
      _q.setFromEuler(_e);
      _m.compose(_p.set(a.x + (lx * c + lz * s) * k2, ly * k2, a.z + (-lx * s + lz * c) * k2), _q, _s.set(part.s[0] * k2, part.s[1] * k2, part.s[2] * k2));
      meshes[part.g].setMatrixAt(part.i, _m);
    }
  };

  const still = actors.filter((a) => a.mode === 'still');
  const moving = actors.filter((a) => a.mode !== 'still');
  ang.fill(0);
  for (const a of still) place(a, 0, 0);

  const update = (dt: number, t: number) => {
    for (const a of moving) {
      ang.fill(0);
      lift.fill(0);
      fwd.fill(0);
      let bob = 0, turn = 0;
      if (a.path) {
        let going = 1;
        if (a.wait > 0) {
          // looking at a stall: turned towards it, weight shifting, head moving over the goods
          a.wait -= dt;
          going = 0;
        } else if (a.stops.length) {
          const stop = a.stops[a.next];
          if (Math.abs(a.s - stop.s) < Math.abs(a.v) * dt + 0.02) {
            a.wait = 3.5 + ((a.seed * 7.3 + t) % 5);
            a.next = (a.next + 1) % a.stops.length;
          }
        }
        a.amt += ((going ? 1 : 0) - a.amt) * Math.min(1, dt * 5);
        if (going) a.s += a.v * dt;
        if (a.wrap) a.s = ((a.s % a.path.total) + a.path.total) % a.path.total;
        else if (a.s > a.path.total) {
          a.s = a.path.total;
          a.v = -Math.abs(a.v);
        } else if (a.s < 0) {
          a.s = 0;
          a.v = Math.abs(a.v);
        }
        const { pts, acc } = a.path;
        let i = 1;
        while (i < acc.length - 1 && acc[i] < a.s) i++;
        const f = (a.s - acc[i - 1]) / Math.max(1e-3, acc[i] - acc[i - 1]);
        const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1], len = Math.hypot(dx, dz) || 1, sg = Math.sign(a.v) || 1;
        a.x = pts[i - 1][0] + dx * f + (dz / len) * a.lat;
        a.z = pts[i - 1][1] + dz * f - (dx / len) * a.lat;
        let want = Math.atan2(dx * sg, dz * sg);
        if (!going) {
          want = a.stops[(a.next + a.stops.length - 1) % a.stops.length].yaw;
          turn = Math.sin(t * 0.9 + a.seed) * 0.5;
        }
        let d = want - a.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        a.yaw += a.mode === 'drive' ? d : d * Math.min(1, dt * 6);
        if (a.mode === 'walk') {
          a.phase += Math.abs(a.v) * dt * 4.4 * a.amt;
          const sw = Math.sin(a.phase), w = a.swing * a.amt;
          bob = Math.abs(Math.cos(a.phase)) * 0.03 * a.amt;
          if (a.robe) {
            fwd[FOOT_L] = sw * 0.17 * a.amt;
            fwd[FOOT_R] = -sw * 0.17 * a.amt;
            lift[FOOT_L] = Math.max(0, Math.cos(a.phase)) * 0.05 * a.amt;
            lift[FOOT_R] = Math.max(0, -Math.cos(a.phase)) * 0.05 * a.amt;
          } else {
            ang[LEG_L] = -sw * w;
            ang[LEG_R] = sw * w;
          }
          ang[ARM_L] = a.hold[0] ?? sw * w * 0.7;
          ang[ARM_R] = a.hold[1] ?? -sw * w * 0.7;
          if (!going && a.hold[1] === null) ang[ARM_R] = -0.35 - 0.3 * Math.max(0, Math.sin(t * 0.7 + a.seed));
        }
      } else {
        // standing or sitting: the head follows the talk, one hand speaks
        const talk = Math.max(0, Math.sin(t * 1.3 + a.seed));
        turn = Math.sin(t * 0.55 + a.seed) * (a.mode === 'keeper' ? 0.55 : 0.4);
        if (a.mode === 'keeper') {
          const busy = Math.max(0, Math.sin(t * 0.35 + a.seed * 2) - 0.55) * 2.2;
          ang[ARM_L] = -busy * 0.95;
          ang[ARM_R] = -busy * 0.95 - talk * 0.25;
        } else if (a.mode === 'sit') {
          ang[ARM_L] = a.hold[0] ?? 0;
          ang[ARM_R] = (a.hold[1] ?? 0) - talk * 0.5;
        } else {
          ang[ARM_L] = a.hold[0] ?? -0.08;
          ang[ARM_R] = a.hold[1] ?? -0.25 - talk * talk * 0.75;
          bob = Math.sin(t * 0.8 + a.seed) * 0.004;
        }
      }
      place(a, bob, turn);
    }
    for (const key of GEO_KEYS) meshes[key].instanceMatrix.needsUpdate = true;
  };
  update(0, 0);
  return { update, count: actors.filter((a) => a.person).length };
}
