import { boxMesh, cylinderMesh, quadMesh, roundedBoxMesh, sphereMesh, type MeshData } from './geometry';
import { mat4, type Mat4, type Vec3 } from './math';
import { MAIN_FRAG, MAIN_VERT, MAX_POINT_LIGHTS, SHADOW_FRAG, SHADOW_VERT } from './shaders';

export const GEOM = { box: 0, rbox: 1, sphere: 2, cyl: 3, quad: 4 } as const;
export type GeomId = (typeof GEOM)[keyof typeof GEOM];
export const MAT = { std: 0, screen: 1, glass: 2, floor: 3, tex: 4, glow: 5, window: 6 } as const;

const STRIDE = 32; // floats per instance
const GEOM_COUNT = 5;

/** CPU-side instance list for one geometry. */
export class InstanceList {
  data: Float32Array;
  count = 0;
  constructor(cap = 64) {
    this.data = new Float32Array(cap * STRIDE);
  }
  clear() {
    this.count = 0;
  }
  private grow() {
    const n = new Float32Array(this.data.length * 2);
    n.set(this.data);
    this.data = n;
  }
  push(
    m: Mat4,
    sx: number, sy: number, sz: number,
    color: Vec3, alpha: number,
    radius: number, material: number, p1: number, p2: number,
    emissive: number, seed: number, activity: number,
  ) {
    if ((this.count + 1) * STRIDE > this.data.length) this.grow();
    const d = this.data, o = this.count * STRIDE;
    d.set(m, o);
    d[o + 16] = sx; d[o + 17] = sy; d[o + 18] = sz; d[o + 19] = 0;
    d[o + 20] = color[0]; d[o + 21] = color[1]; d[o + 22] = color[2]; d[o + 23] = alpha;
    d[o + 24] = radius; d[o + 25] = material; d[o + 26] = p1; d[o + 27] = p2;
    d[o + 28] = emissive; d[o + 29] = seed; d[o + 30] = activity; d[o + 31] = 0;
    this.count++;
  }
}

/** A set of instance lists (one per geometry) uploaded together. */
export class Layer {
  lists: InstanceList[] = Array.from({ length: GEOM_COUNT }, () => new InstanceList());
  dirty = true;
  constructor(public readonly isStatic: boolean) {}
  clear() {
    for (const l of this.lists) l.clear();
    this.dirty = true;
  }
  get(g: GeomId) {
    return this.lists[g];
  }
}

export interface TexturedQuad {
  tex: WebGLTexture;
  m: Mat4;
  w: number;
  h: number;
  tint: Vec3;
  alpha: number;
  emissive: number;
}

export interface CameraState {
  viewProj: Mat4;
  right: Vec3;
  up: Vec3;
  viewDir: Vec3; // from scene toward camera
}

export interface PointLight {
  pos: Vec3;
  radius: number;
  color: Vec3; // linear, premultiplied by intensity
}

interface GpuGeom {
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  count: number;
  rounded: boolean;
}

interface GpuLayerGeom {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  cap: number;
}

export class Renderer {
  gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private shadowProg: WebGLProgram;
  private uni: Record<string, WebGLUniformLocation | null> = {};
  private sUni: Record<string, WebGLUniformLocation | null> = {};
  private geoms: GpuGeom[] = [];
  private gpuLayers = new Map<Layer, GpuLayerGeom[]>();
  private shadowFbo!: WebGLFramebuffer;
  private shadowTex!: WebGLTexture;
  private shadowSize = 2048;
  private lightVP = mat4.create();
  private aniso: number = 0;
  private anisoExt: any = null;
  private quadLayer = new Layer(false);
  width = 1;
  height = 1;

  // lighting environment
  lightDir: Vec3 = [0.45, 0.85, 0.28];
  lightColor: Vec3 = [1.55, 1.38, 1.18];
  sky: Vec3 = [0.2, 0.24, 0.36];
  ground: Vec3 = [0.09, 0.075, 0.08];
  alert = 0;
  sceneCenter: Vec3 = [0, 0, 0];
  sceneRadius = 22;

