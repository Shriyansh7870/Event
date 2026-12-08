// Marks passes as sent from a WhatsApp provider's sheet: pick the file, check the preview, confirm.
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Upload } from 'lucide-react';
import { Button } from '../../../components/ui.jsx';
import { readSpreadsheet } from '../bulk/libs.js';
import { parseSentList } from './sentList.js';

const COLUMN_LABEL = { link: 'Pass link', code: 'Pass code', employeeCode: 'Employee ID', phone: 'Mobile', name: 'Name', status: 'Status' };

export default function ImportSentDialog({ call, onImported, onClose }) {
  const ref = useRef(null);
  const [file, setFile] = useState(null);
  const [parsed, setParsed] = useState(null); // { rows, skipped, columns }
  const [preview, setPreview] = useState(null); // server summary (commit: false)
  const [done, setDone] = useState(null); // server summary (commit: true)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { ref.current?.showModal(); }, []);

  async function pick(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setFile(f); setParsed(null); setPreview(null); setDone(null); setError(''); setBusy(true);
    try {
      const { aoa, firstRow } = await readSpreadsheet(f);
      const p = parseSentList(aoa, firstRow);
      if (!p.rows.length) throw new Error('No pass link, pass code, Employee ID or mobile number was found in this file.');
      // A pass code identifies the pass on its own: drop the (long) link then, to keep the upload small.
      p.rows = p.rows.map((r) => (r.code ? { ...r, token: '' } : r));
      setParsed(p);
      setPreview(await call('/admin/whatsapp/import', { method: 'POST', body: { rows: p.rows, commit: false } }));
    } catch (err) {
      setError(err.message || 'Could not read this file.');
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true); setError('');
    try {
      const res = await call('/admin/whatsapp/import', { method: 'POST', body: { rows: parsed.rows, commit: true } });
      setDone(res);
      onImported();
    } catch (err) {
      setError(err.message || 'Could not mark these passes as sent.');
    } finally {
      setBusy(false);
    }
  }

  const s = done || preview;
  const notFound = s ? s.notFound.length + (parsed?.skipped.length || 0) : 0;
  const notFoundRows = s ? [...s.notFound, ...(parsed?.skipped || []).map((row) => ({ row, name: '' }))].sort((a, b) => a.row - b.row) : [];

  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { if (busy) e.preventDefault(); }} aria-labelledby="import-sent-title"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-slate-900/50">
      <div className="p-5">
        <div className="flex items-start gap-3">
          <span className="grid place-items-center size-10 rounded-xl bg-success-50 text-success-600 shrink-0"><Upload className="size-5" /></span>
          <div className="min-w-0">
            <h2 id="import-sent-title" className="font-bold text-ink-900">Import sent list</h2>
            <p className="text-sm text-ink-500">Upload the WhatsApp provider's Excel or CSV of passes they sent. Those passes will show as <strong>Pass sent</strong>.</p>
          </div>
        </div>

        {!done && (
          <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 p-3 text-sm hover:bg-slate-50">
            <span className="min-w-0 truncate text-ink-700">{file ? file.name : 'Choose a file (.xlsx, .xls or .csv)'}</span>
            <span className="shrink-0 font-semibold text-brand-600">{file ? 'Change' : 'Browse'}</span>
            <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" disabled={busy} onChange={pick} />
          </label>
        )}

        {busy && !s && <p className="mt-3 text-sm text-ink-500">Reading the file…</p>}

        {parsed && s && (
          <div className="mt-4 space-y-3 text-sm">
            {done ? (
              <p className="flex items-center gap-2 rounded-xl bg-success-50 p-3 font-semibold text-success-600">
                <CheckCircle2 className="size-5 shrink-0" /> {done.marked} pass{done.marked === 1 ? '' : 'es'} marked as sent.
              </p>
            ) : (
              <p className="text-ink-500">Matched using: {Object.keys(parsed.columns).length ? Object.entries(parsed.columns).map(([k, h]) => `${COLUMN_LABEL[k]} ("${h}")`).join(', ') : 'pass links and codes found in the cells'}.</p>
            )}
            <dl className="grid grid-cols-2 gap-2">
              <Stat label="Rows in file" value={s.rows + (parsed.skipped.length || 0)} />
              <Stat label={done ? 'Marked as sent now' : 'Will be marked as sent'} value={done ? done.marked : s.toMark} tone="success" />
              <Stat label="Already marked sent (skipped)" value={s.alreadySent} />
              <Stat label="Rows not found" value={notFound} tone={notFound ? 'danger' : undefined} />
              {s.failedInSheet > 0 && <Stat label="Not delivered in the sheet (skipped)" value={s.failedInSheet} tone="danger" />}
              {s.matchedByName > 0 && <Stat label="Matched by name" value={s.matchedByName} />}
              {s.notEligible > 0 && <Stat label="Cancelled / not approved (skipped)" value={s.notEligible} />}
            </dl>
            {parsed.shortPhones > 0 && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-ink-700">
                {parsed.shortPhones} mobile number{parsed.shortPhones === 1 ? ' is' : 's are'} cut short in this file (like 9.18959E+11), so {parsed.shortPhones === 1 ? 'it was' : 'they were'} matched by name.
                To avoid this, ask the provider for the <strong>.xlsx</strong> file, or in Excel format the mobile column as <em>Number, 0 decimals</em> before saving as CSV.
              </p>
            )}
            {notFound > 0 && (
              <div className="max-h-32 overflow-y-auto rounded-xl bg-danger-50 p-3 text-xs text-ink-700">
                <p className="font-semibold text-danger-600">Not found (send these yourself or check the name):</p>
                <ul className="mt-1 space-y-0.5">
                  {notFoundRows.map((r) => <li key={r.row}>Row {r.row}{r.name ? ` · ${r.name}` : ''}</li>)}
                </ul>
              </div>
            )}
            {!done && s.toMark === 0 && (
              <p className="text-ink-500">
                {s.alreadySent > 0 && s.alreadySent >= s.passes - s.notEligible
                  ? 'Nothing new to mark: these passes are already marked as sent.'
                  : 'Nothing to mark: no approved pass in this file was found in the system. Check that you are on the right site (the live admin, not a test copy).'}
              </p>
            )}
          </div>
        )}

        {error && <p role="alert" className="mt-3 text-sm text-danger-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={() => ref.current?.close()}>{done ? 'Close' : 'Cancel'}</Button>
          {!done && (
            <Button type="button" icon={CheckCircle2} loading={busy && !!preview} disabled={busy || !preview?.toMark} onClick={confirm}>
              Mark {preview?.toMark || ''} as sent
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}

function Stat({ label, value, tone }) {
  const color = tone === 'success' ? 'text-success-600' : tone === 'danger' ? 'text-danger-600' : 'text-ink-900';
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className={`text-lg font-bold ${color}`}>{value}</dd>
    </div>
  );
}
