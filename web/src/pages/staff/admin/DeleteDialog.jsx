// Confirms permanently deleting a registration (with its family passes), e.g. a test entry.
import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui.jsx';

export default function DeleteDialog({ user, call, onDeleted, onClose }) {
  const ref = useRef(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const family = (user.adults?.length || 0) + (user.kids?.length || 0);

  useEffect(() => { ref.current?.showModal(); }, []);

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await call(`/admin/users/${user.id}`, { method: 'DELETE' });
      onDeleted(user);
      ref.current?.close();
    } catch (err) {
      setError(err.message || 'Could not delete this registration.');
      setSaving(false);
    }
  }

  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { if (saving) e.preventDefault(); }} aria-labelledby="delete-title"
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-slate-900/50">
      <form onSubmit={submit} className="p-5">
        <div className="flex items-start gap-3">
          <span className="grid place-items-center size-10 rounded-xl bg-danger-50 text-danger-600 shrink-0"><Trash2 className="size-5" /></span>
          <div className="min-w-0">
            <h2 id="delete-title" className="font-bold text-ink-900">Delete this registration?</h2>
            <p className="text-sm text-ink-500 break-words">
              {user.fullName}{user.employeeCode ? <> · Emp. {user.employeeCode}</> : null} · <span className="font-mono">{user.code}</span>
            </p>
          </div>
        </div>
        <p className="mt-4 rounded-xl bg-danger-50 p-3 text-sm text-ink-700">
          This permanently removes the registration{family > 0 ? <> and its <strong>{family} family pass{family === 1 ? '' : 'es'}</strong></> : null}, photos and check-ins.
          It cannot be undone. The Employee ID can then register again.
        </p>
        <p className="mt-2 text-xs text-ink-500">The employee stays on the employee list.</p>
        {error && <p role="alert" className="mt-3 text-sm text-danger-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={saving} onClick={() => ref.current?.close()}>Keep</Button>
          <Button type="submit" variant="danger" icon={Trash2} loading={saving} disabled={saving}>Delete</Button>
        </div>
      </form>
    </dialog>
  );
}
