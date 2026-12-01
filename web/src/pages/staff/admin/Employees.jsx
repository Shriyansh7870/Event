// Admin "Employees" tab: the company employee master list. Only employees on this list can register.
// Shows who has registered, declined or not responded yet, and lets admins import the HR list (.xlsx/.csv).
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileSpreadsheet, IdCard, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { Avatar, Badge, Button, Input, cx } from '../../../components/ui.jsx';
import { EmptyState, Panel } from '../adminKit.jsx';
import { Skeleton, useDebounced } from '../shared.jsx';
import { ErrorBlock, Segmented, fmt } from './common.jsx';
import { readSpreadsheet } from '../bulk/libs.js';

const PAGE_SIZE = 25;
const TH = 'sticky top-0 z-[1] h-11 bg-slate-50 px-4 first:pl-5 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500 border-b border-slate-200 whitespace-nowrap';
const TD = 'px-4 first:pl-5 py-3 border-b border-slate-100 align-middle';

const STATUS = {
  registered: { label: 'Registered', tone: 'success' },
  declined: { label: 'Not attending', tone: 'neutral' },
  pending: { label: 'No response', tone: 'warn' },
};
const APPROVAL = { pending: ['Awaiting approval', 'warn'], approved: ['Approved', 'success'], rejected: ['Rejected', 'danger'] };

