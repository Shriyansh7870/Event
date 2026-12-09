// Read-only view of everything an attendee filled in on the registration form, plus pass, approval, check-in and family.
import { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { Avatar, Badge, Button } from '../../../components/ui.jsx';
import { Skeleton, formatTime } from '../shared.jsx';
import { CopyButton } from './common.jsx';
import { familyLabel } from '../../../lib/family.js';

/** Photo that opens a zoomable full-screen view when clicked. */
function ZoomablePhoto({ src, name, size, onZoom }) {
  if (!src) return <Avatar src={null} name={name} size={size} />;
  return (
    <button type="button" onClick={() => onZoom({ src, name })} title="Click to zoom" aria-label={`Zoom photo of ${name}`}
      className="group/zp relative shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
      <Avatar src={src} name={name} size={size} />
      <span className="absolute inset-0 grid place-items-center rounded-full bg-ink-900/0 text-white opacity-0 transition group-hover/zp:bg-ink-900/40 group-hover/zp:opacity-100">
        <ZoomIn className="size-1/3 min-w-4 max-w-6" />
      </span>
    </button>
  );
}

/** Full-screen photo viewer: zoom with buttons, mouse wheel or click; Esc / backdrop closes. */
function PhotoViewer({ photo, onClose }) {
  const [scale, setScale] = useState(1);
  const zoom = (d) => setScale((z) => Math.min(4, Math.max(1, Math.round((z + d) * 4) / 4)));
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
      if (e.key === '+' || e.key === '=') zoom(0.5);
      if (e.key === '-') zoom(-0.5);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const base = 'min(80vw, 72vh)';
  const ctl = 'grid size-10 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20 disabled:opacity-40';
  return (
    <div role="dialog" aria-modal="true" aria-label={`Photo of ${photo.name}`} className="fixed inset-0 z-[100] flex flex-col bg-ink-900/90 backdrop-blur-sm animate-fade-up">
      <div className="flex items-center gap-2 px-4 py-3 text-white">
        <p className="min-w-0 flex-1 truncate font-semibold">{photo.name}</p>
        <button type="button" className={ctl} onClick={() => zoom(-0.5)} disabled={scale <= 1} aria-label="Zoom out"><ZoomOut className="size-5" /></button>
        <span className="w-12 text-center text-sm tabular-nums">{Math.round(scale * 100)}%</span>
        <button type="button" className={ctl} onClick={() => zoom(0.5)} disabled={scale >= 4} aria-label="Zoom in"><ZoomIn className="size-5" /></button>
        <a href={photo.src} download={`${photo.name.replace(/\s+/g, '-').toLowerCase()}.jpg`} className={ctl} aria-label="Download photo"><Download className="size-5" /></a>
        <button type="button" className={ctl} onClick={onClose} aria-label="Close"><X className="size-5" /></button>
      </div>
      <div className="flex flex-1 overflow-auto p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        onWheel={(e) => zoom(e.deltaY < 0 ? 0.25 : -0.25)}>
        <img src={photo.src} alt={photo.name} onClick={() => setScale((z) => (z > 1 ? 1 : 2))}
          style={{ width: `calc(${base} * ${scale})`, height: 'auto', cursor: scale > 1 ? 'zoom-out' : 'zoom-in' }}
          className="m-auto max-w-none rounded-xl shadow-2xl ring-1 ring-white/10 transition-[width] duration-150" />
      </div>
      <p className="pb-3 text-center text-xs text-white/60">Scroll or use + / − to zoom · click the photo to toggle · Esc to close</p>
    </div>
  );
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const FOOD = { veg: 'Veg', nonveg: 'Non-veg' };
const memberLine = (m) => [m.age != null && `${m.age} yrs`, m.gender && cap(m.gender), m.food && FOOD[m.food]].filter(Boolean).join(' · ');

function Row({ label, children }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-3 py-2 text-sm">
      <dt className="text-ink-500">{label}</dt>
      <dd className="min-w-0 break-words text-ink-900">{children ?? <span className="text-ink-400">—</span>}</dd>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="mt-5">
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-400">{title}</h3>
      <dl className="divide-y divide-slate-100">{children}</dl>
    </section>
  );
}

function statusOf(u) {
  if (u.status === 'cancelled') return <Badge tone="danger">Cancelled</Badge>;
  if (u.approval === 'rejected') return <Badge tone="danger">Rejected</Badge>;
  if (u.approval === 'pending') return <Badge tone="warn">Awaiting approval</Badge>;
  if (u.checkedIn) return <Badge tone="success">Checked in</Badge>;
  return <Badge tone="neutral">Not arrived</Badge>;
}

export default function ViewDialog({ user: row, call, onClose, onChanged }) {
  const ref = useRef(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [zoomed, setZoomed] = useState(null); // { src, name }
  const [undo, setUndo] = useState({ ask: false, busy: false, error: '' }); // undo this pass's check-in

  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    call(`/admin/users/${row.id}`, { signal: ctrl.signal })
      .then(setData)
      .catch((e) => { if (e.name !== 'AbortError') setError(e.message || 'Could not load details.'); });
    return () => ctrl.abort();
  }, [call, row.id]);

  const u = data?.user || row;
  const c = data?.checkin;

  async function undoCheckin() {
    setUndo({ ask: true, busy: true, error: '' });
    try {
      await call(`/admin/users/${row.id}/checkins`, { method: 'DELETE' });
      setData((d) => d && { ...d, checkin: null, user: { ...d.user, checkedIn: false, checkedInAt: null } });
      setUndo({ ask: false, busy: false, error: '' });
      onChanged?.();
    } catch (e) {
      setUndo({ ask: true, busy: false, error: e.message || 'Could not undo the check-in.' });
    }
  }
  const guests = [...(u.adults || []).map((m) => ({ ...m, kind: cap(m.relationship) })), ...(u.kids || []).map((m, i) => ({ ...m, kind: `Child ${i + 1}` }))];

  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { if (zoomed) e.preventDefault(); }} aria-labelledby="view-title"
      className="m-auto w-[min(34rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-slate-900/50">
      <div className="sticky top-0 z-10 flex items-start gap-4 border-b border-slate-100 bg-white p-5">
        <ZoomablePhoto src={u.photo} name={u.fullName} size="size-16 shrink-0 text-lg" onZoom={setZoomed} />
        <div className="min-w-0 flex-1">
          <h2 id="view-title" className="text-lg font-bold leading-tight text-ink-900 break-words">{u.fullName}</h2>
          {familyLabel(u) && <p className="text-sm font-medium text-brand-700">{familyLabel(u)}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {statusOf(u)}
            <span className="inline-flex items-center gap-1 font-mono text-xs text-ink-700">{u.code}<CopyButton value={u.code} label="Copy code" /></span>
          </div>
        </div>
        <button type="button" onClick={() => ref.current?.close()} aria-label="Close" className="grid size-9 place-items-center rounded-lg text-ink-500 hover:bg-slate-100"><X className="size-5" /></button>
      </div>

      <div className="px-5 pb-5">
        {error && <p role="alert" className="mt-4 rounded-xl bg-danger-50 p-3 text-sm text-danger-600">{error}</p>}

        <Section title="Registration form">
          {!u.primaryId && <Row label="Employee ID">{u.employeeCode ? <span className="font-mono">{u.employeeCode}</span> : null}</Row>}
          {!u.primaryId && <Row label="Designation">{u.designation || null}</Row>}
          <Row label={u.primaryId ? 'Full name' : 'Associate name'}>{u.fullName}</Row>
          {u.primaryId && <Row label="Relationship">{cap(u.relation)}</Row>}
          {(u.age != null || u.gender) && <Row label="Age / gender">{[u.age != null && `${u.age} yrs`, u.gender && cap(u.gender)].filter(Boolean).join(' · ')}</Row>}
          <Row label="Food preference">{FOOD[u.foodPreference] || null}</Row>
          <Row label="WhatsApp number">{u.phone ? <span className="tabular-nums">{u.phone}</span> : u.primaryId ? <span className="text-ink-500">Uses main registrant's number</span> : null}</Row>
          {u.email && <Row label="Email">{u.email}</Row>}
          {u.organization && <Row label="Organization">{u.organization}</Row>}
          {!u.primaryId && (
            <Row label={`Guests (${guests.length})`}>
              {guests.length ? (
                <ul className="space-y-1">{guests.map((g, i) => (
                  <li key={i}>{g.name} <span className="text-ink-500">· {g.kind}</span>{memberLine(g) && <span className="block text-xs text-ink-500">{memberLine(g)}</span>}</li>
                ))}</ul>
              ) : 'Coming alone'}
            </Row>
          )}
          {!u.primaryId && u.transport && (
            <Row label="Transport">
              {u.transport.required ? <>Required · <strong>{u.transport.route}</strong>{u.transport.landmark && <span className="block text-ink-500">Landmark: {u.transport.landmark}</span>}</> : 'Not required'}
            </Row>
          )}
          {!u.primaryId && <Row label="Accessibility / allergies">{u.notes || null}</Row>}
          <Row label="Photo">{u.photo ? <button type="button" onClick={() => setZoomed({ src: u.photo, name: u.fullName })} className="font-semibold text-brand-700 hover:underline">View photo</button> : 'Not uploaded'}</Row>
        </Section>

        <Section title="Pass">
          <Row label="Registered">{formatTime(u.createdAt)}</Row>
          <Row label="Source">{u.source === 'bulk' ? `Bulk upload${u.batchId ? ` · ${u.batchId}` : ''}` : 'Self-registered'}</Row>
          <Row label="Approval">
            {cap(u.approval)}
            {u.approvedBy && <span className="text-ink-500"> · by {u.approvedBy}, {formatTime(u.approvedAt)}</span>}
            {u.approvalNote && <span className="block text-ink-600">“{u.approvalNote}”</span>}
          </Row>
          {u.status === 'cancelled' && (
            <Row label="Cancelled">
              {u.cancelReason}<span className="block text-ink-500">{u.cancelledBy} · {formatTime(u.cancelledAt)}</span>
            </Row>
          )}
          {!u.primaryId && <Row label="Declaration">{u.consentAt ? `Accepted ${formatTime(u.consentAt)}` : null}</Row>}
          <Row label="WhatsApp">{u.whatsappSentAt ? `Sent ${formatTime(u.whatsappSentAt)}` : 'Not sent'}</Row>
        </Section>

        <Section title="Entry">
          {!data && !error ? <Skeleton className="my-2 h-4 w-48" /> : c ? (
            <>
              <Row label="Checked in">{formatTime(c.scannedAt)}</Row>
              <Row label="Gate / device">{c.deviceName || c.deviceId}</Row>
              <Row label="Verified by">{c.verifiedBy || null}</Row>
              <div className="py-2">
                {!undo.ask ? (
                  <Button variant="secondary" size="sm" icon={RotateCcw} onClick={() => setUndo({ ask: true, busy: false, error: '' })}>Undo check-in</Button>
                ) : (
                  <div className="rounded-xl bg-warn-50 p-3 text-sm text-ink-700">
                    <p>Remove this check-in? <strong>{u.fullName}</strong> will show as <em>Not arrived</em> and the pass can be scanned in again.</p>
                    {undo.error && <p role="alert" className="mt-1 text-danger-600">{undo.error}</p>}
                    <div className="mt-2 flex gap-2">
                      <Button variant="danger" size="sm" loading={undo.busy} disabled={undo.busy} onClick={undoCheckin}>Undo check-in</Button>
                      <Button variant="secondary" size="sm" disabled={undo.busy} onClick={() => setUndo({ ask: false, busy: false, error: '' })}>Keep</Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : <Row label="Checked in">Not yet</Row>}
        </Section>

        {data?.family?.length > 0 && (
          <Section title={u.primaryId ? 'Same family' : 'Guest passes'}>
            {data.family.map((m) => (
              <div key={m.id} className="flex items-center gap-3 py-2 text-sm">
                <ZoomablePhoto src={m.photo} name={m.fullName} size="size-9 shrink-0 text-xs" onZoom={setZoomed} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{m.fullName} <span className="text-ink-500">· {cap(m.relation) || 'Main registrant'}</span></span>
                  {memberLine(m) && <span className="block truncate text-xs text-ink-500">{memberLine({ ...m, food: m.foodPreference })}</span>}
                </span>
                <span className="font-mono text-xs text-ink-600">{m.code}</span>
                {statusOf(m)}
              </div>
            ))}
          </Section>
        )}

        <div className="mt-6 flex justify-end">
          <Button variant="secondary" onClick={() => ref.current?.close()}>Close</Button>
        </div>
      </div>
      {zoomed && <PhotoViewer photo={zoomed} onClose={() => setZoomed(null)} />}
    </dialog>
  );
}
