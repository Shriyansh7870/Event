// Bulk pass generators: ZIP of PNG tickets, printable PDF, Excel list.
// All run on the main thread in small slices so the UI keeps painting; each takes an AbortSignal.
import { loadJsPdf, loadJsZip, loadQrcode, loadXlsx } from './libs.js';
import { safeName } from './parse.js';

export const BRAND = 'Honda Foundation Day 2026';
const YIELD_EVERY = 25;
const tick = () => new Promise((r) => setTimeout(r));
const abortError = () => new DOMException('Cancelled', 'AbortError');
const check = (signal) => { if (signal?.aborted) throw abortError(); };

const C = { slate200: '#e2e8f0' };

// ---------- compact PNG encoder ----------
// Canvas toBlob() favours speed over size (~150 KB per ticket). Re-encoding the opaque pixels as RGB
// with the browser's native zlib (CompressionStream) gives ~55 KB at similar speed: 5,000 passes ≈ 270 MB, not 750 MB.
let CRC_TABLE;
function crc32(parts) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const p of parts) for (let i = 0; i < p.length; i++) c = CRC_TABLE[(c ^ p[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const head = new Uint8Array(8);
  const dv = new DataView(head.buffer);
  dv.setUint32(0, data.length);
  const t = new TextEncoder().encode(type);
  head.set(t, 4);
  const tail = new Uint8Array(4);
  new DataView(tail.buffer).setUint32(0, crc32([t, data]));
  return [head, data, tail];
}

const canNativeDeflate = typeof CompressionStream !== 'undefined';

async function encodePng(canvas, ctx) {
  if (!canNativeDeflate) {
    return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png'));
  }
  const w = canvas.width;
  const h = canvas.height;
  const px = ctx.getImageData(0, 0, w, h).data;
  const raw = new Uint8Array((w * 3 + 1) * h);
  for (let y = 0, si = 0, di = 0; y < h; y++) {
    raw[di++] = 0; // filter: none (smallest for this flat artwork)
    for (let x = 0; x < w; x++, si += 4) { raw[di++] = px[si]; raw[di++] = px[si + 1]; raw[di++] = px[si + 2]; }
  }
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit, truecolor RGB
  return new Blob([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    ...pngChunk('IHDR', ihdr), ...pngChunk('IDAT', z), ...pngChunk('IEND', new Uint8Array(0)),
  ], { type: 'image/png' });
}

// ---------- PNG ticket: drawn by public/ticketImage.js, exactly like the single "Send pass" download ----------
const PHOTO_CHUNK = 15; // server max per /admin/passes/photos call

/**
 * Yields items in order with user.photo filled in. Photos are fetched a few at a time (fetchPhotos(ids) → { id: dataUrl })
 * so a 5,000-pass export never holds every photo in memory or asks the server for one huge response.
 */
async function* withPhotos(items, fetchPhotos, signal) {
  for (let i = 0; i < items.length; i += PHOTO_CHUNK) {
    check(signal);
    const chunk = items.slice(i, i + PHOTO_CHUNK);
    const ids = chunk.filter((it) => it.user.hasPhoto && !it.user.photo).map((it) => it.user.id);
    let photos = {};
    if (ids.length && fetchPhotos) {
      try { photos = (await fetchPhotos(ids)) || {}; } catch (e) { if (e?.name === 'AbortError') throw e; /* initials instead */ }
    }
    for (const it of chunk) yield photos[it.user.id] ? { ...it, user: { ...it.user, photo: photos[it.user.id] } } : it;
  }
}

/** Returns render(user, qrToken) → Promise<Blob> (PNG), reusing one ticket canvas and one QR canvas. */
export async function createTicketRenderer({ eventName } = {}) {
  const [QRCode, { drawTicket }] = await Promise.all([loadQrcode(), import('../../public/ticketImage.js')]);
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: canNativeDeflate });
  const qr = document.createElement('canvas');
  async function draw(user, token) {
    await QRCode.toCanvas(qr, token, { width: 720, margin: 0, errorCorrectionLevel: 'M' });
    return drawTicket({ canvas: cv, qrCanvas: qr, user, eventName: eventName || BRAND });
  }
  const render = async (user, token) => { await draw(user, token); return encodePng(cv, ctx); };
  render.draw = draw;
  return render;
}

