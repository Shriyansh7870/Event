// Admin "Attendees" tab: toolbar (search, status filter, export) + full-width table with pagination. Cards below md.
import { useEffect, useRef, useState } from 'react';
import { Ban, Check, ChevronDown, ChevronLeft, ChevronRight, Download, Eye, FileSpreadsheet, MessageCircle, RotateCcw, Search, Trash2, Upload, Users, X } from 'lucide-react';
import { Avatar, Badge, Button, Input, cx } from '../../../components/ui.jsx';
import { EmptyState, Panel } from '../adminKit.jsx';
import { Skeleton, formatTime, useDebounced } from '../shared.jsx';
import { CopyButton, ErrorBlock, Segmented, fmt, formatDate } from './common.jsx';
import { familyLabel } from '../../../lib/family.js';
import CancelDialog from './CancelDialog.jsx';
import ApprovalDialog from './ApprovalDialog.jsx';
import ViewDialog from './ViewDialog.jsx';
import WhatsAppDialog from './WhatsAppDialog.jsx';
import DeleteDialog from './DeleteDialog.jsx';
import ImportSentDialog from './ImportSentDialog.jsx';
import { downloadBlob } from '../bulk/libs.js';

const REFRESH_MS = 5_000; // pick up gate scans without reloading the page
const PAGE_SIZE = 12; // the server returns one page at a time
// Table columns. Widths are in px, resizable by dragging the header edge, and remembered on this device.
const COLUMNS = [
  { id: 'attendee', label: 'Attendee', width: 220, min: 160 },
  { id: 'empCode', label: 'Emp. code', width: 120, min: 90 },
  { id: 'code', label: 'Pass code', width: 158, min: 110 },
  { id: 'status', label: 'Status', width: 156, min: 120 },
  { id: 'whatsapp', label: 'WhatsApp', width: 150, min: 110 },
  { id: 'mobile', label: 'Mobile', width: 150, min: 90 },
  { id: 'guests', label: 'Family', width: 88, min: 72 },
  { id: 'food', label: 'Food', width: 96, min: 76 },
  { id: 'transport', label: 'Transport', width: 140, min: 90 },
  { id: 'org', label: 'Organization', width: 150, min: 90 },
  { id: 'registered', label: 'Registered', width: 116, min: 96 },
  { id: 'source', label: 'Source', width: 86, min: 70 },
];
const ACTIONS_WIDTH = 234; // fixed, pinned to the right edge
const WIDTHS_KEY = 'qrp.admin.attendeeColumns.v3';

function useColumnWidths() {
  const defaults = Object.fromEntries(COLUMNS.map((c) => [c.id, c.width]));
  const [widths, setWidths] = useState(() => {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem(WIDTHS_KEY) || '{}') }; } catch { return defaults; }
  });
  const save = (next) => { try { localStorage.setItem(WIDTHS_KEY, JSON.stringify(next)); } catch { /* not saved: fine */ } };
  const setWidth = (id, w, persist = true) => setWidths((cur) => {
    const col = COLUMNS.find((c) => c.id === id);
    const next = { ...cur, [id]: Math.round(Math.max(col.min, Math.min(640, w))) };
    if (persist) save(next);
    return next;
  });
  const reset = () => { setWidths(defaults); try { localStorage.removeItem(WIDTHS_KEY); } catch { /* ignore */ } };
  const customized = COLUMNS.some((c) => widths[c.id] !== c.width);
  return { widths, setWidth, reset, customized, defaults };
}

/** Drag (or use arrow keys on) the right edge of a header cell to resize the column. Double-click resets it. */
function ResizeHandle({ col, width, onResize, onReset }) {
  function onPointerDown(e) {
    e.preventDefault();
    const startX = e.clientX;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    document.body.style.cursor = 'col-resize';
    const move = (ev) => onResize(col.id, width + ev.clientX - startX, false);
    const up = (ev) => {
      onResize(col.id, width + ev.clientX - startX, true);
      document.body.style.cursor = '';
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  return (
    <span role="separator" aria-orientation="vertical" aria-label={`Resize ${col.label} column`} aria-valuenow={width} aria-valuemin={col.min} tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={onPointerDown} onDoubleClick={() => onReset(col.id)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); onResize(col.id, width + (e.key === 'ArrowRight' ? 16 : -16), true); }
      }}
      className="group/rh absolute right-0 top-0 z-[1] flex h-full w-3 translate-x-1/2 cursor-col-resize touch-none select-none justify-center outline-none">
      <span className="my-2.5 w-0.5 rounded-full bg-slate-200 transition group-hover/rh:bg-brand-500 group-focus-visible/rh:bg-brand-500 group-active/rh:bg-brand-600" />
    </span>
  );
}

