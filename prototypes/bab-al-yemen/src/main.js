// Bab Al-Yemen concept prototype: one procedural scene, three art directions, six camera set-ups.
// Phase-1 visual study only. It does not replace the app's engine and is not shipped in the app bundle.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HQ, buildBackdrop, buildCity } from '../../../src/world/city.js';

const qs = new URLSearchParams(location.search);
const QUALITY = qs.get('q') === 'low' ? 'low' : 'high';
const HIGH = QUALITY === 'high';
// diagnostics: ?ao=0 ?bloom=0 ?shadow=0 ?post=0 ?px=0.75 switch off one stage each, to see what a frame costs
const OFF = (k) => qs.get(k) === '0';
const FREEZE = Number(qs.get('freeze') || 0);
// ?bench=1 reads one pixel back after each frame, which waits for the GPU: real render time, not the browser's frame pacing
const BENCH = qs.get('bench') === '1';
const benchPx = new Uint8Array(4);
let benchMs = 0, benchN = 0; // stop after N frames (used when capturing stills)
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- art directions
const CONCEPTS = {
  golden: {
    name: 'التصور ١ — واقعية سينمائية دافئة',
    note: 'الساعة الذهبية، كاميرا منظورية، ظلال طويلة وضباب دافئ. أقرب ما يكون إلى التصوير السينمائي.',
    shot: 'gate',
    sunDir: [-0.72, 0.3, 0.42], sunColor: '#ffc487', sun: 4.4,
    hemiSky: '#9db7e0', hemiGround: '#b89472', hemi: 1.0,
    skyTop: '#3f6fb5', skyHorizon: '#f6c79a', skySun: '#ffd9a0', skyGlow: 1,
    fog: '#e6bd92', fogDensity: 0.0038, ridges: ['#b08f88', '#d2b29b'],
    exposure: 1.0, win: 0.5, qam: 0.35, shop: 0.9, signs: 0.05, logo: 0.25, lantern: 0, room: 10, qamIn: 1.3, winDay: 0.9, caustic: 0.55,
    bloom: 0.16, bloomThreshold: 0.92, ao: 1.0, sat: 1.06, contrast: 1.06, tilt: 0, vig: 0.3, tint: [1.02, 1.0, 0.97], stars: 0,
  },
  diorama: {
    name: 'التصور ٢ — مجسّم معماري مصقول',
    note: 'ضوء صباحي نظيف، كاميرا Isometric، عمق ميدان مصغّر. امتداد طبيعي لهوية المكتب الحالية.',
    shot: 'diorama',
    sunDir: [0.46, 0.76, 0.44], sunColor: '#fff2df', sun: 3.5,
    hemiSky: '#cfe0ff', hemiGround: '#c8b08a', hemi: 1.05,
    skyTop: '#5b93d6', skyHorizon: '#dbe8f2', skySun: '#fff6e0', skyGlow: 0.6,
    fog: '#dfe6ea', fogDensity: 0.0014, ridges: ['#a9a7b0', '#c9cdd6'],
    exposure: 1.0, win: 0, qam: 0.15, shop: 0.6, signs: 0, logo: 0.1, lantern: 0, room: 8, qamIn: 1.1, winDay: 0.9, caustic: 0.5,
    bloom: 0.04, bloomThreshold: 0.95, ao: 1.25, sat: 1.12, contrast: 1.03, tilt: 1, vig: 0.12, tint: [1, 1, 1], stars: 0,
  },
  night: {
    name: 'التصور ٣ — ليل القمريات',
    note: 'الساعة الزرقاء، ضوء دافئ من القمريات والمحلات والفوانيس. هوية ليلية تربط التراث بالتقنية دون نيون.',
    shot: 'souq',
    sunDir: [-0.35, 0.55, 0.5], sunColor: '#8fa8ff', sun: 0.95,
    hemiSky: '#33457d', hemiGround: '#231c18', hemi: 0.9,
    skyTop: '#070d26', skyHorizon: '#3b3768', skySun: '#c8d4ff', skyGlow: 0.35,
    fog: '#141a33', fogDensity: 0.0052, ridges: ['#161a36', '#232a4c'],
    exposure: 1.05, win: 1.15, qam: 1.0, shop: 1.5, signs: 0.5, logo: 0.9, lantern: 46, room: 22, qamIn: 0.25, winDay: 0.06, caustic: 0.05,
    bloom: 0.3, bloomThreshold: 0.86, ao: 0.9, sat: 1.08, contrast: 1.08, tilt: 0, vig: 0.42, tint: [0.98, 1.0, 1.05], stars: 0.9,
  },
};

