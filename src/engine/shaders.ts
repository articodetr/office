export const MAX_POINT_LIGHTS = 16;

const VERT_COMMON = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in vec4 iM0;
layout(location=4) in vec4 iM1;
layout(location=5) in vec4 iM2;
layout(location=6) in vec4 iM3;
layout(location=7) in vec4 iSize;
layout(location=8) in vec4 iColor;
layout(location=9) in vec4 iParams;   // radius, material, p1, p2
layout(location=10) in vec4 iExtra;   // emissive, seed, activity, spare
uniform mat4 uViewProj;
uniform float uRound;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUV;
out vec3 vLocal;
flat out vec4 vColor;
flat out vec4 vParams;
flat out vec4 vExtra;
flat out vec3 vSize;
void main() {
  mat4 M = mat4(iM0, iM1, iM2, iM3);
  vec3 h = iSize.xyz * 0.5;
  int mat = int(iParams.y + 0.5);
  vColor = iColor; vParams = iParams; vExtra = iExtra; vSize = iSize.xyz; vUV = aUV; vLocal = aPos;
  if (mat == 5 && iParams.z > 0.5) {
    vec3 c = M[3].xyz;
    vec3 wp = c + uCamRight * aPos.x * h.x + uCamUp * aPos.y * h.y;
    vWorld = wp; vNormal = vec3(0.0, 1.0, 0.0);
    gl_Position = uViewProj * vec4(wp, 1.0);
    return;
  }
  vec3 p; vec3 n;
  if (uRound > 0.5) {
    float r = min(iParams.x, min(h.x, min(h.y, h.z)));
    p = aPos * (h - vec3(r)) + aNormal * r;
    n = aNormal;
  } else {
    p = aPos * h;
    n = normalize(aNormal / max(h, vec3(1e-4)));
  }
  vec4 wp = M * vec4(p, 1.0);
  vWorld = wp.xyz;
  vNormal = mat3(M) * n;
  gl_Position = uViewProj * wp;
}`;

export const MAIN_VERT = VERT_COMMON;
export const SHADOW_VERT = VERT_COMMON;
export const SHADOW_FRAG = /* glsl */ `#version 300 es
precision mediump float;
void main() {}`;

export const MAIN_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DShadow;
#define MAX_PL ${MAX_POINT_LIGHTS}
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUV;
in vec3 vLocal;
flat in vec4 vColor;
flat in vec4 vParams;
flat in vec4 vExtra;
flat in vec3 vSize;
uniform sampler2DShadow uShadow;
uniform mat4 uLightVP;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uViewDir;
uniform float uTime;
uniform float uShadowTexel;
uniform int uNumPL;
uniform vec4 uPLPos[MAX_PL];
uniform vec4 uPLCol[MAX_PL];
uniform sampler2D uTex;
uniform float uAlert;   // 0..1 red incident tint
out vec4 outColor;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash1(float n) { return fract(sin(n) * 43758.5453); }

vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

float shadowAt(vec3 wp, vec3 n) {
  vec4 lp = uLightVP * vec4(wp + n * 0.035, 1.0);
  vec3 c = lp.xyz / lp.w * 0.5 + 0.5;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float d = c.z - 0.0012;
  vec2 o = vec2(uShadowTexel * 0.9);
  float s = texture(uShadow, vec3(c.xy, d)) * 2.0;
  s += texture(uShadow, vec3(c.xy + vec2(o.x, o.y), d));
  s += texture(uShadow, vec3(c.xy + vec2(-o.x, o.y), d));
  s += texture(uShadow, vec3(c.xy + vec2(o.x, -o.y), d));
  s += texture(uShadow, vec3(c.xy + vec2(-o.x, -o.y), d));
  return s / 6.0;
}

vec3 lighting(vec3 albedo, vec3 N, float sh, float specAmt) {
  float ndl = max(dot(N, uLightDir), 0.0);
  vec3 hemi = mix(uGround, uSky, N.y * 0.5 + 0.5);
  vec3 col = albedo * (hemi + uLightColor * ndl * sh);
  vec3 H = normalize(uLightDir + uViewDir);
  col += uLightColor * pow(max(dot(N, H), 0.0), 42.0) * specAmt * sh;
  for (int i = 0; i < MAX_PL; i++) {
    if (i >= uNumPL) break;
    vec3 d = uPLPos[i].xyz - vWorld;
    float dist = length(d) + 1e-4;
    float att = clamp(1.0 - dist / uPLPos[i].w, 0.0, 1.0);
    att *= att;
    float nd = max(dot(N, d / dist), 0.0) * 0.75 + 0.25;
    col += albedo * uPLCol[i].rgb * att * nd;
  }
  float rim = pow(1.0 - max(dot(N, uViewDir), 0.0), 3.0);
  col += uSky * rim * 0.22;
  return col;
}

// ---------- procedural monitor content ----------
vec3 codeScreen(vec2 uv, float seed, float act, vec3 accent) {
  vec3 bg = vec3(0.012, 0.018, 0.04);
  float rows = 13.0;
  float scroll = uTime * act * 1.6;
  float y = (1.0 - uv.y) * rows + scroll;
  float line = floor(y);
  float fy = fract(y);
  float indent = floor(hash1(line * 3.1 + seed) * 4.0) * 0.06;
  float len = 0.2 + hash1(line * 7.7 + seed) * 0.6;
  float x = uv.x - 0.06 - indent;
  float onLine = step(0.28, fy) * step(fy, 0.72) * step(0.0, x) * step(x, len);
  float tok = floor(x * 9.0 + hash1(line) * 3.0);
  float tsel = hash1(tok * 1.7 + line * 0.3 + seed);
  vec3 c1 = accent;
  vec3 c2 = vec3(0.95, 0.55, 0.85);
  vec3 c3 = vec3(0.98, 0.85, 0.45);
  vec3 c4 = vec3(0.7, 0.78, 0.9);
  vec3 tc = tsel < 0.3 ? c1 : tsel < 0.5 ? c2 : tsel < 0.65 ? c3 : c4;
  float gap = step(0.12, fract(x * 9.0 + hash1(line) * 3.0));
  vec3 col = bg + tc * onLine * gap * (0.55 + 0.45 * act);
  // gutter
  col += vec3(0.1, 0.13, 0.2) * step(uv.x, 0.035);
  // cursor
  float cl = floor(rows * 0.6);
  float cur = step(abs(y - scroll - cl - 0.5), 0.3) * step(abs(uv.x - 0.06 - len * 0.6), 0.012) * step(0.5, fract(uTime * 1.8));
  col += accent * cur * act;
  return col;
}

vec3 designScreen(vec2 uv, float seed, float act, vec3 accent) {
  vec3 col = vec3(0.07, 0.06, 0.1);
  // artboard
  vec2 a = abs(uv - vec2(0.5, 0.52));
  float board = step(a.x, 0.36) * step(a.y, 0.4);
  col = mix(col, vec3(0.93, 0.92, 0.96), board);
  // header bar
  col = mix(col, accent, board * step(0.82, uv.y) * step(uv.y, 0.9));
  // cards
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 c = vec2(0.26 + fi * 0.24, 0.5);
    vec2 d = abs(uv - c);
    float card = step(d.x, 0.09) * step(d.y, 0.17);
    vec3 cc = mix(accent, vec3(0.55, 0.45, 0.95), hash1(fi + seed));
    col = mix(col, cc * 0.85 + 0.1, card * board);
  }
  // moving cursor
  vec2 cp = vec2(0.5 + 0.25 * sin(uTime * 1.3 + seed), 0.45 + 0.2 * cos(uTime * 0.9 + seed));
  float cur = smoothstep(0.03, 0.0, length(uv - cp));
  col = mix(col, vec3(1.0), cur * act);
  // side palette
  col = mix(col, vec3(0.16, 0.15, 0.22), step(uv.x, 0.1));
  return col;
}

vec3 chartScreen(vec2 uv, float seed, float act, vec3 accent) {
  vec3 col = vec3(0.02, 0.025, 0.05);
  // grid
  col += vec3(0.05, 0.06, 0.1) * step(fract(uv.y * 6.0), 0.04);
  // bars
  float bx = floor(uv.x * 10.0);
  float bh = 0.15 + hash1(bx + seed) * 0.45 + 0.1 * sin(uTime * act * 2.0 + bx);
  float bar = step(uv.y, bh) * step(0.2, fract(uv.x * 10.0)) * step(fract(uv.x * 10.0), 0.8) * step(0.08, uv.y);
  col = mix(col, accent * 0.7, bar);
  // trend line
  float t = uv.x;
  float ly = 0.35 + 0.4 * t + 0.06 * sin(t * 14.0 + seed + uTime * act);
  float line = smoothstep(0.025, 0.0, abs(uv.y - ly));
  col = mix(col, vec3(1.0, 0.86, 0.5), line);
  return col;
}

vec3 tableScreen(vec2 uv, float seed, float act, vec3 accent) {
  vec3 col = vec3(0.02, 0.03, 0.05);
  float rows = 8.0;
  float y = (1.0 - uv.y) * rows;
  float r = floor(y);
  float fy = fract(y);
  float row = step(0.15, fy) * step(fy, 0.85);
  col += vec3(0.05, 0.07, 0.1) * row;
  float hl = step(abs(r - floor(mod(uTime * act * 1.2 + seed, rows))), 0.1);
  col += accent * 0.25 * hl * row * act;
  // cells
  float cx = fract(uv.x * 4.0);
  float cell = step(0.1, cx) * step(cx, 0.1 + 0.6 * hash1(r * 4.0 + floor(uv.x * 4.0) + seed)) * step(0.35, fy) * step(fy, 0.65);
  col += mix(vec3(0.6, 0.7, 0.8), accent, step(0.75, uv.x)) * cell * 0.6;
  // header
  col = mix(col, accent * 0.6, step(rows - 1.0, (uv.y) * rows));
  return col;
}

vec3 dashScreen(vec2 uv, float seed, float act, vec3 accent) {
  vec3 col = vec3(0.025, 0.03, 0.06);
  vec2 g = fract(uv * vec2(3.0, 2.0));
  vec2 id = floor(uv * vec2(3.0, 2.0));
  float tile = step(0.06, g.x) * step(g.x, 0.94) * step(0.08, g.y) * step(g.y, 0.92);
  col += vec3(0.06, 0.08, 0.13) * tile;
  float k = hash(id + seed);
  float bar = step(g.x, 0.15 + 0.75 * fract(k + uTime * act * 0.15)) * step(0.2, g.y) * step(g.y, 0.32) * step(0.12, g.x);
  col += accent * bar * tile;
  float dot1 = smoothstep(0.12, 0.08, length(g - vec2(0.75, 0.68)));
  col += mix(accent, vec3(1.0, 0.8, 0.4), k) * dot1 * tile * 0.8;
  return col;
}

vec3 screenContent(vec2 uv, float kind, float seed, float act, vec3 accent) {
  vec3 c;
  if (kind < 0.5) c = codeScreen(uv, seed, act, accent);
  else if (kind < 1.5) c = designScreen(uv, seed, act, accent);
  else if (kind < 2.5) c = chartScreen(uv, seed, act, accent);
  else if (kind < 3.5) c = tableScreen(uv, seed, act, accent);
  else c = dashScreen(uv, seed, act, accent);
  // scanline + vignette
  vec2 q = uv - 0.5;
  float vig = 1.0 - dot(q, q) * 1.2;
  c *= vig * (0.92 + 0.08 * sin(uv.y * 240.0));
  return c * (0.55 + 0.45 * act);
}

vec3 windowSky(vec2 uv, float seed) {
  vec3 top = vec3(0.012, 0.016, 0.05);
  vec3 hor = vec3(0.16, 0.07, 0.24);
  vec3 col = mix(hor, top, smoothstep(0.0, 0.9, uv.y));
  // stars
  vec2 sg = floor(uv * vec2(60.0, 30.0));
  float st = step(0.985, hash(sg + seed)) * smoothstep(0.35, 0.8, uv.y);
  col += vec3(0.8, 0.85, 1.0) * st * (0.6 + 0.4 * sin(uTime * 2.0 + sg.x));
  // skyline
  float bx = floor(uv.x * 14.0 + seed * 3.0);
  float bh = 0.12 + hash1(bx * 1.3 + seed) * 0.33;
  float bld = step(uv.y, bh);
  vec3 bcol = vec3(0.03, 0.035, 0.07);
  col = mix(col, bcol, bld);
  vec2 wg = fract(uv * vec2(14.0 * 4.0, 48.0));
  vec2 wid = floor(uv * vec2(14.0 * 4.0, 48.0));
  float lit = step(0.62, hash(wid + seed)) * step(0.3, wg.x) * step(wg.x, 0.7) * step(0.3, wg.y) * step(wg.y, 0.75);
  col += vec3(1.0, 0.75, 0.4) * lit * bld * step(uv.y, bh - 0.02) * 0.7;
  return col;
}

vec3 floorPattern(vec3 base) {
  vec2 p = vWorld.xz;
  vec2 tile = floor(p / 1.0);
  vec2 f = fract(p / 1.0);
  float v = hash(tile) * 0.06 - 0.03;
  float line = 1.0 - (smoothstep(0.0, 0.02, f.x) * smoothstep(1.0, 0.98, f.x) * smoothstep(0.0, 0.02, f.y) * smoothstep(1.0, 0.98, f.y));
  return base * (1.0 + v) * (1.0 - line * 0.22);
}

void main() {
  int mat = int(vParams.y + 0.5);
  vec3 N = normalize(vNormal);
  vec3 albedo = vColor.rgb;
  float emissive = vExtra.x;

  if (mat == 5) {
    vec2 q = vUV * 2.0 - 1.0;
    float r = length(q);
    float shape = vParams.w;
    float a;
    if (shape < 0.5) a = exp(-r * r * 3.2) * smoothstep(1.0, 0.7, r);
    else if (shape < 1.5) a = exp(-pow((r - 0.78) * 8.0, 2.0)) * smoothstep(1.0, 0.9, r);
    else if (shape < 2.5) { vec2 e = smoothstep(vec2(1.0), vec2(0.25), abs(q)); a = e.x * e.y; }
    else { a = smoothstep(0.08, 0.0, abs(r - 0.6)) + exp(-r * r * 8.0) * 0.6; }
    a *= vColor.a;
    outColor = vec4(vColor.rgb * a, a * 0.6);
    return;
  }
  if (mat == 4) {
    vec4 t = texture(uTex, vUV);
    vec3 c = t.rgb * vColor.rgb * (1.0 + emissive);
    outColor = vec4(c, t.a * vColor.a);
    return;
  }

  vec3 col;
  float alpha = 1.0;
  if (mat == 1) {
    col = screenContent(vUV, vParams.z, vExtra.y, vExtra.z, vColor.rgb) * (1.0 + emissive);
  } else if (mat == 6) {
    col = windowSky(vUV, vExtra.y);
  } else {
    float sh = shadowAt(vWorld, N);
    if (mat == 3) albedo = floorPattern(albedo);
    col = lighting(albedo, N, sh, mat == 3 ? 0.18 : 0.3);
    float ao = mix(0.6, 1.0, smoothstep(0.0, 0.5, vWorld.y - vParams.w));
    col *= mix(1.0, ao, 1.0 - abs(N.y));
    col += albedo * emissive;
    if (mat == 2) {
      float fres = pow(1.0 - abs(dot(N, uViewDir)), 2.0);
      vec3 l = abs(vLocal);
      float edge = max(step(0.985, l.x), step(0.985, l.y));
      col = mix(vColor.rgb * 0.6 + uSky * 0.35, vec3(0.75, 0.9, 1.0), edge * 0.6) + fres * 0.15;
      float sweep = smoothstep(0.08, 0.0, abs(fract(vLocal.x * 0.5 + vLocal.y * 0.35 + 0.15) - 0.5)) * 0.08;
      col += sweep;
      alpha = clamp(vColor.a + fres * 0.18 + edge * 0.35, 0.0, 1.0);
    }
  }
  col = mix(col, col * vec3(1.25, 0.55, 0.55) + vec3(0.06, 0.0, 0.0), uAlert * 0.6);
  col = aces(col * 1.08);
  col = pow(col, vec3(1.0 / 2.2));
  outColor = vec4(col, alpha);
}`;
