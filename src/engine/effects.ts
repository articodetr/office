import { col } from './builder';
import { mat4, mulberry32, type Vec3 } from './math';
import { GEOM, MAT, type Layer, type PointLight } from './renderer';

interface Orb {
  from: () => Vec3;
  to: () => Vec3;
  t: number;
  dur: number;
  color: Vec3;
  trail: Vec3[];
  done?: () => void;
  big: boolean;
}
interface Particle {
  p: Vec3;
  v: Vec3;
  life: number;
  max: number;
  color: Vec3;
  size: number;
  gravity: number;
}
interface Ring {
  x: number;
  z: number;
  y: number;
  t: number;
  dur: number;
  color: Vec3;
  max: number;
}
interface Confetti {
  p: Vec3;
  v: Vec3;
  rot: Vec3;
  spin: Vec3;
  color: Vec3;
  life: number;
}

const tmp = mat4.create();
const rnd = mulberry32(99);

export class Effects {
  orbs: Orb[] = [];
  parts: Particle[] = [];
  rings: Ring[] = [];
  confetti: Confetti[] = [];
  /** 0..1 spike used by the AI core when tasks are dispatched */
  corePulse = 0;

  orb(from: () => Vec3, to: () => Vec3, color: string, dur = 1.1, done?: () => void, big = false) {
    this.orbs.push({ from, to, t: 0, dur, color: col(color), trail: [], done, big });
    this.corePulse = 1;
  }

