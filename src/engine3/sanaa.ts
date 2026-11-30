// Three.js render layer for the Bab Al-Yemen world.
// The office stays where the engine has always had it (floor at y = 0, 26 x 20 m around the origin); the old city is
// built around it. Simulation, camera maths, picking and UI projection are untouched: this file only draws.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { IsoCamera } from '../engine/camera';
import type { QuadSlot } from '../engine/office';
import type { PointLight } from '../engine/renderer';
import { BOX_FRAME, DIAGONALS, OFFICE_IN_CITY, buildCity } from '../world/city';
import { buildOfficeShell } from '../world/shell';
import { LayerDraw, type LayerSet } from './layers';

export type Quality = 'high' | 'balanced';

/** Morning light of the approved "architectural diorama" concept. Directions are in city space. */
const LOOK = {
  sunDir: [0.46, 0.76, 0.44],
  sunColor: '#fff2df',
  sun: 3.5,
  hemiSky: '#cfe0ff',
  hemiGround: '#c8b08a',
  hemi: 1.05,
  ground: '#b59c78',
  glow: { win: 0, qam: 0.15, shop: 0.6, signs: 0, logo: 0.1, qamIn: 1.1, winDay: 0.9 },
  caustic: 0.5,
  ao: 1.25,
  sat: 1.1,
  contrast: 1.03,
  vig: 0.1,
};

