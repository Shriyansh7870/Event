// Read-only view of everything an attendee filled in on the registration form, plus pass, approval, check-in and family.
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Avatar, Badge, Button } from '../../../components/ui.jsx';
import { Skeleton, formatTime } from '../shared.jsx';
import { CopyButton } from './common.jsx';
import { familyLabel } from '../../../lib/family.js';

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

export default function ViewDialog({ user: row, call, onClose }) {
  const ref = useRef(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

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
  const guests = [...(u.adults || []).map((m) => ({ ...m, kind: cap(m.relationship) })), ...(u.kids || []).map((m, i) => ({ ...m, kind: `Child ${i + 1}` }))];

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="view-title"
      className="m-auto w-[min(34rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-slate-900/50">
      <div className="sticky top-0 z-10 flex items-start gap-4 border-b border-slate-100 bg-white p-5">
        <Avatar src={u.photo} name={u.fullName} size="size-16 shrink-0 text-lg" />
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
          {!u.primaryId && <Row label="Employee code">{u.employeeCode ? <span className="font-mono">{u.employeeCode}</span> : null}</Row>}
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
              {u.transport.required ? <>Required · <strong>{u.transport.route}</strong><span className="block text-ink-500">Landmark: {u.transport.landmark}</span></> : 'Not required'}
            </Row>
          )}
          {!u.primaryId && <Row label="Accessibility / allergies">{u.notes || null}</Row>}
          <Row label="Photo">{u.photo ? 'Uploaded' : 'Not uploaded'}</Row>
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
          <Row label="WhatsApp">{u.whatsappSentAt ? `Sent ${formatTime(u.whatsappSentAt)}` : 'Not sent'}</Row>
        </Section>

        <Section title="Entry">
          {!data && !error ? <Skeleton className="my-2 h-4 w-48" /> : c ? (
            <>
              <Row label="Checked in">{formatTime(c.scannedAt)}</Row>
              <Row label="Gate / device">{c.deviceName || c.deviceId}</Row>
              <Row label="Verified by">{c.verifiedBy || null}</Row>
            </>
          ) : <Row label="Checked in">Not yet</Row>}
        </Section>

        {data?.family?.length > 0 && (
          <Section title={u.primaryId ? 'Same family' : 'Guest passes'}>
            {data.family.map((m) => (
              <div key={m.id} className="flex items-center gap-3 py-2 text-sm">
                <Avatar src={m.photo} name={m.fullName} size="size-9 shrink-0 text-xs" />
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
    </dialog>
  );
}
