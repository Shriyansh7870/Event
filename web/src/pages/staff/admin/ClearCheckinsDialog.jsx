// Removes every check-in (e.g. test scans before the event), after the admin types CLEAR.
import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button, Input } from '../../../components/ui.jsx';

export default function ClearCheckinsDialog({ count, call, onCleared, onClose }) {
  const ref = useRef(null);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [removed, setRemoved] = useState(null);

  useEffect(() => { ref.current?.showModal(); }, []);

  async function submit(e) {
    e.preventDefault();
    if (saving || text.trim() !== 'CLEAR') return;
    setSaving(true);
    setError('');
    try {
      const res = await call('/admin/checkins/clear', { method: 'POST', body: { confirm: 'CLEAR' } });
      setRemoved(res.removed);
      onCleared();
    } catch (err) {
      setError(err.message || 'Could not clear the check-ins.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { if (saving) e.preventDefault(); }} aria-labelledby="clear-checkins-title"
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-slate-900/50">
      <form onSubmit={submit} className="p-5">
        <div className="flex items-start gap-3">
          <span className="grid place-items-center size-10 rounded-xl bg-danger-50 text-danger-600 shrink-0"><Trash2 className="size-5" /></span>
          <div className="min-w-0">
            <h2 id="clear-checkins-title" className="font-bold text-ink-900">Clear all check-ins?</h2>
            <p className="text-sm text-ink-500">For removing test scans before the event.</p>
          </div>
        </div>
        {removed == null ? (
          <>
            <p className="mt-4 rounded-xl bg-danger-50 p-3 text-sm text-ink-700">
              This removes all <strong>{count}</strong> check-in{count === 1 ? '' : 's'} and every repeat scan. Everyone shows as <em>Not arrived</em> again and
              their passes can be scanned in again. Registrations and passes are not touched. It cannot be undone.
            </p>
            <label className="mt-4 block text-sm font-medium text-ink-700">
              Type <span className="font-mono font-bold">CLEAR</span> to confirm
              <Input value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" className="mt-1" aria-label="Type CLEAR to confirm" />
            </label>
            <p className="mt-2 text-xs text-ink-500">Gate phones drop the removed scans at their next sync. Don't do this once the event has started.</p>
          </>
        ) : (
          <p className="mt-4 rounded-xl bg-success-50 p-3 text-sm font-semibold text-success-600">
            Removed {removed} scan{removed === 1 ? '' : 's'}. Everyone shows as Not arrived.
          </p>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-danger-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={saving} onClick={() => ref.current?.close()}>{removed == null ? 'Cancel' : 'Close'}</Button>
          {removed == null && <Button type="submit" variant="danger" icon={Trash2} loading={saving} disabled={saving || text.trim() !== 'CLEAR'}>Clear all</Button>}
        </div>
      </form>
    </dialog>
  );
}
