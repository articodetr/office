// Procedural canvas textures for the Bab Al-Yemen concept prototype.
// Everything is drawn in code, so there are no third-party image assets and no licences to track.
import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mk = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
};

function toTex(c, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function vary(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
const grey = (v) => `rgb(${v | 0},${v | 0},${v | 0})`;

function speckle(g, w, h, R, n, colors, maxS, alpha) {
  g.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(R() * colors.length) | 0];
    const s = 1 + R() * maxS;
    g.fillRect(R() * w, R() * h, s, s);
  }
  g.globalAlpha = 1;
}

/** Sana'ani burnt brick: thin courses, mud mortar. 512px = 2m. */
export function brickTex() {
  const R = rng(7), S = 512, [c, g] = mk(S, S), [b, h] = mk(S, S);
  g.fillStyle = '#6b5443';
  g.fillRect(0, 0, S, S);
  h.fillStyle = grey(70);
  h.fillRect(0, 0, S, S);
  const bh = 16, bw = 64;
  for (let row = 0; row < S / bh; row++) {
    const off = (row % 2) * (bw / 2);
    for (let x = -bw; x < S + bw; x += bw) {
      const p = R();
      g.fillStyle = vary(p < 0.14 ? '#a98a68' : p < 0.26 ? '#765c45' : '#8f7256', 0.86 + R() * 0.3);
      g.fillRect(x + off + 1, row * bh + 1, bw - 2, bh - 2);
      h.fillStyle = grey(185 + R() * 60);
      h.fillRect(x + off + 1, row * bh + 1, bw - 2, bh - 2);
    }
  }
  speckle(g, S, S, R, 3000, ['#caa57f', '#583b2b', '#dcc7a8'], 2, 0.2);
  for (let i = 0; i < 26; i++) {
    const x = R() * S, gr = g.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, 'rgba(232,214,186,0.16)');
    gr.addColorStop(1, 'rgba(232,214,186,0)');
    g.fillStyle = gr;
    g.fillRect(x, 0, 6 + R() * 16, S);
  }
  return { map: toTex(c), bump: toTex(b, false) };
}

/** Ground-storey ashlar: dark basalt mixed with pale tuff, light pointing. 512px = 3m. */
export function stoneTex() {
  const R = rng(19), S = 512, [c, g] = mk(S, S), [b, h] = mk(S, S);
  g.fillStyle = '#a79c88';
  g.fillRect(0, 0, S, S);
  h.fillStyle = grey(60);
  h.fillRect(0, 0, S, S);
  const rows = 8, rh = S / rows;
  for (let r = 0; r < rows; r++) {
    let x = -R() * 80;
    while (x < S) {
      const w = 70 + R() * 80, p = R();
      const col = p < 0.5 ? '#4b4845' : p < 0.78 ? '#6a645c' : '#8d8372';
      for (const dx of [0, S, -S]) {
        g.fillStyle = vary(col, 0.85 + R() * 0.3);
        g.fillRect(x + dx + 2, r * rh + 2, w - 4, rh - 4);
        h.fillStyle = grey(170 + R() * 70);
        h.fillRect(x + dx + 2, r * rh + 2, w - 4, rh - 4);
      }
      x += w;
    }
  }
  speckle(g, S, S, R, 2600, ['#2f2d2b', '#b9ad98', '#7a7268'], 3, 0.22);
  return { map: toTex(c), bump: toTex(b, false) };
}