export const passFileName = (user) => `${safeName(user.code, 20)}_${safeName(user.fullName)}.png`;

/** Renders one sample ticket to estimate the ZIP size. */
export async function estimateZipBytes(items, { eventName } = {}) {
  if (!items.length) return 0;
  const render = await createTicketRenderer({ eventName });
  const sample = items.slice(0, 3);
  let total = 0;
  for (const it of sample) total += (await render(it.user, it.qrToken)).size;
  const avg = total / sample.length;
  return Math.round(items.length * (avg + 120) + 22); // + local/central headers per entry
}

/**
 * onProgress({ phase: 'render'|'pack', done, total })
 */
export async function generateZip(items, { eventName, fetchPhotos, signal, onProgress }) {
  const [JSZip, render] = await Promise.all([loadJsZip(), createTicketRenderer({ eventName })]);
  const zip = new JSZip();
  const used = new Set();
  const total = items.length;
  let i = -1;
  for await (const it of withPhotos(items, fetchPhotos, signal)) {
    i++;
    check(signal);
    const { user, qrToken } = it;
    let name = passFileName(user);
    for (let k = 2; used.has(name); k++) name = passFileName(user).replace(/\.png$/, `-${k}.png`);
    used.add(name);
    zip.file(name, await render(user, qrToken), { binary: true });
    if ((i + 1) % YIELD_EVERY === 0 || i === total - 1) {
      onProgress?.({ phase: 'render', done: i + 1, total });
      await tick();
    }
  }
  check(signal);
  const parts = [];
  await new Promise((resolve, reject) => {
    // PNGs are already compressed: STORE is much faster and barely larger.
    const h = zip.generateInternalStream({ type: 'uint8array', compression: 'STORE', streamFiles: true });
    let last = 0;
    const onAbort = () => { h.pause(); reject(abortError()); };
    signal?.addEventListener('abort', onAbort, { once: true });
    h.on('data', (chunk, meta) => {
      parts.push(chunk);
      const now = performance.now();
      if (now - last > 120) { last = now; onProgress?.({ phase: 'pack', done: Math.round((meta.percent / 100) * total), total }); }
    })
      .on('error', (e) => { signal?.removeEventListener('abort', onAbort); reject(e); })
      .on('end', () => { signal?.removeEventListener('abort', onAbort); resolve(); })
      .resume();
  });
  onProgress?.({ phase: 'pack', done: total, total });
  return new Blob(parts, { type: 'application/zip' });
}

// ---------- PDF: the same pass image, 1 per page or 6 per page to cut out ----------
const A4 = { w: 210, h: 297 };
const GRID = { cols: 3, rows: 2, m: 10 };
GRID.cw = (A4.w - GRID.m * 2) / GRID.cols;
GRID.ch = (A4.h - GRID.m * 2) / GRID.rows;
export const PASSES_PER_PAGE = GRID.cols * GRID.rows;

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function drawCutLines(doc) {
  const { m, cw, ch, cols, rows } = GRID;
  doc.setDrawColor(...hex(C.slate200));
  doc.setLineWidth(0.2);
  doc.setLineDashPattern([1.5, 1.5], 0);
  for (let c = 0; c <= cols; c++) doc.line(m + c * cw, m - 4, m + c * cw, A4.h - m + 4);
  for (let r = 0; r <= rows; r++) doc.line(m - 4, m + r * ch, A4.w - m + 4, m + r * ch);
  doc.setLineDashPattern([], 0);
}