export default function Attendees({ call, stats, onChanged, exportCsv, exporting, exportError }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [wa, setWa] = useState(''); // WhatsApp filter: '' | 'unsent' | 'sent'
  const q = useDebounced(search.trim(), 300);
  // The page belongs to one search + filter; changing either goes back to page 1.
  const view = `${status}|${wa}|${q}`;
  const [paging, setPaging] = useState({ view, page: 1 });
  const page = paging.view === view ? paging.page : 1;
  if (paging.view !== view) setPaging({ view, page: 1 });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const topRef = useRef(null);
  const [waUser, setWaUser] = useState(null);
  const [cancelUser, setCancelUser] = useState(null);
  const [review, setReview] = useState(null); // { user, decision }
  const [viewUser, setViewUser] = useState(null);
  const [deleteUser, setDeleteUser] = useState(null);
  const [xlsx, setXlsx] = useState({ busy: false, error: '' }); // Approved tab: Excel with pass links
  const [importing, setImporting] = useState(false); // Approved tab: provider's sent list
  const cols = useColumnWidths();
  const tableWidth = COLUMNS.reduce((sum, c) => sum + cols.widths[c.id], 0) + ACTIONS_WIDTH;

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    const params = new URLSearchParams({ search: q, status, wa, page: String(page), limit: String(PAGE_SIZE) });
    call(`/admin/users?${params}`, { signal: ctrl.signal })
      .then((d) => { setData(d); setError(''); })
      .catch((e) => { if (e.name !== 'AbortError') setError(e.message || 'Could not load attendees.'); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [call, q, status, wa, page, reload]);

  // Quiet background refresh of the current page. Errors are ignored; the next tick retries.
  useEffect(() => {
    const ctrl = new AbortController();
    let running = false;
    const params = new URLSearchParams({ search: q, status, wa, page: String(page), limit: String(PAGE_SIZE) });
    const t = setInterval(async () => {
      if (running || document.visibilityState !== 'visible') return;
      running = true;
      try {
        const d = await call(`/admin/users?${params}`, { signal: ctrl.signal });
        if (!ctrl.signal.aborted) { setData(d); setError(''); }
      } catch { /* retry on the next tick */ } finally { running = false; }
    }, REFRESH_MS);
    return () => { clearInterval(t); ctrl.abort(); };
  }, [call, q, status, wa, page]);

  /** A pass was sent (or a manual mark undone): `state` = { whatsappSentAt, whatsappSentCount }. */
  function markSent(id, state) {
    const mark = (u) => (u.id === id ? { ...u, ...state } : u);
    setData((d) => d && { ...d, items: d.items.map((u) => ({ ...mark(u), ...(u.members && { members: u.members.map(mark) }) })) });
  }

  function patchUser(user) {
    setData((d) => d && { ...d, items: d.items.map((u) => (u.id === user.id ? { ...u, ...user } : u)) });
    setReload((r) => r + 1); // family members change with the main registrant
    onChanged();
  }
  const [open, setOpen] = useState(() => new Set()); // expanded registrations
  const toggleOpen = (id) => setOpen((cur) => { const n = new Set(cur); if (!n.delete(id)) n.add(id); return n; });

  /** Approved tab: every approved pass (family members included) in Excel, each with its personal pass link. */
  async function exportApprovedXlsx() {
    setXlsx({ busy: true, error: '' });
    try {
      // Only passes not yet sent on WhatsApp, so the list for the provider never sends a pass twice.
      const res = await call('/admin/passes', { method: 'POST', body: { approved: true, unsent: true } });
      if (!res.items.length) { setXlsx({ busy: false, error: 'Every approved pass has already been sent. Nothing to export.' }); return; }
      // One row per person, grouped by family; the employee's details only on the family's first row.
      const { generateFamilyXlsx } = await import('../bulk/generators.js');
      const blob = await generateFamilyXlsx(res.items, { appUrl: res.appUrl });
      downloadBlob(blob, `HMSI-passes-to-send-${new Date().toISOString().slice(0, 10)}.xlsx`);
      setXlsx({ busy: false, error: '' });
    } catch (e) {
      setXlsx({ busy: false, error: e.message || 'Could not create the Excel file.' });
    }
  }

  function goPage(p) {
    setPaging({ view, page: p });
    topRef.current?.scrollIntoView({ block: 'nearest' });
  }

  const filters = [
    // Counts are registrations (a family is one row), from the list endpoint.
    { id: 'all', label: 'All', count: data?.counts?.all },
    { id: 'approval', label: 'Awaiting approval', short: 'Approval', count: data?.counts?.approval },
    { id: 'approved', label: 'Approved', short: 'Approved', count: data?.counts?.approved },
    { id: 'rejected', label: 'Rejected', short: 'Rejected', count: data?.counts?.rejected },
    { id: 'checked', label: 'Checked in', short: 'Arrived', count: data?.counts?.checked },
    { id: 'pending', label: 'Not arrived', short: 'Pending', count: data?.counts?.pending },
  ];

  return (
    <div className="animate-fade-up" ref={topRef}>
      <Panel bodyClassName="p-0">
        {/* toolbar */}
        <div className="flex flex-col xl:flex-row xl:items-center gap-3 px-4 sm:px-5 py-4 border-b border-slate-100">
          <div className="flex-1 min-w-0 xl:max-w-md">
            <Input icon={Search} type="search" value={search} onChange={(e) => setSearch(e.target.value)} className="h-10"
              placeholder="Search name, emp. code, pass code, mobile" aria-label="Search attendees" />
          </div>
          <div className="flex items-center gap-3 xl:ml-auto min-w-0">
            <div className="overflow-x-auto [scrollbar-width:none] min-w-0 flex-1 sm:flex-none">
              <Segmented value={status} onChange={setStatus} options={filters} label="Filter by status" />
            </div>
            <select value={wa} onChange={(e) => setWa(e.target.value)} aria-label="Filter by WhatsApp pass sent"
              className={cx('h-10 shrink-0 rounded-xl px-3 text-sm font-semibold ring-1', wa ? 'bg-success-50 text-success-600 ring-success-500/40' : 'bg-white text-ink-700 ring-slate-200')}>
              <option value="">WhatsApp: all</option>
              <option value="unsent">Pass not sent{data?.counts?.waUnsent != null ? ` (${data.counts.waUnsent})` : ''}</option>
              <option value="sent">Pass sent{data?.counts?.waSent != null ? ` (${data.counts.waSent})` : ''}</option>
            </select>
            {cols.customized && (
              <span className="hidden md:block shrink-0">
                <Button variant="ghost" size="sm" icon={RotateCcw} onClick={cols.reset} className="h-10" title="Reset column widths">Reset columns</Button>
              </span>
            )}
            <span className="hidden sm:flex shrink-0 gap-2">
              <Button variant="secondary" size="sm" icon={Upload} onClick={() => setImporting(true)} className="h-10"
                title="Upload the WhatsApp provider's sheet to mark those passes as sent">Import sent list</Button>
              {status === 'approved' ? (
                  <Button variant="secondary" size="sm" icon={FileSpreadsheet} loading={xlsx.busy} onClick={exportApprovedXlsx} className="h-10"
                    title="Approved passes not yet sent on WhatsApp, family members included, with each person's pass link">Export not sent</Button>
              ) : (
                <Button variant="secondary" size="sm" icon={Download} loading={exporting} onClick={exportCsv} className="h-10">Export CSV</Button>
              )}
            </span>
          </div>
        </div>
        {xlsx.error && <p role="alert" className="px-5 py-2 text-sm text-danger-600 bg-danger-50 border-b border-danger-500/20">{xlsx.error}</p>}
        {exportError && <p role="alert" className="px-5 py-2 text-sm text-danger-600 bg-danger-50 border-b border-danger-500/20">{exportError}</p>}

        <div aria-busy={loading}>
          {error ? (
            <ErrorBlock message={error} onRetry={() => setReload((r) => r + 1)} />
          ) : !data ? (
            <TableSkeleton rows={8} />
          ) : data.items.length === 0 ? (
            <EmptyState icon={q ? Search : Users} title={q ? 'No attendees found' : 'No one in this view yet'}>
              {q ? `Nothing matches “${q}”. Try a code or mobile number.` : 'Attendees appear here as soon as they register.'}
            </EmptyState>
          ) : (
            <div className={cx('transition-opacity', loading && 'opacity-60')}>
              {/* md+: table. Scrolls sideways when columns are wide; the actions column stays pinned on the right. */}
              <div className="hidden md:block overflow-auto max-h-[calc(100dvh-17rem)] min-h-[20rem] overscroll-x-contain">
                <table className="table-fixed text-sm border-separate border-spacing-0" style={{ width: tableWidth, minWidth: '100%' }}>
                  <colgroup>
                    {COLUMNS.map((c) => <col key={c.id} style={{ width: cols.widths[c.id] }} />)}
                    <col style={{ width: ACTIONS_WIDTH }} />
                  </colgroup>
                  <thead>
                    <tr>
                      {COLUMNS.map((c) => (
                        <th key={c.id} scope="col" className={cx(HEAD, 'relative')}>
                          <span className="block truncate">{c.label}</span>
                          <ResizeHandle col={c} width={cols.widths[c.id]} onResize={cols.setWidth} onReset={(id) => cols.setWidth(id, cols.defaults[id])} />
                        </th>
                      ))}
                      <th scope="col" className={cx(HEAD, PIN, 'z-[4] text-right')}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((u) => <UserRow key={u.id} user={u} open={open.has(u.id)} onToggle={() => toggleOpen(u.id)} onWhatsApp={setWaUser} onCancel={setCancelUser} onReview={(u, decision) => setReview({ user: u, decision })} onView={setViewUser} onDelete={setDeleteUser} call={call} onPatched={patchUser} />)}
                  </tbody>
                </table>
              </div>
              {/* phones: cards */}
              <ul className="md:hidden divide-y divide-slate-100">
                {data.items.map((u) => <UserCard key={u.id} user={u} onWhatsApp={setWaUser} onCancel={setCancelUser} onReview={(u, decision) => setReview({ user: u, decision })} onView={setViewUser} onDelete={setDeleteUser} call={call} onPatched={patchUser} />)}
              </ul>
            </div>
          )}
        </div>

        {data && !error && data.total > 0 && (
          <Pagination page={data.page} pages={data.pages} total={data.total} loading={loading}
            onPage={goPage} />
        )}
      </Panel>
      {cancelUser && <CancelDialog user={cancelUser} call={call} onCancelled={patchUser} onClose={() => setCancelUser(null)} />}
      {viewUser && <ViewDialog user={viewUser} call={call} onChanged={() => { setReload((r) => r + 1); onChanged(); }} onClose={() => setViewUser(null)} />}
      {review && <ApprovalDialog user={review.user} decision={review.decision} call={call} onDone={patchUser} onSent={markSent} onClose={() => setReview(null)} />}
      {deleteUser && <DeleteDialog user={deleteUser} call={call} onDeleted={() => { setReload((r) => r + 1); onChanged(); }} onClose={() => setDeleteUser(null)} />}
      {importing && <ImportSentDialog call={call} onImported={() => setReload((r) => r + 1)} onClose={() => setImporting(false)} />}
      {waUser && <WhatsAppDialog user={waUser} call={call} onSent={markSent} onClose={() => setWaUser(null)} />}
    </div>
  );
}

