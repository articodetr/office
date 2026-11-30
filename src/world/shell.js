// The Sana'ani interior of the office floor, in the engine's own coordinates: 26 x 20 m, floor top at y = 0,
// solid walls at z = -10 and x = -13.
//
// Two things are drawn here. The shell: paving, gypsum walls, qamariya windows, rugs. And the pieces that give a
// Sana'ani house its character, in place of the classic office's sofas and lamps: majlis seating, brass lanterns,
// carved timber, mashrabiya screens. Desks, monitors, chairs and people are NOT here: the engine draws those itself
// (src/engine/office.ts with the Sana'a theme, src/engine/world.ts). Whatever stands on the floor here either sits
// on floor space the classic furniture already reserves, or is listed in SHELL_BLOCKS, so walking paths stay valid.
import * as THREE from 'three';
import { DEPARTMENTS, WORK_DEPTS } from '../data/departments';
import { ROOMS } from '../data/layout';
import { C, G, finish, makeBatches, mesh } from './city.js';
import * as TX from './textures.js';

/** Inner faces of the two solid walls. The engine hangs its wall pieces a few centimetres in front of these. */
const WALL_Z = -9.98, WALL_X = -12.98;
/** Top of a rug. Thin, so chair bases and shoes still read as standing on it. */
const RUG = 0.022;

const BRASS = C('#c9a24a'), RED = C('#8f1d1b'), CREAM = C('#e8dcc0'), GOLD = C('#d9a321'), WALNUT = C('#4a2f1f'), DARK = C('#3b2619');

