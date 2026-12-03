// Draws the pass as a shareable PNG ticket: event, venue line, pass type, QR, code, Emp ID, name, relationship, photo.
import { loadSrc } from '../../lib/image.js';
import { EVENT } from '../../lib/event.js';

const W = 900;
const H = 1920;
export const TICKET_W = W;
export const TICKET_H = H;
const C = {
  brand600: '#c92127',
  brand900: '#102642',
  brand200: '#f8d88d',
  ink900: '#0f172a',
  ink500: '#64748b',
  slate200: '#e2e8f0',
  bg: '#f1f5f9',
  success: '#10b981',
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

const font = (weight, size, family = 'Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif') =>
  `${weight} ${size}px ${family}`;
const RELATIONS = { spouse: 'Spouse', father: 'Father', mother: 'Mother', child: 'Child', wife: 'Wife', husband: 'Husband', brother: 'Brother', sister: 'Sister' };
const relationLabel = (r) => RELATIONS[r] || (r ? r[0].toUpperCase() + r.slice(1) : 'Family member');
const mono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

// ── Festive background (cream paper, red/yellow swooshes, confetti, palace, heritage skyline, waves) ──
// A text-free artwork at /branding/pass-bg.png (900×1720) replaces the drawn background when present.
let bgImage; // Promise<HTMLImageElement|null>, loaded once (bulk downloads draw thousands of passes)
const loadBackground = () => (bgImage ??= loadSrc('/branding/pass-bg.png').catch(() => null));
// Artwork: real photo of the Hampi Stone Chariot (Vittala Temple) and the palace from the design template.
// Photo: Jean-Pierre Dalbéra, CC BY 2.0 (https://creativecommons.org/licenses/by/2.0), via Wikimedia Commons; credited on the pass.
export const PHOTO_CREDIT = 'Photo: Jean-Pierre Dalbéra · CC BY 2.0';
let artPieces; // Promise<{ temples, palace }>
const loadArt = () => (artPieces ??= Promise.all(['/branding/pass-hampi.jpg', '/branding/pass-palace.png'].map((u) => loadSrc(u).catch(() => null)))
  .then(([temples, palace]) => ({ temples, palace })));

/** Draws an image with its edges faded into the background (top/left/right/bottom fade widths as fractions). */
function fadedImage(ctx, img, x, y, w, h, { top = 0, bottom = 0, left = 0, right = 0 } = {}, alpha = 1) {
  const off = document.createElement('canvas');
  off.width = Math.round(w);
  off.height = Math.round(h);
  const o = off.getContext('2d');
  o.drawImage(img, 0, 0, off.width, off.height);
  o.globalCompositeOperation = 'destination-in';
  const fade = (x0, y0, x1, y1, f) => {
    if (!f) return;
    const g = o.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(f, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,1)');
    o.fillStyle = g;
    o.fillRect(0, 0, off.width, off.height);
  };
  fade(0, 0, 0, off.height, top);
  fade(0, off.height, 0, 0, bottom);
  fade(0, 0, off.width, 0, left);
  fade(off.width, 0, 0, 0, right);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(off, x, y, w, h);
  ctx.restore();
}

const RED = '#c92127';
const YELLOW = '#f5c518';
const ORANGE = '#f97316';

function tri(ctx, x, y, size, rot, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.9, size * 0.6);
  ctx.lineTo(-size * 0.9, size * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Temple tower: base, stepped tiers, kalasha on top. `x` is the centre, `b` the ground line. */
function gopuram(ctx, x, b, w, h) {
  const baseH = h * 0.28;
  ctx.fillRect(x - w / 2, b - baseH, w, baseH);
  const tiers = 5;
  const tierH = (h * 0.6) / tiers;
  for (let i = 0; i < tiers; i++) {
    const y = b - baseH - i * tierH;
    const w0 = w * (0.92 - i * 0.1);
    const w1 = w * (0.86 - i * 0.1);
    ctx.beginPath();
    ctx.moveTo(x - w0 / 2, y);
    ctx.lineTo(x + w0 / 2, y);
    ctx.lineTo(x + w1 / 2, y - tierH);
    ctx.lineTo(x - w1 / 2, y - tierH);
    ctx.closePath();
    ctx.fill();
    const keep = ctx.fillStyle; // carved ledge at the top of each tier
    ctx.fillStyle = 'rgba(70,35,5,0.35)';
    ctx.fillRect(x - w1 / 2 - 3, y - tierH, w1 + 6, 3);
    ctx.fillStyle = keep;
  }
  const top = b - baseH - tiers * tierH;
  ctx.beginPath();
  ctx.ellipse(x, top - w * 0.06, w * 0.12, w * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x - 1.5, top - h * 0.12, 3, h * 0.08);
}

/** Domed building: block, drum, onion dome, spire. */
function domed(ctx, x, b, w, h) {
  const baseH = h * 0.45;
  ctx.fillRect(x - w / 2, b - baseH, w, baseH);
  const drumW = w * 0.55, drumH = h * 0.12;
  ctx.fillRect(x - drumW / 2, b - baseH - drumH, drumW, drumH);
  ctx.beginPath();
  ctx.ellipse(x, b - baseH - drumH, w * 0.28, h * 0.32, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x - 2, b - baseH - drumH - h * 0.32 - h * 0.1, 4, h * 0.1);
}

/** Pillared hall: roof slab over columns. */
function hall(ctx, x0, x1, b, h, gap) {
  ctx.fillRect(x0 - 6, b - h, x1 - x0 + 12, h * 0.22);
  ctx.fillRect(x0, b - h * 0.12, x1 - x0, h * 0.12);
  for (let x = x0; x < x1 - 6; x += gap) ctx.fillRect(x, b - h, gap * 0.45, h);
}

/** Draws a structure with 3D-style lighting: lit from the left, shadow on the right half. */
function solid(ctx, x, w, b, draw) {
  draw();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, b - 400, w, 410);
  ctx.clip();
  const shade = ctx.createLinearGradient(x, 0, x + w / 2, 0);
  shade.addColorStop(0, 'rgba(70,35,5,0.18)');
  shade.addColorStop(1, 'rgba(70,35,5,0.42)');
  ctx.fillStyle = shade;
  draw();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - w / 2, b - 400, w * 0.2, 410);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,236,190,0.35)';
  draw();
  ctx.restore();
}