// ---------------------------------------------------------------- camera set-ups (brief §7)
const OFFICE = [HQ.cx, HQ.y0 + 0.6, HQ.cz];
const SHOTS = {
  gate: { label: 'باب اليمن', pos: [-9, 2.1, 40], tgt: [0.4, 6.2, 0], fov: 40, sh: 90, drift: [0.03, 0.004, -0.12] },
  souq: { label: 'شارع السوق', pos: [0.4, 1.75, -6.5], tgt: [1.8, 4.6, -40], fov: 58, sh: 70, drift: [0.01, 0, -0.14] },
  hq: { label: 'مقر ArtiCode', pos: [-4.2, 10.7, -47.5], tgt: [11.5, 9.5, -22], fov: 52, sh: 70, drift: [0.04, 0.01, 0.1] },
  city: { label: 'نظرة عامة', pos: [82, 60, 74], tgt: [4, 6, -30], fov: 36, sh: 130, drift: [-0.25, 0, -0.05] },
  diorama: { label: 'مجسّم الحي', ortho: 31, dir: [0.6, 0.56, 0.57], tgt: [7, 5, -12], sh: 100 },
  office: { label: 'المكتب Isometric', ortho: 12, dir: [0.575, 0.581, -0.575], tgt: OFFICE, sh: 30, cut: true },
};
const TOUR = ['gate', 'souq', 'hq', 'office'];

// ---------------------------------------------------------------- renderer + scene
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, HIGH ? 2 : 1) * Number(qs.get('px') || 1));
renderer.shadowMap.enabled = !OFF('shadow');
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.info.autoReset = false;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#e6bd92', 0.004);
const city = buildCity(scene, { low: !HIGH });
const back = buildBackdrop(scene);

const sun = new THREE.DirectionalLight('#ffffff', 3);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(HIGH ? 4096 : 2048);
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.07;
sun.shadow.radius = 2.5;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 700;
const hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1);
scene.add(sun, sun.target, hemi);