export default function Employees({ call }) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const [status, setStatus] = useState('');
  const [designation, setDesignation] = useState('');
  const key = `${q}|${status}|${designation}`;
  const [paging, setPaging] = useState({ key, page: 1 });
  const page = paging.key === key ? paging.page : 1;
  if (paging.key !== key) setPaging({ key, page: 1 });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [panel, setPanel] = useState(''); // '' | 'import' | 'add'

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    const params = new URLSearchParams({ search: q, status, designation, page: String(page), limit: String(PAGE_SIZE) });
    call(`/admin/employees?${params}`, { signal: ctrl.signal })
      .then((d) => { setData(d); setError(''); })
      .catch((e) => { if (e.name !== 'AbortError') setError(e.message || 'Could not load employees.'); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [call, q, status, designation, page, reload]);

  const refresh = () => setReload((r) => r + 1);
  const counts = data?.counts;

  async function remove(e) {
    if (!window.confirm(`Remove ${e.name} (${e.code}) from the employee list? They will no longer be able to register.`)) return;
    try { await call(`/admin/employees/${e.code}`, { method: 'DELETE' }); refresh(); }
    catch (err) { window.alert(err.message || 'Could not remove this employee.'); }
  }

  return (
    <div className="animate-fade-up space-y-4">
      {panel === 'import' && <ImportPanel call={call} onClose={() => setPanel('')} onDone={refresh} />}
      {panel === 'add' && <AddPanel call={call} onClose={() => setPanel('')} onDone={refresh} />}

      <Panel bodyClassName="p-0">
        <div className="flex flex-col gap-3 px-4 sm:px-5 py-4 border-b border-slate-100">
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <Segmented label="Filter by response" value={status} onChange={setStatus} className="overflow-x-auto"
              options={[
                { id: '', label: 'All', count: counts?.all },
                { id: 'registered', label: 'Registered', count: counts?.registered },
                { id: 'pending', label: 'No response', short: 'Pending', count: counts?.pending },
                { id: 'declined', label: 'Not attending', short: 'Declined', count: counts?.declined },
              ]} />
            <div className="flex gap-2 lg:ml-auto">
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setPanel(panel === 'add' ? '' : 'add')}>Add</Button>
              <Button size="sm" icon={Upload} onClick={() => setPanel(panel === 'import' ? '' : 'import')}>Import list</Button>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1 min-w-0 sm:max-w-md">
              <Input icon={Search} type="search" value={search} onChange={(e) => setSearch(e.target.value)} className="h-10"
                placeholder="Search employee code or name" aria-label="Search employees" />
            </div>
            <select value={designation} onChange={(e) => setDesignation(e.target.value)} aria-label="Filter by designation"
              className="h-10 rounded-xl bg-white px-3 text-sm text-ink-800 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500">
              <option value="">All designations</option>
              {(data?.designations || []).map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
        </div>

        {error ? <ErrorBlock message={error} onRetry={refresh} /> : !data ? (
          <div className="divide-y divide-slate-100">{Array.from({ length: 8 }, (_, i) => <div key={i} className="flex items-center gap-4 px-5 h-14"><Skeleton className="size-9 rounded-full" /><Skeleton className="h-3.5 w-48" /></div>)}</div>
        ) : data.items.length === 0 ? (
          <EmptyState icon={q || status || designation ? Search : IdCard}
            title={q || status || designation ? 'No match' : 'No employees yet'}
            action={!q && !status && !designation && <Button size="sm" icon={Upload} onClick={() => setPanel('import')}>Import list</Button>}>
            {q || status || designation ? 'No employee matches these filters.' : 'Import the HR employee list. Only employees on it can register.'}
          </EmptyState>
        ) : (
          <div className={cx('overflow-x-auto transition-opacity', loading && 'opacity-60')}>
            <table className="w-full min-w-[52rem] text-sm border-separate border-spacing-0">
              <thead>
                <tr>
                  <th className={TH}>Emp. code</th>
                  <th className={TH}>Employee</th>
                  <th className={TH}>Designation</th>
                  <th className={TH}>Response</th>
                  <th className={TH}>Pass</th>
                  <th className={cx(TH, 'w-12')}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((e) => {
                  const s = STATUS[e.status];
                  const r = e.registration;
                  const [aLabel, aTone] = r ? (r.cancelled ? ['Cancelled', 'danger'] : APPROVAL[r.approval] || APPROVAL.approved) : [];
                  return (
                    <tr key={e.code} className="hover:bg-slate-50">
                      <td className={cx(TD, 'font-mono text-xs font-semibold text-ink-700 tabular-nums')}>{e.code}</td>
                      <td className={TD}>
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar name={e.name} size="size-8 shrink-0 text-[11px]" />
                          <span className="font-semibold text-ink-900 truncate">{e.name}</span>
                        </div>
                      </td>
                      <td className={cx(TD, 'text-ink-700 whitespace-nowrap')}>{e.designation || '—'}</td>
                      <td className={TD}><Badge tone={s.tone}>{s.label}</Badge></td>
                      <td className={TD}>
                        {r ? (
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            <span className="font-mono text-xs text-ink-700">{r.passCode}</span>
                            <Badge tone={aTone}>{aLabel}</Badge>
                          </div>
                        ) : <span className="text-ink-400">—</span>}
                      </td>
                      <td className={cx(TD, 'text-right')}>
                        {e.status === 'pending' && (
                          <button type="button" onClick={() => remove(e)} aria-label={`Remove ${e.name}`} title="Remove from list"
                            className="grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-danger-50 hover:text-danger-600">
                            <Trash2 className="size-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {data && !error && data.total > 0 && (
          <div className="flex items-center gap-3 px-4 sm:px-5 py-3 border-t border-slate-100 text-sm">
            <p className="text-ink-500 tabular-nums">
              Showing <span className="font-semibold text-ink-900">{fmt((data.page - 1) * PAGE_SIZE + 1)}–{fmt(Math.min(data.page * PAGE_SIZE, data.total))}</span> of <span className="font-semibold text-ink-900">{fmt(data.total)}</span>
            </p>
            {data.pages > 1 && (
              <div className="ml-auto flex items-center gap-1">
                <PageBtn disabled={page <= 1 || loading} onClick={() => setPaging({ key, page: page - 1 })} label="Previous page"><ChevronLeft className="size-4" /></PageBtn>
                <span className="px-2 tabular-nums text-ink-600">{page} / {data.pages}</span>
                <PageBtn disabled={page >= data.pages || loading} onClick={() => setPaging({ key, page: page + 1 })} label="Next page"><ChevronRight className="size-4" /></PageBtn>
              </div>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}

/** Finds the code / name / designation columns in a spreadsheet grid. */
function gridToEmployees(aoa) {
  const norm = (c) => String(c ?? '').trim().toLowerCase();
  const headerIndex = aoa.findIndex((row) => (row || []).some((c) => /code|emp.*id|e\.?\s*code/.test(norm(c))) && (row || []).some((c) => /name/.test(norm(c))));
  let cols = { code: 0, name: 1, designation: 2 };
  if (headerIndex >= 0) {
    const h = aoa[headerIndex].map(norm);
    cols = {
      code: h.findIndex((c) => /code|emp.*id/.test(c)),
      name: h.findIndex((c) => /name/.test(c)),
      designation: h.findIndex((c) => /designation|role|grade/.test(c)),
    };
  }
  return aoa.slice(headerIndex + 1)
    .filter((row) => row && row.some((c) => String(c ?? '').trim()))
    .map((row) => ({ code: String(row[cols.code] ?? '').trim(), name: String(row[cols.name] ?? '').trim(), designation: cols.designation >= 0 ? String(row[cols.designation] ?? '').trim() : '' }));
}

function ImportPanel({ call, onClose, onDone }) {
  const fileRef = useRef(null);
  const [file, setFile] = useState(null); // { name, rows }
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { tone, text }

  async function pick(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setMsg(null);
    try {
      const { aoa } = await readSpreadsheet(f);
      const rows = gridToEmployees(aoa);
      if (!rows.length) throw new Error('No rows found. The sheet needs columns: E Code, Full Name, Designation.');
      setFile({ name: f.name, rows });
    } catch (err) {
      setFile(null);
      setMsg({ tone: 'danger', text: err.message });
    }
  }

  async function upload() {
    if (replace && !window.confirm('Replace the whole list? Employees not in this file will be removed and can no longer register.')) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await call('/admin/employees/import', { method: 'POST', body: { rows: file.rows, replace } });
      setMsg({ tone: 'success', text: `Done: ${fmt(r.added)} added, ${fmt(r.updated)} updated${r.removed ? `, ${fmt(r.removed)} removed` : ''}${r.skipped ? `, ${fmt(r.skipped)} skipped (invalid code or name)` : ''}. ${fmt(r.total)} employees on the list.` });
      setFile(null);
      onDone();
    } catch (err) {
      setMsg({ tone: 'danger', text: err.message || 'Import failed.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Import employee list" description="Excel or CSV with columns: E Code, Full Name, Designation. Existing employees are updated."
      icon={FileSpreadsheet} actions={<CloseBtn onClick={onClose} />}>
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={pick} className="sr-only" />
        <Button variant="secondary" icon={FileSpreadsheet} onClick={() => fileRef.current?.click()}>{file ? 'Choose another file' : 'Choose file'}</Button>
        {file && <p className="text-sm text-ink-700"><strong>{file.name}</strong> · {fmt(file.rows.length)} rows</p>}
      </div>
      {file && (
        <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-ink-700">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="size-4 accent-brand-600" />
            Replace the whole list (remove employees not in this file)
          </label>
          <Button className="sm:ml-auto" icon={Upload} loading={busy} onClick={upload}>Import {fmt(file.rows.length)} employees</Button>
        </div>
      )}
      {msg && <p className={cx('mt-4 rounded-xl px-4 py-3 text-sm', msg.tone === 'success' ? 'bg-success-50 text-success-600' : 'bg-danger-50 text-danger-600')}>{msg.text}</p>}
    </Panel>
  );
}

function AddPanel({ call, onClose, onDone }) {
  const [f, setF] = useState({ code: '', name: '', designation: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await call('/admin/employees', { method: 'POST', body: f });
      setF({ code: '', name: '', designation: '' });
      onDone();
      onClose();
    } catch (x) {
      setErr(x.message || 'Could not add this employee.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Add an employee" description="For someone missing from the HR list." icon={Plus} actions={<CloseBtn onClick={onClose} />}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[10rem_1fr_1fr_auto] sm:items-end">
        <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, '') })} placeholder="Emp. code" inputMode="numeric" aria-label="Employee code" required className="h-10" />
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Full name" aria-label="Full name" required className="h-10" />
        <Input value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} placeholder="Designation" aria-label="Designation" className="h-10" />
        <Button type="submit" icon={Plus} loading={busy}>Add</Button>
      </form>
      {err && <p className="mt-3 text-sm text-danger-600">{err}</p>}
    </Panel>
  );
}

function CloseBtn({ onClick }) {
  return (
    <button type="button" onClick={onClick} aria-label="Close" className="grid size-8 place-items-center rounded-lg text-ink-500 hover:bg-slate-100">
      <X className="size-4" />
    </button>
  );
}

function PageBtn({ children, label, ...props }) {
  return (
    <button type="button" aria-label={label} {...props}
      className="grid size-9 place-items-center rounded-lg text-ink-700 ring-1 ring-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none">
      {children}
    </button>
  );
}
