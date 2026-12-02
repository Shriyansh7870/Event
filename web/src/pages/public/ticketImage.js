// Draws the pass as a shareable PNG ticket: event, venue line, pass type, QR, code, Emp ID, name, relationship, photo.
import { loadSrc } from '../../lib/image.js';
import { EVENT } from '../../lib/event.js';

const W = 900;
const H = 1720;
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

  // Ticket body
  const tx = 50, ty = 50, tw = W - 100, th = H - 100, r = 48;
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.12)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  roundRect(ctx, tx, ty, tw, th, r);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  // Header band
  const headH = 270;
  ctx.save();
  roundRect(ctx, tx, ty, tw, th, r);
  ctx.clip();
  const g = ctx.createLinearGradient(tx, ty, tx + tw, ty + headH);
  g.addColorStop(0, C.brand600);
  g.addColorStop(1, C.brand900);
  ctx.fillStyle = g;
  ctx.fillRect(tx, ty, tw, headH);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.arc(tx + tw - 40, ty + 10, 150, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.textBaseline = 'alphabetic';
  // Header lines, centred: title, date, ENTRY PASS
  const cx = tx + tw / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  let titleSize = 40;
  ctx.font = font(800, titleSize);
  while (titleSize > 28 && ctx.measureText(EVENT.passTitle).width > tw - 80) ctx.font = font(800, (titleSize -= 2)); // shrink, never cut
  ctx.fillText(EVENT.passTitle, cx, ty + 88);
  ctx.fillStyle = C.brand200;
  ctx.font = font(800, 46);
  ctx.fillText(EVENT.passDate, cx, ty + 155);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = font(700, 24);
  ctx.fillText('ENTRY PASS', cx, ty + 212);
  ctx.textAlign = 'left';

  // Perforation notches
  ctx.fillStyle = C.bg;
  ctx.beginPath(); ctx.arc(tx, ty + headH, 26, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(tx + tw, ty + headH, 26, 0, Math.PI * 2); ctx.fill();

  // Layout, top to bottom: QR, divider, photo + details, pass code, safety strip.
  const qrSize = 400;
  const qy = ty + headH + 60;
  const dy = qy + qrSize + 50;
  const av = 360;
  const ay = dy + 45;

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
  ctx.strokeStyle = '#fecaca';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.arc(ax + av / 2, ay + av / 2, av / 2 + 6, 0, Math.PI * 2);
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
    ctx.fillStyle = '#94a3b8';
    ctx.font = font(600, 20);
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
  ctx.strokeStyle = C.slate200;
  ctx.lineWidth = 4;
  ctx.setLineDash([16, 12]);
  ctx.beginPath(); ctx.moveTo(tx + 56, dy); ctx.lineTo(tx + tw - 56, dy); ctx.stroke();
  ctx.setLineDash([]);

  // QR
  const qx = (W - qrSize) / 2;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qx - 30, qy - 30, qrSize + 60, qrSize + 60); // quiet zone
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrCanvas, qx, qy, qrSize, qrSize);
  ctx.imageSmoothingEnabled = true;

  // Code
  ctx.textAlign = 'center';
  ctx.fillStyle = C.ink900;
  ctx.font = font(700, 54, mono);
  ctx.fillText(user.code || '', W / 2, ay + av + 95);
  ctx.fillStyle = C.ink500;
  ctx.font = font(500, 24);
  ctx.fillText('Show this code if the QR can’t be scanned', W / 2, ay + av + 140);
  ctx.textAlign = 'left';


  // Footer: safety reminder + service provider
  const fy = ty + th - 120;
  ctx.fillStyle = '#fef2f2';
  roundRect(ctx, tx + 40, fy - 44, tw - 80, 68, 20);
  ctx.fill();
  ctx.fillStyle = C.brand600;
  ctx.font = font(700, 28);
  ctx.textAlign = 'center';
  ctx.fillText('Safety First  |  Wear Your Safety Gear', W / 2, fy);
  ctx.fillStyle = C.ink500;
  ctx.font = font(500, 20);
  ctx.fillText('Service provider: TechfluenceX', W / 2, ty + th - 36);
  ctx.textAlign = 'left';
  return canvas;
}
