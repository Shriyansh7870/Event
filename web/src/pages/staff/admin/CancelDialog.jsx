// Asks for a reason before cancelling an attendee's pass.
import { useEffect, useRef, useState } from 'react';
import { Ban, CheckCircle2, MessageCircle } from 'lucide-react';
import { Button } from '../../../components/ui.jsx';

const MAX = 300;

export default function CancelDialog({ user, call, onCancelled, onClose }) {
  const ref = useRef(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notify, setNotify] = useState(null); // after cancelling: WhatsApp notice status
  const clean = reason.trim();

  useEffect(() => { ref.current?.showModal(); }, []);

  async function submit(e) {
    e.preventDefault();
    if (clean.length < 3 || saving) return;
    setSaving(true);
    setError('');
    try {
      const res = await call(`/admin/users/${user.id}`, { method: 'PATCH', body: { status: 'cancelled', reason: clean } });
      onCancelled(res.user);
      if (res.notify) { setNotify(res.notify); setSaving(false); } // show the WhatsApp step
      else ref.current?.close();
    } catch (err) {
      setError(err.message || 'Could not cancel this pass.');
      setSaving(false);
    }
  }

  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { if (saving) e.preventDefault(); }} aria-labelledby="cancel-title"
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-slate-900/50">
      {notify ? (
        <div className="p-5">
          <div className="flex items-start gap-3">
            <span className="grid place-items-center size-10 rounded-xl bg-success-50 text-success-600 shrink-0"><CheckCircle2 className="size-5" /></span>
            <div className="min-w-0">
              <h2 id="cancel-title" className="font-bold text-ink-900">Pass cancelled</h2>
              <p className="text-sm text-ink-500 break-words">{user.fullName} · <span className="font-mono">{user.code}</span></p>
            </div>
          </div>
          {notify.mode === 'api' && notify.sent ? (
            <p className="mt-4 rounded-xl bg-success-50 p-3 text-sm text-success-600">WhatsApp notice with the reason was sent to +{notify.to}.</p>
          ) : (
            <>
              <p className="mt-4 text-sm text-ink-600">Let them know on WhatsApp (+{notify.to}). The message includes the reason:</p>
              {notify.error && <p className="mt-2 rounded-xl bg-warn-50 p-3 text-xs text-ink-700">Automatic sending failed: {notify.error}</p>}
              <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-sans text-[13px] text-ink-700 ring-1 ring-slate-200">{notify.text}</pre>
            </>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => ref.current?.close()}>Done</Button>
            {notify.mode !== 'api' || !notify.sent ? (
              <a href={`https://wa.me/${notify.to}?text=${encodeURIComponent(notify.text)}`} target="_blank" rel="noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-success-600 px-4 text-sm font-semibold text-white hover:bg-success-500">
                <MessageCircle className="size-4" /> Send on WhatsApp
              </a>
            ) : null}
          </div>
        </div>
      ) : (
      <form onSubmit={submit} className="p-5">
        <div className="flex items-start gap-3">
          <span className="grid place-items-center size-10 rounded-xl bg-danger-50 text-danger-600 shrink-0"><Ban className="size-5" /></span>
          <div className="min-w-0">
            <h2 id="cancel-title" className="font-bold text-ink-900">Cancel this pass?</h2>
            <p className="text-sm text-ink-500 break-words">{user.fullName} · <span className="font-mono">{user.code}</span></p>
          </div>
        </div>
        {!user.primaryId && (user.adults?.length || 0) + (user.kids?.length || 0) > 0 && (
          <p className="mt-4 rounded-xl bg-warn-50 p-3 text-sm text-ink-700">This also cancels the linked passes of their {(user.adults?.length || 0) + (user.kids?.length || 0)} guest(s).</p>
        )}
        <label htmlFor="cancel-reason" className="mt-5 mb-1.5 block text-sm font-medium text-ink-700">Reason for cancelling</label>
        <textarea id="cancel-reason" autoFocus required minLength={3} maxLength={MAX} rows={4} value={reason} disabled={saving}
          onChange={(e) => setReason(e.target.value)} placeholder="For example: duplicate registration"
          className="w-full resize-none rounded-xl bg-white p-3.5 text-ink-900 placeholder:text-ink-400 ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-brand-500" />
        <p className="mt-1 text-right text-xs text-ink-500 tabular-nums">{reason.length}/{MAX}</p>
        {error && <p role="alert" className="mt-2 rounded-xl bg-danger-50 p-3 text-sm text-danger-600">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={saving} onClick={() => ref.current?.close()}>Keep pass</Button>
          <Button type="submit" variant="danger" loading={saving} disabled={saving || clean.length < 3}>Cancel pass</Button>
        </div>
      </form>
      )}
    </dialog>
  );
}
