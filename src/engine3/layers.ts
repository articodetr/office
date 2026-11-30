// Draws the classic engine's instance layers with Three.js: furniture, chairs, people, monitor screens, glass and glows.
// The layers stay the single source of truth (office.ts and world.ts fill them exactly as before), so the simulation,
// the animation code and the walking logic are shared by both renderers.
import * as THREE from 'three';
import { boxMesh, cylinderMesh, quadMesh, roundedBoxMesh, sphereMesh, type MeshData } from '../engine/geometry';
import { GEOM, type CameraState, type InstanceList, type Layer, type PointLight } from '../engine/renderer';

const STRIDE = 32; // floats per instance, see InstanceList.push
const MAX_LIGHTS = 8;

export interface LayerSet {
  staticOpaque: Layer;
  staticGlass: Layer;
  opaque: Layer;
  glow: Layer;
}

function toGeometry(m: MeshData) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uvs, 2));
  g.setIndex(new THREE.BufferAttribute(m.indices, 1));
  return g;
}

// ---------------------------------------------------------------- lit material
const VERT_PARS = /* glsl */ `
attribute vec4 iColor;  // rgb, emissive
attribute vec4 iMat;    // material id, screen kind, seed, activity
attribute vec4 iRound;  // half size, corner radius
varying vec4 vIColor;
varying vec4 vIMat;
varying vec2 vIUv;
`;

// The instance matrix carries the half size, so the same mesh is also right in depth-only and override passes
// (shadows, ambient occlusion). Only the rounded corners need help from the shader.
const VERT_NORMAL = /* glsl */ `
vIColor = iColor;
vIMat = iMat;
vIUv = uv;
#ifdef LAYER_ROUNDED
  vec3 hI = max(iRound.xyz, vec3(1e-5));
  float rI = min(iRound.w, min(hI.x, min(hI.y, hI.z)));
  vec3 objectNormal = normal * hI;
#else
  vec3 objectNormal = vec3(normal);
#endif
`;
const VERT_BEGIN = /* glsl */ `
#ifdef LAYER_ROUNDED
  vec3 transformed = position * (1.0 - rI / hI) + normal * (rI / hI);
#else
  vec3 transformed = vec3(position);
#endif
`;

