import { clamp, damp, angleDamp, mat4, type Vec3 } from './math';
import type { CameraState } from './renderer';

/**
 * Orthographic isometric camera with smooth (damped) target / zoom / yaw / pitch.
 * `zoom` is the half-height of the view volume in world units (smaller = closer).
 */
export class IsoCamera {
  target: Vec3 = [0, 0.6, 0];
  yaw = Math.PI / 4;
  pitch = 0.62;
  zoom = 13;
  // desired values (we damp toward these)
  goal = { target: [0, 0.6, 0] as Vec3, yaw: Math.PI / 4, pitch: 0.62, zoom: 13 };
  smoothing = 4.2;
  aspect = 16 / 9;
  bounds = { minX: -16, maxX: 16, minZ: -12, maxZ: 12 };
  minZoom = 3.2;
  maxZoom = 20;

  private view = mat4.create();
  private proj = mat4.create();
  private vp = mat4.create();
  state: CameraState = { viewProj: this.vp, right: [1, 0, 0], up: [0, 1, 0], viewDir: [0, 0, 1] };

  /** Unit vector from target toward the camera eye. */
  dir(yaw = this.yaw, pitch = this.pitch): Vec3 {
    return [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  }

  update(dt: number) {
    const g = this.goal;
    g.zoom = clamp(g.zoom, this.minZoom, this.maxZoom);
    g.pitch = clamp(g.pitch, 0.38, 1.05);
    g.target[0] = clamp(g.target[0], this.bounds.minX, this.bounds.maxX);
    g.target[2] = clamp(g.target[2], this.bounds.minZ, this.bounds.maxZ);
    const k = this.smoothing;
    this.target[0] = damp(this.target[0], g.target[0], k, dt);
    this.target[1] = damp(this.target[1], g.target[1], k, dt);
    this.target[2] = damp(this.target[2], g.target[2], k, dt);
    this.zoom = damp(this.zoom, g.zoom, k, dt);
    this.yaw = angleDamp(this.yaw, g.yaw, k, dt);
    this.pitch = damp(this.pitch, g.pitch, k, dt);
    this.compute();
  }

  snap() {
    this.target = [...this.goal.target] as Vec3;
    this.zoom = this.goal.zoom;
    this.yaw = this.goal.yaw;
    this.pitch = this.goal.pitch;
    this.compute();
  }

  compute(yawOffset = 0) {
    const d = this.dir(this.yaw + yawOffset, this.pitch);
    const dist = 60;
    const t = this.target;
    const eye: Vec3 = [t[0] + d[0] * dist, t[1] + d[1] * dist, t[2] + d[2] * dist];
    mat4.lookAt(this.view, eye, t, [0, 1, 0]);
    const h = this.zoom, w = h * this.aspect;
    mat4.ortho(this.proj, -w, w, -h, h, 1, 140);
    mat4.multiply(this.vp, this.proj, this.view);
    const v = this.view;
    this.state.right = [v[0], v[4], v[8]];
    this.state.up = [v[1], v[5], v[9]];
    this.state.viewDir = d;
  }

  /** World point -> CSS pixel coordinates within a viewport of size w x h. */
  project(p: Vec3, w: number, h: number): [number, number, number] {
    const c = mat4.transformPoint(this.vp, p[0], p[1], p[2]);
    return [(c[0] * 0.5 + 0.5) * w, (1 - (c[1] * 0.5 + 0.5)) * h, c[2]];
  }

  /** Screen pixel delta -> world delta on the ground plane (for panning). */
  panBy(dxPx: number, dyPx: number, viewportH: number) {
    const unitsPerPx = (this.zoom * 2) / viewportH;
    const r = this.state.right;
    // forward on ground = projection of camera up onto ground plane, normalised
    const fy = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const s = 1 / Math.sin(this.pitch); // vertical screen motion maps to longer ground distance
    this.goal.target[0] -= (r[0] * dxPx + fy[0] * dyPx * s) * unitsPerPx;
    this.goal.target[2] -= (r[2] * dxPx + fy[1] * dyPx * s) * unitsPerPx;
  }

  focusOn(p: Vec3, zoom?: number) {
    this.goal.target = [p[0], p[1], p[2]];
    if (zoom !== undefined) this.goal.zoom = zoom;
  }
}