/** White gypsum plaster (qudad / juss). */
export function plasterTex() {
  const R = rng(3), S = 256, [c, g] = mk(S, S);
  g.fillStyle = '#f1ebdd';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) {
    g.globalAlpha = 0.05 + R() * 0.06;
    g.fillStyle = R() < 0.5 ? '#d9cdb6' : '#ffffff';
    g.beginPath();
    g.ellipse(R() * S, R() * S, 12 + R() * 46, 8 + R() * 30, R() * 3, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
  speckle(g, S, S, R, 900, ['#cdbfa6', '#ffffff'], 2, 0.25);
  return { map: toTex(c) };
}

/** Rammed mud (zabur) city wall, laid in visible horizontal lifts. 512px = 4m. */
export function mudTex() {
  const R = rng(41), S = 512, [c, g] = mk(S, S), [b, h] = mk(S, S);
  g.fillStyle = '#b08a62';
  g.fillRect(0, 0, S, S);
  h.fillStyle = grey(150);
  h.fillRect(0, 0, S, S);
  for (let r = 0; r < 8; r++) {
    g.fillStyle = vary('#b08a62', 0.9 + R() * 0.2);
    g.fillRect(0, r * 64 + 3, S, 58);
    g.fillStyle = 'rgba(70,48,30,0.5)';
    g.fillRect(0, r * 64, S, 3);
    h.fillStyle = grey(40);
    h.fillRect(0, r * 64, S, 4);
  }
  speckle(g, S, S, R, 5000, ['#d2b48a', '#8a6a48', '#e3caa2', '#6f553b'], 3, 0.25);
  speckle(h, S, S, R, 2500, [grey(90), grey(220)], 3, 0.35);
  return { map: toTex(c), bump: toTex(b, false) };
}

/** Street cobbles. 512px = 3m. */
export function cobbleTex() {
  const R = rng(57), S = 512, [c, g] = mk(S, S), [b, h] = mk(S, S);
  g.fillStyle = '#55504a';
  g.fillRect(0, 0, S, S);
  h.fillStyle = grey(70);
  h.fillRect(0, 0, S, S);
  const n = 12, cs = S / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = i * cs + (j % 2) * cs * 0.5 + (R() - 0.5) * 6, y = j * cs + (R() - 0.5) * 6;
      const w = cs - 6 - R() * 4, hh = cs - 6 - R() * 4;
      const p = R(), col = vary(p < 0.6 ? '#928a7e' : p < 0.85 ? '#a89c8a' : '#7b746b', 0.88 + R() * 0.24);
      for (const dx of [0, -S]) {
        g.fillStyle = col;
        g.beginPath();
        g.roundRect(x + dx + 3, y + 3, w, hh, 9);
        g.fill();
        const gr = h.createRadialGradient(x + dx + 3 + w / 2, y + 3 + hh / 2, 2, x + dx + 3 + w / 2, y + 3 + hh / 2, w * 0.7);
        gr.addColorStop(0, grey(235));
        gr.addColorStop(1, grey(120));
        h.fillStyle = gr;
        h.beginPath();
        h.roundRect(x + dx + 3, y + 3, w, hh, 9);
        h.fill();
      }
    }
  speckle(g, S, S, R, 2200, ['#a79c88', '#2a2724'], 2, 0.22);
  return { map: toTex(c), bump: toTex(b, false) };
}

/** Interior limestone floor tiles. 256px = 1.2m. */
export function tileTex() {
  const R = rng(77), S = 256, [c, g] = mk(S, S);
  g.fillStyle = '#b9a98f';
  g.fillRect(0, 0, S, S);
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 2; i++) {
      g.fillStyle = vary('#d8cbb3', 0.94 + R() * 0.1);
      g.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
    }
  speckle(g, S, S, R, 700, ['#c4b49a', '#efe6d4'], 3, 0.2);
  return { map: toTex(c) };
}