function drawBackground(ctx, tx, ty, tw, th, art = {}) {
  // Cream paper with a warm glow towards the bottom
  const paper = ctx.createLinearGradient(0, ty, 0, ty + th);
  paper.addColorStop(0, '#fffbf2');
  paper.addColorStop(0.55, '#fdf3dc');
  paper.addColorStop(1, '#f8e2b5');
  ctx.fillStyle = paper;
  ctx.fillRect(tx, ty, tw, th);
  const glow = ctx.createRadialGradient(tx + tw / 2, ty + th * 0.42, 40, tx + tw / 2, ty + th * 0.42, tw * 0.75);
  glow.addColorStop(0, 'rgba(255,255,255,0.75)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(tx, ty, tw, th);

  // Palace behind the header (top right): template artwork, else drawn
  if (art.palace) fadedImage(ctx, art.palace, tx + tw - 205, ty + 120, 195, 195, { left: 0.35, bottom: 0.3, top: 0.15 }, 0.85);
  else {
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#b7792f';
  const pb = ty + 292;
  hall(ctx, tx + tw - 290, tx + tw - 20, pb, 70, 22);
  domed(ctx, tx + tw - 155, pb - 70, 110, 120);
  domed(ctx, tx + tw - 255, pb - 50, 46, 60);
  domed(ctx, tx + tw - 55, pb - 50, 46, 60);
  ctx.restore();
  }

  // Swooshes in the top-left corner: yellow under red
  ctx.fillStyle = YELLOW;
  ctx.beginPath();
  ctx.moveTo(tx, ty + 175);
  ctx.quadraticCurveTo(tx + 30, ty + 30, tx + 360, ty);
  ctx.lineTo(tx + 250, ty);
  ctx.quadraticCurveTo(tx + 20, ty + 20, tx, ty + 120);
  ctx.closePath();
  ctx.fill();
  const red = ctx.createLinearGradient(tx, ty + 120, tx + 260, ty);
  red.addColorStop(0, '#a3161b');
  red.addColorStop(1, RED);
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.moveTo(tx, ty + 125);
  ctx.quadraticCurveTo(tx + 18, ty + 18, tx + 255, ty);
  ctx.lineTo(tx + 150, ty);
  ctx.quadraticCurveTo(tx + 8, ty + 10, tx, ty + 70);
  ctx.closePath();
  ctx.fill();

  // Confetti, kept clear of the text
  [
    [tx + 30, ty + 235, RED, 0.4], [tx + 34, ty + 305, YELLOW, 1.2], [tx + tw - 38, ty + 150, ORANGE, 2],
    [tx + tw - 70, ty + 48, RED, 0.8], [tx + tw - 30, ty + 300, YELLOW, 2.5], [tx + 520, ty + 34, YELLOW, 1],
    [tx + 630, ty + 26, RED, 2.2], [tx + 410, ty + 22, ORANGE, 0.3], [tx + tw - 26, ty + 225, RED, 1.6],
  ].forEach(([x, y, c, rot]) => tri(ctx, x, y, 9, rot, c));

  // Heritage skyline along the bottom: template artwork, else drawn
  const b = ty + th - 128;
  if (art.temples) {
    // Hampi photo across the full width, original proportions; the sky fades into the cream paper.
    const h = (art.temples.height * tw) / art.temples.width;
    const top = ty + th - 72 - h;
    fadedImage(ctx, art.temples, tx, top, tw, h, { top: 0.32 });
    const warm = ctx.createLinearGradient(0, top, 0, top + h * 0.5); // warm the blue sky towards the paper colour
    warm.addColorStop(0, 'rgba(253,243,220,0.9)');
    warm.addColorStop(1, 'rgba(253,243,220,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(tx, top, tw, h * 0.5);
  } else {
  const stone = ctx.createLinearGradient(0, b - 200, 0, b);
  stone.addColorStop(0, '#d9a75a');
  stone.addColorStop(1, '#a8692a');
  ctx.save();
  ctx.globalAlpha = 0.35; // distant layer
  ctx.fillStyle = '#d6a35a';
  domed(ctx, tx + 90, b, 90, 130);
  gopuram(ctx, tx + 320, b, 66, 148);
  gopuram(ctx, tx + 540, b, 60, 150);
  domed(ctx, tx + 700, b, 96, 124);
  ctx.globalAlpha = 1; // near layer, lit from the left
  const ground = ctx.createRadialGradient(tx + tw / 2, b, 10, tx + tw / 2, b, tw * 0.6); // soft shadow on the ground
  ground.addColorStop(0, 'rgba(90,45,10,0.35)');
  ground.addColorStop(1, 'rgba(90,45,10,0)');
  ctx.fillStyle = ground;
  ctx.fillRect(tx, b - 30, tw, 40);
  ctx.fillStyle = stone;
  solid(ctx, tx + 75, 150, b, () => hall(ctx, tx, tx + 150, b, 70, 20));
  solid(ctx, tx + 355, 150, b, () => { hall(ctx, tx + 280, tx + 430, b, 82, 22); domed(ctx, tx + 355, b - 82, 62, 70); });
  solid(ctx, tx + 600, 116, b, () => domed(ctx, tx + 600, b, 116, 124));
  solid(ctx, tx + 718, 70, b, () => gopuram(ctx, tx + 718, b, 70, 125));
  solid(ctx, tx + 480, 78, b, () => gopuram(ctx, tx + 480, b, 78, 132));
  solid(ctx, tx + 205, 105, b, () => gopuram(ctx, tx + 205, b, 105, 158));
  solid(ctx, tx + tw - 21, 42, b, () => hall(ctx, tx + 758, tx + tw, b, 62, 18));
  ctx.fillStyle = stone;
  ctx.fillRect(tx, b - 8, tw, 12); // ground
  ctx.restore();
  }

  // Waves: yellow, then red with the safety line on it
  ctx.fillStyle = YELLOW;
  ctx.beginPath();
  ctx.moveTo(tx, ty + th - 86);
  ctx.bezierCurveTo(tx + 250, ty + th - 104, tx + 520, ty + th - 62, tx + tw, ty + th - 92);
  ctx.lineTo(tx + tw, ty + th);
  ctx.lineTo(tx, ty + th);
  ctx.closePath();
  ctx.fill();
  const wave = ctx.createLinearGradient(tx, 0, tx + tw, 0);
  wave.addColorStop(0, '#a3161b');
  wave.addColorStop(0.5, RED);
  wave.addColorStop(1, '#e0352b');
  ctx.fillStyle = wave;
  ctx.beginPath();
  ctx.moveTo(tx, ty + th - 68);
  ctx.bezierCurveTo(tx + 260, ty + th - 86, tx + 530, ty + th - 46, tx + tw, ty + th - 76);
  ctx.lineTo(tx + tw, ty + th);
  ctx.lineTo(tx, ty + th);
  ctx.closePath();
  ctx.fill();
}

/** Red ribbon with slanted ends and two accent stripes (holds "ENTRY PASS"). */
function ribbon(ctx, x0, x1, y, h) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, RED);
  g.addColorStop(0.75, '#e2381f');
  g.addColorStop(1, ORANGE);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x0 + 24, y);
  ctx.lineTo(x1, y);
  ctx.lineTo(x1 - 24, y + h);
  ctx.lineTo(x0, y + h);
  ctx.closePath();
  ctx.fill();
  [[14, ORANGE], [40, RED]].forEach(([off, c]) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(x1 + off, y);
    ctx.lineTo(x1 + off + 12, y);
    ctx.lineTo(x1 + off - 12, y + h);
    ctx.lineTo(x1 + off - 24, y + h);
    ctx.closePath();
    ctx.fill();
  });
}