const FRAG_PARS = /* glsl */ `
varying vec4 vIColor;
varying vec4 vIMat;
varying vec2 vIUv;
uniform float uTimeI;
uniform float uEmissiveI;
uniform float uScreenI;
uniform int uNumPLI;
uniform vec4 uPLPosI[${MAX_LIGHTS}];
uniform vec3 uPLColI[${MAX_LIGHTS}];

float hashI(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash1I(float n) { return fract(sin(n) * 43758.5453); }

// procedural monitor content, ported unchanged from the classic shader
vec3 codeScreenI(vec2 uv, float seed, float act, vec3 accent) {
  vec3 bg = vec3(0.012, 0.018, 0.04);
  float rows = 13.0;
  float scroll = uTimeI * act * 1.6;
  float y = (1.0 - uv.y) * rows + scroll;
  float line = floor(y);
  float fy = fract(y);
  float indent = floor(hash1I(line * 3.1 + seed) * 4.0) * 0.06;
  float len = 0.2 + hash1I(line * 7.7 + seed) * 0.6;
  float x = uv.x - 0.06 - indent;
  float onLine = step(0.28, fy) * step(fy, 0.72) * step(0.0, x) * step(x, len);
  float tok = floor(x * 9.0 + hash1I(line) * 3.0);
  float tsel = hash1I(tok * 1.7 + line * 0.3 + seed);
  vec3 tc = tsel < 0.3 ? accent : tsel < 0.5 ? vec3(0.95, 0.55, 0.85) : tsel < 0.65 ? vec3(0.98, 0.85, 0.45) : vec3(0.7, 0.78, 0.9);
  float gap = step(0.12, fract(x * 9.0 + hash1I(line) * 3.0));
  vec3 col = bg + tc * onLine * gap * (0.55 + 0.45 * act);
  col += vec3(0.1, 0.13, 0.2) * step(uv.x, 0.035);
  float cl = floor(rows * 0.6);
  float cur = step(abs(y - scroll - cl - 0.5), 0.3) * step(abs(uv.x - 0.06 - len * 0.6), 0.012) * step(0.5, fract(uTimeI * 1.8));
  col += accent * cur * act;
  return col;
}
vec3 designScreenI(vec2 uv, float seed, float act, vec3 accent) {
  vec3 col = vec3(0.07, 0.06, 0.1);
  vec2 a = abs(uv - vec2(0.5, 0.52));
  float board = step(a.x, 0.36) * step(a.y, 0.4);
  col = mix(col, vec3(0.93, 0.92, 0.96), board);
  col = mix(col, accent, board * step(0.82, uv.y) * step(uv.y, 0.9));
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 d = abs(uv - vec2(0.26 + fi * 0.24, 0.5));
    float card = step(d.x, 0.09) * step(d.y, 0.17);
    vec3 cc = mix(accent, vec3(0.55, 0.45, 0.95), hash1I(fi + seed));
    col = mix(col, cc * 0.85 + 0.1, card * board);
  }
  vec2 cp = vec2(0.5 + 0.25 * sin(uTimeI * 1.3 + seed), 0.45 + 0.2 * cos(uTimeI * 0.9 + seed));
  col = mix(col, vec3(1.0), (1.0 - smoothstep(0.0, 0.03, length(uv - cp))) * act);
  col = mix(col, vec3(0.16, 0.15, 0.22), step(uv.x, 0.1));
  return col;
}
vec3 chartScreenI(vec2 uv, float seed, float act, vec3 accent) {
  vec3 col = vec3(0.02, 0.025, 0.05);
  col += vec3(0.05, 0.06, 0.1) * step(fract(uv.y * 6.0), 0.04);
  float bx = floor(uv.x * 10.0);
  float bh = 0.15 + hash1I(bx + seed) * 0.45 + 0.1 * sin(uTimeI * act * 2.0 + bx);
  float bar = step(uv.y, bh) * step(0.2, fract(uv.x * 10.0)) * step(fract(uv.x * 10.0), 0.8) * step(0.08, uv.y);
  col = mix(col, accent * 0.7, bar);
  float ly = 0.35 + 0.4 * uv.x + 0.06 * sin(uv.x * 14.0 + seed + uTimeI * act);
  col = mix(col, vec3(1.0, 0.86, 0.5), 1.0 - smoothstep(0.0, 0.025, abs(uv.y - ly)));
  return col;
}
vec3 tableScreenI(vec2 uv, float seed, float act, vec3 accent) {
  vec3 col = vec3(0.02, 0.03, 0.05);
  float rows = 8.0;
  float y = (1.0 - uv.y) * rows;
  float r = floor(y);
  float fy = fract(y);
  float row = step(0.15, fy) * step(fy, 0.85);
  col += vec3(0.05, 0.07, 0.1) * row;
  float hl = step(abs(r - floor(mod(uTimeI * act * 1.2 + seed, rows))), 0.1);
  col += accent * 0.25 * hl * row * act;
  float cx = fract(uv.x * 4.0);
  float cell = step(0.1, cx) * step(cx, 0.1 + 0.6 * hash1I(r * 4.0 + floor(uv.x * 4.0) + seed)) * step(0.35, fy) * step(fy, 0.65);
  col += mix(vec3(0.6, 0.7, 0.8), accent, step(0.75, uv.x)) * cell * 0.6;
  col = mix(col, accent * 0.6, step(rows - 1.0, uv.y * rows));
  return col;
}
vec3 dashScreenI(vec2 uv, float seed, float act, vec3 accent) {
  vec3 col = vec3(0.025, 0.03, 0.06);
  vec2 g = fract(uv * vec2(3.0, 2.0));
  vec2 id = floor(uv * vec2(3.0, 2.0));
  float tile = step(0.06, g.x) * step(g.x, 0.94) * step(0.08, g.y) * step(g.y, 0.92);
  col += vec3(0.06, 0.08, 0.13) * tile;
  float k = hashI(id + seed);
  float bar = step(g.x, 0.15 + 0.75 * fract(k + uTimeI * act * 0.15)) * step(0.2, g.y) * step(g.y, 0.32) * step(0.12, g.x);
  col += accent * bar * tile;
  float dot1 = 1.0 - smoothstep(0.08, 0.12, length(g - vec2(0.75, 0.68)));
  col += mix(accent, vec3(1.0, 0.8, 0.4), k) * dot1 * tile * 0.8;
  return col;
}
vec3 screenContentI(vec2 uv, float kind, float seed, float act, vec3 accent) {
  vec3 c;
  if (kind < 0.5) c = codeScreenI(uv, seed, act, accent);
  else if (kind < 1.5) c = designScreenI(uv, seed, act, accent);
  else if (kind < 2.5) c = chartScreenI(uv, seed, act, accent);
  else if (kind < 3.5) c = tableScreenI(uv, seed, act, accent);
  else c = dashScreenI(uv, seed, act, accent);
  vec2 q = uv - 0.5;
  c *= (1.0 - dot(q, q) * 1.2) * (0.92 + 0.08 * sin(uv.y * 240.0));
  return c * (0.55 + 0.45 * act);
}
`;