/** Brick-relief frieze picked out in white gypsum: 0 zigzag, 1 diamonds, 2 saw-tooth. Tile = 1.4m x 0.36m. */
export function friezeTex(kind) {
  const W = 256, H = 64, [c, g] = mk(W, H);
  g.fillStyle = '#86654a';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#f4efe4';
  g.fillStyle = '#f4efe4';
  g.lineWidth = 5;
  g.lineJoin = 'miter';
  g.fillRect(0, 0, W, 7);
  g.fillRect(0, H - 7, W, 7);
  const n = 8, s = W / n;
  g.beginPath();
  if (kind === 0) {
    for (let i = 0; i <= n; i++) g.lineTo(i * s, i % 2 ? 16 : H - 16);
    g.stroke();
    g.beginPath();
    g.lineWidth = 3;
    for (let i = 0; i <= n; i++) g.lineTo(i * s, i % 2 ? 30 : H - 6);
    g.stroke();
  } else if (kind === 1) {
    for (let i = 0; i < n / 2; i++) {
      const x = (i + 0.5) * s * 2;
      g.moveTo(x, 12);
      g.lineTo(x + s * 0.8, H / 2);
      g.lineTo(x, H - 12);
      g.lineTo(x - s * 0.8, H / 2);
      g.closePath();
    }
    g.stroke();
    for (let i = 0; i < n / 2; i++) g.fillRect((i + 0.5) * s * 2 - 4, H / 2 - 4, 8, 8);
  } else {
    for (let i = 0; i < n; i++) {
      g.moveTo(i * s + 3, H - 12);
      g.lineTo(i * s + s / 2, 14);
      g.lineTo(i * s + s - 3, H - 12);
      g.closePath();
    }
    g.fill();
  }
  return toTex(c);
}

const QAM_PALETTES = [
  ['#d92b2b', '#1f9d4a', '#f2c230', '#2456c9'],
  ['#2456c9', '#f2c230', '#d92b2b', '#22a36b'],
  ['#e0731c', '#1f9d4a', '#7a2fb5', '#f2c230'],
];

/** Qamariya: coloured glass set in carved white gypsum tracery (half-disc, upper half of the canvas). */
export function qamariyaTex(v = 0) {
  const S = 256, [c, g] = mk(S, S), cols = QAM_PALETTES[v % 3];
  const cx = S / 2, cy = S / 2, r = S / 2 - 2;
  g.fillStyle = '#f3eee2';
  g.beginPath();
  g.arc(cx, cy, r, Math.PI, 0);
  g.closePath();
  g.fill();
  g.save();
  g.beginPath();
  g.arc(cx, cy, r - 5, Math.PI, 0);
  g.closePath();
  g.clip();
  const n = 13;
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI + ((i + 0.14) * Math.PI) / n, a1 = Math.PI + ((i + 0.86) * Math.PI) / n;
    g.fillStyle = cols[i % 2 ? 3 : 2];
    g.beginPath();
    g.arc(cx, cy, r - 8, a0, a1);
    g.arc(cx, cy, r - 24, a1, a0, true);
    g.closePath();
    g.fill();
  }
  const rosette = (x, y, rad, petals, a, b, core) => {
    for (let i = 0; i < petals; i++) {
      const ang = (i / petals) * Math.PI * 2 + (v ? 0.3 : 0);
      g.fillStyle = i % 2 ? a : b;
      g.beginPath();
      g.ellipse(x + Math.cos(ang) * rad * 0.56, y + Math.sin(ang) * rad * 0.56, rad * 0.36, rad * 0.19, ang, 0, 7);
      g.fill();
    }
    g.fillStyle = core;
    g.beginPath();
    g.arc(x, y, rad * 0.2, 0, 7);
    g.fill();
  };
  rosette(cx, cy - 52, 44, 8, cols[0], cols[1], cols[2]);
  rosette(cx - 72, cy - 26, 26, 6, cols[1], cols[0], cols[3]);
  rosette(cx + 72, cy - 26, 26, 6, cols[1], cols[0], cols[3]);
  for (const [x, y, k] of [[cx - 34, cy - 12, 3], [cx + 34, cy - 12, 3], [cx - 40, cy - 78, 1], [cx + 40, cy - 78, 1]]) {
    g.fillStyle = cols[k];
    g.beginPath();
    g.ellipse(x, y, 11, 7, 0, 0, 7);
    g.fill();
  }
  g.restore();
  return toTex(c, true, false);
}

