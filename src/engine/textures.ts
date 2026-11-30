// Canvas-drawn textures: ArtiCode neon logo + live meeting-room display.
const FONT_LATIN = '"Space Grotesk", "IBM Plex Sans Arabic", "Segoe UI", system-ui, sans-serif';
const FONT_AR = '"IBM Plex Sans Arabic", "Segoe UI", "Noto Sans Arabic", "DejaVu Sans", system-ui, sans-serif';

function mark(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, sanaa = false) {
  // Stylised "A" built from two strokes + code chevron
  const g = ctx.createLinearGradient(x, y, x + s, y + s);
  g.addColorStop(0, '#22d3ee');
  g.addColorStop(1, sanaa ? '#e8b530' : '#a78bfa');
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = g;
  ctx.lineWidth = s * 0.13;
  ctx.shadowColor = sanaa ? 'rgba(0,0,0,0.55)' : '#22d3ee';
  ctx.shadowBlur = s * (sanaa ? 0.05 : 0.25);
  ctx.beginPath();
  ctx.moveTo(x + s * 0.12, y + s * 0.92);
  ctx.lineTo(x + s * 0.5, y + s * 0.08);
  ctx.lineTo(x + s * 0.88, y + s * 0.92);
  ctx.stroke();
  ctx.lineWidth = s * 0.09;
  ctx.beginPath();
  ctx.moveTo(x + s * 0.36, y + s * 0.56);
  ctx.lineTo(x + s * 0.26, y + s * 0.68);
  ctx.lineTo(x + s * 0.36, y + s * 0.8);
  ctx.moveTo(x + s * 0.64, y + s * 0.56);
  ctx.lineTo(x + s * 0.74, y + s * 0.68);
  ctx.lineTo(x + s * 0.64, y + s * 0.8);
  ctx.stroke();
  ctx.restore();
}

/**
 * `sanaa` draws the house version for the Bab Al-Yemen world: the same mark in the two brand colours (cyan and gold),
 * cream lettering and a brass rule, made to sit on dark timber instead of glowing like neon.
 */
export function drawLogo(withPlate = false, sanaa = false): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  if (sanaa) {
    ctx.strokeStyle = '#c9a24a';
    ctx.lineWidth = 7;
    ctx.strokeRect(14, 14, c.width - 28, c.height - 28);
    ctx.lineWidth = 2;
    ctx.strokeRect(27, 27, c.width - 54, c.height - 54);
    mark(ctx, 78, 62, 196, true);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#f6efe0';
    ctx.font = `700 146px ${FONT_LATIN}`;
    ctx.textBaseline = 'alphabetic';
    ctx.direction = 'ltr';
    ctx.fillText('ArtiCode', 304, 198);
    ctx.font = `600 42px ${FONT_LATIN}`;
    ctx.fillStyle = '#e8c877';
    ctx.fillText('A I   C O M P A N Y', 310, 258);
    ctx.restore();
    return c;
  }
  if (withPlate) {
    const r = 40;
    ctx.fillStyle = 'rgba(8,12,28,0.92)';
    ctx.beginPath();
    ctx.roundRect(8, 8, c.width - 16, c.height - 16, r);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,255,0.35)';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  mark(ctx, 70, 60, 200);
  ctx.save();
  const g = ctx.createLinearGradient(300, 0, 960, 0);
  g.addColorStop(0, '#e0f7ff');
  g.addColorStop(0.55, '#a5f3fc');
  g.addColorStop(1, '#c4b5fd');
  ctx.fillStyle = g;
  ctx.shadowColor = 'rgba(34,211,238,0.9)';
  ctx.shadowBlur = 28;
  ctx.font = `700 150px ${FONT_LATIN}`;
  ctx.textBaseline = 'alphabetic';
  ctx.direction = 'ltr';
  ctx.fillText('ArtiCode', 300, 200);
  ctx.shadowBlur = 10;
  ctx.font = `600 44px ${FONT_LATIN}`;
  ctx.fillStyle = 'rgba(203,213,255,0.85)';
  ctx.fillText('A I   C O M P A N Y', 306, 262);
  ctx.restore();
  return c;
}

export interface MeetingScreenData {
  title: string;
  subtitle: string;
  progress: number;
  tasksDone: number;
  tasksTotal: number;
  phase: string;
  depts: { name: string; color: string; value: number }[];
  modeLabel: string;
}

export function drawMeetingScreen(c: HTMLCanvasElement, d: MeetingScreenData, t: number) {
  c.width = 1024;
  c.height = 576;
  const ctx = c.getContext('2d')!;
  const W = c.width, H = c.height;
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#071024');
  bg.addColorStop(1, '#170b2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  // grid
  ctx.strokeStyle = 'rgba(80,110,200,0.12)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `700 54px ${FONT_AR}`;
  ctx.fillText(d.title, W - 56, 100);
  ctx.fillStyle = 'rgba(165,180,252,0.9)';
  ctx.font = `500 30px ${FONT_AR}`;
  ctx.fillText(d.subtitle, W - 56, 150);

  // progress bar
  const px = 56, pw = W - 112, py = 196;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.roundRect(px, py, pw, 22, 11);
  ctx.fill();
  const g = ctx.createLinearGradient(px + pw, 0, px, 0);
  g.addColorStop(0, '#22d3ee');
  g.addColorStop(1, '#a78bfa');
  ctx.fillStyle = g;
  ctx.beginPath();
  const w = Math.max(22, pw * d.progress);
  ctx.roundRect(px + pw - w, py, w, 22, 11);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 34px ${FONT_LATIN}`;
  ctx.textAlign = 'left';
  ctx.direction = 'ltr';
  ctx.fillText(`${Math.round(d.progress * 100)}%`, px, py + 70);
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  ctx.font = `500 28px ${FONT_AR}`;
  ctx.fillStyle = 'rgba(226,232,240,0.85)';
  ctx.fillText(`${d.phase}  •  المهام: ${d.tasksDone}/${d.tasksTotal}`, W - 56, py + 66);

  // department bars
  const bw = (W - 112 - 3 * 28) / 4;
  d.depts.forEach((dep, i) => {
    const x = W - 56 - (i + 1) * bw - i * 28;
    const by = 330, bh = 170;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.roundRect(x, by, bw, bh, 18);
    ctx.fill();
    const hh = (bh - 70) * dep.value;
    ctx.fillStyle = dep.color;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.roundRect(x + 20, by + bh - 24 - hh, bw - 40, Math.max(6, hh), 8);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `600 26px ${FONT_AR}`;
    ctx.textAlign = 'center';
    ctx.fillText(dep.name, x + bw / 2, by + 40);
  });
  ctx.textAlign = 'left';
  ctx.direction = 'ltr';
  ctx.font = `600 22px ${FONT_LATIN}`;
  ctx.fillStyle = 'rgba(148,163,184,0.8)';
  ctx.fillText('ArtiCode • Ops Room', 56, H - 26);
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  ctx.font = `500 22px ${FONT_AR}`;
  ctx.fillStyle = 'rgba(251,191,36,0.9)';
  ctx.fillText(d.modeLabel, W - 56, H - 26);
  // scan shimmer
  const sx = ((t * 120) % (W + 300)) - 300;
  const sg = ctx.createLinearGradient(sx, 0, sx + 300, 0);
  sg.addColorStop(0, 'rgba(255,255,255,0)');
  sg.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, W, H);
}

export function drawSign(text: string, color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(8,12,26,0.9)';
  ctx.beginPath();
  ctx.roundRect(4, 4, 504, 120, 28);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.font = `700 60px ${FONT_AR}`;
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 68);
  return c;
}