/** Largest box with the pass's aspect ratio that fits inside (bw × bh), centred. */
function fitBox(bx, by, bw, bh, ratio) {
  let w = bw, h = bw / ratio;
  if (h > bh) { h = bh; w = bh * ratio; }
  return { x: bx + (bw - w) / 2, y: by + (bh - h) / 2, w, h };
}

export async function generatePdf(items, { layout = 'grid', eventName, fetchPhotos, signal, onProgress }) {
  const [JsPDF, render, { TICKET_W, TICKET_H }] = await Promise.all([
    loadJsPdf(), createTicketRenderer({ eventName }), import('../../public/ticketImage.js'),
  ]);
  const ratio = TICKET_W / TICKET_H;
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  doc.setProperties({ title: `${BRAND} passes`, creator: BRAND });
  // Grid passes are ~6 cm wide: a 600 px copy is plenty for print and keeps the PDF small.
  const small = document.createElement('canvas');
  small.width = 600;
  small.height = Math.round(600 / ratio);
  const sctx = small.getContext('2d');
  const per = layout === 'single' ? 1 : PASSES_PER_PAGE;
  const total = items.length;
  let i = -1;
  for await (const it of withPhotos(items, fetchPhotos, signal)) {
    i++;
    check(signal);
    const slot = i % per;
    if (i > 0 && slot === 0) doc.addPage();
    const canvas = await render.draw(it.user, it.qrToken);
    if (layout === 'single') {
      const b = fitBox(10, 10, A4.w - 20, A4.h - 20, ratio);
      doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', b.x, b.y, b.w, b.h, undefined, 'FAST');
    } else {
      if (slot === 0) drawCutLines(doc);
      sctx.drawImage(canvas, 0, 0, small.width, small.height);
      const { m, cw, ch, cols } = GRID;
      const b = fitBox(m + (slot % cols) * cw + 2, m + Math.floor(slot / cols) * ch + 2, cw - 4, ch - 4, ratio);
      doc.addImage(small.toDataURL('image/jpeg', 0.92), 'JPEG', b.x, b.y, b.w, b.h, undefined, 'FAST');
    }
    if ((i + 1) % 10 === 0 || i === total - 1) {
      onProgress?.({ phase: 'render', done: i + 1, total });
      await tick();
    }
  }
  check(signal);
  onProgress?.({ phase: 'pack', done: total, total });
  await tick();
  return doc.output('blob');
}

// ---------- Excel ----------
export async function generateXlsx(items, { includeToken, signal, onProgress }) {
  const XLSX = await loadXlsx();
  const head = ['Code', 'Full Name', 'Email', 'Phone', 'Organization', 'Status', 'Checked In', 'Batch', 'Registered At', 'Pass Link'];
  if (includeToken) head.push('QR Token');
  const aoa = [head];
  const origin = location.origin;
  const total = items.length;
  for (let i = 0; i < total; i++) {
    check(signal);
    const { user: u, qrToken } = items[i];
    const row = [
      u.code || '', u.fullName || '', u.email || '', u.phone || '', u.organization || '',
      u.status || 'active', u.checkedIn ? 'Yes' : 'No', u.batchId || (u.source === 'self' ? 'Self-registered' : ''),
      u.createdAt ? new Date(u.createdAt) : '', `${origin}/pass/${u.id}`,
    ];
    if (includeToken) row.push(qrToken || '');
    aoa.push(row);
    if ((i + 1) % 500 === 0) { onProgress?.({ phase: 'render', done: i + 1, total }); await tick(); }
  }
  onProgress?.({ phase: 'pack', done: total, total });
  await tick();
  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true, dateNF: 'yyyy-mm-dd hh:mm' });
  ws['!cols'] = [12, 26, 30, 16, 26, 10, 11, 18, 18, 46, ...(includeToken ? [80] : [])].map((wch) => ({ wch }));
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: head.length - 1 } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Passes');
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
