// Confirms approving or rejecting a registration. Rejecting needs a reason; approving takes an optional note.
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { Button } from '../../../components/ui.jsx';

const MAX = 300;

export default function ApprovalDialog({ user, decision, call, onDone, onClose }) {
  const ref = useRef(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const reject = decision === 'rejected';
  const clean = note.trim();
  const guests = user.primaryId ? 0 : (user.adults?.length || 0) + (user.kids?.length || 0);
  const tooShort = reject && clean.length < 3;

  useEffect(() => { ref.current?.showModal(); }, []);

  async function submit(e) {
    e.preventDefault();
    if (tooShort || saving) return;
    setSaving(true);
    setError('');
    try {
      const res = await call(`/admin/users/${user.id}/approval`, { method: 'POST', body: { decision, note: clean } });
      onDone(res.user);
      ref.current?.close();
    } catch (err) {
      setError(err.message || 'Could not save the decision.');
      setSaving(false);
    }
  }

  const Icon = reject ? XCircle : CheckCircle2;
  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { if (saving) e.preventDefault(); }} aria-labelledby="approval-title"
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-slate-900/50">
      <form onSubmit={submit} className="p-5">
        <div className="flex items-start gap-3">
          <span className={`grid place-items-center size-10 rounded-xl shrink-0 ${reject ? 'bg-danger-50 text-danger-600' : 'bg-success-50 text-success-600'}`}><Icon className="size-5" /></span>
          <div className="min-w-0">
            <h2 id="approval-title" className="font-bold text-ink-900">{reject ? 'Reject this registration?' : 'Approve this registration?'}</h2>
            <p className="text-sm text-ink-500 break-words">{user.fullName} · <span className="font-mono">{user.code}</span>{user.phone ? ` · ${user.phone}` : ''}</p>
          </div>
        </div>
        <p className="mt-4 text-sm text-ink-600">
          {reject ? 'The pass will not be accepted at the gate.' : 'The pass becomes valid at the gate, and you can send it on WhatsApp.'}
        </p>
        {guests > 0 && (
          <p className="mt-3 rounded-xl bg-warn-50 p-3 text-sm text-ink-700">This also {reject ? 'rejects' : 'approves'} the linked passes of their {guests} guest(s).</p>
        )}
        <label htmlFor="approval-note" className="mt-5 mb-1.5 block text-sm font-medium text-ink-700">
          {reject ? 'Reason for rejecting' : <>Note <span className="text-ink-400 font-normal">(optional)</span></>}
        </label>
        <textarea id="approval-note" autoFocus required={reject} minLength={reject ? 3 : undefined} maxLength={MAX} rows={3} value={note} disabled={saving}
          onChange={(e) => setNote(e.target.value)} placeholder={reject ? 'For example: not on the invite list' : 'For example: verified with HR'}
          className="w-full resize-none rounded-xl bg-white p-3.5 text-ink-900 placeholder:text-ink-400 ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-brand-500" />
        <p className="mt-1 text-right text-xs text-ink-500 tabular-nums">{note.length}/{MAX}</p>
        {error && <p role="alert" className="mt-2 rounded-xl bg-danger-50 p-3 text-sm text-danger-600">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={saving} onClick={() => ref.current?.close()}>Back</Button>
          <Button type="submit" variant={reject ? 'danger' : 'success'} loading={saving} disabled={saving || tooShort}>{reject ? 'Reject' : 'Approve'}</Button>
        </div>
      </form>
    </dialog>
  );
}