const FRAG_COLOR = /* glsl */ `
diffuseColor.rgb = vIColor.rgb;
`;
const FRAG_EMISSIVE = /* glsl */ `
{
  totalEmissiveRadiance += vIColor.rgb * vIColor.a * uEmissiveI;
  if (vIMat.x > 0.5 && vIMat.x < 1.5) {
    totalEmissiveRadiance = screenContentI(vIUv, vIMat.y, vIMat.z, vIMat.w, vIColor.rgb) * uScreenI;
    diffuseColor.rgb = vec3(0.012);
  }
  // the office's own point lights (AI core, task orbs, incident light), in view space
  vec3 pI = -vViewPosition;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uNumPLI) break;
    vec3 dI = uPLPosI[i].xyz - pI;
    float distI = length(dI) + 1e-4;
    float attI = clamp(1.0 - distI / uPLPosI[i].w, 0.0, 1.0);
    float ndI = max(dot(normal, dI / distI), 0.0) * 0.75 + 0.25;
    totalEmissiveRadiance += diffuseColor.rgb * uPLColI[i] * attI * attI * ndI;
  }
}
`;

// ---------------------------------------------------------------- glow material (additive quads and billboards)
const GLOW_VERT = /* glsl */ `
attribute vec4 iColor;
attribute float iShape;
varying vec2 vUv;
varying vec4 vColor;
varying float vShape;
void main() {
  vUv = uv;
  vColor = iColor;
  vShape = iShape;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const GLOW_FRAG = /* glsl */ `
