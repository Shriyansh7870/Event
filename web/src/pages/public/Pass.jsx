import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG, QRCodeCanvas } from 'qrcode.react';
import {
  Download, Printer, Share2, Check, Sun, Hourglass, WifiOff, CheckCircle2, Search, Trash2, PartyPopper, Ticket, ShieldCheck, QrCode, XCircle, Users,
} from 'lucide-react';
import { Button, Card, Badge, Avatar, cx } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { EVENT } from '../../lib/event.js';
import { useLang } from '../../lib/i18n.jsx';
import { passStore, eventStore } from '../../lib/passStore.js';
import { PublicLayout, Alert } from './shared.jsx';
import { renderTicketPng } from './ticketImage.js';

function useQrSize() {
  const calc = () => {
    if (typeof window === 'undefined') return 260;
    // Card has ~2.5rem horizontal chrome + page gutter; keep a healthy minimum for scanners.
    return Math.round(Math.max(240, Math.min(320, window.innerWidth - 112)));
  };
  const [size, setSize] = useState(calc);
  useEffect(() => {
    const onResize = () => setSize(calc());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

function useEventName() {
  const [name, setName] = useState(() => eventStore.get() || EVENT.name);
  useEffect(() => {
    const ctrl = new AbortController();
    api('/public-key', { signal: ctrl.signal })
      .then((d) => {
        if (d?.eventName) {
          setName(d.eventName);
          eventStore.set(d.eventName);
        }
      })
      .catch(() => { /* offline — cached/fallback name is fine */ });
    return () => ctrl.abort();
  }, []);
  return name;
}

function formatDate(iso) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return null;
  }
}

function NotOnDevice() {
  return (
    <PublicLayout back="/">
      <Card className="p-6 text-center animate-fade-up sm:p-8">
        <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
          <Ticket className="size-8" />
        </div>
        <h1 className="mt-5 text-xl font-bold tracking-tight text-ink-900">This pass isn't saved on this device</h1>
        <p className="mt-2 text-ink-600 leading-relaxed">
          For your privacy, passes are only stored on the phone used to register. Look it up with your full name and mobile number to load it here.
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <Button to="/find-pass" size="lg" icon={Search}>Find my pass</Button>
          <Button to="/register" variant="secondary" size="lg">Register instead</Button>
        </div>
      </Card>
    </PublicLayout>
  );
}

const POLL_MS = 15_000;

export default function Pass() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const initial = useMemo(() => {
    const stored = passStore.get();
    if (stored?.user?.id === id) return stored;
    const fromNav = location.state?.pass;
    if (fromNav?.user?.id === id) return fromNav;
    return null;
  }, [id, location.state]);
  const [fresh, setFresh] = useState(null);
  const pass = fresh?.user?.id === id ? fresh : initial;

  const [activeId, setActiveId] = useState(id);
  useEffect(() => { setActiveId(id); }, [id]);
  const justRegistered = !!location.state?.justRegistered;
  const eventName = useEventName();
  const { t } = useLang();
  const qrSize = useQrSize();
  const canvasWrapRef = useRef(null);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);

  // The saved pass is a snapshot. Refresh it when online; while waiting for approval keep checking,
  // and the QR passes appear (and are saved for offline use) as soon as an admin approves.
  const ownerId = pass?.user?.id;
  const ownerPhone = pass?.user?.phone;
  const waiting = !!pass && pass.user.approval === 'pending';
  useEffect(() => {
    if (!ownerId || !ownerPhone) return;
    const ctrl = new AbortController();
    const refresh = () => api('/pass/status', { method: 'POST', body: { id: ownerId, phone: ownerPhone }, signal: ctrl.signal })
      .then((d) => {
        if (!d?.user || ctrl.signal.aborted) return;
        if (passStore.get()?.user?.id === d.user.id || !passStore.get()) passStore.set(d);
        setFresh({ ...d, savedAt: Date.now() });
      })
      .catch(() => { /* offline: show the saved state */ });
    refresh();
    const t = waiting ? setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, POLL_MS) : null;
    return () => { ctrl.abort(); clearInterval(t); };
  }, [ownerId, ownerPhone, waiting]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  if (!pass) return <NotOnDevice />;
  const passes = [pass, ...(pass.members || [])];
  const shown = passes.find((x) => x.user.id === activeId) || pass;
  const { qrToken } = shown;
  const user = shown.user;
  const pendingApproval = !qrToken && user.approval !== 'rejected';
  const rejected = user.approval === 'rejected';
  const checkedIn = !!user.checkedIn;
  const cancelled = user.status === 'cancelled';
  const isFamily = !!user.primaryName;
  const fileName = `${(user.code || 'qr-pass').toLowerCase()}.png`;
  const MAX_MB = 2; // downloads stay under this size

  // Before approval (or after a rejection) the whole family waits together: one compact status card.
  if (!pass.qrToken) {
    return (
      <PublicLayout back="/">
        <WaitingCard pass={pass} justRegistered={justRegistered} />
      </PublicLayout>
    );
  }

  async function makePng(type = 'image/png') {
    const qrCanvas = canvasWrapRef.current?.querySelector('canvas');
    return renderTicketPng({ qrCanvas, user, employeeCode: pass.user.employeeCode, type });
  }

  async function onDownload(format = 'png') {
    setBusy(format);
    try {
      let blob = await makePng(format === 'jpg' ? 'image/jpeg' : 'image/png');
      if (blob.size > MAX_MB * 1024 * 1024 && format === 'png') { blob = await makePng('image/jpeg'); format = 'jpg'; } // keep it small
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName.replace(/\.png$/, `.${format}`);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setToast(`Saved ${format.toUpperCase()} · ${(blob.size / 1024 / 1024).toFixed(2)} MB`);
    } catch {
      setToast('Could not create the image — take a screenshot instead');
    } finally {
      setBusy('');
    }
  }

  async function onShare() {
    setBusy('share');
    const url = window.location.href;
    try {
      if (navigator.share) {
        // Prefer sharing the pass image itself (e.g. to WhatsApp / Files) when supported.
        try {
          const blob = await makePng();
          const file = new File([blob], fileName, { type: 'image/png' });
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file], title: `${eventName} pass`, text: `${user.fullName} · ${user.code}` });
            return;
          }
        } catch (e) {
          if (e?.name === 'AbortError') return;
        }
        await navigator.share({ title: `${eventName} pass`, text: `My QR pass · ${user.code}`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setToast('Link copied');
    } catch (e) {
      if (e?.name !== 'AbortError') setToast('Sharing is not available on this device');
    } finally {
      setBusy('');
    }
  }

  function onRemove() {
    passStore.clear();
    navigate('/', { replace: true });
  }

  return (
    <PublicLayout back="/">
      {justRegistered && (
        <Alert tone="success" icon={PartyPopper} title={t("You're registered!")} className="no-print mb-5">
          {!pass.qrToken ? 'Your registration is waiting for approval. Keep this page open or come back later: your QR pass will appear here once it is approved.' : passes.length > 1 ? `${passes.length} QR passes are saved on this phone, one for each person. Show each QR at the entrance.` : 'Your pass is saved on this phone. Show the QR code at the entrance.'}
        </Alert>
      )}

      {passes.length > 1 && (
        <nav aria-label="Family passes" className="no-print mb-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
          {passes.map((x) => {
            const on = x.user.id === user.id;
            return (
              <button key={x.user.id} type="button" aria-pressed={on} onClick={() => setActiveId(x.user.id)}
                className={cx('flex items-center gap-2 min-w-0 rounded-xl p-2 text-left ring-1 transition', on ? 'bg-brand-50 ring-2 ring-brand-500' : 'bg-white ring-slate-200 hover:bg-slate-50')}>
                {x.qrToken ? <QRCodeSVG value={x.qrToken} size={40} aria-hidden className="shrink-0" /> : <Hourglass aria-hidden className="size-10 p-2 shrink-0 rounded-lg bg-warn-50 text-warn-600" />}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink-900">{x.user.fullName}</span>
                  <span className="block truncate text-xs capitalize text-ink-500">{x.user.relation || 'You'}</span>
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Ticket */}
      <article
        aria-label={`Entry pass for ${user.fullName}`}
        className="relative mx-auto overflow-hidden rounded-[1.75rem] bg-white shadow-[var(--shadow-card)] ring-1 ring-slate-900/5 animate-fade-up print:shadow-none print:ring-slate-300 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]"
      >
        <header className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 px-6 pt-5 pb-6 text-white">
          <div aria-hidden className="absolute -right-10 -top-12 size-40 rounded-full bg-white/10" />
          <div aria-hidden className="absolute -right-2 top-10 size-20 rounded-full bg-white/5" />
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-200">{t(isFamily ? 'Family member entry pass' : 'Associate entry pass')}</p>
          <h1 className="relative mt-1 text-xl font-extrabold leading-tight tracking-tight">{eventName}</h1>
          <p className="relative mt-0.5 text-sm font-semibold text-white/85">HMSI - 3F • 103Ki</p>
          <div className="relative mt-3">
            {cancelled ? (
              <Badge tone="danger">{t('Cancelled')}</Badge>
            ) : rejected ? (
              <Badge tone="danger">{t('Registration rejected')}</Badge>
            ) : pendingApproval ? (
              <Badge tone="warn">{t('Awaiting approval')}</Badge>
            ) : checkedIn ? (
              <Badge tone="success"><CheckCircle2 className="size-3.5" /> {t('Checked in')}</Badge>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white ring-1 ring-white/20">
                <span className="size-1.5 rounded-full bg-success-500" /> {t('Valid for entry')}
              </span>
            )}
          </div>
        </header>

        {/* Perforation */}
        <div aria-hidden className="relative h-0">
          <div className="absolute -left-3.5 -top-3.5 size-7 rounded-full bg-slate-50 ring-1 ring-inset ring-slate-900/5 print:bg-white" />
          <div className="absolute -right-3.5 -top-3.5 size-7 rounded-full bg-slate-50 ring-1 ring-inset ring-slate-900/5 print:bg-white" />
        </div>

        <div className="px-5 pt-6 pb-5">
          {!qrToken ? (
            <div role="status" className="mx-auto flex flex-col items-center justify-center gap-3 rounded-2xl bg-warn-50 p-6 text-center ring-1 ring-warn-500/20" style={{ minHeight: qrSize }}>
              <Hourglass className={cx('size-12 text-warn-600', pendingApproval && 'animate-pulse')} />
              <p className="text-lg font-bold text-ink-900">{t(rejected ? 'Registration rejected' : 'Waiting for approval')}</p>
              <p className="max-w-xs text-sm text-ink-600">
                {rejected
                  ? (user.status === 'cancelled' ? 'This pass is cancelled.' : 'This registration was not approved. Please contact the organisers.')
                  : t('Your registration is being reviewed. Your QR pass will appear here automatically once it is approved.')}
              </p>
            </div>
          ) : (
          <div className="mx-auto w-fit rounded-2xl bg-white p-4 ring-1 ring-slate-200 animate-pop">
            <QRCodeSVG
              value={qrToken}
              size={qrSize}
              level="M"
              marginSize={2}
              bgColor="#ffffff"
              fgColor="#0f172a"
              title={`QR code for ${user.fullName}`}
              className={cx('block', (cancelled || rejected) && 'opacity-30')}
            />
          </div>
          )}
        </div>

        <div className="mx-5 border-t-2 border-dashed border-slate-200" />

        <div className="flex items-center gap-4 px-5 pt-5 pb-4">
          {user.photo
            ? <img src={user.photo} alt={user.fullName} className="size-24 shrink-0 rounded-full object-cover ring-4 ring-brand-50 shadow-sm" />
            : <Avatar name={user.fullName} size="size-24 shrink-0 text-2xl ring-4! ring-brand-50!" />}
          <dl className="grid min-w-0 flex-1 grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-xs font-semibold uppercase tracking-wider text-ink-400 self-center">{t('Emp ID')}</dt>
            <dd className="font-mono font-bold text-ink-900">{pass.user.employeeCode || '—'}</dd>
            <dt className="text-xs font-semibold uppercase tracking-wider text-ink-400 self-center">{t('Name')}</dt>
            <dd className="truncate font-bold text-ink-900">{user.fullName}</dd>
            {isFamily && <>
              <dt className="text-xs font-semibold uppercase tracking-wider text-ink-400 self-center">{t('Relationship')}</dt>
              <dd className="font-bold capitalize text-ink-900">{t(user.relation ? user.relation[0].toUpperCase() + user.relation.slice(1) : 'Family member')}</dd>
            </>}
          </dl>
        </div>

        <div className="px-5 pb-5 text-center">
          <p className="font-mono text-xl font-bold tracking-[0.12em] text-ink-900 select-all">{user.code}</p>
          <p className="text-xs text-ink-500">{t(qrToken ? "Show this code if the QR can't be scanned" : 'Registration number')}</p>
        </div>

        <p className="mx-5 mb-5 flex items-center justify-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-700">
          <ShieldCheck className="size-4" /> {t('Safety First')} <span aria-hidden className="text-brand-300">|</span> {t('Wear Your Safety Gear')}
        </p>
        {checkedIn && user.checkedInAt && (
          <div className="flex items-center gap-2 border-t border-slate-100 bg-success-50 px-5 py-3 text-sm text-success-600">
            <CheckCircle2 className="size-4" /> Checked in {formatDate(user.checkedInAt)}
          </div>
        )}
      </article>

      {/* Actions */}
      {qrToken && <div className="no-print mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 animate-fade-up [animation-delay:80ms]">
        {[
          { key: 'jpg', label: 'Save JPG', icon: Download, onClick: () => onDownload('jpg') },
          { key: 'png', label: 'Save PNG', icon: Download, onClick: () => onDownload('png') },
          { key: 'print', label: 'Print', icon: Printer, onClick: () => window.print() },
          { key: 'share', label: 'Share', icon: Share2, onClick: onShare },
        ].map((a) => (
          <button
            key={a.key}
            type="button"
            onClick={a.onClick}
            disabled={!!busy}
            className="flex min-h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-2xl bg-white text-sm font-semibold text-ink-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50 hover:text-brand-700 active:scale-[0.97] disabled:opacity-60"
          >
            <a.icon className={cx('size-5', busy === a.key && 'animate-pulse')} />
            {t(a.label)}
          </button>
        ))}
      </div>}
      {qrToken && <p className="no-print mt-2 text-center text-xs text-ink-500">{t('Download your QR pass as JPG or PNG')} · {t('under')} {MAX_MB} MB</p>}

      {/* Tips */}
      <section aria-label="Entry tips" className="no-print mt-6 space-y-3 animate-fade-up [animation-delay:140ms]">
        <div className="flex gap-3 rounded-2xl bg-warn-50 p-4 ring-1 ring-warn-500/20">
          <Sun className="mt-0.5 size-5 shrink-0 text-warn-600" />
          <div className="text-sm">
            <p className="font-semibold text-ink-900">{t('Increase screen brightness at entry')}</p>
            <p className="mt-0.5 text-ink-600">{t('A bright screen scans fastest — keep the QR flat and steady.')}</p>
          </div>
        </div>
        <div className="flex gap-3 rounded-2xl bg-brand-50 p-4 ring-1 ring-brand-500/15">
          <WifiOff className="mt-0.5 size-5 shrink-0 text-brand-600" />
          <div className="text-sm">
            <p className="font-semibold text-ink-900">{t('Works without internet — save a screenshot')}</p>
            <p className="mt-0.5 text-ink-600">{t('This pass is stored on your phone. A screenshot or saved image works just as well.')}</p>
          </div>
        </div>
      </section>

      <div className="no-print mt-8 text-center">
        {confirmRemove ? (
          <div className="inline-flex flex-col items-center gap-3 animate-fade-up">
            <p className="text-sm text-ink-600">Remove this pass from this device? You can find it again later.</p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmRemove(false)}>Keep it</Button>
              <Button variant="danger" size="sm" icon={Trash2} onClick={onRemove}>Remove</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1 text-sm">
            <Link to="/find-pass" className="rounded-md px-2 py-1 font-medium text-ink-600 hover:text-brand-700">
              Not your pass? Find yours
            </Link>
            <button type="button" onClick={() => setConfirmRemove(true)} className="rounded-md px-2 py-1 text-ink-400 hover:text-danger-600">
              Remove from this device
            </button>
          </div>
        )}
      </div>

      {/* Offscreen high-res QR for PNG export */}
      <div ref={canvasWrapRef} aria-hidden className="pointer-events-none fixed -left-[9999px] top-0 opacity-0">
        {qrToken && <QRCodeCanvas value={qrToken} size={720} level="M" marginSize={0} bgColor="#ffffff" fgColor="#0f172a" />}
      </div>

      {/* Toast */}
      <div aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
        {toast && (
          <div className="inline-flex items-center gap-2 rounded-full bg-ink-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg animate-pop">
            <Check className="size-4 text-success-500" /> {toast}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}

/** Compact status card shown until the registration is approved: who is registered and what happens next. */
function WaitingCard({ pass, justRegistered }) {
  const { t } = useLang();
  const { user } = pass;
  const rejected = user.approval === 'rejected';
  const members = pass.members || [];
  const steps = [
    { label: 'Registered', done: true },
    { label: rejected ? 'Not approved' : 'Under review', active: !rejected, failed: rejected },
    { label: 'QR pass ready', done: false },
  ];
  return (
    <section aria-live="polite" className="overflow-hidden rounded-[1.75rem] bg-white shadow-[var(--shadow-card)] ring-1 ring-slate-900/5 animate-fade-up">
      <header className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 px-6 py-5 text-white">
        <div aria-hidden className="absolute -right-10 -top-12 size-36 rounded-full bg-white/10" />
        <p className="relative text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-200">{EVENT.date} · {EVENT.venue}</p>
        <h1 className="relative mt-1 text-xl font-extrabold leading-tight">{EVENT.name}</h1>
      </header>

      <div className="px-6 pt-5 pb-6">
        <div className="flex items-start gap-3">
          <span className={cx('grid size-11 shrink-0 place-items-center rounded-2xl', rejected ? 'bg-danger-50 text-danger-600' : 'bg-warn-50 text-warn-600')}>
            {rejected ? <XCircle className="size-6" /> : <Hourglass className="size-6 animate-pulse" />}
          </span>
          <div className="min-w-0">
            <p className="text-lg font-bold leading-snug text-ink-900">
              {rejected ? t('Registration rejected') : justRegistered ? t("You're registered!") : t('Waiting for approval')}
            </p>
            <p className="mt-0.5 text-sm leading-relaxed text-ink-600">
              {rejected
                ? t('This registration was not approved. Please contact the IR department.')
                : t('Your QR pass will appear here automatically once it is approved. You can close this page and come back later.')}
            </p>
          </div>
        </div>

        {/* Progress */}
        <ol className="mt-5 grid grid-cols-3" aria-label="Registration progress">
          {steps.map((st, i) => (
            <li key={st.label} className="flex flex-col items-center gap-1.5 text-center">
              <span className="flex w-full items-center">
                <span className={cx('h-0.5 flex-1', i === 0 ? 'bg-transparent' : st.done || st.active || st.failed ? 'bg-success-500' : 'bg-slate-200')} />
                <span className={cx('grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ring-4 ring-white',
                  st.done ? 'bg-success-500 text-white' : st.failed ? 'bg-danger-500 text-white' : st.active ? 'bg-warn-500 text-white' : 'bg-slate-200 text-ink-500')}>
                  {st.done ? <Check className="size-4" /> : st.failed ? <XCircle className="size-4" /> : st.active ? <Hourglass className="size-3.5" /> : <QrCode className="size-3.5" />}
                </span>
                <span className={cx('h-0.5 flex-1', i === steps.length - 1 ? 'bg-transparent' : steps[i + 1].active || steps[i + 1].done ? 'bg-success-500' : 'bg-slate-200')} />
              </span>
              <span className={cx('text-xs font-semibold', st.active ? 'text-warn-600' : st.failed ? 'text-danger-600' : st.done ? 'text-success-600' : 'text-ink-400')}>{t(st.label)}</span>
            </li>
          ))}
        </ol>

        {/* Who is registered */}
        <ul className="mt-5 divide-y divide-slate-100 rounded-2xl bg-slate-50 ring-1 ring-slate-200">
          {[pass, ...members].map((x) => (
            <li key={x.user.id} className="flex items-center gap-3 px-4 py-2.5">
              <Avatar src={x.user.photo} name={x.user.fullName} size="size-9 shrink-0 text-xs" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink-900">{x.user.fullName}</p>
                <p className="text-xs capitalize text-ink-500">{x.user.relation || (user.employeeCode ? `${t('Employee ID')} ${user.employeeCode}` : t('You'))}</p>
              </div>
              <span className="font-mono text-xs font-semibold tracking-wider text-ink-600">{x.user.code}</span>
            </li>
          ))}
        </ul>
        {members.length > 0 && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-500"><Users className="size-3.5" /> {t('Each person gets their own QR pass once approved.')}</p>
        )}
      </div>
    </section>
  );
}