const persp = new THREE.PerspectiveCamera(42, 1, 0.3, 4000);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1500);
let cam = persp;
const controls = new OrbitControls(persp, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = 1.9;
controls.minDistance = 2;
controls.maxDistance = 420;

// ---------------------------------------------------------------- post-processing
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, uTilt: { value: 0 }, uFocus: { value: 0.5 }, uSat: { value: 1 }, uContrast: { value: 1 }, uVig: { value: 0.2 }, uTint: { value: new THREE.Vector3(1, 1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uTilt, uFocus, uSat, uContrast, uVig; uniform vec3 uTint; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      if (uTilt > 0.001) {
        // miniature / tilt-shift: blur grows away from a horizontal focus band
        float b = smoothstep(0.2, 0.5, abs(vUv.y - uFocus)) * uTilt * 5.0;
        vec3 acc = c.rgb;
        for (int i = 0; i < 16; i++) {
          float a = float(i) * 2.399963, r = sqrt((float(i) + 0.5) / 16.0);
          acc += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * b * uTexel).rgb;
        }
        c.rgb = acc / 17.0;
      }
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      c.rgb = (c.rgb - 0.18) * uContrast + 0.18;
      c.rgb *= uTint;
      vec2 q = vUv - 0.5;
      c.rgb *= 1.0 - dot(q, q) * uVig * 1.6;
      gl_FragColor = vec4(max(c.rgb, 0.0), c.a);
    }`,
};

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: HIGH ? 4 : 0 }));
const renderPass = new RenderPass(scene, persp);
const aoParams = { radius: 1.1, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: HIGH ? 14 : 8, screenSpaceRadius: false };
const gtao = { persp: new GTAOPass(scene, persp, 4, 4, undefined, aoParams), ortho: new GTAOPass(scene, ortho, 4, 4, undefined, aoParams) };
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.6, 0.9);
const grade = new ShaderPass(GradeShader);
composer.addPass(renderPass);
composer.addPass(gtao.persp);
composer.addPass(gtao.ortho);
composer.addPass(bloom);
composer.addPass(grade);
composer.addPass(new OutputPass());
bloom.enabled = !OFF('bloom');

// ---------------------------------------------------------------- state
let concept = CONCEPTS.golden, conceptId = 'golden', shotId = 'gate', cutaway = false, userMoved = false;
let tween = null, tourAt = -1, tourIdx = 0, fogDensity = 0.004;
const sunDir = new THREE.Vector3(), v3 = new THREE.Vector3();
const C = (h) => new THREE.Color(h);

function applyConcept(id, keepShot = false) {
  conceptId = CONCEPTS[id] ? id : 'golden';
  concept = CONCEPTS[conceptId];
  const p = concept;
  sunDir.set(...p.sunDir).normalize();
  sun.color.set(p.sunColor);
  sun.intensity = p.sun;
  hemi.color.set(p.hemiSky);
  hemi.groundColor.set(p.hemiGround);
  hemi.intensity = p.hemi;
  const su = back.sky.material.uniforms;
  su.uTop.value.set(p.skyTop);
  su.uHorizon.value.set(p.skyHorizon);
  su.uSun.value.set(p.skySun);
  su.uGlow.value = p.skyGlow;
  su.uSunDir.value.copy(sunDir);
  scene.fog.color.set(p.fog);
  fogDensity = p.fogDensity;
  back.ridges.forEach((m, i) => m.material.color.set(p.ridges[i]));
  back.stars.material.opacity = p.stars;
  renderer.toneMappingExposure = p.exposure;
  const g = city.glow, set = (list, v) => list.forEach((m) => (m.emissiveIntensity = v));
  set(g.win, p.win);
  set(g.qam, p.qam);
  set(g.shop, p.shop);
  set(g.signs, p.signs);
  set(g.logo, p.logo);
  set(g.qamIn, p.qamIn);
  set(g.winDay, p.winDay);
  g.caustic.forEach((m) => (m.opacity = p.caustic));
  // Every point light is evaluated for every pixel, so lights that are off are removed from the shader entirely.
  city.lanterns.forEach((l, i) => {
    l.intensity = p.lantern;
    l.visible = p.lantern > 0 && (HIGH || i % 2 === 0);
  });
  city.roomLights.forEach((l) => (l.intensity = p.room));
  bloom.strength = p.bloom;
  bloom.threshold = p.bloomThreshold;
  gtao.persp.blendIntensity = gtao.ortho.blendIntensity = p.ao;
  const u = grade.uniforms;
  u.uSat.value = p.sat;
  u.uContrast.value = p.contrast;
  u.uVig.value = p.vig;
  u.uTint.value.set(...p.tint);
  $('cname').textContent = p.name;
  $('cnote').textContent = p.note;
  document.querySelectorAll('[data-concept]').forEach((b) => b.classList.toggle('on', b.dataset.concept === conceptId));
  if (!keepShot) setShot(p.shot, true);
  else setShot(shotId, true);
}

function fitOrtho(size) {
  const a = renderer.domElement.clientWidth / Math.max(1, renderer.domElement.clientHeight);
  // keep the subject framed in portrait as well as landscape
  const h = a < 1 ? size / Math.max(a, 0.5) * 0.62 : size;
  ortho.top = h;
  ortho.bottom = -h;
  ortho.left = -h * a;
  ortho.right = h * a;
  ortho.zoom = 1;
  ortho.updateProjectionMatrix();
}

function useCamera(next) {
  cam = next;
  controls.object = cam;
  renderPass.camera = cam;
  gtao.persp.enabled = cam === persp && !OFF('ao');
  gtao.ortho.enabled = cam === ortho && !OFF('ao');
}

function setShot(id, snap = false) {
  const s = SHOTS[id];
  if (!s) return;
  shotId = id;
  userMoved = false;
  cutaway = !!s.cut;
  city.hq.front.visible = city.hq.top.visible = !cutaway;
  city.setCutaway(cutaway ? 1 : 0); // bit 0 = the houses towards the north-east camera
  city.roomLights.forEach((l, i) => (l.visible = cutaway && (HIGH || i < 2)));
  grade.uniforms.uTilt.value = s.ortho ? Math.max(concept.tilt, id === 'diorama' ? 0.55 : 0) * (id === 'office' ? 0.55 : 1) : 0;
  document.querySelectorAll('[data-shot]').forEach((b) => b.classList.toggle('on', b.dataset.shot === id));
  const tgt = new THREE.Vector3(...s.tgt);
  if (s.ortho) {
    useCamera(ortho);
    fitOrtho(s.ortho);
    ortho.position.copy(tgt).addScaledVector(v3.set(...s.dir).normalize(), 400);
    controls.target.copy(tgt);
    tween = null;
    fade();
  } else {
    const from = cam === persp && !snap ? { pos: persp.position.clone(), tgt: controls.target.clone(), fov: persp.fov } : null;
    useCamera(persp);
    if (from) tween = { from, to: { pos: new THREE.Vector3(...s.pos), tgt, fov: s.fov }, t: 0, dur: 2.6 };
    else {
      persp.position.set(...s.pos);
      persp.fov = s.fov;
      persp.updateProjectionMatrix();
      controls.target.copy(tgt);
      tween = null;
      fade();
    }
  }
  placeSun(tgt, s.sh);
}

function placeSun(tgt, half) {
  sun.target.position.copy(tgt);
  sun.position.copy(tgt).addScaledVector(sunDir, 300);
  const c = sun.shadow.camera;
  c.left = c.bottom = -half;
  c.right = c.top = half;
  c.updateProjectionMatrix();
}

function fade() {
  if (FREEZE) return; // stills must not catch the cross-fade
  const f = $('fade');
  f.style.transition = 'none';
  f.style.opacity = '1';
  requestAnimationFrame(() => {
    f.style.transition = 'opacity .55s ease';
    f.style.opacity = '0';
  });
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  if (!HIGH) {
    const k = renderer.getPixelRatio() / 2; // balanced preset: ambient occlusion at half resolution
    gtao.persp.setSize(w * k, h * k);
    gtao.ortho.setSize(w * k, h * k);
  }
  persp.aspect = w / h;
  persp.updateProjectionMatrix();
  if (cam === ortho) fitOrtho(SHOTS[shotId].ortho ?? 30);
  const pr = renderer.getPixelRatio();
  grade.uniforms.uTexel.value.set(1 / (w * pr), 1 / (h * pr)).multiplyScalar((h * pr) / 1080);
}
window.addEventListener('resize', resize);
controls.addEventListener('start', () => {
  userMoved = true;
  tween = null;
  tourAt = -1;
});

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let fps = 60, frames = 0, statAt = 0;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function frame() {
  if (!FREEZE || frames + 1 < FREEZE) requestAnimationFrame(frame);
  const dt = FREEZE ? 1 / 30 : Math.min(0.05, clock.getDelta()), t = FREEZE ? frames / 30 : clock.elapsedTime;
  fps += (1 / Math.max(dt, 1e-3) - fps) * Math.min(1, dt * 2);
  city.people.update(dt, t);
  const k = city.core;
  k.r1.rotation.y = t * 0.7;
  k.r2.rotation.y = -t * 0.5;
  k.glyph.rotation.set(-0.5, Math.PI / 4, t * 0.15, 'YXZ');
  k.orb.scale.setScalar(1 + Math.sin(t * 2.2) * 0.08);
  const fp = city.flag.geometry.attributes.position;
  for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(fp.getX(i) * 2.2 - t * 4) * 0.09 * (fp.getX(i) + 1.2));
  fp.needsUpdate = true;

  if (tween) {
    tween.t = Math.min(1, tween.t + dt / tween.dur);
    const e = ease(tween.t);
    persp.position.lerpVectors(tween.from.pos, tween.to.pos, e);
    controls.target.lerpVectors(tween.from.tgt, tween.to.tgt, e);
    persp.fov = tween.from.fov + (tween.to.fov - tween.from.fov) * e;
    persp.updateProjectionMatrix();
    if (tween.t >= 1) tween = null;
  } else if (!userMoved && cam === persp && SHOTS[shotId].drift) {
    // slow cinematic push while nobody is steering
    const d = SHOTS[shotId].drift;
    persp.position.x += d[0] * dt;
    persp.position.y += d[1] * dt;
    persp.position.z += d[2] * dt;
  } else if (!userMoved && cam === ortho) {
    const s = SHOTS[shotId], a = Math.sin(t * 0.12) * 0.06;
    v3.set(...s.dir).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    ortho.position.set(...s.tgt).addScaledVector(v3, 400);
  }
  if (tourAt >= 0 && t - tourAt > 7) {
    tourAt = t;
    tourIdx = (tourIdx + 1) % TOUR.length;
    setShot(TOUR[tourIdx]);
    userMoved = false;
  }
  controls.update();
  if (cam === persp && persp.position.y < 0.5) persp.position.y = 0.5;
  scene.fog.density = cam === ortho ? 0 : fogDensity; // an orthographic camera sits far away, so distance fog would wash it out
  renderer.info.reset();
  const t0 = performance.now();
  if (OFF('post')) renderer.render(scene, cam);
  else composer.render(dt);
  if (BENCH) {
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, benchPx);
    if (frames > 20) {
      benchMs += performance.now() - t0;
      benchN++;
    }
  }
  frames++;
  if (FREEZE || t - statAt > 0.5) {
    statAt = t;
    const i = renderer.info.render;
    $('stats').textContent = `${fps.toFixed(0)} FPS · ${i.calls} draw calls · ${(i.triangles / 1e6).toFixed(2)}M مثلث · ${city.people.count} شخصية · ${QUALITY === 'high' ? 'جودة عالية' : 'جودة متوازنة'}`;
    window.__proto.stats = { fps, calls: i.calls, triangles: i.triangles, people: city.people.count, quality: QUALITY, ms: benchN ? benchMs / benchN : 0 };
  }
}

// ---------------------------------------------------------------- UI
document.querySelectorAll('[data-concept]').forEach((b) => b.addEventListener('click', () => applyConcept(b.dataset.concept, true)));
document.querySelectorAll('[data-shot]').forEach((b) => b.addEventListener('click', () => {
  tourAt = -1;
  setShot(b.dataset.shot);
}));
$('tour').addEventListener('click', () => {
  tourIdx = 0;
  tourAt = clock.elapsedTime;
  setShot(TOUR[0], true);
});
$('hide').addEventListener('click', () => document.body.classList.add('clean'));
window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H' || e.key === 'Escape') document.body.classList.toggle('clean');
});
$('quality').textContent = HIGH ? 'تبديل إلى جودة متوازنة' : 'تبديل إلى جودة عالية';
$('quality').addEventListener('click', () => {
  const p = new URLSearchParams(location.search);
  p.set('q', HIGH ? 'low' : 'high');
  p.set('concept', conceptId);
  p.set('shot', shotId);
  location.search = p.toString();
});
if (qs.get('ui') === '0') document.body.classList.add('clean');

const dbg = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
if (OFF('city')) city.group.visible = false; // baseline: sky only
window.__proto = { setShot, applyConcept, stats: null, ready: false, frames: () => frames, renderer, gpu: dbg ? renderer.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown' };
resize();
applyConcept(qs.get('concept') || 'golden', false);
if (qs.get('shot')) setShot(qs.get('shot'), true);
resize();
frame();
requestAnimationFrame(() => requestAnimationFrame(() => (window.__proto.ready = true)));
