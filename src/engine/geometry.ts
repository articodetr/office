// Procedural meshes. Positions are in "unit" space (-1..1). The vertex shader scales
// them by the per-instance half size. For rounded boxes, aPos encodes the inner-box
// selector and aNormal the rounding direction (pos = inner*(h-r) + n*r).
export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
  rounded: boolean;
}

function build(p: number[], n: number[], uv: number[], idx: number[], rounded = false): MeshData {
  return {
    positions: new Float32Array(p),
    normals: new Float32Array(n),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
    rounded,
  };
}

const FACES: { n: [number, number, number]; u: [number, number, number]; v: [number, number, number] }[] = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];

export function boxMesh(): MeshData {
  const p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const f of FACES) {
    const base = p.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      p.push(f.n[0] + f.u[0] * a + f.v[0] * b, f.n[1] + f.u[1] * a + f.v[1] * b, f.n[2] + f.u[2] * a + f.v[2] * b);
      n.push(...f.n);
      uv.push((a + 1) / 2, (b + 1) / 2);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return build(p, n, uv, idx);
}

/**
 * Rounded box: each face is a grid whose outer rows/cols bend toward the edges
 * (normal tilted up to 45°); neighbouring faces meet on the 45° line.
 */
export function roundedBoxMesh(seg = 4): MeshData {
  const p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [];
  // Parameter samples along one axis of a face: flat part ends at ±1 (inner), then
  // `seg` steps of the rounded arc on each side, angle 0..90°.
  const samples: { inner: number; ang: number }[] = [];
  for (let i = seg; i >= 1; i--) samples.push({ inner: -1, ang: -(i / seg) * (Math.PI / 4) });
  samples.push({ inner: -1, ang: 0 });
  samples.push({ inner: 1, ang: 0 });
  for (let i = 1; i <= seg; i++) samples.push({ inner: 1, ang: (i / seg) * (Math.PI / 4) });
  const S = samples.length;
  for (const f of FACES) {
    const base = p.length / 3;
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        const su = samples[i], sv = samples[j];
        // inner position on the face plane
        const ix = f.n[0] + f.u[0] * su.inner + f.v[0] * sv.inner;
        const iy = f.n[1] + f.u[1] * su.inner + f.v[1] * sv.inner;
        const iz = f.n[2] + f.u[2] * su.inner + f.v[2] * sv.inner;
        // normal: rotate face normal toward u by angU and toward v by angV
        const tu = Math.tan(su.ang), tv = Math.tan(sv.ang);
        let nx = f.n[0] + f.u[0] * tu + f.v[0] * tv;
        let ny = f.n[1] + f.u[1] * tu + f.v[1] * tv;
        let nz = f.n[2] + f.u[2] * tu + f.v[2] * tv;
        // Each face covers the arc up to 45°, meeting its neighbours exactly
        // (cube-sphere / gnomonic mapping), so edges and corners are seamless.
        const l = Math.hypot(nx, ny, nz);
        nx /= l; ny /= l; nz /= l;
        p.push(ix, iy, iz);
        n.push(nx, ny, nz);
        uv.push(i / (S - 1), j / (S - 1));
      }
    }
    for (let j = 0; j < S - 1; j++) {
      for (let i = 0; i < S - 1; i++) {
        const a = base + j * S + i, b = a + 1, c = a + S + 1, d = a + S;
        idx.push(a, b, c, a, c, d);
      }
    }
  }
  return build(p, n, uv, idx, true);
}

export function sphereMesh(w = 20, h = 14): MeshData {
  const p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= h; j++) {
    const v = j / h, th = v * Math.PI;
    for (let i = 0; i <= w; i++) {
      const u = i / w, ph = u * Math.PI * 2;
      const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
      p.push(x, y, z);
      n.push(x, y, z);
      uv.push(u, 1 - v);
    }
  }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = j * (w + 1) + i, b = a + w + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  return build(p, n, uv, idx);
}

export function cylinderMesh(seg = 20): MeshData {
  const p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    p.push(c, -1, s, c, 1, s);
    n.push(c, 0, s, c, 0, s);
    uv.push(i / seg, 0, i / seg, 1);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  for (const y of [-1, 1]) {
    const center = p.length / 3;
    p.push(0, y, 0);
    n.push(0, y, 0);
    uv.push(0.5, 0.5);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      p.push(Math.cos(a), y, Math.sin(a));
      n.push(0, y, 0);
      uv.push(0.5 + Math.cos(a) / 2, 0.5 + Math.sin(a) / 2);
    }
    for (let i = 0; i < seg; i++) {
      if (y > 0) idx.push(center, center + i + 2, center + i + 1);
      else idx.push(center, center + i + 1, center + i + 2);
    }
  }
  return build(p, n, uv, idx);
}

/** Quad in XY plane facing +Z, positions -1..1. */
export function quadMesh(): MeshData {
  return build([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3]);
}
