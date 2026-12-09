// Preview + send QR passes on WhatsApp: one pass, or every pass of a family in one go.
import { useEffect, useRef, useState } from 'react';
import { EVENT } from '../../../lib/event.js';
import { Check, Copy, Download, MessageCircle, Send, Share2, X } from 'lucide-react';
import { Button, Spinner } from '../../../components/ui.jsx';
import { downloadBlob } from '../bulk/libs.js';
import { familyLabel } from '../../../lib/family.js';
import { TICKET_W, TICKET_H } from '../../public/ticketImage.js';
import { loadWhatsappInfo, markPassesSent, renderPasses, sendPass } from './whatsappPasses.js';

const ALL = 'all';

// Short personal link: the pass code opens the QR pass (old <site>/p#<qrToken> links keep working).
const passLink = (info, pass) => `${info.appUrl || window.location.origin}/p#${pass.user.code}`;

function buildMessage(info, pass) {
  const { user, guests } = pass;
  return [
    `Hello ${user.primaryName || user.fullName}, ${user.primaryName ? `${user.fullName}'s` : 'your'} entry pass for *${EVENT.name}* is ready.`,
    '',
    `Pass code: ${user.code}`,
    familyLabel(user) || null,
    `Mobile: ${info.phone}`,
    user.email ? `Email: ${user.email}` : null,
    user.organization ? `Organization: ${user.organization}` : null,
    `Guests: ${guests}`,
    ...(user.adults || []).map((m) => `• ${m.name} (${m.relationship})`),
    ...(user.kids || []).map((m) => `• ${m.name} (child)`),
    '',
    'Please show the QR code at the entrance. Open the QR pass:',
    passLink(info, pass),
  ].filter((l) => typeof l === 'string').join('\n');
}

/** One message with every pass of the family: name, pass code and link for each person. */
function buildAllMessage(info) {
  const first = info.passes[0].user;
  return [
    `Hello ${first.primaryName || first.fullName}, the entry passes for *${EVENT.name}* are ready.`,
    `${info.passes.length} passes · Mobile: ${info.phone}`,
    '',
    'Each person has their own QR pass. Please show it at the entrance.',
    ...info.passes.flatMap((p, i) => [
      '',
      `${i + 1}. *${p.user.fullName}*${p.user.primaryName ? ` (${familyLabel(p.user)})` : ''}`,
      `Pass code: ${p.user.code}`,
      passLink(info, p),
    ]),
  ].join('\n');
}