uniform float uGain;
varying vec2 vUv;
varying vec4 vColor;
varying float vShape;
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  float a;
  if (vShape < 0.5) a = exp(-r * r * 3.2) * (1.0 - smoothstep(0.7, 1.0, r));
  else if (vShape < 1.5) a = exp(-pow((r - 0.78) * 8.0, 2.0)) * (1.0 - smoothstep(0.9, 1.0, r));
  else if (vShape < 2.5) { vec2 e = 1.0 - smoothstep(vec2(0.25), vec2(1.0), abs(q)); a = e.x * e.y; }
  else a = (1.0 - smoothstep(0.0, 0.08, abs(r - 0.6))) + exp(-r * r * 8.0) * 0.6;
  gl_FragColor = vec4(vColor.rgb * a * vColor.a * uGain, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

type Kind = 'lit' | 'glass' | 'glow';

/** One instanced mesh fed from one instance list. */
class Slot {
  mesh: THREE.InstancedMesh | null = null;
  private cap = 0;
  private filled = false;
  private color!: THREE.InstancedBufferAttribute;
  private mat!: THREE.InstancedBufferAttribute;
  private round!: THREE.InstancedBufferAttribute;
  private shape!: THREE.InstancedBufferAttribute;

  constructor(
    private parent: THREE.Object3D,
    private base: THREE.BufferGeometry,
    private material: THREE.Material,
    private kind: Kind,
    private list: InstanceList,
    private isStatic: boolean,
    private flat: boolean,
  ) {}

  private alloc(n: number) {
    const old = this.mesh;
    if (old) {
      this.parent.remove(old);
      old.geometry.dispose();
      old.dispose();
    }
    const cap = (this.cap = Math.max(16, Math.ceil(n * 1.5)));
    const geo = new THREE.BufferGeometry();
    geo.setIndex(this.base.index);
    for (const k of ['position', 'normal', 'uv']) geo.setAttribute(k, this.base.getAttribute(k));
    const attr = (name: string, size: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
      if (!this.isStatic) a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    if (this.kind !== 'glass') this.color = attr('iColor', 4);
    if (this.kind === 'lit') {
      this.mat = attr('iMat', 4);
      this.round = attr('iRound', 4);
    }
    if (this.kind === 'glow') this.shape = attr('iShape', 1);
    const mesh = (this.mesh = new THREE.InstancedMesh(geo, this.material, cap));
    if (!this.isStatic) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; // instances move every frame and the layer spans the whole floor
    mesh.castShadow = this.kind === 'lit' && !this.flat;
    mesh.receiveShadow = this.kind === 'lit';
    if (this.kind !== 'lit') mesh.userData.noAO = true;
    this.parent.add(mesh);
  }

  sync(cam: CameraState) {
    if (this.isStatic && this.filled) return;
    const n = this.list.count;
    if (!n) {
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    if (n > this.cap) this.alloc(n);
    const mesh = this.mesh!, d = this.list.data, M = mesh.instanceMatrix.array as Float32Array;
    const glow = this.kind === 'glow', lit = this.kind === 'lit';
    const C = this.kind === 'glass' ? null : (this.color.array as Float32Array);
    const [rx, ry, rz] = cam.right, [ux, uy, uz] = cam.up, [vx, vy, vz] = cam.viewDir;
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE, m = i * 16;
      const hx = Math.max(d[o + 16] * 0.5, 1e-5), hy = Math.max(d[o + 17] * 0.5, 1e-5);
      // flat quads keep a unit third axis so their normal stays defined
      const hz = this.flat ? 1 : Math.max(d[o + 18] * 0.5, 1e-5);
      if (glow && d[o + 26] > 0.5) {
        // billboard: faces the camera, only the position comes from the instance
        M[m] = rx * hx; M[m + 1] = ry * hx; M[m + 2] = rz * hx; M[m + 3] = 0;
        M[m + 4] = ux * hy; M[m + 5] = uy * hy; M[m + 6] = uz * hy; M[m + 7] = 0;
        M[m + 8] = vx; M[m + 9] = vy; M[m + 10] = vz; M[m + 11] = 0;
      } else {
        M[m] = d[o] * hx; M[m + 1] = d[o + 1] * hx; M[m + 2] = d[o + 2] * hx; M[m + 3] = 0;
        M[m + 4] = d[o + 4] * hy; M[m + 5] = d[o + 5] * hy; M[m + 6] = d[o + 6] * hy; M[m + 7] = 0;
        M[m + 8] = d[o + 8] * hz; M[m + 9] = d[o + 9] * hz; M[m + 10] = d[o + 10] * hz; M[m + 11] = 0;
      }
      M[m + 12] = d[o + 12]; M[m + 13] = d[o + 13]; M[m + 14] = d[o + 14]; M[m + 15] = 1;
      if (C) {
        const c = i * 4;
        C[c] = d[o + 20]; C[c + 1] = d[o + 21]; C[c + 2] = d[o + 22];
        C[c + 3] = glow ? d[o + 23] : d[o + 28]; // glows carry opacity, lit parts their emissive strength
      }
      if (lit) {
        const c = i * 4, T = this.mat.array as Float32Array, R = this.round.array as Float32Array;
        T[c] = d[o + 25]; T[c + 1] = d[o + 26]; T[c + 2] = d[o + 29]; T[c + 3] = d[o + 30];
        R[c] = hx; R[c + 1] = hy; R[c + 2] = hz; R[c + 3] = d[o + 24];
      } else if (glow) (this.shape.array as Float32Array)[i] = d[o + 27];
    }
    mesh.count = n;
    mesh.visible = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (C) this.color.needsUpdate = true;
    if (lit) this.mat.needsUpdate = this.round.needsUpdate = true;
    else if (glow) this.shape.needsUpdate = true;
    this.filled = true;
  }
}

export class LayerDraw {
  readonly group = new THREE.Group();
  /** Tunables shared by every layer material. */
  readonly uniforms = {
    uTimeI: { value: 0 },
    uEmissiveI: { value: 0.7 },
    uScreenI: { value: 1.7 },
    uNumPLI: { value: 0 },
    uPLPosI: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()) },
    uPLColI: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3()) },
    uGain: { value: 0.75 },
  };
  private slots: Slot[] = [];
  private v = new THREE.Vector3();

  constructor(layers: LayerSet) {
    const geos = [boxMesh(), roundedBoxMesh(2), sphereMesh(18, 12), cylinderMesh(18), quadMesh()].map(toGeometry);
    const lit = [false, true].map((rounded) => this.litMaterial(rounded));
    // Unlit and mid-toned on purpose. Blending happens in linear light, where even a tenth of a bright pane more than
    // doubles the brightness of anything dark behind it: lit or near-white glass hazed over the shaded CEO corner.
    // A grey-blue pane tints what is behind it slightly instead, which is how a partition reads in daylight.
    const glass = new THREE.MeshBasicMaterial({ color: '#6f8796', transparent: true, opacity: 0.1, depthWrite: false });
    const glow = new THREE.ShaderMaterial({
      uniforms: { uGain: this.uniforms.uGain },
      vertexShader: GLOW_VERT,
      fragmentShader: GLOW_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    });
    const add = (layer: Layer, kind: Kind, isStatic: boolean) => {
      for (const id of Object.values(GEOM)) {
        const material = kind === 'lit' ? lit[id === GEOM.rbox ? 1 : 0] : kind === 'glass' ? glass : glow;
        this.slots.push(new Slot(this.group, geos[id], material, kind, layer.get(id), isStatic, id === GEOM.quad));
      }
    };
    add(layers.staticOpaque, 'lit', true);
    add(layers.opaque, 'lit', false);
    add(layers.staticGlass, 'glass', true);
    add(layers.glow, 'glow', false);
  }

  private litMaterial(rounded: boolean) {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.66, metalness: 0 });
    if (rounded) mat.defines = { ...mat.defines, LAYER_ROUNDED: '' };
    mat.onBeforeCompile = (sh) => {
      for (const k of ['uTimeI', 'uEmissiveI', 'uScreenI', 'uNumPLI', 'uPLPosI', 'uPLColI'] as const) sh.uniforms[k] = this.uniforms[k];
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <beginnormal_vertex>', VERT_NORMAL)
        .replace('#include <begin_vertex>', VERT_BEGIN);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMISSIVE);
    };
    mat.customProgramCacheKey = () => 'articode-layer';
    return mat;
  }

  /** Copies this frame's instances to the GPU. `view` is the camera's world → view matrix. */
  update(cam: CameraState, view: THREE.Matrix4, lights: PointLight[], time: number) {
    for (const s of this.slots) s.sync(cam);
    const u = this.uniforms, n = Math.min(lights.length, MAX_LIGHTS);
    u.uTimeI.value = time;
    u.uNumPLI.value = n;
    for (let i = 0; i < n; i++) {
      const l = lights[i];
      this.v.set(l.pos[0], l.pos[1], l.pos[2]).applyMatrix4(view);
      u.uPLPosI.value[i].set(this.v.x, this.v.y, this.v.z, l.radius);
      u.uPLColI.value[i].set(l.color[0], l.color[1], l.color[2]);
    }
  }
}
