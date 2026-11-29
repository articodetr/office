// Grid A* path-finding on the office floor with line-of-sight smoothing.
export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export class NavGrid {
  readonly cell = 0.25;
  readonly cols: number;
  readonly rows: number;
  private blocked: Uint8Array;

  constructor(
    private minX: number,
    private minZ: number,
    maxX: number,
    maxZ: number,
  ) {
    this.cols = Math.ceil((maxX - minX) / this.cell);
    this.rows = Math.ceil((maxZ - minZ) / this.cell);
    this.blocked = new Uint8Array(this.cols * this.rows);
  }

  block(r: Rect, inflate = 0.24) {
    const c0 = Math.max(0, Math.floor((Math.min(r.x0, r.x1) - inflate - this.minX) / this.cell));
    const c1 = Math.min(this.cols - 1, Math.floor((Math.max(r.x0, r.x1) + inflate - this.minX) / this.cell));
    const r0 = Math.max(0, Math.floor((Math.min(r.z0, r.z1) - inflate - this.minZ) / this.cell));
    const r1 = Math.min(this.rows - 1, Math.floor((Math.max(r.z0, r.z1) + inflate - this.minZ) / this.cell));
    for (let j = r0; j <= r1; j++) for (let i = c0; i <= c1; i++) this.blocked[j * this.cols + i] = 1;
  }

  private toCell(x: number, z: number): [number, number] {
    return [
      Math.min(this.cols - 1, Math.max(0, Math.floor((x - this.minX) / this.cell))),
      Math.min(this.rows - 1, Math.max(0, Math.floor((z - this.minZ) / this.cell))),
    ];
  }
  private center(i: number, j: number): [number, number] {
    return [this.minX + (i + 0.5) * this.cell, this.minZ + (j + 0.5) * this.cell];
  }
  isFree(i: number, j: number) {
    return i >= 0 && j >= 0 && i < this.cols && j < this.rows && !this.blocked[j * this.cols + i];
  }

  private nearestFree(i: number, j: number): [number, number] {
    if (this.isFree(i, j)) return [i, j];
    for (let r = 1; r < 12; r++)
      for (let dj = -r; dj <= r; dj++)
        for (let di = -r; di <= r; di++) {
          if (Math.abs(di) !== r && Math.abs(dj) !== r) continue;
          if (this.isFree(i + di, j + dj)) return [i + di, j + dj];
        }
    return [i, j];
  }

  lineFree(ax: number, az: number, bx: number, bz: number) {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(d / (this.cell * 0.5));
    const skip = Math.min(0.3, d / 3);
    for (let s = 0; s <= steps; s++) {
      const t = s / Math.max(1, steps);
      const along = t * d;
      if (along < skip || d - along < skip) continue; // endpoints may sit right next to furniture
      const [i, j] = this.toCell(ax + (bx - ax) * t, az + (bz - az) * t);
      if (!this.isFree(i, j)) return false;
    }
    return true;
  }

  findPath(ax: number, az: number, bx: number, bz: number): [number, number][] {
    if (this.lineFree(ax, az, bx, bz)) return [[ax, az], [bx, bz]];
    const [si, sj] = this.nearestFree(...this.toCell(ax, az));
    const [ei, ej] = this.nearestFree(...this.toCell(bx, bz));
    const N = this.cols * this.rows;
    const g = new Float32Array(N).fill(Infinity);
    const came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const open: number[] = [];
    const f = new Float32Array(N).fill(Infinity);
    const start = sj * this.cols + si, goal = ej * this.cols + ei;
    const h = (i: number, j: number) => {
      const dx = Math.abs(i - ei), dz = Math.abs(j - ej);
      return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz);
    };
    g[start] = 0;
    f[start] = h(si, sj);
    open.push(start);
    const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
    let found = false;
    let iter = 0;
    while (open.length && iter++ < 40000) {
      // binary-heap-free: pick min (grid is small enough)
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k;
      const cur = open[bi];
      open[bi] = open[open.length - 1];
      open.pop();
      if (cur === goal) {
        found = true;
        break;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const ci = cur % this.cols, cj = (cur / this.cols) | 0;
      for (const [di, dj, cost] of dirs) {
        const ni = ci + di, nj = cj + dj;
        if (!this.isFree(ni, nj)) continue;
        if (di && dj && (!this.isFree(ci + di, cj) || !this.isFree(ci, cj + dj))) continue;
        const nIdx = nj * this.cols + ni;
        if (closed[nIdx]) continue;
        const ng = g[cur] + cost;
        if (ng < g[nIdx]) {
          g[nIdx] = ng;
          came[nIdx] = cur;
          f[nIdx] = ng + h(ni, nj);
          open.push(nIdx);
        }
      }
    }
    if (!found) return [[ax, az], [bx, bz]];
    const cells: [number, number][] = [];
    for (let c = goal; c !== -1; c = came[c]) cells.push(this.center(c % this.cols, (c / this.cols) | 0));
    cells.reverse();
    cells[0] = [ax, az];
    cells.push([bx, bz]);
    // string pulling
    const out: [number, number][] = [cells[0]];
    let anchor = 0;
    for (let k = 2; k < cells.length; k++) {
      const [px, pz] = cells[anchor];
      const [qx, qz] = cells[k];
      if (!this.lineFree(px, pz, qx, qz)) {
        out.push(cells[k - 1]);
        anchor = k - 1;
      }
    }
    out.push(cells[cells.length - 1]);
    return out;
  }
}