/** All passes side by side in one image, for pasting into a WhatsApp chat. */
async function combinePasses(blobs) {
  const cols = Math.min(blobs.length, 3);
  const rows = Math.ceil(blobs.length / cols);
  const scale = 0.6;
  const w = Math.round(TICKET_W * scale);
  const h = Math.round(TICKET_H * scale);
  const gap = 32;
  const canvas = document.createElement('canvas');
  canvas.width = cols * w + (cols + 1) * gap;
  canvas.height = rows * h + (rows + 1) * gap;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  for (const [i, blob] of blobs.entries()) {
    const img = await createImageBitmap(blob);
    ctx.drawImage(img, gap + (i % cols) * (w + gap), gap + Math.floor(i / cols) * (h + gap), w, h);
    img.close();
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Export failed'))), 'image/png'));
}

export default function WhatsAppDialog({ user: initial, call, onSent, onClose }) {
  const ref = useRef(null);
  const [info, setInfo] = useState(null);
  const [pngs, setPngs] = useState(null); // pass id -> { blob, url }
  const [combined, setCombined] = useState(null);
  const [selected, setSelected] = useState(initial.id);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState({}); // pass id -> true
  const [progress, setProgress] = useState('');
  const [copied, setCopied] = useState(false);
  const [marked, setMarked] = useState(null); // manual sends recorded in this dialog: { ids } | 'saving'

  useEffect(() => { ref.current?.showModal(); }, []);

  useEffect(() => {
    let alive = true;
    const urls = [];
    (async () => {
      try {
        const d = await loadWhatsappInfo(call, initial.id);
        const blobs = await renderPasses(d.passes);
        const map = {};
        for (const [id, blob] of Object.entries(blobs)) {
          const url = URL.createObjectURL(blob);
          urls.push(url);
          map[id] = { blob, url };
        }
        const all = d.passes.length > 1 ? await combinePasses(d.passes.map((p) => map[p.user.id].blob)) : null;
        if (!alive) return;
        setInfo(d);
        setPngs(map);
        setCombined(all);
        if (d.passes.length > 1) setSelected(ALL); // a family: send every pass in one go by default
      } catch (e) {
        if (alive) setError(e.message || 'Could not prepare the passes.');
      }
    })();
    return () => { alive = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [call, initial.id]);

  const ready = !!(info && pngs);
  const isAll = selected === ALL;
  const passes = ready ? (isAll ? info.passes : info.passes.filter((p) => p.user.id === selected)) : [];
  const single = !isAll ? passes[0] : null;
  const message = !ready ? '' : isAll ? buildAllMessage(info) : single ? buildMessage(info, single) : '';
  const files = passes.map((p) => new File([pngs[p.user.id].blob], `${p.user.code}.png`, { type: 'image/png' }));
  const copyBlob = isAll ? combined : single && pngs[single.user.id].blob;
  const canShare = files.length > 0 && !!navigator.canShare?.({ files });
  const localLink = info && !info.appUrl && /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(window.location.hostname);
  const allSent = passes.length > 0 && passes.every((p) => sent[p.user.id]);
  const title = isAll ? `Send all ${passes.length} passes` : `Send pass to ${single?.user.fullName || initial.fullName}`;

  function select(id) {
    setSelected(id);
    setCopied(false);
    setMarked(null);
    setError('');
  }

  /** Manual mode: record that these passes went out from staff's own WhatsApp, so the list shows who still needs one. */
  async function recordSent(undo = false) {
    const ids = undo ? marked.ids : passes.map((p) => p.user.id);
    setMarked('saving');
    try {
      const result = await markPassesSent(call, initial.id, ids, undo);
      for (const [id, state] of Object.entries(result)) onSent(id, state);
      setMarked(undo ? null : { ids });
    } catch (e) {
      setMarked(undo ? { ids } : null);
      setError(e.message || 'Could not save the sent status.');
    }
  }

  /** Through the WhatsApp API: one message per pass (each carries its own QR image), sent one after another. */
  async function sendApi() {
    setBusy(true);
    setError('');
    try {
      for (const [i, p] of passes.entries()) {
        if (sent[p.user.id]) continue;
        if (passes.length > 1) setProgress(`Sending ${i + 1} of ${passes.length}…`);
        const state = await sendPass(call, p.user.id, pngs[p.user.id].blob);
        setSent((s) => ({ ...s, [p.user.id]: true }));
        onSent(p.user.id, state);
      }
    } catch (e) {
      setError(e.message || 'Could not send.');
    } finally {
      setBusy(false);
      setProgress('');
    }
  }

  async function copyImage() {
    setError('');
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': copyBlob })]);
      setCopied(true);
      return true;
    } catch {
      setError('This browser cannot copy images. Download the passes and attach them in the chat.');
      return false;
    }
  }

  /** A wa.me link can only carry text, so put the pass image on the clipboard first: staff just paste it in the chat. */
  async function openChat(e) {
    e.preventDefault();
    const url = `https://wa.me/${info.to}?text=${encodeURIComponent(message)}`;
    if (copyBlob) await copyImage(); // copy while this page still has focus; the click still counts for the popup
    const win = window.open(url, '_blank');
    if (win) win.opener = null;
    else return setError('Your browser blocked the WhatsApp tab. Allow pop-ups for this site and try again.');
    if (!marked) recordSent();
  }

  async function share() {
    try {
      await navigator.share({ files, text: message });
      if (!marked) recordSent();
    } catch (e) {
      if (e?.name !== 'AbortError') setError('Sharing is not available on this device.');
    }
  }

  function downloadAll() {
    passes.forEach((p, i) => setTimeout(() => downloadBlob(pngs[p.user.id].blob, `${p.user.code}.png`), i * 300));
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="wa-title"
      className="m-auto w-[min(48rem,calc(100vw-2rem))] max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-0 shadow-xl backdrop:bg-slate-900/50">
      <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <MessageCircle className="size-5 text-success-600 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 id="wa-title" className="font-bold text-ink-900 truncate">{title}</h2>
          <p className="text-sm text-ink-500 tabular-nums">WhatsApp +{info?.to || initial.phone}</p>
        </div>
        <button type="button" aria-label="Close" onClick={() => ref.current?.close()} className="grid place-items-center size-9 rounded-lg text-ink-500 hover:bg-slate-100"><X className="size-5" /></button>
      </header>

      <div className="p-5">
        {info?.passes.length > 1 && (
          <label className="mb-4 block text-sm font-medium text-ink-700">Passes to send
            <select value={selected} disabled={busy || !ready} onChange={(e) => select(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl bg-white px-3 text-ink-900 ring-1 ring-slate-200">
              <option value={ALL}>All {info.passes.length} passes (whole family)</option>
              {info.passes.map((p) => <option key={p.user.id} value={p.user.id}>{p.user.fullName} only</option>)}
            </select>
          </label>
        )}
        {error && <p role="alert" className="mb-4 rounded-xl bg-danger-50 p-3 text-sm text-danger-600">{error}</p>}
        {!ready ? (!error && <div className="flex justify-center py-16"><Spinner /></div>) : (
          <div className={isAll ? 'space-y-5' : 'grid gap-5 sm:grid-cols-[13rem_1fr]'}>
            {isAll ? (
              <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                {passes.map((p) => (
                  <li key={p.user.id} className="min-w-0">
                    <img src={pngs[p.user.id].url} alt={`QR pass for ${p.user.fullName}`} className="w-full rounded-lg ring-1 ring-slate-200" />
                    <p className="mt-1 flex items-center gap-1 text-xs font-medium text-ink-700">
                      {sent[p.user.id] && <Check className="size-3.5 shrink-0 text-success-600" aria-label="Sent" />}
                      <span className="truncate" title={p.user.fullName}>{p.user.fullName}</span>
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <img src={pngs[single.user.id].url} alt={`QR pass for ${single.user.fullName}`} className="mx-auto w-full max-w-52 rounded-xl ring-1 ring-slate-200" />
            )}
            <div className="min-w-0 space-y-4">
              {info.mode === 'api' ? (
                <>
                  {single ? (
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                      {[['Name', single.user.fullName], ['Event', EVENT.name], ['Pass code', single.user.code], ['Mobile', info.phone], ['Guests', single.guests]].map(([k, v]) => (
                        <div key={k} className="contents"><dt className="text-ink-500">{k}</dt><dd className="font-semibold text-ink-900 break-words">{v}</dd></div>
                      ))}
                    </dl>
                  ) : (
                    <p className="text-sm text-ink-700">Each pass goes as its own WhatsApp message with its QR code, all to +{info.to}.</p>
                  )}
                  {allSent
                    ? <p role="status" className="flex items-center gap-2 rounded-xl bg-success-50 p-3 text-sm font-semibold text-success-600"><Check className="size-4" /> {passes.length > 1 ? `All ${passes.length} passes accepted by WhatsApp` : 'Accepted by WhatsApp'}</p>
                    : <Button variant="success" icon={Send} loading={busy} onClick={sendApi} className="w-full">
                        {progress || (isAll ? `Send all ${passes.length} passes` : 'Send QR and details')}
                      </Button>}
                </>
              ) : (
                <>
                  <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-xl bg-slate-50 p-3 font-sans text-sm text-ink-700">{message}</pre>
                  {localLink && <p className="rounded-xl bg-warn-50 p-3 text-xs text-ink-700">The pass links point to this local address and won’t open for the attendee. Send the QR images too, or set PUBLIC_APP_URL.</p>}
                  <div className="grid gap-2">
                    {canShare && (
                      <Button variant="success" icon={Share2} onClick={share}>
                        {isAll ? `Share all ${passes.length} passes on WhatsApp` : 'Share pass on WhatsApp'}
                      </Button>
                    )}
                    <Button variant="secondary" icon={copied ? Check : Copy} onClick={copyImage}>
                      {copied ? (isAll ? 'Image of all passes copied' : 'QR image copied') : (isAll ? '1. Copy one image with all passes' : '1. Copy QR image')}
                    </Button>
                    <a href={`https://wa.me/${info.to}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" onClick={openChat}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-success-600 px-4 text-sm font-semibold text-white hover:bg-success-500">
                      <MessageCircle className="size-4" /> Open WhatsApp chat (copies the image)
                    </a>
                    {marked && marked !== 'saving' ? (
                      <p role="status" className="flex items-center gap-2 rounded-xl bg-success-50 p-3 text-sm font-semibold text-success-600">
                        <Check className="size-4 shrink-0" />
                        <span className="flex-1">Marked as sent{marked.ids.length > 1 ? ` (${marked.ids.length} passes)` : ''}</span>
                        <button type="button" onClick={() => recordSent(true)} className="text-xs font-semibold text-ink-500 underline hover:text-ink-900">Undo</button>
                      </p>
                    ) : (
                      <Button variant="ghost" icon={Check} loading={marked === 'saving'} onClick={() => recordSent()}>
                        Mark as sent (sent another way)
                      </Button>
                    )}
                    <p className="text-xs text-ink-500">
                      WhatsApp links can't attach pictures, so the pass image is copied for you. In the chat press
                      <strong> Ctrl+V / ⌘V</strong> to paste the image, then press send.
                      {isAll && ' The message also has every pass link.'}
                    </p>
                  </div>
                </>
              )}
              <div className="flex flex-wrap gap-2">
                {isAll ? (
                  <>
                    <Button size="sm" variant="ghost" icon={Download} onClick={downloadAll}>Download all {passes.length}</Button>
                    <Button size="sm" variant="ghost" icon={Download} onClick={() => downloadBlob(combined, `${passes[0].user.code}-all-passes.png`)}>Download combined image</Button>
                  </>
                ) : (
                  <Button size="sm" variant="ghost" icon={Download} onClick={() => downloadBlob(pngs[single.user.id].blob, `${single.user.code}.png`)}>Download</Button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