/**
 * Single pass PNG (Send pass dialog, pass page). Bulk ZIP/PDF draw with drawTicket too, so every pass looks the same.
 * @param {{ qrCanvas: HTMLCanvasElement, user: object, eventName: string }} opts
 * @returns {Promise<Blob>}
 */
export async function renderTicketPng({ type = 'image/png', ...opts }) {
  const canvas = await drawTicket(opts);
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Export failed'))), type, 0.9);
  });
}

/** Draws the pass onto `canvas` (a new one if not given) and returns it. */
export async function drawTicket({ qrCanvas, user, employeeCode, canvas = document.createElement('canvas') }) {
  const isFamily = !!user.primaryName;
  if (!qrCanvas) throw new Error('QR not ready');
  if (document.fonts?.ready) await document.fonts.ready.catch(() => {});

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Backdrop
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  // Ticket body: festive background, clipped to the rounded card
  const tx = 50, ty = 50, tw = W - 100, th = H - 100, r = 48;
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.14)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  roundRect(ctx, tx, ty, tw, th, r);
  ctx.fillStyle = '#fffbf2';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, tx, ty, tw, th, r);
  ctx.clip();
  const full = await loadBackground();
  if (full) ctx.drawImage(full, tx, ty, tw, th);
  else drawBackground(ctx, tx, ty, tw, th, await loadArt());
  ctx.restore();

  ctx.textBaseline = 'alphabetic';
  // Header lines, centred: title, date, ENTRY PASS ribbon
  const cx = tx + tw / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1c1917';
  let titleSize = 40;
  ctx.font = font(800, titleSize);
  while (titleSize > 28 && ctx.measureText(EVENT.passTitle).width > tw - 200) ctx.font = font(800, (titleSize -= 2)); // shrink, never cut
  ctx.fillText(EVENT.passTitle, cx, ty + 118);
  ctx.fillStyle = RED;
  ctx.font = font(800, 46);
  ctx.fillText(EVENT.passDate, cx, ty + 180);
  ribbon(ctx, tx + 110, tx + tw - 150, ty + 210, 54);
  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 28);
  ctx.fillText('ENTRY PASS', cx - 20, ty + 247);
  ctx.textAlign = 'left';
  const headH = 280;

  // Layout, top to bottom: QR, divider, photo + details, pass code, safety strip.
  const qrSize = 400;
  const qy = ty + headH + 50;
  const dy = qy + qrSize + 55;
  const av = 360;
  const ay = dy + 30;

  // Attendee: photo + Emp ID / Name / Relationship
  const ax = tx + 56;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax + av / 2, ay + av / 2, av / 2, 0, Math.PI * 2);
  ctx.clip();
  let drewPhoto = false;
  if (user.photo) {
    try {
      const img = await loadSrc(user.photo);
      const s = Math.max(av / img.width, av / img.height);
      ctx.drawImage(img, (img.width - av / s) / 2, (img.height - av / s) / 2, av / s, av / s, ax, ay, av, av);
      drewPhoto = true;
    } catch { /* fall back to initials */ }
  }
  if (!drewPhoto) {
    ctx.fillStyle = '#fde2e2';
    ctx.fillRect(ax, ay, av, av);
    ctx.fillStyle = C.brand600;
    ctx.font = font(700, 60);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const initials = (user.fullName || '?').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
    ctx.fillText(initials, ax + av / 2, ay + av / 2 + 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(ax + av / 2, ay + av / 2, av / 2 + 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = RED;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(ax + av / 2, ay + av / 2, av / 2 + 14, 0, Math.PI * 2);
  ctx.stroke();

  const rows = [
    ['EMP ID', employeeCode || user.employeeCode || '—'],
    ['NAME', user.fullName || ''],
    ...(isFamily ? [['RELATIONSHIP', relationLabel(user.relation)]] : []),
  ];
  const lx = ax + av + 40;
  const vx = lx;
  const vMax = tx + tw - 40 - vx;
  const rowGap = isFamily ? 84 : 100;
  let ry = ay + av / 2 - ((rows.length - 1) * rowGap) / 2 + 6; // value baselines, vertically centred on the photo
  for (const [label, value] of rows) {
    ctx.fillStyle = '#9a6b2f';
    ctx.font = font(700, 20);
    ctx.fillText(label, lx, ry - 40);
    ctx.fillStyle = C.ink900;
    let size = label === 'EMP ID' ? 38 : 36;
    const fam = label === 'EMP ID' ? mono : undefined;
    ctx.font = font(700, size, fam);
    while (size > 26 && ctx.measureText(value).width > vMax) ctx.font = font(700, (size -= 2), fam); // long names shrink first
    ctx.fillText(fitText(ctx, value, vMax), vx, ry);
    ry += rowGap;
  }

  // Dashed divider
  ctx.strokeStyle = '#e8cf9c';
  ctx.lineWidth = 4;
  ctx.setLineDash([16, 12]);
  ctx.beginPath(); ctx.moveTo(tx + 56, dy); ctx.lineTo(tx + tw - 56, dy); ctx.stroke();
  ctx.setLineDash([]);

  // QR
  const qx = (W - qrSize) / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(120,70,20,0.18)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, qx - 28, qy - 28, qrSize + 56, qrSize + 56, 24); // quiet zone
  ctx.fill();
  ctx.restore();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrCanvas, qx, qy, qrSize, qrSize);
  ctx.imageSmoothingEnabled = true;

  // Code
  ctx.textAlign = 'center';
  ctx.fillStyle = C.ink900;
  ctx.font = font(700, 54, mono);
  ctx.fillText(user.code || '', W / 2, ay + av + 85);
  ctx.fillStyle = '#7c5a2e';
  ctx.font = font(600, 24);
  ctx.fillText('Show this code if the QR can’t be scanned', W / 2, ay + av + 125);
  ctx.textAlign = 'left';


  // Footer: safety reminder on the red wave
  ctx.fillStyle = '#ffffff';
  ctx.font = font(700, 28);
  ctx.textAlign = 'center';
  ctx.fillText('Safety First  |  Wear Your Safety Gear', W / 2, ty + th - 20);
  if (!full) { // photo credit required by the licence
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = font(500, 14);
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 4;
    ctx.fillText(PHOTO_CREDIT, tx + tw - 22, ty + th - 98);
    ctx.shadowBlur = 0;
  }
  ctx.textAlign = 'left';
  return canvas;
}