/** Timber casement window. `mode`: 'dark' (unlit glass), 'lit' (lamp behind), 'day' (seen from inside). */
export function windowTex(mode) {
  const W = 128, H = 192, [c, g] = mk(W, H);
  g.fillStyle = '#4a3020';
  g.fillRect(0, 0, W, H);
  for (const [x, y] of [[10, 10], [68, 10], [10, 100], [68, 100]]) {
    const gr = g.createLinearGradient(x, y, x + 50, y + 82);
    if (mode === 'lit') {
      gr.addColorStop(0, '#8a6c44');
      gr.addColorStop(1, '#5e4428');
    } else if (mode === 'day') {
      gr.addColorStop(0, '#dff1ff');
      gr.addColorStop(1, '#f6ead2');
    } else {
      gr.addColorStop(0, '#46535f');
      gr.addColorStop(0.45, '#1a2129');
      gr.addColorStop(1, '#333f4b');
    }
    g.fillStyle = gr;
    g.fillRect(x, y, 50, 82);
  }
  g.strokeStyle = '#2e1c12';
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, W - 3, H - 3);
  return toTex(c, true, false);
}

export function windowGlowTex() {
  const W = 128, H = 192, [c, g] = mk(W, H);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffc070';
  for (const [x, y] of [[10, 10], [68, 10], [10, 100], [68, 100]]) g.fillRect(x, y, 50, 82);
  return toTex(c, true, false);
}

/** Carved, studded Sana'ani timber door. */
export function doorTex() {
  const W = 256, H = 384, [c, g] = mk(W, H), R = rng(5);
  g.fillStyle = '#4b301f';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = vary('#5a3a25', 0.85 + R() * 0.3);
    g.fillRect(i * 32 + 1, 0, 30, H);
  }
  g.strokeStyle = '#2a190f';
  g.lineWidth = 6;
  g.strokeRect(10, 10, W - 20, H - 20);
  g.lineWidth = 3;
  for (const y of [40, 150, 260]) {
    g.strokeRect(26, y, W / 2 - 34, 90);
    g.strokeRect(W / 2 + 8, y, W / 2 - 34, 90);
    for (const x of [26 + (W / 2 - 34) / 2, W / 2 + 8 + (W / 2 - 34) / 2]) {
      g.beginPath();
      g.moveTo(x, y + 12);
      g.lineTo(x + 30, y + 45);
      g.lineTo(x, y + 78);
      g.lineTo(x - 30, y + 45);
      g.closePath();
      g.stroke();
    }
  }
  g.fillStyle = '#c9a24a';
  for (let y = 22; y < H; y += 44) for (let x = 22; x < W; x += 30) {
    g.beginPath();
    g.arc(x, y, 3.2, 0, 7);
    g.fill();
  }
  g.fillStyle = '#2a190f';
  g.fillRect(W / 2 - 3, 0, 6, H);
  return toTex(c, true, false);
}

/** Shop interior seen through its opening: shelves of jars, sacks and boxes under warm lamp light. */
export function shopTex(seed) {
  const S = 256, [c, g] = mk(S, S), R = rng(seed);
  const bg = g.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0, '#6b4424');
  bg.addColorStop(1, '#2a180d');
  g.fillStyle = bg;
  g.fillRect(0, 0, S, S);
  const items = ['#d9a441', '#b3361f', '#e8d7a6', '#3d6b4f', '#8a4a2a', '#c9772b', '#f0e6cf', '#274c8f', '#7a2f4f'];
  for (let s = 0; s < 4; s++) {
    const y = 58 + s * 50;
    g.fillStyle = '#3a2414';
    g.fillRect(0, y, S, 6);
    let x = 6;
    while (x < S - 12) {
      const w = 12 + R() * 16, h = 16 + R() * 24;
      g.fillStyle = items[(R() * items.length) | 0];
      if (R() < 0.5) g.fillRect(x, y - h, w, h);
      else {
        g.beginPath();
        g.ellipse(x + w / 2, y - h / 2, w / 2, h / 2, 0, 0, 7);
        g.fill();
      }
      x += w + 3 + R() * 6;
    }
  }
  const glow = g.createRadialGradient(S / 2, 20, 4, S / 2, 20, 150);
  glow.addColorStop(0, 'rgba(255,214,140,0.55)');
  glow.addColorStop(1, 'rgba(255,214,140,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, S, S);
  return toTex(c, true, false);
}