  constructor(public canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 غير مدعوم في هذا المتصفح');
    this.gl = gl;
    this.prog = this.program(MAIN_VERT, MAIN_FRAG);
    this.shadowProg = this.program(SHADOW_VERT, SHADOW_FRAG);
    for (const n of ['uViewProj', 'uRound', 'uCamRight', 'uCamUp', 'uShadow', 'uLightVP', 'uLightDir', 'uLightColor', 'uSky', 'uGround', 'uViewDir', 'uTime', 'uShadowTexel', 'uNumPL', 'uPLPos', 'uPLCol', 'uTex', 'uAlert'])
      this.uni[n] = gl.getUniformLocation(this.prog, n);
    for (const n of ['uViewProj', 'uRound', 'uCamRight', 'uCamUp']) this.sUni[n] = gl.getUniformLocation(this.shadowProg, n);

    const meshes: MeshData[] = [boxMesh(), roundedBoxMesh(2), sphereMesh(18, 12), cylinderMesh(18), quadMesh()];
    this.geoms = meshes.map((m) => this.uploadMesh(m));

    // shadow map
    this.shadowTex = gl.createTexture()!;
    this.shadowFbo = gl.createFramebuffer()!;
    this.allocShadow(this.shadowSize);

    this.anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');
    if (this.anisoExt) this.aniso = Math.min(8, gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT));
  }

  setShadowSize(n: number) {
    if (n === this.shadowSize) return;
    this.gl.deleteTexture(this.shadowTex);
    this.shadowTex = this.gl.createTexture()!;
    this.allocShadow(n);
  }

  private allocShadow(size: number) {
    const gl = this.gl;
    this.shadowSize = size;
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private program(vs: string, fs: string) {
    const gl = this.gl;
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
    return p;
  }

  private uploadMesh(m: MeshData): GpuGeom {
    const gl = this.gl;
    const n = m.positions.length / 3;
    const inter = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
      inter.set(m.positions.subarray(i * 3, i * 3 + 3), i * 8);
      inter.set(m.normals.subarray(i * 3, i * 3 + 3), i * 8 + 3);
      inter.set(m.uvs.subarray(i * 2, i * 2 + 2), i * 8 + 6);
    }
    const vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, inter, gl.STATIC_DRAW);
    const ibo = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);
    return { vbo, ibo, count: m.indices.length, rounded: m.rounded };
  }

  private gpuFor(layer: Layer): GpuLayerGeom[] {
    let g = this.gpuLayers.get(layer);
    if (g) return g;
    const gl = this.gl;
    g = this.geoms.map((geom) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, geom.vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geom.ibo);
      const buf = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, 64 * STRIDE * 4, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 8; i++) {
        gl.enableVertexAttribArray(3 + i);
        gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
        gl.vertexAttribDivisor(3 + i, 1);
      }
      gl.bindVertexArray(null);
      return { vao, buf, cap: 64 };
    });
    this.gpuLayers.set(layer, g);
    return g;
  }

  private upload(layer: Layer) {
    const g = this.gpuFor(layer);
    if (!layer.dirty) return g;
    const gl = this.gl;
    layer.lists.forEach((list, i) => {
      const lg = g[i];
      gl.bindBuffer(gl.ARRAY_BUFFER, lg.buf);
      const need = list.count;
      if (need > lg.cap) {
        lg.cap = Math.max(need, lg.cap * 2);
        gl.bufferData(gl.ARRAY_BUFFER, lg.cap * STRIDE * 4, layer.isStatic ? gl.STATIC_DRAW : gl.DYNAMIC_DRAW);
      }
      if (need > 0) gl.bufferSubData(gl.ARRAY_BUFFER, 0, list.data, 0, need * STRIDE);
    });
    layer.dirty = !layer.isStatic;
    return g;
  }

  createTexture(source: TexImageSource, mip = true): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    this.updateTexture(t, source, mip);
    return t;
  }

  updateTexture(t: WebGLTexture, source: TexImageSource, mip = true) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (mip) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (this.anisoExt) gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, this.aniso);
    } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }

  resize(cssW: number, cssH: number, dpr: number) {
    const w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.width = w;
    this.height = h;
  }

  private computeLightVP() {
    const [lx, ly, lz] = this.lightDir;
    const c = this.sceneCenter, r = this.sceneRadius;
    const view = mat4.create();
    mat4.lookAt(view, [c[0] + lx * 40, c[1] + ly * 40, c[2] + lz * 40], c, [0, 1, 0]);
    const proj = mat4.create();
    mat4.ortho(proj, -r, r, -r * 0.8, r * 0.8, 1, 90);
    mat4.multiply(this.lightVP, proj, view);
  }

  private drawLayer(layer: Layer, shadow: boolean, onlyGeom?: number) {
    const gl = this.gl;
    const g = this.upload(layer);
    const roundLoc = shadow ? this.sUni.uRound : this.uni.uRound;
    for (let i = 0; i < GEOM_COUNT; i++) {
      if (onlyGeom !== undefined && i !== onlyGeom) continue;
      const count = layer.lists[i].count;
      if (!count) continue;
      gl.uniform1f(roundLoc, this.geoms[i].rounded ? 1 : 0);
      gl.bindVertexArray(g[i].vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.geoms[i].count, gl.UNSIGNED_SHORT, 0, count);
    }
  }

  skipShadows = false;

  render(
    cam: CameraState,
    layers: { opaque: Layer[]; glass: Layer[]; glow: Layer[] },
    quads: TexturedQuad[],
    lights: PointLight[],
    time: number,
  ) {
    const gl = this.gl;
    this.computeLightVP();

    // --- shadow pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if (this.skipShadows) layers = { ...layers, opaque: layers.opaque };
    gl.useProgram(this.shadowProg);
    gl.uniformMatrix4fv(this.sUni.uViewProj, false, this.lightVP);
    gl.uniform3fv(this.sUni.uCamRight, cam.right);
    gl.uniform3fv(this.sUni.uCamUp, cam.up);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    if (!this.skipShadows) for (const l of layers.opaque) this.drawLayer(l, true);

    // --- main pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    const u = this.uni;
    gl.uniformMatrix4fv(u.uViewProj, false, cam.viewProj);
    gl.uniform3fv(u.uCamRight, cam.right);
    gl.uniform3fv(u.uCamUp, cam.up);
    gl.uniformMatrix4fv(u.uLightVP, false, this.lightVP);
    const ld = this.lightDir, ll = Math.hypot(ld[0], ld[1], ld[2]);
    gl.uniform3f(u.uLightDir, ld[0] / ll, ld[1] / ll, ld[2] / ll);
    gl.uniform3fv(u.uLightColor, this.lightColor);
    gl.uniform3fv(u.uSky, this.sky);
    gl.uniform3fv(u.uGround, this.ground);
    gl.uniform3fv(u.uViewDir, cam.viewDir);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uAlert, this.alert);
    gl.uniform1f(u.uShadowTexel, 1 / this.shadowSize);
    const n = Math.min(lights.length, MAX_POINT_LIGHTS);
    const pp = new Float32Array(MAX_POINT_LIGHTS * 4), pc = new Float32Array(MAX_POINT_LIGHTS * 4);
    for (let i = 0; i < n; i++) {
      pp.set([...lights[i].pos, lights[i].radius], i * 4);
      pc.set([...lights[i].color, 0], i * 4);
    }
    gl.uniform1i(u.uNumPL, n);
    gl.uniform4fv(u.uPLPos, pp);
    gl.uniform4fv(u.uPLCol, pc);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(u.uShadow, 0);
    gl.uniform1i(u.uTex, 1);

    for (const l of layers.opaque) this.drawLayer(l, false);

    // --- transparent: glass
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const l of layers.glass) this.drawLayer(l, false);

    // --- textured quads (signage)
    gl.activeTexture(gl.TEXTURE1);
    const ql = this.quadLayer;
    for (const q of quads) {
      ql.clear();
      ql.get(GEOM.quad).push(q.m, q.w, q.h, 0.0001, q.tint, q.alpha, 0, MAT.tex, 0, 0, q.emissive, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, q.tex);
      this.drawLayer(ql, false, GEOM.quad);
    }
    gl.activeTexture(gl.TEXTURE0);

    // --- additive glow
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE);
    for (const l of layers.glow) this.drawLayer(l, false);

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
