// Shared by the Send dialog and the Approve dialog: draw a family's pass images and send them through the WhatsApp API.
import { EVENT } from '../../../lib/event.js';
import { loadQrcode } from '../bulk/libs.js';
import { renderTicketPng } from '../../public/ticketImage.js';

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

/** Send info for a pass and its whole family (`passes`, `mode`, `phone`…) from the server. */
export const loadWhatsappInfo = (call, userId) => call(`/admin/users/${userId}/whatsapp`);

/** Draws every pass image. @returns {Promise<Record<string, Blob>>} pass id -> PNG */
export async function renderPasses(passes) {
  const QR = await loadQrcode();
  const out = {};
  for (const p of passes) {
    const qrCanvas = document.createElement('canvas');
    await QR.toCanvas(qrCanvas, p.qrToken, { width: 720, margin: 0, errorCorrectionLevel: 'M' });
    out[p.user.id] = await renderTicketPng({ qrCanvas, user: p.user, eventName: EVENT.name });
  }
  return out;
}

/** Sends one pass through the WhatsApp API. @returns {Promise<{ whatsappSentAt: string, whatsappSentCount: number }>} */
export async function sendPass(call, passId, png) {
  return call(`/admin/users/${passId}/whatsapp`, { method: 'POST', body: { image: await toBase64(png) } });
}

/**
 * Records passes staff sent from their own WhatsApp (or undoes the last record).
 * @returns {Promise<Record<string, { whatsappSentAt: string | null, whatsappSentCount: number }>>} pass id -> send state
 */
export async function markPassesSent(call, userId, ids, undo = false) {
  const res = await call(`/admin/users/${userId}/whatsapp/sent`, { method: 'POST', body: { ids, undo } });
  return res.passes;
}