export function stripeTex() {
  const [c, g] = mk(64, 64);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#b9b2a6';
  g.fillRect(0, 0, 32, 64);
  return toTex(c);
}

/** Woven mafraj textile: deep red ground, black / white / saffron geometric bands. */
export function rugTex() {
  const S = 256, [c, g] = mk(S, S);
  g.fillStyle = '#9d201d';
  g.fillRect(0, 0, S, S);
  const band = (y, h, col) => {
    g.fillStyle = col;
    g.fillRect(0, y, S, h);
  };
  band(0, 10, '#161214');
  band(14, 5, '#f0e6cf');
  band(S - 10, 10, '#161214');
  band(S - 19, 5, '#f0e6cf');
  band(96, 64, '#7a1614');
  for (let i = 0; i < 8; i++) {
    const x = i * 32 + 16;
    g.fillStyle = i % 2 ? '#e8b530' : '#f0e6cf';
    g.beginPath();
    g.moveTo(x, 102);
    g.lineTo(x + 13, 128);
    g.lineTo(x, 154);
    g.lineTo(x - 13, 128);
    g.closePath();
    g.fill();
    g.fillStyle = '#161214';
    g.fillRect(x - 3, 125, 6, 6);
    g.fillStyle = '#161214';
    g.beginPath();
    g.moveTo(x - 12, 40);
    g.lineTo(x, 60);
    g.lineTo(x + 12, 40);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(x - 12, S - 40);
    g.lineTo(x, S - 60);
    g.lineTo(x + 12, S - 40);
    g.closePath();
    g.fill();
  }
  return toTex(c);
}

const AR_FONT = 'Tahoma, "Segoe UI", "Noto Sans Arabic", Arial, sans-serif';

/** Hand-painted shop board / carved plaque with Arabic lettering. */
export function signTex(text, style = 'shop', seed = 1) {
  const W = 512, H = style === 'plaque' ? 144 : 112, [c, g] = mk(W, H);
  const skins = [['#1f4a3a', '#f3e6c4'], ['#7a1f1f', '#f6e7c1'], ['#f1e6cf', '#3a2414'], ['#1f3560', '#f4e3b0'], ['#3a2414', '#e8c877']];
  const [bg, fg] = style === 'plaque' ? ['#e9dfca', '#3a2a1c'] : skins[seed % skins.length];
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(8, 8, W - 16, H - 16);
  g.lineWidth = 2;
  g.strokeRect(17, 17, W - 34, H - 34);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.direction = 'rtl';
  let size = style === 'plaque' ? 78 : 60;
  do {
    g.font = `bold ${size}px ${AR_FONT}`;
    size -= 4;
  } while (g.measureText(text).width > W - 70 && size > 20);
  g.fillText(text, W / 2, H / 2 + 3);
  return toTex(c, true, false);
}

/** ArtiCode board: walnut plate, brass rule, restrained cyan mark. */
export function logoTex() {
  const W = 1024, H = 256, [c, g] = mk(W, H);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#3b2619');
  bg.addColorStop(1, '#24160e');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#c9a24a';
  g.lineWidth = 8;
  g.strokeRect(12, 12, W - 24, H - 24);
  // mark: an eight-point star, the geometry behind most qamariya rosettes
  const mx = 150, my = H / 2;
  g.strokeStyle = '#67e8f9';
  g.lineWidth = 9;
  for (const a of [0, Math.PI / 4]) {
    g.save();
    g.translate(mx, my);
    g.rotate(a);
    g.strokeRect(-58, -58, 116, 116);
    g.restore();
  }
  g.fillStyle = '#fbbf24';
  g.beginPath();
  g.arc(mx, my, 20, 0, 7);
  g.fill();
  g.fillStyle = '#f6efe0';
  g.textBaseline = 'middle';
  g.font = 'bold 118px "Segoe UI", Arial, sans-serif';
  g.fillText('ArtiCode', 270, 108);
  g.fillStyle = '#e8c877';
  g.direction = 'rtl';
  g.textAlign = 'right';
  g.font = `bold 46px ${AR_FONT}`;
  g.fillText('آرتي كود — شركة ذكاء اصطناعي', W - 60, 198);
  return toTex(c, true, false);
}