export function buildOfficeShell(M) {
  const g = new THREE.Group(), B = makeBatches(M);
  const T = ROOMS.table;
  /** A turned local frame, same convention as the engine's furniture groups: local +z is "forward". */
  const frame = (x, z, yaw) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  };

  // ------------------------------------------------------------------ shell
  B.tile.add(0, -0.08, 0, 26, 0.16, 20);
  // gypsum lining, skirting and a cornice line round the two solid walls
  B.plaster.add(0, 1.55, WALL_Z - 0.01, 26, 3.1, 0.02);
  B.plaster.add(WALL_X - 0.01, 1.55, 0, 0.02, 3.1, 20);
  B.plaster.add(0, 2.99, WALL_Z + 0.04, 26, 0.07, 0.08);
  B.plaster.add(WALL_X + 0.04, 2.99, 0, 0.08, 0.07, 20);
  B.wood.add(0, 0.06, WALL_Z + 0.015, 26, 0.12, 0.03, 0, WALNUT);
  B.wood.add(WALL_X + 0.015, 0.06, 0, 0.03, 0.12, 20, 0, WALNUT);

  // timber casements, each under a qamariya, with its pool of coloured light on the floor
  const win = (wx, wz, yaw, big = 1, v = 0) => {
    const nx = Math.sin(yaw), nz = Math.cos(yaw), at = (o) => [wx + nx * o, wz + nz * o];
    let [x, z] = at(0.02);
    B.winDay.add(x, 1.3, z, 1.0 * big, 1.5, 0.03, yaw);
    [x, z] = at(0.045);
    B.arch.add(x, 2.14, z, 0.72 * big, 0.72 * big, 1, yaw);
    [x, z] = at(0.055);
    B.qamIn[v % 3].add(x, 2.17, z, 0.6 * big, 0.6 * big, 1, yaw);
    [x, z] = at(0.5);
    B.caustic[v % 3].add(x, RUG + 0.008, z, 0.75 * big, 2.3 * big, 1, yaw, null, null, Math.PI / 2);
  };
  // placed between the engine's own wall pieces: bookshelf, logo plates, the meeting display, the server racks
  [-3.75, -2.55, -1.35, 1.9, 7.75].forEach((x, i) => win(x, WALL_Z, 0, 1, i));
  const sideWindows = [-2.7, 2.3, 4.4, 6.5, 8.6];
  sideWindows.forEach((z, i) => win(WALL_X, z, Math.PI / 2, 1, i + 1));
  win(WALL_X, -7.75, Math.PI / 2, 1.7, 0); // the CEO's large qamariya, facing Bab Al-Yemen

  // woven rugs where the classic office has its flat coloured ones
  const rug = (x, z, w, d, rep = 2, ry = 0) => B.rug.add(x, RUG - 0.01, z, w, 0.02, d, ry, null, [rep, 1]);
  for (const id of WORK_DEPTS) rug(DEPARTMENTS[id].center[0], DEPARTMENTS[id].center[1], 5.4, 4.4);
  rug(-9.3, -7.1, 5.0, 3.4);
  rug(-2.55, -7.35, 4.2, 3.4);
  rug(T.x, T.z, 6.6, 3.6);
  rug(11.0, -7.4, 4.2, 3.4, 2, Math.PI / 2);
  rug(8.6, 7.4, 4.4, 3.4);

  // ------------------------------------------------------------------ furniture pieces
  /**
   * Majlis seating: a timber plinth, a deep red seat cushion, a woven backrest, bolsters at both ends and a few
   * loose pillows. Centre of the seat at (x, z), facing local +z, 0.8 m deep like the sofa it replaces.
   */
  const majlis = (x, z, len, yaw, pillows = [-0.3, 0.3]) => {
    const at = frame(x, z, yaw);
    let [px, pz] = at(0, 0);
    B.wood.add(px, 0.06, pz, len, 0.12, 0.8, yaw, WALNUT);
    [px, pz] = at(0, 0.06);
    B.paint.add(px, 0.25, pz, len - 0.04, 0.26, 0.66, yaw, RED);
    [px, pz] = at(0, 0.385);
    B.paint.add(px, 0.3, pz, len - 0.04, 0.035, 0.02, yaw, GOLD); // piping along the front edge
    [px, pz] = at(0, -0.3);
    B.rug.add(px, 0.6, pz, len, 0.46, 0.18, yaw, null, [Math.max(1, Math.round(len / 1.1)), 1]);
    for (const side of [-1, 1]) {
      [px, pz] = at(side * (len / 2 - 0.11), 0.04);
      B.rug.add(px, 0.5, pz, 0.22, 0.26, 0.6, yaw, null, [1, 1]);
    }
    pillows.forEach((k, i) => {
      [px, pz] = at(k * len, -0.13);
      B.paint.add(px, 0.56, pz, 0.36, 0.32, 0.1, yaw, i % 2 ? GOLD : CREAM, null, -0.28);
    });
  };

  /** Low brass tray table on a folding timber stand, set for coffee. */
  const trayTable = (x, z, d = 0.9) => {
    for (const a of [0.7, -0.7]) B.wood.add(x, 0.16, z, 0.05, 0.36, 0.5, a, DARK);
    B.brassCyl.add(x, 0.345, z, d, 0.025, d);
    B.brassCyl.add(x, 0.365, z, d * 0.96, 0.02, d * 0.96);
    B.brassSph.add(x - 0.14, 0.47, z + 0.04, 0.2, 0.19, 0.2);
    B.brassCone.add(x - 0.14, 0.56, z + 0.04, 0.17, 0.3, 0.17);
    for (let i = 0; i < 3; i++) B.cyl.add(x + 0.1 + i * 0.11, 0.41, z - 0.12 + i * 0.07, 0.075, 0.07, 0.075, 0, CREAM);
  };

  /**
   * Brass lantern with warm glass, centred at height y. Lanterns stand on furniture, on the floor or on a wall
   * bracket: with the ceiling cut away, one hanging in mid-air reads as floating. `hang` draws a short chain up to
   * a bracket at that height.
   */
  const lantern = (x, y, z, s = 1, hang = 0) => {
    B.lantern.add(x, y, z, 0.17 * s, 0.26 * s, 0.17 * s);
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) B.brassCyl.add(x + dx * 0.09 * s, y, z + dz * 0.09 * s, 0.022 * s, 0.3 * s, 0.022 * s);
    B.brassCyl.add(x, y - 0.155 * s, z, 0.25 * s, 0.03 * s, 0.25 * s);
    B.brassCone.add(x, y + 0.22 * s, z, 0.3 * s, 0.16 * s, 0.3 * s);
    B.brassSph.add(x, y + 0.32 * s, z, 0.07 * s, 0.07 * s, 0.07 * s);
    if (hang) B.brassCyl.add(x, (y + 0.34 * s + hang) / 2, z, 0.014, hang - (y + 0.34 * s), 0.014);
  };

  // --- CEO office: flag, majlis under the big qamariya, standing lantern, carved desk front
  B.cyl.add(-7.3, 1.2, -9.55, 0.05, 2.4, 0.05, 0, BRASS);
  B.cyl.add(-7.3, 0.03, -9.55, 0.3, 0.06, 0.3, 0, BRASS);
  B.sph.add(-7.3, 2.44, -9.55, 0.1, 0.1, 0.1, 0, BRASS);
  mesh(g, new THREE.PlaneGeometry(0.95, 0.62), M.flag, -6.8, 2.05, -9.55, false);
  majlis(-12.37, -5.4, 2.2, Math.PI / 2);
  trayTable(-11.3, -5.4, 0.78);
  B.brassCyl.add(-12.4, 0.025, -9.0, 0.36, 0.05, 0.36);
  B.brassCyl.add(-12.4, 0.78, -9.0, 0.04, 1.5, 0.04);
  lantern(-12.4, 1.74, -9.0, 1.35);
  B.carved.add(-9.2, 0.45, -6.972, 1.44, 0.44, 0.02, 0, null, [3, 1]);

  // --- executive assistant: carved front to the reception desk
  B.carved.add(-2.6, 0.56, -6.694, 2.2, 0.44, 0.02, 0, null, [5, 1]);

  // --- department pods: mashrabiya screens between the facing desks
  for (const id of WORK_DEPTS) {
    const [cx, cz] = DEPARTMENTS[id].center;
    B.lattice.add(cx, 0.9, cz, 3.34, 0.4, 0.03, 0, null, [8, 1]);
    B.wood.add(cx, 0.715, cz, 3.38, 0.03, 0.07, 0, WALNUT);
    for (const sx of [-1, 1]) B.wood.add(cx + sx * 1.68, 0.9, cz, 0.05, 0.42, 0.07, 0, WALNUT);
  }

  // --- meeting room, mafraj style: cushioned benches under the windows, lanterns down the table, carved sideboard
  majlis(2.25, -9.6, 1.8, 0, [-0.28, 0.28]);
  majlis(7.42, -9.6, 1.55, 0, [0.25]);
  for (const dx of [-1.25, 0, 1.25]) lantern(T.x + dx, 0.9, T.z, 0.7);
  B.wood.add(T.x, 0.32, -9.72, 3.2, 0.64, 0.45, 0, WALNUT);
  B.wood.add(T.x, 0.655, -9.72, 3.28, 0.035, 0.5, 0, DARK);
  B.carved.add(T.x, 0.33, -9.487, 3.1, 0.52, 0.02, 0, null, [6, 1]);
  B.paint.add(T.x, 0.625, -9.485, 3.2, 0.02, 0.02, 0, BRASS);
  // incense burner and a small coffee set on the sideboard
  B.brassCyl.add(T.x - 1.15, 0.72, -9.72, 0.16, 0.1, 0.16);
  B.brassCone.add(T.x - 1.15, 0.85, -9.72, 0.2, 0.18, 0.2);
  B.brassCyl.add(T.x + 1.0, 0.685, -9.72, 0.5, 0.02, 0.36);
  B.brassSph.add(T.x + 0.9, 0.78, -9.72, 0.18, 0.17, 0.18);
  B.brassCone.add(T.x + 0.9, 0.86, -9.72, 0.15, 0.26, 0.15);
  for (let i = 0; i < 3; i++) B.cyl.add(T.x + 1.08 + i * 0.09, 0.73, -9.66 - i * 0.05, 0.07, 0.07, 0.07, 0, CREAM);

  // --- lounge under the logo wall
  majlis(11.0, -9.3, 2.6, 0, [-0.32, 0, 0.32]);
  trayTable(11.0, -7.9, 0.9);

  // --- coffee corner: a U of majlis seating round a tray table, timber stools at a carved counter
  majlis(8.6, 8.75, 2.4, Math.PI);
  majlis(6.8, 7.3, 0.85, Math.PI / 2, []);
  majlis(10.4, 7.3, 0.85, -Math.PI / 2, []);
  trayTable(8.6, 7.3, 1.0);
  for (const sz of [5.8, 6.9, 8.0]) {
    B.cyl.add(11.75, 0.015, sz, 0.34, 0.03, 0.34, 0, DARK);
    B.cyl.add(11.75, 0.38, sz, 0.07, 0.72, 0.07, 0, WALNUT);
    B.cyl.add(11.75, 0.75, sz, 0.38, 0.05, 0.38, 0, WALNUT);
    B.cyl.add(11.75, 0.8, sz, 0.34, 0.06, 0.34, 0, RED);
  }
  for (const x of [12.165, 12.935]) B.carved.add(x, 0.5, 6.9, 0.02, 0.72, 4.0, 0, null, [1, 6]);
  B.carved.add(12.55, 0.5, 9.01, 0.7, 0.72, 0.02, 0, null, [1, 1]);
  // dallah coffee pots and finjan cups on the counter, sacks of beans beside it
  const top = 1.045;
  for (const [z, k] of [[7.0, 1], [7.28, 0.72]]) {
    B.brassSph.add(12.5, top + 0.1 * k, z, 0.26 * k, 0.24 * k, 0.26 * k);
    B.brassCone.add(12.5, top + 0.2 * k, z, 0.22 * k, 0.4 * k, 0.22 * k);
  }
  for (let i = 0; i < 4; i++) B.cyl.add(12.42, top + 0.045, 8.25 + i * 0.17, 0.09, 0.09, 0.09, 0, CREAM);
  B.brassCyl.add(12.42, top + 0.012, 8.5, 0.5, 0.024, 0.86);
  lantern(12.5, top + 0.2, 5.05, 1.05);
  for (const [x, z, k] of [[12.45, 4.32, 1], [12.52, 3.72, 0.85]]) {
    B.sack.add(x, 0.36 * k, z, 0.58 * k, 0.72 * k, 0.58 * k, 0, C('#b79a6c'));
    B.cone.add(x, 0.8 * k, z, 0.5 * k, 0.2 * k, 0.5 * k, 0, C(k < 1 ? '#6b4226' : '#4a2c1a'));
  }

  // --- brass lanterns on timber brackets between the side windows
  for (let i = 1; i < sideWindows.length - 1; i++) {
    const z = (sideWindows[i] + sideWindows[i + 1]) / 2;
    B.wood.add(WALL_X + 0.13, 2.32, z, 0.26, 0.05, 0.06, 0, WALNUT);
    lantern(WALL_X + 0.22, 2.02, z, 0.8, 2.3);
  }

  // --- AI core: a light rosette drawn from qamariya geometry on the platform
  const halo = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ map: TX.rosetteTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }));
  halo.rotation.x = -Math.PI / 2;
  halo.scale.set(3.3, 3.3, 1);
  halo.position.set(ROOMS.aiCore.x, 0.18, ROOMS.aiCore.z);
  halo.userData.noAO = true;
  g.add(halo);

  finish(B, g);
  return g;
}

/**
 * Floor space taken by pieces above that the classic office leaves free: the flag pole, the two mafraj benches of
 * the meeting room, and the sacks beside the coffee counter. The walking grid must avoid them.
 */
export const SHELL_BLOCKS = [
  { x0: -7.5, z0: -9.8, x1: -7.1, z1: -9.3 },
  { x0: 1.35, z0: -10, x1: 3.15, z1: -9.2 },
  { x0: 6.65, z0: -10, x1: 8.2, z1: -9.2 },
  { x0: 12.15, z0: 3.4, x1: 12.85, z1: 4.65 },
];