function Pagination({ page, pages, total, loading, onPage }) {
  const from = (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 sm:px-5 py-3 border-t border-slate-100 text-sm">
      <p className="text-ink-500 tabular-nums">
        Showing <span className="font-semibold text-ink-900">{fmt(from)}–{fmt(to)}</span> of <span className="font-semibold text-ink-900">{fmt(total)}</span>
      </p>
      <div className="sm:ml-auto flex flex-wrap items-center gap-3">
        {pages > 1 && (
          <nav className="flex items-center gap-1" aria-label="Pagination">
            <PageBtn disabled={page <= 1 || loading} onClick={() => onPage(page - 1)} label="Previous page"><ChevronLeft className="size-4" /></PageBtn>
            {pageList(page, pages).map((p, i) => p === '…'
              ? <span key={`e${i}`} className="w-8 text-center text-ink-400">…</span>
              : <PageBtn key={p} active={p === page} disabled={loading} onClick={() => onPage(p)} label={`Page ${p}`}>{fmt(p)}</PageBtn>)}
            <PageBtn disabled={page >= pages || loading} onClick={() => onPage(page + 1)} label="Next page"><ChevronRight className="size-4" /></PageBtn>
          </nav>
        )}
      </div>
    </div>
  );
}

function pageList(page, pages) {
  const set = new Set([1, pages, page, page - 1, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((p) => set.add(p));
  if (page >= pages - 2) [pages - 1, pages - 2, pages - 3].forEach((p) => set.add(p));
  const list = [...set].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  const out = [];
  list.forEach((p, i) => {
    if (i && p - list[i - 1] > 1) out.push('…');
    out.push(p);
  });
  return out;
}

function PageBtn({ active, children, label, ...props }) {
  return (
    <button type="button" aria-label={label} aria-current={active ? 'page' : undefined} {...props}
      className={cx('min-w-9 h-9 px-2 rounded-lg text-sm font-semibold tabular-nums grid place-items-center transition disabled:opacity-40 disabled:pointer-events-none',
        active ? 'bg-brand-600 text-white shadow-sm' : 'text-ink-700 ring-1 ring-slate-200 bg-white hover:bg-slate-50')}>
      {children}
    </button>
  );
}

function TableSkeleton({ rows }) {
  return (
    <div>
      <div className="hidden md:block h-10 bg-slate-50 border-b border-slate-100" />
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 px-5 h-[60px]">
            <Skeleton className="size-9 rounded-full shrink-0" />
            <div className="flex-1 space-y-1.5 min-w-0"><Skeleton className="h-3.5 w-40 max-w-full" /><Skeleton className="h-3 w-52 max-w-full" /></div>
            <Skeleton className="hidden md:block h-3.5 w-24" />
            <Skeleton className="hidden xl:block h-3.5 w-20" />
            <Skeleton className="hidden 2xl:block h-3.5 w-28" />
            <Skeleton className="hidden md:block h-5 w-14 rounded-full" />
            <Skeleton className="hidden md:block h-5 w-20 rounded-full" />
            <Skeleton className="h-8 w-24 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Cancel opens the reason dialog; reactivate uses a two-tap confirm. */
function useToggleStatus(user, call, onPatched, onCancel) {
  const [armed, setArmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const timer = useRef(null);
  const cancelled = user.status === 'cancelled';
  useEffect(() => () => clearTimeout(timer.current), []);

  async function toggle() {
    if (!cancelled) { onCancel(user); return; }
    if (!armed) {
      setArmed(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setArmed(false), 3500);
      return;
    }
    clearTimeout(timer.current);
    setSaving(true);
    setErr('');
    try {
      const res = await call(`/admin/users/${user.id}`, { method: 'PATCH', body: { status: 'active' } });
      onPatched(res.user);
    } catch (e) {
      setErr(e.message || 'Update failed');
    } finally {
      setSaving(false);
      setArmed(false);
    }
  }
  return { armed, saving, err, cancelled, toggle };
}

const BTN = 'h-8 rounded-lg text-[13px] font-semibold whitespace-nowrap';

/** Square icon button with a tooltip; the label is also read by screen readers. */
function IconBtn({ icon: Icon, label, tone = 'neutral', className, ...props }) {
  const tones = {
    neutral: 'text-ink-600 ring-slate-200 hover:bg-slate-100 hover:text-ink-900',
    danger: 'text-danger-600 ring-danger-500/30 hover:bg-danger-50',
  };
  return (
    <button type="button" aria-label={label} title={label} {...props}
      className={cx('grid size-8 shrink-0 place-items-center rounded-lg bg-white ring-1 transition disabled:opacity-40 disabled:pointer-events-none', tones[tone], className)}>
      <Icon className="size-4" />
    </button>
  );
}

/**
 * Every row has the same layout: [View] [main action] [secondary action].
 * Pending: Approve / Reject. Rejected: Approve. Approved: Send on WhatsApp / Cancel pass. Cancelled: Reactivate.
 */
function Actions({ user, t, onWhatsApp, onReview, onView, onDelete }) {
  const name = user.fullName;
  let main = null;
  let side = null;
  if (t.cancelled) {
    main = (
      <Button size="sm" variant={t.armed ? 'primary' : 'secondary'} loading={t.saving} onClick={t.toggle} icon={RotateCcw} className={cx(BTN, 'px-2.5 flex-1')}>
        {t.armed ? 'Confirm' : 'Reactivate'}
      </Button>
    );
  } else if (user.approval === 'pending' || user.approval === 'rejected') {
    main = <Button size="sm" variant="success" icon={Check} className={cx(BTN, 'px-2.5 flex-1')} onClick={() => onReview(user, 'approved')}>Approve</Button>;
    side = user.approval === 'pending' && <IconBtn icon={X} tone="danger" label={`Reject ${name}`} onClick={() => onReview(user, 'rejected')} />;
  } else {
    const sent = user.whatsappSentAt;
    main = (
      <Button size="sm" variant={sent ? 'secondary' : 'success'} icon={MessageCircle} onClick={() => onWhatsApp(user)} className={cx(BTN, 'px-2.5 flex-1')}
        aria-label={`${sent ? 'Resend' : 'Send'} pass to ${name} on WhatsApp`} title={sent ? `Sent ${formatTime(sent)}${user.whatsappSentCount > 1 ? ` · ${user.whatsappSentCount} times` : ''}` : 'Send QR pass on WhatsApp'}>
        {sent ? 'Resend' : 'Send'}
      </Button>
    );
    side = <IconBtn icon={Ban} tone="danger" label={`Cancel pass of ${name}`} onClick={t.toggle} />;
  }
  return (
    <div className="flex w-full items-center gap-1.5">
      <IconBtn icon={Eye} label={`View all details of ${name}`} onClick={() => onView(user)} />
      {main}
      {side || <span className="size-8 shrink-0" aria-hidden />}
      {onDelete && !user.primaryId && <IconBtn icon={Trash2} tone="danger" label={`Delete registration of ${name}`} onClick={() => onDelete(user)} />}
    </div>
  );
}


/** Under the status of an approved pass: whether its QR pass went out on WhatsApp, when, and how many times. */
function SentInfo({ user }) {
  if (user.status === 'cancelled' || user.approval === 'pending' || user.approval === 'rejected') return null;
  if (!user.whatsappSentAt) return <p className="mt-1 text-xs font-semibold text-warn-600">Pass not sent</p>;
  const times = user.whatsappSentCount > 1 ? ` · ${user.whatsappSentCount}×` : '';
  return (
    <p className="mt-1 flex items-center gap-1 text-xs text-success-600 tabular-nums" title={`Sent on WhatsApp ${formatTime(user.whatsappSentAt)}${user.whatsappSentBy ? ` by ${user.whatsappSentBy}` : ''}`}>
      <Check className="size-3 shrink-0" /><span className="truncate">Sent {formatTime(user.whatsappSentAt)}{times}</span>
    </p>
  );
}

/** WhatsApp column: Sent (when, how many times, by whom on hover) or Not sent. Only for approved, active passes. */
function WhatsAppCell({ user }) {
  if (user.status === 'cancelled' || user.approval === 'pending' || user.approval === 'rejected') return <span className="text-ink-300">—</span>;
  if (!user.whatsappSentAt) return <Badge tone="warn">Not sent</Badge>;
  return (
    <div className="min-w-0" title={`Sent on WhatsApp ${formatTime(user.whatsappSentAt)}${user.whatsappSentBy ? ` by ${user.whatsappSentBy}` : ''}`}>
      <Badge tone="success">Sent{user.whatsappSentCount > 1 ? ` ${user.whatsappSentCount}×` : ''}</Badge>
      <p className="mt-1 truncate text-xs text-ink-500 tabular-nums">{formatTime(user.whatsappSentAt)}</p>
    </div>
  );
}

function StatusBadge({ user, family = false }) {
  const members = family ? (user.members || []) : [];
  if (members.length && user.status !== 'cancelled' && user.approval !== 'pending' && user.approval !== 'rejected') {
    const people = [user, ...members].filter((p) => p.status !== 'cancelled');
    const arrived = people.filter((p) => p.checkedIn).length;
    if (arrived && arrived < people.length) {
      return (
        <div className="min-w-0">
          <Badge tone="warn">{arrived}/{people.length} arrived</Badge>
          {user.checkedIn && <p className="mt-1 text-xs text-ink-500 tabular-nums">{formatTime(user.checkedInAt)}</p>}
        </div>
      );
    }
    if (arrived === people.length && arrived) {
      return (
        <div className="min-w-0">
          <Badge tone="success">All {arrived} checked in</Badge>
          {user.checkedIn && <p className="mt-1 text-xs text-ink-500 tabular-nums">{formatTime(user.checkedInAt)}</p>}
        </div>
      );
    }
  }
  if (user.status === 'cancelled') {
    return (
      <div className="min-w-0">
        <Badge tone="danger">Cancelled</Badge>
        {user.cancelReason && (
          <p className="mt-0.5 text-xs text-ink-500 line-clamp-2 break-words" title={`${user.cancelReason} (${user.cancelledBy}, ${formatTime(user.cancelledAt)})`}>{user.cancelReason}</p>
        )}
      </div>
    );
  }
  if (user.approval === 'rejected' || user.approval === 'pending') {
    const rejected = user.approval === 'rejected';
    return (
      <div className="min-w-0">
        <Badge tone={rejected ? 'danger' : 'warn'}>{rejected ? 'Rejected' : 'Awaiting approval'}</Badge>
        {rejected && user.approvalNote && (
          <p className="mt-0.5 text-xs text-ink-500 line-clamp-2 break-words" title={`${user.approvalNote} (${user.approvedBy}, ${formatTime(user.approvedAt)})`}>{user.approvalNote}</p>
        )}
      </div>
    );
  }
  if (user.checkedIn) {
    return (
      <div className="min-w-0">
        <Badge tone="success">Checked in</Badge>
        <p className="mt-1 text-xs text-ink-500 tabular-nums">{formatTime(user.checkedInAt)}</p>
      </div>
    );
  }
  return <Badge tone="neutral">Not arrived</Badge>;
}

function FoodBadge({ food }) {
  if (!food) return <span className="text-ink-300">—</span>;
  return food === 'veg'
    ? <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success-600"><span className="grid size-3.5 place-items-center rounded-sm ring-1 ring-success-600"><span className="size-1.5 rounded-full bg-success-600" /></span>Veg</span>
    : <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-danger-600"><span className="grid size-3.5 place-items-center rounded-sm ring-1 ring-danger-600"><span className="size-1.5 rounded-full bg-danger-600" /></span>Non-veg</span>;
}

function SourceBadge({ user }) {
  return user.source === 'bulk'
    ? <span title={user.batchId ? `Bulk upload · ${user.batchId}` : 'Bulk upload'}><Badge tone="brand">Bulk</Badge></span>
    : <span title="Self-registered"><Badge>Self</Badge></span>;
}

const HEAD = 'sticky top-0 z-[3] h-11 bg-slate-50 px-4 first:pl-5 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500 border-b border-slate-200';
const CELL = 'px-4 first:pl-5 py-3 align-middle border-b border-slate-100 bg-white group-hover:bg-slate-50 transition-colors';
// Pinned right; the shadow separates it from columns scrolling underneath.
const PIN = 'sticky right-0 px-3 shadow-[-8px_0_12px_-10px_rgb(15_23_42/0.25)] border-l border-slate-100';

const RELATION = { spouse: 'Spouse', wife: 'Wife', husband: 'Husband', father: 'Father', mother: 'Mother', child: 'Child' };
const relationLabel = (r) => RELATION[r] || (r ? r.charAt(0).toUpperCase() + r.slice(1) : 'Guest');

/** Small overlapping avatars of the family members. */
function FamilyStack({ user, onToggle, open }) {
  const members = user.members || [];
  if (!members.length) return <span className="text-ink-400">Alone</span>;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} title={members.map((m) => `${m.fullName} (${relationLabel(m.relation)})`).join(', ')}
      className="group/fs flex items-center gap-2 rounded-lg py-1 pr-1.5 text-left hover:bg-slate-100">
      <span className="flex -space-x-2">
        {members.slice(0, 3).map((m) => <Avatar key={m.id} src={m.photo} name={m.fullName} size="size-6 text-[9px] ring-2 ring-white" />)}
      </span>
      <span className="text-xs font-semibold text-ink-700 tabular-nums">+{members.length}</span>
    </button>
  );
}

function UserRow({ user, open, onToggle, onWhatsApp, onCancel, onReview, onView, onDelete, call, onPatched }) {
  const t = useToggleStatus(user, call, onPatched, onCancel);
  const muted = <span className="text-ink-300">—</span>;
  const members = user.members || [];
  return (
    <>
      <tr className="group">
        <td className={CELL}>
          <div className="flex items-center gap-2 min-w-0">
            {members.length ? (
              <button type="button" onClick={onToggle} aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} family of ${user.fullName}`}
                className="-ml-2 grid size-7 shrink-0 place-items-center rounded-lg text-ink-500 hover:bg-slate-100">
                <ChevronDown className={cx('size-4 transition-transform', !open && '-rotate-90')} />
              </button>
            ) : <span className="-ml-2 size-7 shrink-0" aria-hidden />}
            <Avatar src={user.photo} name={user.fullName} size="size-9 shrink-0 text-xs" />
            <div className="min-w-0">
              <p className={cx('font-semibold truncate', t.cancelled ? 'line-through text-ink-400' : 'text-ink-900')} title={user.fullName}>{user.fullName}</p>
              <p className="text-xs text-ink-500 truncate">{members.length ? `${members.length + 1} people · ${members.length + 1} passes` : (user.email || 'Coming alone')}</p>
            </div>
          </div>
        </td>
        <td className={cx(CELL, 'font-mono text-xs font-medium text-ink-700')}><span className="block truncate" title={user.employeeCode || ''}>{user.employeeCode || muted}</span></td>
        <td className={CELL}>
          <div className="flex items-center gap-1 min-w-0">
            <span className="font-mono text-xs font-medium text-ink-700 truncate" title={user.code}>{user.code}</span>
            <span className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"><CopyButton value={user.code} label="Copy code" /></span>
          </div>
        </td>
        <td className={CELL}><StatusBadge user={user} family /></td>
        <td className={CELL}><WhatsAppCell user={user} /></td>
        <td className={cx(CELL, 'tabular-nums text-ink-700')}><span className="block truncate" title={user.phone}>{user.phone || muted}</span></td>
        <td className={CELL}><FamilyStack user={user} open={open} onToggle={onToggle} /></td>
        <td className={CELL}><FoodBadge food={user.foodPreference} /></td>
        <td className={cx(CELL, 'text-ink-700')}>{user.transport?.required ? <span className="block truncate" title={user.transport.route}>{user.transport.route}</span> : user.transport ? <span className="text-ink-400">Not needed</span> : muted}</td>
        <td className={CELL}><span className="block truncate text-ink-700" title={user.organization}>{user.organization || muted}</span></td>
        <td className={cx(CELL, 'text-ink-600 tabular-nums')} title={formatTime(user.createdAt)}><span className="block truncate">{formatDate(user.createdAt)}</span></td>
        <td className={CELL}><SourceBadge user={user} /></td>
        <td className={cx(CELL, PIN)}>
          <Actions user={user} t={t} onWhatsApp={onWhatsApp} onReview={onReview} onView={onView} onDelete={onDelete} />
          {t.err && <p className="text-xs text-danger-600 mt-1 truncate" title={t.err}>{t.err}</p>}
        </td>
      </tr>
      {open && members.map((m, i) => (
        <MemberRow key={m.id} member={m} last={i === members.length - 1} onWhatsApp={onWhatsApp} onCancel={onCancel} onView={onView} call={call} onPatched={onPatched} />
      ))}
    </>
  );
}

/** A family member inside an expanded registration. Approval is decided for the whole family on the main row. */
function MemberRow({ member: m, last, onWhatsApp, onCancel, onView, call, onPatched }) {
  const t = useToggleStatus(m, call, onPatched, onCancel);
  const sub = 'px-4 first:pl-5 py-2.5 align-middle bg-slate-50/80 group-hover:bg-slate-100/70 transition-colors ' + (last ? 'border-b border-slate-200' : 'border-b border-slate-100');
  const waiting = m.approval === 'pending' || m.approval === 'rejected';
  return (
    <tr className="group">
      <td className={sub}>
        <div className="flex items-center gap-2.5 min-w-0 pl-7">
          <span aria-hidden className={cx('w-3 self-stretch border-l-2 border-b-2 border-slate-200 rounded-bl-md -mt-2.5', last ? 'mb-4' : '')} />
          <Avatar src={m.photo} name={m.fullName} size="size-7 shrink-0 text-[10px]" />
          <div className="min-w-0">
            <p className={cx('text-[13px] font-medium truncate', t.cancelled ? 'line-through text-ink-400' : 'text-ink-900')}>{m.fullName}</p>
            <p className="text-[11px] text-ink-500 truncate">{relationLabel(m.relation)}{m.age != null ? ` · ${m.age} yrs` : ''}{m.gender ? ` · ${m.gender}` : ''}</p>
          </div>
        </div>
      </td>
      <td className={sub} />
      <td className={sub}><span className="font-mono text-xs text-ink-600">{m.code}</span></td>
      <td className={sub}><StatusBadge user={m} /></td>
      <td className={sub}><WhatsAppCell user={m} /></td>
      <td className={sub} />
      <td className={sub} />
      <td className={sub}><FoodBadge food={m.foodPreference} /></td>
      <td className={sub} colSpan={4} />
      <td className={cx(sub, PIN)}>
        {waiting ? (
          <div className="flex items-center gap-1.5">
            <IconBtn icon={Eye} label={`View ${m.fullName}`} onClick={() => onView(m)} />
            <span className="text-[11px] text-ink-500">Approved with the family</span>
          </div>
        ) : <Actions user={m} t={t} onWhatsApp={onWhatsApp} onView={onView} />}
      </td>
    </tr>
  );
}

function UserCard({ user, onWhatsApp, onCancel, onReview, onView, onDelete, call, onPatched }) {
  const t = useToggleStatus(user, call, onPatched, onCancel);
  return (
    <li className="px-4 py-3.5">
      <div className="flex items-start gap-3">
        <Avatar src={user.photo} name={user.fullName} size="size-10 shrink-0 text-sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <p className={cx('font-semibold truncate flex-1', t.cancelled ? 'line-through text-ink-400' : 'text-ink-900')} title={user.fullName}>{user.fullName}</p>
            <SourceBadge user={user} />
          </div>
          <p className="text-xs text-ink-500 truncate">{familyLabel(user) || user.email}</p>
          <div className="mt-1 flex items-center gap-1 text-xs text-ink-600">
            <span className="font-mono">{user.code}</span><CopyButton value={user.code} label="Copy code" />
            <span className="text-ink-300">·</span><span className="tabular-nums truncate">{user.phone}</span>
          </div>
        </div>
      </div>
      <div className="mt-2.5 pl-13"><StatusBadge user={user} family /><SentInfo user={user} /></div>
      {user.members?.length > 0 && (
        <ul className="mt-2.5 ml-13 divide-y divide-slate-100 rounded-xl bg-slate-50 px-3 ring-1 ring-slate-100">
          {user.members.map((m) => (
            <li key={m.id} className="flex items-center gap-2.5 py-2">
              <Avatar src={m.photo} name={m.fullName} size="size-7 shrink-0 text-[10px]" />
              <button type="button" onClick={() => onView(m)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-[13px] font-medium text-ink-900">{m.fullName}</span>
                <span className="block truncate text-[11px] text-ink-500">{relationLabel(m.relation)} · <span className="font-mono">{m.code}</span></span>
              </button>
              <StatusBadge user={m} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2.5 pl-13 max-w-xs"><Actions user={user} t={t} onWhatsApp={onWhatsApp} onReview={onReview} onView={onView} onDelete={onDelete} /></div>
      {t.err && <p className="pl-13 text-xs text-danger-600 mt-1">{t.err}</p>}
    </li>
  );
}