/** Carved timber panel: eight-point stars cut into walnut boards, a brass stud at each centre. Tiles sideways. */
export function carvedTex() {
  const S = 256, [c, g] = mk(S, S), R = rng(31);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = vary('#5a3a25', 0.88 + R() * 0.2);
    g.fillRect(i * 32, 0, 32, S);
  }
  // every groove is drawn twice: the cut in shadow, then its lit edge a pixel up and left
  const cut = (draw) => {
    for (const [col, w, o] of [['#27170d', 4.5, 0], ['#8d6540', 1.4, -1.6]]) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.save();
      g.translate(o, o);
      draw();
      g.restore();
    }
  };
  const star = (x, y, r) => {
    cut(() => {
      for (const a of [0, Math.PI / 4]) {
        g.save();
        g.translate(x, y);
        g.rotate(a);
        g.strokeRect(-r, -r, 2 * r, 2 * r);
        g.restore();
      }
    });
    g.fillStyle = '#c9a24a';
    g.beginPath();
    g.arc(x, y, 4.5, 0, 7);
    g.fill();
  };
  const diamond = (x, y, r) =>
    cut(() => {
      g.beginPath();
      g.moveTo(x, y - r);
      g.lineTo(x + r, y);
      g.lineTo(x, y + r);
      g.lineTo(x - r, y);
      g.closePath();
      g.stroke();
    });
  for (const y of [70, 186]) for (const x of [64, 192]) star(x, y, 31);
  for (const y of [12, 128, 244]) for (const x of [0, 128, 256]) diamond(x, y, 15);
  g.fillStyle = '#27170d';
  g.fillRect(0, 0, S, 5);
  g.fillRect(0, S - 5, S, 5);
  return toTex(c);
}

/** Mashrabiya lattice: crossed turned-timber bars with a boss at every crossing, open (transparent) in between. */
export function latticeTex() {
  const S = 128, [c, g] = mk(S, S);
  for (const [col, w] of [['#3b2619', 13], ['#6f4d33', 6]]) {
    g.strokeStyle = col;
    g.lineWidth = w;
    for (let k = -2; k <= 2; k++) {
      g.beginPath();
      g.moveTo(k * 64, 0);
      g.lineTo(k * 64 + S, S);
      g.moveTo(k * 64 + S, 0);
      g.lineTo(k * 64, S);
      g.stroke();
    }
  }
  for (let m = 0; m <= 4; m++) for (let n = 0; n <= 4; n++) {
    if ((m + n) % 2) continue;
    g.fillStyle = '#3b2619';
    g.beginPath();
    g.arc(m * 32, n * 32, 9, 0, 7);
    g.fill();
    g.fillStyle = '#8a6240';
    g.beginPath();
    g.arc(m * 32 - 1.5, n * 32 - 1.5, 5, 0, 7);
    g.fill();
  }
  return toTex(c);
}

export function flagTex() {
  const [c, g] = mk(96, 64);
  g.fillStyle = '#ce1126';
  g.fillRect(0, 0, 96, 22);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 21, 96, 22);
  g.fillStyle = '#000000';
  g.fillRect(0, 42, 96, 22);
  return toTex(c, true, false);
}

