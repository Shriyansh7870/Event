// Nomination guidelines (English or Kannada, following the header language switch).
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarDays, Clock, MapPin, Phone, ScrollText, X } from 'lucide-react';
import { Button } from '../../components/ui.jsx';
import { useLang } from '../../lib/i18n.jsx';
import { EVENT } from '../../lib/event.js';
import { CONTACTS, DEADLINE, GUIDELINES } from '../../lib/guidelines.js';

function Body() {
  const { lang } = useLang();
  const g = GUIDELINES[lang] || GUIDELINES.en;
  return (
    <>
      <ol className="space-y-2.5">
        {g.points.map((p, i) => (
          <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-ink-700">
            <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 ring-1 ring-brand-100">{i + 1}</span>
            <span>{p}</span>
          </li>
        ))}
      </ol>

      <dl className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          { icon: MapPin, label: g.venueLabel, value: EVENT.venueFull },
          { icon: CalendarDays, label: g.dateLabel, value: EVENT.date },
          { icon: Clock, label: g.deadlineLabel, value: DEADLINE[lang] || DEADLINE.en },
        ].map((x) => (
          <div key={x.label} className="flex items-start gap-3 rounded-xl bg-slate-50 p-3.5 ring-1 ring-slate-200">
            <x.icon className="mt-0.5 size-5 shrink-0 text-brand-600" />
            <div className="min-w-0">
              <dt className="text-xs font-semibold uppercase tracking-wider text-ink-500">{x.label}</dt>
              <dd className="mt-0.5 font-semibold text-ink-900">{x.value}</dd>
            </div>
          </div>
        ))}
      </dl>

      <div className="mt-5">
        <p className="text-sm font-semibold text-ink-800">{g.contactLabel}</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {CONTACTS.map((c) => (
            <li key={c.phone}>
              <a href={`tel:+91${c.phone}`} className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-2 text-sm ring-1 ring-slate-200 transition hover:bg-brand-50 hover:ring-brand-200">
                <Phone className="size-3.5 text-brand-600" />
                <span className="font-medium text-ink-800">{c.name}</span>
                <span className="font-semibold tabular-nums text-brand-700">{c.phone}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>

      {g.privacy && <p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-relaxed text-ink-500">{g.privacy}</p>}
    </>
  );
}

/** Full section (home page). */
export function GuidelinesSection({ className = '' }) {
  const { lang } = useLang();
  const g = GUIDELINES[lang] || GUIDELINES.en;
  return (
    <section id="guidelines" aria-labelledby="guidelines-title" className={`scroll-mt-24 rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)] ring-1 ring-slate-900/5 sm:p-8 ${className}`}>
      <div className="mb-5 flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><ScrollText className="size-5" /></span>
        <h2 id="guidelines-title" className="text-xl font-bold tracking-tight text-ink-900 sm:text-2xl">{g.title}</h2>
      </div>
      <Body />
    </section>
  );
}

/** Opens the guidelines every time the page loads (unless `skip`, e.g. arriving from the popup's "Register now"). */
export function useGuidelinesOnOpen(skip = false) {
  const [open, setOpen] = useState(!skip);
  return [open, () => setOpen(false), () => setOpen(true)];
}

/** Modal version: shown when the website opens and from the form's "Read guidelines" button.
 *  `onRegister` (optional) shows a "Register now" button; otherwise the main button just continues. */
export function GuidelinesDialog({ onClose, onRegister }) {
  const ref = useRef(null);
  const { lang } = useLang();
  const navigate = useNavigate();
  const goRegister = () => { ref.current?.close(); if (onRegister === true) navigate('/register', { state: { guidelinesRead: true } }); else onRegister?.(); };
  const g = GUIDELINES[lang] || GUIDELINES.en;
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="gl-title"
      className="m-auto w-[min(44rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-slate-900/40 backdrop:backdrop-blur-md">
      <div className="sticky top-0 flex items-center gap-3 border-b border-slate-100 bg-white px-5 py-4">
        <ScrollText className="size-5 text-brand-600" />
        <h2 id="gl-title" className="flex-1 font-bold text-ink-900">{g.title}</h2>
        <button type="button" onClick={() => ref.current?.close()} aria-label="Close" className="grid size-9 place-items-center rounded-lg text-ink-500 hover:bg-slate-100"><X className="size-5" /></button>
      </div>
      <div className="p-5 sm:p-6"><Body /></div>
      <div className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white px-5 py-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={() => ref.current?.close()}>{lang === 'kn' ? 'ಮುಚ್ಚಿ' : 'Close'}</Button>
        {onRegister ? (
          <Button type="button" onClick={goRegister}>{lang === 'kn' ? 'ಈಗ ನೋಂದಾಯಿಸಿ' : 'Register now'} <ArrowRight className="size-4" /></Button>
        ) : (
          <Button type="button" onClick={() => ref.current?.close()}>{lang === 'kn' ? 'ಓದಿದ್ದೇನೆ, ಮುಂದುವರಿಯಿರಿ' : 'I have read it, continue'} <ArrowRight className="size-4" /></Button>
        )}
      </div>
    </dialog>
  );
}
