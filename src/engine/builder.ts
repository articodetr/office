import { hexToLinear, mat4, type Vec3 } from './math';
import { MAT, type GeomId, type Layer } from './renderer';

const cache = new Map<string, Vec3>();
export function col(c: string | Vec3): Vec3 {
  if (typeof c !== 'string') return c;
  let v = cache.get(c);
  if (!v) {
    v = hexToLinear(c);
    cache.set(c, v);
  }
  return v;
}

export interface PartOpts {
  rx?: number;
  ry?: number;
  rz?: number;
  r?: number;
  mat?: number;
  emissive?: number;
  p1?: number;
  p2?: number;
  seed?: number;
  act?: number;
  alpha?: number;
}

const tmp = mat4.create();

export class Builder {
  /** `tone` recolours named colours (see theme.ts); colours passed as numbers are used as they are. */
  constructor(public layer: Layer, private tone?: (hex: string) => string) {}
  private col(c: string | Vec3): Vec3 {
    return col(typeof c === 'string' && this.tone ? this.tone(c) : c);
  }
  /** centre-positioned part */
  part(g: GeomId, x: number, y: number, z: number, w: number, h: number, d: number, color: string | Vec3, o: PartOpts = {}) {
    mat4.fromRT(tmp, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    this.layer.get(g).push(tmp, w, h, d, this.col(color), o.alpha ?? 1, o.r ?? 0, o.mat ?? MAT.std, o.p1 ?? 0, o.p2 ?? 0, o.emissive ?? 0, o.seed ?? 0, o.act ?? 0);
  }
  /** push with an explicit matrix */
  raw(g: GeomId, m: Float32Array, w: number, h: number, d: number, color: string | Vec3, o: PartOpts = {}) {
    this.layer.get(g).push(m, w, h, d, this.col(color), o.alpha ?? 1, o.r ?? 0, o.mat ?? MAT.std, o.p1 ?? 0, o.p2 ?? 0, o.emissive ?? 0, o.seed ?? 0, o.act ?? 0);
  }
}

/** A yaw-rotated local frame. Local +z is "forward". y values are part centres. */
export class Group {
  readonly c: number;
  readonly s: number;
  constructor(
    public b: Builder,
    public x: number,
    public y: number,
    public z: number,
    public yaw: number,
  ) {
    this.c = Math.cos(yaw);
    this.s = Math.sin(yaw);
  }
  at(lx: number, lz: number): [number, number] {
    return [this.x + lx * this.c + lz * this.s, this.z - lx * this.s + lz * this.c];
  }
  part(g: GeomId, lx: number, ly: number, lz: number, w: number, h: number, d: number, color: string | Vec3, o: PartOpts = {}) {
    const [wx, wz] = this.at(lx, lz);
    this.b.part(g, wx, this.y + ly, wz, w, h, d, color, { ...o, ry: this.yaw + (o.ry ?? 0) });
  }
  /** world-space axis-aligned footprint of a local rectangle */
  rect(lx: number, lz: number, w: number, d: number) {
    const pts = [
      this.at(lx - w / 2, lz - d / 2),
      this.at(lx + w / 2, lz - d / 2),
      this.at(lx + w / 2, lz + d / 2),
      this.at(lx - w / 2, lz + d / 2),
    ];
    return {
      x0: Math.min(...pts.map((p) => p[0])),
      x1: Math.max(...pts.map((p) => p[0])),
      z0: Math.min(...pts.map((p) => p[1])),
      z1: Math.max(...pts.map((p) => p[1])),
    };
  }
}