/** Generic monitor content (tinted per department through the instance colour). */
export function dashTex() {
  const S = 256, [c, g] = mk(S, 160), R = rng(9);
  g.fillStyle = '#101826';
  g.fillRect(0, 0, S, 160);
  g.fillStyle = '#ffffff';
  g.fillRect(10, 10, 90, 10);
  for (let i = 0; i < 9; i++) {
    const h = 20 + R() * 70;
    g.globalAlpha = 0.55 + R() * 0.45;
    g.fillRect(14 + i * 26, 140 - h, 18, h);
  }
  g.globalAlpha = 0.35;
  for (let i = 0; i < 4; i++) g.fillRect(130 + (i % 2) * 58, 12 + ((i / 2) | 0) * 22, 50, 14);
  g.globalAlpha = 1;
  return toTex(c, true, false);
}

/** AI-core glyph: the qamariya rosette redrawn as light. */
export function rosetteTex() {
  const S = 512, [c, g] = mk(S, S), m = S / 2;
  g.translate(m, m);
  g.lineCap = 'round';
  const stroke = (col, w, fn) => {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    fn();
    g.stroke();
  };
  for (let k = 0; k < 2; k++) {
    g.save();
    g.rotate((k * Math.PI) / 4);
    stroke('#7fe3ff', 7, () => g.rect(-150, -150, 300, 300));
    stroke('#ffd27a', 4, () => g.rect(-96, -96, 192, 192));
    g.restore();
  }
  stroke('#7fe3ff', 5, () => g.arc(0, 0, 226, 0, 7));
  stroke('#ffd27a', 3, () => g.arc(0, 0, 60, 0, 7));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    stroke(i % 2 ? '#7fe3ff' : '#ffd27a', 3, () => {
      g.moveTo(Math.cos(a) * 60, Math.sin(a) * 60);
      g.lineTo(Math.cos(a) * 212, Math.sin(a) * 212);
    });
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(Math.cos(a) * 226, Math.sin(a) * 226, 5, 0, 7);
    g.fill();
  }
  return toTex(c, true, false);
}

/** One storey of a distant house (5.4m x 3.1m): frieze line and two qamariya windows painted on, for far level-of-detail. */
export function lodTex() {
  const S = 256, [c, g] = mk(S, S), R = rng(61);
  g.fillStyle = '#8f7256';
  g.fillRect(0, 0, S, S);
  speckle(g, S, S, R, 1800, ['#a98a68', '#765c45'], 7, 0.45);
  g.fillStyle = '#f1ebdd';
  g.fillRect(0, 0, S, 9);
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    g.moveTo(i * 16, 26);
    g.lineTo(i * 16 + 8, 10);
    g.lineTo(i * 16 + 16, 26);
  }
  g.fill();
  for (const x of [64, 192]) {
    g.fillStyle = '#f1ebdd';
    g.fillRect(x - 27, 104, 54, 118);
    g.beginPath();
    g.arc(x, 96, 29, Math.PI, 0);
    g.fill();
    g.fillStyle = '#20262d';
    g.fillRect(x - 19, 112, 38, 102);
    ['#d92b2b', '#f2c230', '#1f9d4a', '#2456c9', '#d92b2b'].forEach((col, i) => {
      g.fillStyle = col;
      g.beginPath();
      g.arc(x - 16 + i * 8, 86 - Math.sin((i / 4) * Math.PI) * 9, 3.6, 0, 7);
      g.fill();
    });
  }
  return toTex(c);
}

/** Minaret shaft: brick with white gypsum bands. */
export function minaretTex() {
  const W = 256, H = 512, [c, g] = mk(W, H), R = rng(23);
  g.fillStyle = '#916f50';
  g.fillRect(0, 0, W, H);
  speckle(g, W, H, R, 2500, ['#ab8560', '#77593f'], 6, 0.5);
  g.fillStyle = '#f3eee2';
  g.strokeStyle = '#f3eee2';
  for (const y of [40, 150, 260, 370, 470]) {
    g.fillRect(0, y, W, 9);
    g.fillRect(0, y + 44, W, 9);
    g.lineWidth = 5;
    g.beginPath();
    for (let i = 0; i <= 16; i++) g.lineTo(i * 16, y + (i % 2 ? 16 : 38));
    g.stroke();
  }
  return toTex(c);
}