  burst(p: Vec3, color: string, n = 18, speed = 2.2, size = 0.14, gravity = -3.5) {
    const c = col(color);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, e = 0.3 + rnd() * 1.1;
      const s = speed * (0.4 + rnd() * 0.8);
      this.parts.push({
        p: [...p] as Vec3,
        v: [Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s],
        life: 0,
        max: 0.7 + rnd() * 0.6,
        color: c,
        size: size * (0.6 + rnd() * 0.8),
        gravity,
      });
    }
  }

  ring(x: number, z: number, color: string, max = 2.6, dur = 0.9, y = 0.04) {
    this.rings.push({ x, z, y, t: 0, dur, color: col(color), max });
  }

  firework(center: Vec3) {
    const colors = ['#22d3ee', '#a78bfa', '#f472b6', '#fbbf24', '#34d399'];
    const c = colors[Math.floor(rnd() * colors.length)];
    this.burst(center, c, 46, 4.2, 0.2, -1.6);
    this.burst(center, '#ffffff', 10, 2.0, 0.12, -1.2);
  }

  coins(p: Vec3) {
    for (let i = 0; i < 14; i++) {
      this.parts.push({
        p: [p[0] + (rnd() - 0.5) * 0.8, p[1], p[2] + (rnd() - 0.5) * 0.8],
        v: [(rnd() - 0.5) * 0.6, 1.6 + rnd() * 1.6, (rnd() - 0.5) * 0.6],
        life: 0,
        max: 1.2 + rnd() * 0.6,
        color: col('#fbbf24'),
        size: 0.16,
        gravity: -0.6,
      });
    }
  }

  confettiShower(cx: number, cz: number, spread = 10, n = 140) {
    const colors = ['#22d3ee', '#a78bfa', '#f472b6', '#fbbf24', '#34d399', '#f8fafc'];
    for (let i = 0; i < n; i++) {
      this.confetti.push({
        p: [cx + (rnd() - 0.5) * spread * 2, 5 + rnd() * 4, cz + (rnd() - 0.5) * spread * 1.5],
        v: [(rnd() - 0.5) * 0.6, -0.6 - rnd() * 0.9, (rnd() - 0.5) * 0.6],
        rot: [rnd() * 6, rnd() * 6, rnd() * 6],
        spin: [(rnd() - 0.5) * 8, (rnd() - 0.5) * 8, (rnd() - 0.5) * 8],
        color: col(colors[i % colors.length]),
        life: 0,
      });
    }
  }

  clear() {
    this.orbs = [];
    this.parts = [];
    this.rings = [];
    this.confetti = [];
  }

  update(dt: number) {
    this.corePulse = Math.max(0, this.corePulse - dt * 0.9);
    for (const o of this.orbs) {
      o.t += dt / o.dur;
      const p = this.orbPos(o);
      o.trail.unshift(p);
      if (o.trail.length > 16) o.trail.pop();
      if (o.t >= 1 && o.done) {
        const cb = o.done;
        o.done = undefined;
        cb();
      }
    }
    for (const o of this.orbs) if (o.t >= 1) {
      const end = o.to();
      this.burst(end, rgbHex(o.color), 16, 2.0);
      this.ring(end[0], end[2], rgbHex(o.color), 1.8, 0.7);
    }
    this.orbs = this.orbs.filter((o) => o.t < 1);
    for (const p of this.parts) {
      p.life += dt;
      p.v[1] += p.gravity * dt;
      p.p[0] += p.v[0] * dt;
      p.p[1] += p.v[1] * dt;
      p.p[2] += p.v[2] * dt;
      if (p.p[1] < 0.05) {
        p.p[1] = 0.05;
        p.v[1] *= -0.3;
      }
    }
    this.parts = this.parts.filter((p) => p.life < p.max);
    for (const r of this.rings) r.t += dt / r.dur;
    this.rings = this.rings.filter((r) => r.t < 1);
    for (const c of this.confetti) {
      c.life += dt;
      c.p[0] += (c.v[0] + Math.sin(c.life * 3 + c.rot[0]) * 0.4) * dt;
      c.p[1] += c.v[1] * dt;
      c.p[2] += c.v[2] * dt;
      for (let k = 0; k < 3; k++) c.rot[k] += c.spin[k] * dt;
      if (c.p[1] < 0.02) {
        c.p[1] = 0.02;
        c.v = [0, 0, 0];
        c.spin = [0, 0, 0];
      }
    }
    this.confetti = this.confetti.filter((c) => c.life < 9);
  }

  private orbPos(o: Orb): Vec3 {
    const a = o.from(), b = o.to();
    const t = Math.min(1, o.t);
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const d = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const h = 0.8 + d * 0.16;
    return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e + Math.sin(Math.PI * e) * h, a[2] + (b[2] - a[2]) * e];
  }

  build(glow: Layer, opaque: Layer, lights: PointLight[]) {
    const q = glow.get(GEOM.quad);
    for (const o of this.orbs) {
      o.trail.forEach((p, i) => {
        const k = 1 - i / o.trail.length;
        mat4.fromRT(tmp, p[0], p[1], p[2]);
        const s = (o.big ? 0.75 : 0.55) * (0.35 + 0.65 * k);
        q.push(tmp, s, s, 0, o.color, 0.9 * k, 0, MAT.glow, 1, 0, 0, 0, 0);
      });
      const p = o.trail[0];
      if (p) {
        mat4.fromRT(tmp, p[0], p[1], p[2]);
        q.push(tmp, o.big ? 1.5 : 1.1, o.big ? 1.5 : 1.1, 0, o.color, 1, 0, MAT.glow, 1, 0, 0, 0, 0);
        q.push(tmp, 0.32, 0.32, 0, [1, 1, 1], 1, 0, MAT.glow, 1, 0, 0, 0, 0);
        if (lights.length < 16) lights.push({ pos: [p[0], p[1], p[2]], radius: 3.2, color: [o.color[0] * 1.6, o.color[1] * 1.6, o.color[2] * 1.6] });
      }
    }
    for (const p of this.parts) {
      const k = 1 - p.life / p.max;
      mat4.fromRT(tmp, p.p[0], p.p[1], p.p[2]);
      q.push(tmp, p.size * 2.2, p.size * 2.2, 0, p.color, k, 0, MAT.glow, 1, 0, 0, 0, 0);
    }
    for (const r of this.rings) {
      const e = 1 - Math.pow(1 - r.t, 3);
      mat4.fromRT(tmp, r.x, r.y, r.z, -Math.PI / 2, 0, 0);
      const s = 0.3 + r.max * e;
      q.push(tmp, s, s, 0, r.color, 1 - r.t, 0, MAT.glow, 0, 1, 0, 0, 0);
    }
    const box = opaque.get(GEOM.box);
    for (const c of this.confetti) {
      mat4.fromRT(tmp, c.p[0], c.p[1], c.p[2], c.rot[0], c.rot[1], c.rot[2]);
      const fade = c.life > 7.5 ? 1 - (c.life - 7.5) / 1.5 : 1;
      box.push(tmp, 0.09 * fade, 0.012, 0.055 * fade, c.color, 1, 0, MAT.std, 0, 0, 0.4, 0, 0);
    }
  }
}

function rgbHex(c: Vec3) {
  const f = (v: number) => {
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, s)) * 255).toString(16).padStart(2, '0');
  };
  return '#' + f(c[0]) + f(c[1]) + f(c[2]);
}