/** Above this zoom (half-height of the view in metres) the building is shown whole, below it the office is opened up. */
const EXTERIOR_IN = 23.5, EXTERIOR_OUT = 21.5;

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, uTilt: { value: 0 }, uFocus: { value: 0.5 }, uSat: { value: 1 }, uContrast: { value: 1 }, uVig: { value: 0.1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uTilt, uFocus, uSat, uContrast, uVig; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      if (uTilt > 0.001) {
        // miniature look: blur grows away from a horizontal focus band
        float b = smoothstep(0.24, 0.5, abs(vUv.y - uFocus)) * uTilt * 5.0;
        vec3 acc = c.rgb;
        for (int i = 0; i < 12; i++) {
          float a = float(i) * 2.399963, r = sqrt((float(i) + 0.5) / 12.0);
          acc += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * b * uTexel).rgb;
        }
        c.rgb = acc / 13.0;
      }
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      c.rgb = (c.rgb - 0.18) * uContrast + 0.18;
      vec2 q = vUv - 0.5;
      c.rgb *= 1.0 - dot(q, q) * uVig * 1.6;
      gl_FragColor = vec4(max(c.rgb, 0.0), c.a);
    }`,
};

export interface SanaaQuad {
  slot: QuadSlot;
  source: HTMLCanvasElement;
}

export class SanaaRenderer {
  gl: WebGL2RenderingContext;
  three: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1400);
  width = 1;
  height = 1;
  /** 0..1 red incident tint, driven by the engine like the classic renderer's */
  alert = 0;
  /** true while the camera is far enough out that the building is shown closed */
  exterior = false;
  /** last frame's draw statistics (for the performance scripts) */
  stats = { calls: 0, triangles: 0, people: 0 };

  private city: ReturnType<typeof buildCity>;
  private layers: LayerDraw;
  private sun = new THREE.DirectionalLight(LOOK.sunColor, LOOK.sun);
  private hemi = new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, LOOK.hemi);
  private sunDir = new THREE.Vector3();
  private quads = new Map<string, THREE.CanvasTexture>();
  private quality: Quality = 'balanced';
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;
  private scale = 1;

  private composer: EffectComposer | null = null;
  private gtao: GTAOPass | null = null;
  private grade: ShaderPass | null = null;

  /** surface relief maps, switched off in the balanced preset: they cost three texture reads on every pixel */
  private relief: { mat: THREE.MeshStandardMaterial; map: THREE.Texture }[] = [];
  private lowDetail: boolean | null = null;
  private mask = -1;
  private shadowKey = '';
  private frameNo = 0;
  private base = { sun: new THREE.Color(LOOK.sunColor), sky: new THREE.Color(LOOK.hemiSky) };
  private v = new THREE.Vector3();
  private lightRight = new THREE.Vector3();
  private lightUp = new THREE.Vector3();

  constructor(public canvas: HTMLCanvasElement, layers: LayerSet, quads: SanaaQuad[]) {
    const r = (this.three = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }));
    this.gl = r.getContext() as WebGL2RenderingContext;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1;
    r.info.autoReset = false;
    this.scene.background = new THREE.Color(LOOK.ground);

    // the city moves, the office does not: world space is the engine's office space
    const at = OFFICE_IN_CITY;
    const officeToCity = new THREE.Matrix4().compose(new THREE.Vector3(at.x, at.y, at.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, at.ry, 0)), new THREE.Vector3(1, 1, 1));
    BOX_FRAME.value.copy(officeToCity);
    const cityRoot = new THREE.Group();
    cityRoot.matrixAutoUpdate = false;
    cityRoot.matrix.copy(officeToCity).invert();
    cityRoot.matrixWorldNeedsUpdate = true;
    this.scene.add(cityRoot);
    this.city = buildCity(cityRoot, { app: true });
    this.stats.people = this.city.people.count;
    this.scene.add(buildOfficeShell(this.city.M));

    const g = this.city.glow, look = LOOK.glow;
    const lit = (list: { emissiveIntensity: number }[], v: number) => list.forEach((m) => (m.emissiveIntensity = v));
    lit(g.win, look.win);
    lit(g.qam, look.qam);
    lit(g.shop, look.shop);
    lit(g.signs, look.signs);
    lit(g.logo, look.logo);
    lit(g.qamIn, look.qamIn);
    lit(g.winDay, look.winDay);
    g.caustic.forEach((m: THREE.Material) => (m.opacity = LOOK.caustic));

    this.layers = new LayerDraw(layers);
    this.scene.add(this.layers.group);

    // the engine's signage: the two logos and the live meeting-room display
    const plane = new THREE.PlaneGeometry(1, 1);
    for (const { slot, source } of quads) {
      const tex = new THREE.CanvasTexture(source);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      this.quads.set(slot.key, tex);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: slot.key !== 'meeting', color: new THREE.Color().setScalar(slot.key === 'meeting' ? 1.5 : 1.25) });
      const m = new THREE.Mesh(plane, mat);
      m.matrixAutoUpdate = false;
      m.matrix.fromArray(slot.m).scale(new THREE.Vector3(slot.w, slot.h, 1));
      m.matrixWorldNeedsUpdate = true;
      m.userData.noAO = true;
      this.scene.add(m);
    }

    this.sunDir.set(...(LOOK.sunDir as [number, number, number])).normalize().transformDirection(cityRoot.matrix);
    const s = this.sun.shadow;
    this.sun.castShadow = true;
    s.bias = -0.0003;
    s.normalBias = 0.07;
    s.radius = 2.5;
    s.camera.near = 1;
    s.camera.far = 700;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    // basis of the light's view, used to move the shadow map in whole texels
    const m = new THREE.Matrix4().lookAt(this.sunDir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    this.lightRight.setFromMatrixColumn(m, 0);
    this.lightUp.setFromMatrixColumn(m, 1);
    const seen = new Set<THREE.Material>();
    this.scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!mat || Array.isArray(mat) || seen.has(mat)) return;
      seen.add(mat);
      if (mat.bumpMap) this.relief.push({ mat, map: mat.bumpMap });
    });
    this.setQuality('balanced');
  }

  /** Replaces the picture on one of the engine's signs (logo redraw after fonts load, meeting screen every tick). */
  updateQuad(key: string, source?: HTMLCanvasElement) {
    const t = this.quads.get(key);
    if (!t) return;
    if (source) t.image = source;
    t.needsUpdate = true;
  }

  setQuality(q: Quality, scale = this.scale) {
    if (q === this.quality && scale === this.scale && this.sun.shadow.map) return;
    this.quality = q;
    this.scale = scale;
    const size = q === 'high' ? 4096 : 2048, s = this.sun.shadow;
    if (s.mapSize.x !== size) {
      s.mapSize.setScalar(size);
      s.map?.dispose();
      s.map = null;
    }
    this.shadowKey = '';
    const low = q !== 'high';
    if (low !== this.lowDetail) {
      this.lowDetail = low;
      for (const { mat, map } of this.relief) {
        mat.bumpMap = low ? null : map;
        if (mat.map) {
          mat.map.anisotropy = low ? 2 : 8;
          mat.map.needsUpdate = true;
        }
        mat.needsUpdate = true;
      }
    }
    if (q === 'high' && !this.composer) this.buildComposer();
    this.resize(this.cssW, this.cssH, this.dpr);
  }

  private buildComposer() {
    const composer = (this.composer = new EffectComposer(this.three, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })));
    const gtao = (this.gtao = new GTAOPass(this.scene, this.cam, 4, 4));
    gtao.updateGtaoMaterial({ radius: 1.1, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 8, screenSpaceRadius: false });
    gtao.blendIntensity = LOOK.ao;
    // glows, glass and signs must not write into the occlusion pre-pass, or they would cast "contact shadows" in mid-air
    const g = gtao as unknown as { _overrideVisibility(): void; _visibilityCache: THREE.Object3D[] };
    const hide = g._overrideVisibility.bind(gtao);
    g._overrideVisibility = () => {
      hide();
      this.scene.traverse((o) => {
        if (o.userData.noAO && o.visible) {
          o.visible = false;
          g._visibilityCache.push(o);
        }
      });
    };
    // no bloom pass: in daylight it changed nothing visible and cost several full-screen blurs
    const grade = (this.grade = new ShaderPass(GradeShader));
    grade.uniforms.uSat.value = LOOK.sat;
    grade.uniforms.uContrast.value = LOOK.contrast;
    grade.uniforms.uVig.value = LOOK.vig;
    composer.addPass(new RenderPass(this.scene, this.cam));
    composer.addPass(gtao);
    composer.addPass(grade);
    composer.addPass(new OutputPass());
  }

  resize(cssW: number, cssH: number, dpr: number) {
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = dpr;
    const high = this.quality === 'high';
    // a pixel budget keeps the cost bounded on large or high-density screens
    const budget = (high ? 2.5e6 : 1.5e6) * this.scale;
    const pr = Math.max(0.5, Math.min(dpr, high ? 1.5 : 1, Math.sqrt(budget / Math.max(1, cssW * cssH))));
    this.three.setPixelRatio(pr);
    this.three.setSize(cssW, cssH, false);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(cssW, cssH);
      this.gtao?.setSize((cssW * pr) / 2, (cssH * pr) / 2); // occlusion at half resolution
      this.grade?.uniforms.uTexel.value.set(1 / (cssW * pr), 1 / (cssH * pr)).multiplyScalar((cssH * pr) / 1080);
    }
    this.width = this.canvas.width;
    this.height = this.canvas.height;
  }

  /** Short dip to the backdrop when the building opens or closes, so walls do not pop. */
  private dip() {
    const st = this.canvas.style;
    st.transition = 'none';
    st.opacity = '0.25';
    requestAnimationFrame(() => {
      st.transition = 'opacity .5s ease';
      st.opacity = '1';
    });
  }

  private fitShadow(cam: IsoCamera) {
    const span = 1.15 * Math.hypot(cam.zoom * cam.aspect, cam.zoom / Math.sin(cam.pitch)) + 6;
    // stepped, so the map is not rescaled on every frame of a zoom
    const half = Math.pow(1.25, Math.ceil(Math.log(span) / Math.log(1.25)));
    const texel = (2 * half) / this.sun.shadow.mapSize.x, t = this.v.set(cam.target[0], 0, cam.target[2]);
    const a = Math.round(t.dot(this.lightRight) / texel) * texel, b = Math.round(t.dot(this.lightUp) / texel) * texel, c = t.dot(this.sunDir);
    const key = `${half.toFixed(1)}:${a.toFixed(3)}:${b.toFixed(3)}`;
    const moved = key !== this.shadowKey;
    if (moved) {
      this.shadowKey = key;
      const sc = this.sun.shadow.camera;
      sc.left = sc.bottom = -half;
      sc.right = sc.top = half;
      sc.updateProjectionMatrix();
      this.sun.target.position.copy(this.lightRight).multiplyScalar(a).addScaledVector(this.lightUp, b).addScaledVector(this.sunDir, c);
      this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 300);
    }
    return moved;
  }

  render(cam: IsoCamera, lights: PointLight[], time: number, dt: number) {
    const c = this.cam, d = cam.dir(), t = cam.target;
    c.position.set(t[0] + d[0] * 420, t[1] + d[1] * 420, t[2] + d[2] * 420);
    c.lookAt(t[0], t[1], t[2]);
    c.top = cam.zoom;
    c.bottom = -cam.zoom;
    c.right = cam.zoom * cam.aspect;
    c.left = -c.right;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();

    // open the building up for close views, show it whole from afar
    const exterior = cam.zoom > (this.exterior ? EXTERIOR_OUT : EXTERIOR_IN);
    // which diagonals the camera comes from, in city space (office x, z -> city z, -x)
    const hl = Math.hypot(d[0], d[2]) || 1, cx = d[2] / hl, cz = -d[0] / hl;
    // Nothing has to be cut away while the office is off screen: a close look at the plaza or the street
    // keeps the gate and every house, whichever way the camera faces.
    const officeInView = Math.hypot(t[0], t[2]) < 17 + cam.zoom * Math.max(1, cam.aspect) * 1.25;
    const cut = !exterior && officeInView;
    let mask = 0;
    if (cut) DIAGONALS.forEach(([dx, dz], k) => {
      if ((cx * dx + cz * dz) / Math.SQRT2 > 0.42) mask |= 1 << k;
    });
    const gate = !cut || cz < 0.3;
    let changed = false;
    if (exterior !== this.exterior || this.mask < 0) {
      if (this.mask >= 0) this.dip();
      this.exterior = exterior;
      this.city.hq.front.visible = this.city.hq.top.visible = exterior;
      changed = true;
    }
    if (mask !== this.mask || gate !== this.city.gate.visible) {
      this.mask = mask;
      this.city.setCutaway(mask);
      this.city.gate.visible = gate;
      changed = true;
    }

    this.city.people.update(dt, time);
    const fp = this.city.flag.geometry.attributes.position;
    for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(fp.getX(i) * 2.2 - time * 4) * 0.09 * (fp.getX(i) + 1.2));
    fp.needsUpdate = true;

    this.layers.update(cam.state, c.matrixWorldInverse, lights, time);

    // incident tint: the same shift towards red that the classic shader applies, done on the light instead
    const a = this.alert * 0.6;
    const tint = (base: THREE.Color, out: THREE.Color) => out.setRGB(base.r * (1 + 0.25 * a), base.g * (1 - 0.45 * a), base.b * (1 - 0.45 * a));
    tint(this.base.sun, this.sun.color);
    tint(this.base.sky, this.hemi.color);

    // shadows: people move every frame, but the map only has to follow at a rate the eye cannot tell apart
    const moved = this.fitShadow(cam);
    if (moved || changed || this.frameNo % 2 === 0) this.three.shadowMap.needsUpdate = true;
    this.frameNo++;

    if (this.grade) this.grade.uniforms.uTilt.value = exterior ? 0.7 : 0.3;
    this.three.info.reset();
    if (this.composer && this.quality === 'high') this.composer.render(dt);
    else this.three.render(this.scene, c);
    this.stats.calls = this.three.info.render.calls;
    this.stats.triangles = this.three.info.render.triangles;
  }

  dispose() {
    this.composer?.dispose();
    this.three.dispose();
  }
}
