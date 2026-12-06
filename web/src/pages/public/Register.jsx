// Associate registration form: attendance, food, photo, family (up to 5), transport and accessibility.
// "No" to attending is saved too (no pass is created); "Yes" creates a pass for the associate and each family member.
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle, ArrowLeft, ArrowRight, Bus, Camera, CheckCircle2, Hash, ImagePlus, Leaf, Lock, Phone, Plus,
  Trash2, User, Users, Drumstick, HeartHandshake, Headset, ScrollText, BadgeCheck, ShieldCheck, X, ZoomIn,
} from 'lucide-react';
import { Button, Card, Spinner, cx } from '../../components/ui.jsx';
import { api, ApiError } from '../../lib/api.js';
import { passStore } from '../../lib/passStore.js';
import { compressImage } from '../../lib/image.js';
import { EVENT } from '../../lib/event.js';
import { useLang } from '../../lib/i18n.jsx';
import { DEADLINE } from '../../lib/guidelines.js';
import { GuidelinesDialog, useGuidelinesOnOpen } from './Guidelines.jsx';
import { ConsentDialog } from './ConsentForm.jsx';
import { PublicLayout, TextField, Alert, OfflineBanner, useOnline, validators } from './shared.jsx';

/** Text in the language chosen in the header (English or Kannada). */
function Bi({ en }) {
  const { t } = useLang();
  return t(en);
}
const bi = (en) => <Bi en={en} />;

// Declaration the associate accepts before submitting (based on the nomination guidelines).
// Associates answering "No" only confirm the points that apply to them (details, changes, consent).
const NOT_ATTENDING_POINTS = [1, 2, 4];
const DECLARATION = {
  en: {
    intro: 'I have read the nomination guidelines for Foundation Day - 2026 and I confirm that:',
    points: [
      'I will come with at most 5 dependents (Spouse, Child-1, Child-2, Father & Mother). No nomination is needed for a child up to 2 years.',
      'The details I have filled in are true and correct. I understand they will be verified with medical insurance data and company records.',
      'Once submitted, any change must be requested through the IR department.',
      'My pick-up point will be my existing route, or the additional route from Majestic, Bangalore.',
      'I consent to HMSI using these details and photographs for registration, identification, entry, transport and meals for this event.',
    ],
    note: 'This form does not collect your details automatically; only what you enter is saved.',
  },
  kn: {
    intro: 'ಫೌಂಡೇಶನ್ ಡೇ - 2026 ರ ನಾಮನಿರ್ದೇಶನ ಮಾರ್ಗಸೂಚಿಗಳನ್ನು ನಾನು ಓದಿದ್ದೇನೆ ಮತ್ತು ಈ ಕೆಳಗಿನವುಗಳನ್ನು ದೃಢೀಕರಿಸುತ್ತೇನೆ:',
    points: [
      'ನಾನು ಗರಿಷ್ಠ 5 ಅವಲಂಬಿತರೊಂದಿಗೆ (ಸಂಗಾತಿ, ಮಗು-1, ಮಗು-2, ತಂದೆ ಮತ್ತು ತಾಯಿ) ಮಾತ್ರ ಬರುತ್ತೇನೆ. 2 ವರ್ಷದೊಳಗಿನ ಮಗುವಿಗೆ ನಾಮ ನಿರ್ದೇಶನ ಅಗತ್ಯವಿಲ್ಲ.',
      'ನಾನು ಭರ್ತಿ ಮಾಡಿದ ವಿವರಗಳು ಸತ್ಯ ಮತ್ತು ಸರಿಯಾಗಿವೆ. ಅವುಗಳನ್ನು ವೈದ್ಯಕೀಯ ವಿಮೆ ಡೇಟಾ ಮತ್ತು ಕಂಪನಿ ದಾಖಲೆಗಳೊಂದಿಗೆ ಪರಿಶೀಲಿಸಲಾಗುವುದು ಎಂದು ನನಗೆ ತಿಳಿದಿದೆ.',
      'ಒಮ್ಮೆ ಸಲ್ಲಿಸಿದ ನಂತರ, ಯಾವುದೇ ಬದಲಾವಣೆಗಾಗಿ IR ವಿಭಾಗವನ್ನು ಸಂಪರ್ಕಿಸಬೇಕು.',
      'ನನ್ನ ಪಿಕ್ ಅಪ್ ಪಾಯಿಂಟ್ ನನ್ನ ಅಸ್ತಿತ್ವದಲ್ಲಿರುವ ಮಾರ್ಗ ಅಥವಾ ಬೆಂಗಳೂರಿನ ಮೆಜಸ್ಟಿಕ್ ನಿಂದ ಹೆಚ್ಚುವರಿ ಮಾರ್ಗವಾಗಿರುತ್ತದೆ.',
      'ಈ ಕಾರ್ಯಕ್ರಮದ ನೋಂದಣಿ, ಗುರುತಿಸುವಿಕೆ, ಪ್ರವೇಶ, ಸಾರಿಗೆ ಮತ್ತು ಊಟಕ್ಕಾಗಿ ಈ ವಿವರಗಳು ಮತ್ತು ಭಾವಚಿತ್ರಗಳನ್ನು HMSI ಬಳಸಲು ನಾನು ಒಪ್ಪಿಗೆ ನೀಡುತ್ತೇನೆ.',
    ],
    note: 'ಈ ಫಾರ್ಮ್ ನಿಮ್ಮ ವಿವರಗಳನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ; ನೀವು ನಮೂದಿಸಿದ ವಿವರಗಳನ್ನು ಮಾತ್ರ ಉಳಿಸಲಾಗುತ್ತದೆ.',
  },
};

const MAX_FAMILY = 5;
const MAX_PHOTO_MB = 5;
const RELATIONS = [
  { id: 'spouse', label: 'Spouse' },
  { id: 'father', label: 'Father' },
  { id: 'mother', label: 'Mother' },
  { id: 'child', label: 'Child' },
];
const FOOD = [
  { id: 'veg', label: bi('Veg'), icon: Leaf, tone: 'text-success-600' },
  { id: 'nonveg', label: bi('Non-veg'), icon: Drumstick, tone: 'text-danger-600' },
];
const YES_NO = [{ id: 'yes', label: bi('Yes') }, { id: 'no', label: bi('No') }];
const GENDERS = [{ id: 'male', label: bi('Male') }, { id: 'female', label: bi('Female') }, { id: 'other', label: bi('Other') }];

const emptyMember = () => ({ key: Math.random().toString(36).slice(2), relation: '', name: '', age: '', gender: '', food: '', photo: null });

// ---------- small building blocks ----------

function FieldError({ children, id }) {
  const { t } = useLang();
  if (!children) return null;
  if (typeof children === 'string') children = t(children);
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-[13px] text-danger-600 animate-fade-up">
      <AlertCircle className="mt-0.5 size-3.5 shrink-0" /><span>{children}</span>
    </p>
  );
}

/** Pill-style radio group (keyboard accessible: it is a real radio group). */
function Choice({ label, name, value, onChange, options, error, hint, columns = 2, size = 'lg', innerRef }) {
  const id = useId();
  return (
    <fieldset aria-describedby={error ? `${id}-err` : undefined}>
      <legend className="mb-2 text-sm font-semibold text-ink-800">{typeof label === 'string' ? bi(label) : label}</legend>
      {hint && <p className="-mt-1 mb-2 text-[13px] text-ink-500">{hint}</p>}
      <div className={cx('grid gap-2', columns === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
        {options.map((o, i) => {
          const on = value === o.id;
          const Icon = o.icon;
          return (
            <label key={o.id}
              className={cx('relative flex cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold ring-1 transition select-none',
                size === 'lg' ? 'h-12 text-[15px]' : 'h-10 text-sm',
                on ? 'bg-ink-900 text-white ring-ink-900 shadow-sm' : 'bg-white text-ink-700 ring-slate-200 hover:bg-slate-50',
                error && !value && 'ring-danger-500/60')}>
              <input ref={i === 0 ? innerRef : undefined} type="radio" name={name} value={o.id} checked={on} onChange={() => onChange(o.id)} className="sr-only peer" />
              {Icon && <Icon className={cx('size-4', on ? 'text-white' : o.tone)} />}
              {o.label}
              {on && <CheckCircle2 className="absolute right-2.5 size-4 text-white/80" />}
              <span className="pointer-events-none absolute inset-0 rounded-xl peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 peer-focus-visible:ring-offset-2" />
            </label>
          );
        })}
      </div>
      <FieldError id={`${id}-err`}>{error}</FieldError>
    </fieldset>
  );
}

function Select({ label, value, onChange, options, placeholder, error, icon: Icon, innerRef }) {
  const id = useId();
  const { t } = useLang();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink-800">{bi(label)}</label>
      <div className="relative">
        {Icon && <Icon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-400" />}
        <select id={id} ref={innerRef} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined}
          className={cx('h-12 w-full appearance-none rounded-xl bg-white pr-10 text-base text-ink-900 ring-1 outline-none transition focus:ring-2 focus:ring-brand-500',
            Icon ? 'pl-10' : 'pl-3.5', error ? 'ring-danger-500' : 'ring-slate-200', !value && 'text-ink-400')}>
          <option value="" disabled>{t(placeholder)}</option>
          {options.map((o) => <option key={o.id} value={o.id} disabled={o.disabled}>{t(o.label)}</option>)}
        </select>
        <svg aria-hidden viewBox="0 0 20 20" className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 fill-ink-400"><path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.6" fill="none" /></svg>
      </div>
      <FieldError>{error}</FieldError>
    </div>
  );
}

/** Photo with both camera capture and gallery upload. Compressed on the device before upload. */
function PhotoField({ label, value, onChange, error, compact = false, selfie = false, innerRef }) {
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const [viewing, setViewing] = useState(false);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLocalError('');
    if (file.size > MAX_PHOTO_MB * 1024 * 1024) { setLocalError(`That photo is larger than ${MAX_PHOTO_MB} MB. Choose a smaller one.`); return; }
    setBusy(true);
    try {
      onChange(await compressImage(file, { maxSize: 320, quality: 0.82 }));
    } catch (err) {
      setLocalError(err.message || 'Could not use that photo. Try another one.');
    } finally {
      setBusy(false);
    }
  }

  const shown = localError || error;
  const size = compact ? 'size-16' : 'size-24';
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-ink-800">{bi(label)}</p>
      <div className={cx('flex items-center gap-4 rounded-2xl p-3 ring-1', shown ? 'bg-danger-50/40 ring-danger-500/40' : 'bg-slate-50 ring-slate-200')}>
        <div className="relative shrink-0">
          {value ? (
            <button type="button" onClick={() => setViewing(true)} aria-label="View photo" className="group relative block cursor-zoom-in rounded-2xl">
              <img src={value} alt={`${label} preview`} className={cx(size, 'rounded-2xl object-cover ring-2 ring-white shadow-sm animate-pop')} />
              <span className="absolute inset-0 grid place-items-center rounded-2xl bg-slate-900/40 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
                <ZoomIn className="size-6" />
              </span>
            </button>
          ) : (
            <div className={cx(size, 'grid place-items-center rounded-2xl border-2 border-dashed border-slate-300 bg-white text-ink-300')}>
              {busy ? <Spinner /> : <User className={compact ? 'size-7' : 'size-10'} />}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-2">
            <Button ref={innerRef} type="button" variant="secondary" size="sm" icon={Camera} loading={busy} onClick={() => cameraRef.current?.click()}>
              {bi(value ? 'Retake' : 'Take photo')}
            </Button>
            <Button type="button" variant="secondary" size="sm" icon={ImagePlus} disabled={busy} onClick={() => galleryRef.current?.click()}>
              {bi('Gallery')}
            </Button>
          </div>
          <p className="mt-2 text-xs text-ink-500">{bi('JPG format · max 5 MB · clear close-up of the face')}</p>
        </div>
        <input ref={cameraRef} type="file" accept="image/*" capture={selfie ? 'user' : 'environment'} onChange={handleFile} className="sr-only" tabIndex={-1} aria-hidden />
        <input ref={galleryRef} type="file" accept="image/jpeg,image/jpg,image/png,image/webp,image/heic,image/heif" onChange={handleFile} className="sr-only" tabIndex={-1} aria-hidden />
      </div>
      <FieldError>{shown}</FieldError>
      {viewing && value && <PhotoViewer src={value} label={label} onClose={() => setViewing(false)} />}
    </div>
  );
}

/** Full-size view of a chosen photo (tap/click the thumbnail). */
function PhotoViewer({ src, label, onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }} aria-label={label}
      className="m-auto rounded-2xl bg-white p-2 shadow-xl backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm">
      <button type="button" onClick={() => ref.current?.close()} aria-label="Close" className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-white/90 text-ink-700 shadow hover:bg-white"><X className="size-5" /></button>
      <img src={src} alt={label} className="block max-h-[80dvh] w-[min(24rem,calc(100vw-3rem))] rounded-xl object-contain" />
    </dialog>
  );
}

/** One step of the form: a heading and fields, separated from the next step by a thin line (no boxes). */
function Section({ n, total, title, subtitle, children }) {
  const { t, lang } = useLang();
  const word = lang === 'kn' ? 'ಹಂತ' : 'Step';
  return (
    <section id={`step-${n}`} className="pb-7 animate-fade-up">
      <header className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">{total > 1 ? (lang === 'kn' ? `${word} ${n}/${total}` : `${word} ${n} of ${total}`) : `${word} 1`}</p>
        <h2 className="mt-0.5 text-lg font-bold text-ink-900">{bi(title)}</h2>
        {subtitle && <p className="text-sm text-ink-500">{t(subtitle)}</p>}
      </header>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

/** Mandatory declaration & consent, at the end of the form. */
function Consent({ checked, onChange, error, innerRef, attending = true }) {
  const { lang } = useLang();
  const d = DECLARATION[lang] || DECLARATION.en;
  const [open, setOpen] = useState(false);
  const points = attending ? d.points : NOT_ATTENDING_POINTS.map((i) => d.points[i]);
  return (
    <div className="mt-2">
      <p className="mb-2 text-sm font-semibold text-ink-800">{bi('Declaration & consent')}</p>
      <div className={cx('flex items-start gap-3 rounded-xl p-4 ring-1 transition', checked ? 'bg-success-50/60 ring-success-500/40' : error ? 'bg-danger-50/40 ring-danger-500/50' : 'bg-slate-50 ring-slate-200')}>
        <input id="consent-check" ref={innerRef} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0 cursor-pointer accent-brand-600" />
        <span className="text-[13px] leading-relaxed text-ink-700">
          <label htmlFor="consent-check" className="cursor-pointer">
            {lang === 'kn'
              ? 'ನಾನು HMSI ಫೌಂಡೇಶನ್ ಡೇ ಒಪ್ಪಿಗೆ ಮತ್ತು ಘೋಷಣೆ ಫಾರ್ಮ್ ಅನ್ನು ಓದಿದ್ದೇನೆ ಮತ್ತು ಒಪ್ಪುತ್ತೇನೆ.'
              : 'I have read and agree to the HMSI Foundation Day Consent & Declaration Form.'}
          </label>{' '}
          <button type="button" onClick={() => setOpen(true)} className="font-semibold text-brand-700 underline underline-offset-2 hover:text-brand-800">
            {lang === 'kn' ? 'ಫಾರ್ಮ್ ಓದಿ' : 'Read form'}
          </button>
        </span>
      </div>
      <FieldError>{error}</FieldError>
      {open && <ConsentDialog onClose={() => setOpen(false)} onAgree={() => onChange(true)} points={points} intro={d.intro} />}
    </div>
  );
}

/** Registration support contacts (configured on the server). */
export function Coordinators({ list, className, light = false }) {
  const { t } = useLang();
  return (
    <div className={cx('rounded-xl p-4 text-sm', light ? 'bg-slate-50 ring-1 ring-slate-200 text-ink-700' : 'bg-white/5 ring-1 ring-white/10 text-white', className)}>
      <p className="flex items-center gap-2 font-semibold"><Headset className="size-4" /> {t('Need help with registration?')}</p>
      {list?.length ? (
        <ul className="mt-2 space-y-1.5">
          {list.map((c) => (
            <li key={c.phone} className="flex items-center justify-between gap-2">
              <span className={light ? 'text-ink-600' : 'text-white/80'}>{c.name}</span>
              <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} className={cx('font-semibold tabular-nums hover:underline', light ? 'text-brand-700' : 'text-amber-200')}>{c.phone}</a>
            </li>
          ))}
        </ul>
      ) : <p className={cx('mt-1.5 text-[13px]', light ? 'text-ink-500' : 'text-white/60')}>{t('Coordinator contact details will be shared here soon.')}</p>}
    </div>
  );
}

/** Name and designation from the company employee list, shown once the Employee ID is verified. */
function EmployeeCard({ v, checking }) {
  const { t } = useLang();
  if (checking) {
    return (
      <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200 md:mt-7" aria-live="polite">
        <Spinner className="size-4 text-brand-600" />
        <span className="text-sm text-ink-600">{t('Verifying with company records…')}</span>
      </div>
    );
  }
  if (!v.fullName) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 px-4 py-3 text-sm text-ink-500 md:mt-7">
        <ShieldCheck className="size-5 shrink-0 text-ink-400" />
        <span>{t('Enter your Employee ID. Your name and designation will be filled in from company records.')}</span>
      </div>
    );
  }
  const ok = v.verified;
  return (
    <div className={`flex items-start gap-3 rounded-xl px-4 py-3 ring-1 md:mt-7 ${ok ? 'bg-success-50 ring-success-500/25' : 'bg-warn-50 ring-warn-500/25'}`} aria-live="polite">
      <BadgeCheck className={`mt-0.5 size-5 shrink-0 ${ok ? 'text-success-600' : 'text-warn-600'}`} />
      <div className="min-w-0">
        <p className="font-semibold text-ink-900 truncate">{v.fullName}</p>
        <p className="text-sm text-ink-600">{v.designation || '—'}</p>
        <p className={`mt-0.5 text-xs font-semibold ${ok ? 'text-success-600' : 'text-warn-600'}`}>
          {ok ? t('Verified — you are eligible to register') : t('Already registered')}
        </p>
      </div>
    </div>
  );
}

// ---------- validation ----------

const NOT_FOUND = 'This Employee ID is not in the company records. Check the number, or contact the IR department.';

function validate(v) {
  const e = {};
  if (!/^\d{1,15}$/.test(v.employeeCode.trim())) e.employeeCode = v.employeeCode.trim() ? 'Employee ID must be numbers only (1–15 digits).' : 'Please enter your Employee ID.';
  else if (v.idNotFound) e.employeeCode = NOT_FOUND;
  else if (v.idTaken) e.employeeCode = 'This Employee ID is already registered. Use “Find my pass” or contact the coordinator.';
  else if (!v.verified) e.employeeCode = 'Please wait while we verify your Employee ID.';
  if (v.attending === 'no' && !v.consent) e.consent1 = 'Please accept the declaration to continue.';
  const nameErr = validators.fullName(v.fullName);
  if (nameErr) e.fullName = nameErr.replace('your full name', 'your name');
  const phone = v.phone.trim();
  if (!phone) e.phone = 'Please enter your WhatsApp number.';
  else if (!/^\d{10}$/.test(phone)) e.phone = 'WhatsApp number must be exactly 10 digits.';
  if (!v.attending) e.attending = 'Please choose Yes or No.';
  if (v.attending !== 'yes') return e;
  if (!v.consent) e.consent = 'Please accept the declaration to continue.';

  if (!v.foodPreference) e.foodPreference = 'Choose your food preference.';
  if (!v.photo) e.photo = 'Add a close-up photo for your event ID card.';
  if (!v.withFamily) e.withFamily = 'Please choose Yes or No.';
  if (v.withFamily === 'yes') {
    if (!v.family.length) e.family = 'Add at least one family member, or choose “No”.';
    if (v.family.filter((m) => m.relation === 'child').length > 2) e.family = 'Only 2 children (Child-1 and Child-2) can be added.';
    v.family.forEach((m, i) => {
      const k = (f) => `family.${i}.${f}`;
      if (!m.relation) e[k('relation')] = 'Choose the relationship.';
      if (validators.fullName(m.name)) e[k('name')] = 'Enter their name.';
      const age = Number(m.age);
      if (m.relation === 'child' && (m.age === '' || !Number.isInteger(age) || age < 0 || age > 120)) e[k('age')] = 'Enter age (0–120).';
      if (m.relation === 'child' && !m.gender) e[k('gender')] = 'Choose gender.';
      if (!m.food) e[k('food')] = 'Choose food preference.';
      if (!m.photo) e[k('photo')] = 'Add a photo.';
    });
  }
  if (!v.transportRequired) e.transportRequired = 'Please choose Yes or No.';
  if (v.transportRequired === 'yes') {
    if (!v.route) e.route = 'Choose your route.';
  }
  return e;
}

// Order in which fields appear on the page (for focusing the first error).
const ORDER = ['employeeCode', 'designation', 'fullName', 'phone', 'attending', 'consent1', 'foodPreference', 'photo', 'withFamily', 'family', 'transportRequired', 'route', 'consent'];

// Which fields belong to which step of the wizard.
const STEP_FIELDS = {
  1: ['employeeCode', 'designation', 'fullName', 'phone', 'attending', 'consent1'],
  2: ['foodPreference', 'photo'],
  3: ['transportRequired', 'route'],
  4: ['withFamily', 'family', 'consent'],
};
const stepOf = (key) => Number(Object.keys(STEP_FIELDS).find((n) => STEP_FIELDS[n].includes(key.split('.')[0])) || 1);
const errorsFor = (errs, stepSet) => Object.fromEntries(Object.entries(errs).filter(([k]) => stepSet.has(stepOf(k))));

const initial = {
  employeeCode: '', designation: '', idTaken: false, idNotFound: false, verified: false, consent: false, fullName: '', phone: '', attending: '', foodPreference: '', photo: null,
  withFamily: '', family: [], transportRequired: '', route: '',
};

// ---------- page ----------

export default function Register() {
  const navigate = useNavigate();
  const { t, lang } = useLang();
  const online = useOnline();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState({});
  const [step, setStep] = useState(1);
  const [tried, setTried] = useState(() => new Set()); // steps the user tried to leave: their errors show live
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  const [options, setOptions] = useState({}); // routes, designations, coordinators, registrationOpen
  const [optionsLoaded, setOptionsLoaded] = useState(false);
  const routes = options.routes ?? null;
  const [idCheck, setIdCheck] = useState(''); // '' | 'checking' | 'ok' | 'taken' | 'notfound' | 'error'
  const [declined, setDeclined] = useState(null); // name, after a "No" is saved
  const busyRef = useRef(false);
  const topRef = useRef(null);
  const refs = useRef({});
  const ref = (k) => (el) => { refs.current[k] = el; };

  useEffect(() => {
    const ctrl = new AbortController();
    api('/form-options', { signal: ctrl.signal })
      .then((d) => setOptions(d || {}))
      .catch(() => setOptions({ routes: [], designations: [], coordinators: [] }))
      .finally(() => { if (!ctrl.signal.aborted) setOptionsLoaded(true); });
    return () => ctrl.abort();
  }, []);

  // Live check of the employee ID against the company employee list (debounced).
  // A match fills in the name and designation on record and unlocks the rest of the form.
  const idValid = /^\d{1,15}$/.test(v.employeeCode);
  useEffect(() => {
    if (!idValid) { setIdCheck(''); return undefined; }
    setIdCheck('checking');
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api(`/employee-code/${v.employeeCode}`, { signal: ctrl.signal })
        .then((d) => {
          const status = !d.found ? 'notfound' : d.available ? 'ok' : 'taken';
          setIdCheck(status);
          setV((cur) => (cur.employeeCode !== v.employeeCode ? cur : {
            ...cur,
            verified: status === 'ok',
            idTaken: status === 'taken',
            idNotFound: status === 'notfound',
            fullName: d.found ? d.name : '',
            designation: d.found ? d.designation : '',
          }));
          if (status !== 'ok') {
            setTried((cur) => new Set(cur).add(1));
            setErrors((cur) => ({ ...cur, employeeCode: status === 'notfound' ? NOT_FOUND : 'This Employee ID is already registered. Use “Find my pass” or contact the coordinator.' }));
          } else {
            // Fresh start for the fields that just appeared: no errors until they try to continue.
            setTried((cur) => { const n = new Set(cur); n.delete(1); return n; });
            setErrors((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => stepOf(k) !== 1)));
          }
        })
        .catch(() => setIdCheck('error'));
    }, 400);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [v.employeeCode, idValid]);

  // Once a step has been checked, its errors update live as fields are fixed.
  const set = (patch) => setV((cur) => {
    const next = { ...cur, ...patch };
    if (tried.size) setErrors(errorsFor(validate(next), tried));
    return next;
  });

  function focusField(key) {
    // Wait for the step to render before focusing.
    requestAnimationFrame(() => {
      const el = refs.current[key];
      el?.focus?.({ preventScroll: true });
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    });
  }
  function goTo(n) {
    setStep(n);
    setFormError(null);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  const firstKey = (keys) => keys.sort((a, b) => ORDER.indexOf(a.split('.')[0]) - ORDER.indexOf(b.split('.')[0]) || a.localeCompare(b, undefined, { numeric: true }))[0];

  /** Checks the current step; moves on if it is complete. */
  function next() {
    const nowTried = new Set(tried).add(step);
    setTried(nowTried);
    const all = validate(v);
    setErrors(errorsFor(all, nowTried));
    const bad = Object.keys(all).filter((k) => stepOf(k) === step);
    if (bad.length) { focusField(firstKey(bad)); return; }
    if (step === 1 && idCheck === 'checking') return; // wait for the duplicate check
    goTo(step + 1);
  }
  const setMember = (i, patch) => set({ family: v.family.map((m, j) => (j === i ? { ...m, ...patch } : m)) });

  const yes = v.attending === 'yes';
  const isFinal = v.attending === 'no' || (yes && step === 4);
  const usedRelations = new Set(v.family.filter((m) => m.relation && m.relation !== 'child').map((m) => m.relation));
  const childCount = v.family.filter((m) => m.relation === 'child').length; // max 2: Child-1 and Child-2
  const [showRules, closeRules, openRules] = useGuidelinesOnOpen(); // opens every time the registration page loads

  async function onSubmit(e) {
    e.preventDefault();
    if (busyRef.current) return;
    if (!isFinal) { next(); return; } // Enter key / Next on an earlier step
    setFormError(null);
    const allSteps = new Set([1, 2, 3, 4]);
    setTried(allSteps);
    const errs = validate(v);
    setErrors(errs);
    const keys = Object.keys(errs);
    if (keys.length) {
      const first = firstKey(keys);
      goTo(stepOf(first));
      focusField(first);
      return;
    }
    if (navigator.onLine === false) { setFormError({ offline: true }); return; }

    busyRef.current = true;
    setSubmitting(true);
    try {
      const base = { employeeCode: v.employeeCode.trim(), designation: v.designation, consent: v.consent, fullName: v.fullName.trim().replace(/\s+/g, ' '), phone: v.phone.trim(), attending: v.attending };
      const body = !yes ? base : {
        ...base,
        foodPreference: v.foodPreference,
        photo: v.photo,
        withFamily: v.withFamily,
        family: v.withFamily === 'yes' ? v.family.map(({ relation, name, age, gender, food, photo }) => ({ relation, name: name.trim(), ...(relation === 'child' ? { age: Number(age) } : {}), ...(gender ? { gender } : {}), food, photo })) : [],
        transportRequired: v.transportRequired,
        ...(v.transportRequired === 'yes' ? { route: v.route } : {}),
      };
      const res = await api('/register', { method: 'POST', body });
      if (res.notAttending) { setDeclined(res.fullName); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      passStore.set(res);
      navigate(`/pass/${res.user.id}`, { replace: true, state: { justRegistered: true, pass: res } });
    } catch (err) {
      const status = err instanceof ApiError ? err.status : -1;
      if (status === 0) setFormError({ offline: true });
      else if ((status === 409 || status === 400) && err.field && (ORDER.includes(err.field) || err.field === 'consent') && err.field !== 'family') {
        setErrors((s) => ({
          ...s,
          [err.field]: status === 409 && err.field !== 'employeeCode'
            ? <>{err.message}. <Link to="/find-pass" className="font-semibold underline underline-offset-2">Find your pass</Link></>
            : err.message,
        }));
        goTo(stepOf(err.field));
        focusField(err.field);
      } else if (status === 413) setFormError({ title: 'Photos are too large', text: 'Please choose smaller photos and try again.' });
      else setFormError({ title: 'Registration failed', text: err.message || 'Something went wrong. Please try again.' });
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  }

  if (!optionsLoaded) {
    return <PublicLayout back="/"><div className="flex justify-center py-24"><Spinner /></div></PublicLayout>;
  }

  // Registration closed on the server: no form, just the message (existing passes still open from Find my pass).
  if (options.registrationOpen === false) {
    return (
      <PublicLayout back="/">
        <Card className="p-6 sm:p-8 text-center animate-fade-up">
          <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><Lock className="size-8" /></div>
          <h1 className="mt-4 text-2xl font-extrabold text-ink-900">{lang === 'kn' ? 'ನೋಂದಣಿ ಮುಚ್ಚಲಾಗಿದೆ' : 'Registration is closed'}</h1>
          <p className="mt-2 text-ink-600">
            {lang === 'kn'
              ? `${EVENT.name} ಗಾಗಿ ಹೊಸ ನೋಂದಣಿಗಳನ್ನು ಇನ್ನು ಸ್ವೀಕರಿಸಲಾಗುವುದಿಲ್ಲ. ಕೊನೆಯ ದಿನಾಂಕ ${DEADLINE.kn}.`
              : <>New registrations for <strong>{EVENT.name}</strong> are no longer accepted. The last date was {DEADLINE.en}.</>}
          </p>
          <p className="mt-4 text-sm text-ink-500">
            {lang === 'kn' ? 'ಈಗಾಗಲೇ ನೋಂದಾಯಿಸಿದ್ದೀರಾ? ನಿಮ್ಮ QR ಪಾಸ್ ಅನ್ನು ಕೆಳಗೆ ತೆರೆಯಿರಿ.' : 'Already registered? Open your QR pass below.'}
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <Button to="/find-pass">{lang === 'kn' ? 'ನನ್ನ ಪಾಸ್ ಹುಡುಕಿ' : 'Find my pass'}</Button>
            <Button to="/" variant="secondary">{lang === 'kn' ? 'ಮುಖಪುಟ' : 'Back to home'}</Button>
          </div>
          {options.coordinators?.length > 0 && (
            <p className="mt-6 text-xs text-ink-500">
              {lang === 'kn' ? 'ಸಹಾಯಕ್ಕಾಗಿ:' : 'For help, contact'}{' '}
              {options.coordinators.map((c, i) => (
                <span key={c.phone}>{i > 0 && ', '}{c.name} <a href={`tel:${c.phone}`} className="font-semibold text-brand-700 underline">{c.phone}</a></span>
              ))}
            </p>
          )}
        </Card>
      </PublicLayout>
    );
  }

  if (declined) {
    return (
      <PublicLayout back="/">
        <Card className="p-6 sm:p-8 text-center animate-fade-up">
          <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><HeartHandshake className="size-8" /></div>
          <h1 className="mt-4 text-2xl font-extrabold text-ink-900">{t('Thank you')}, {declined}</h1>
          <p className="mt-2 text-ink-600">{lang === 'kn' ? 'ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆ ದಾಖಲಾಗಿದೆ: ಹಾಜರಾಗುತ್ತಿಲ್ಲ.' : <>Your response has been recorded: <strong>not attending</strong>. We'll miss you!</>}</p>
          <p className="mt-4 text-sm text-ink-500">{lang === 'kn' ? 'ಯೋಜನೆ ಬದಲಾಯಿತೇ? ಫಾರ್ಮ್ ಮತ್ತೆ ಭರ್ತಿ ಮಾಡಿ “ಹೌದು” ಆಯ್ಕೆಮಾಡಿ.' : 'Plans changed? Fill in the form again and choose “Yes”.'}</p>
          <Button className="mt-6" variant="secondary" onClick={() => { setDeclined(null); setV(initial); setStep(1); setTried(new Set()); setErrors({}); }}>{t('Back to the form')}</Button>
        </Card>
      </PublicLayout>
    );
  }

  const familyCount = v.withFamily === 'yes' ? v.family.length : 0;

  // Progress shown beside the form on large screens.
  const live = validate(v);
  const has = (...keys) => Object.keys(live).some((k) => keys.includes(k.split('.')[0]));
  const steps = [
    { n: 1, label: 'Your details', done: !has('employeeCode', 'designation', 'fullName', 'phone', 'attending') },
    { n: 2, label: 'About you', done: yes && !has('foodPreference', 'photo') },
    { n: 3, label: 'Transport', done: yes && !has('transportRequired', 'route') },
    { n: 4, label: 'Family', done: yes && !has('withFamily', 'family', 'consent') },
  ].map((st) => ({ ...st, off: st.n > 1 && !yes, skipped: st.n > 1 && v.attending === 'no' }));
  // A step can be opened from the list once every step before it is complete.
  const reachable = (n) => n === 1 || (yes && Object.keys(live).every((k) => stepOf(k) >= n));
  const stepErrors = Object.keys(errors).filter((k) => stepOf(k) === step).length;

  const submitLabel = submitting ? t('Submitting…') : v.attending === 'no' ? bi('Submit response') : (
    <>{bi('Register')} <ArrowRight className="size-4" /></>
  );

  return (
    <PublicLayout back="/" wide>
      <div className="mx-auto max-w-6xl overflow-hidden rounded-3xl bg-white ring-1 ring-slate-200/80 shadow-[var(--shadow-card)] lg:grid lg:grid-cols-[19rem_minmax(0,1fr)] animate-fade-up">
        {/* Left: event and progress */}
        <aside className="bg-[radial-gradient(120%_70%_at_0%_0%,#234f7a,#0b2340_55%,#081b34)] px-6 py-7 text-white sm:px-8 lg:py-10">
          <div className="lg:sticky lg:top-24">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200/90">{EVENT.date}</p>
            <p className="mt-2 font-serif text-2xl font-bold leading-tight text-amber-100">HMSI <span className="text-red-400">Foundation Day</span> 2026</p>
            <h1 className="mt-6 text-xl font-bold leading-snug">{t('Associate registration')}</h1>
            <p className="mt-1.5 text-sm leading-relaxed text-white/70">{t('Takes about 2 minutes. You and each family member get a QR pass once approved.')}</p>

            <ol className="mt-8 hidden space-y-1 lg:block">
              {steps.map((st) => (
                <li key={st.n}>
                  <button type="button" disabled={st.off || !reachable(st.n)} onClick={() => goTo(st.n)} aria-current={st.n === step ? 'step' : undefined}
                    className={cx('flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm transition enabled:hover:bg-white/5 disabled:cursor-default', st.n === step && 'bg-white/10')}>
                    <span className={cx('grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold',
                      st.n === step ? 'bg-amber-300 text-ink-900' : st.done ? 'bg-success-500 text-white' : st.off ? 'text-white/30 ring-1 ring-white/15' : 'bg-white/10 text-white ring-1 ring-white/25')}>
                      {st.done && st.n !== step ? <CheckCircle2 className="size-4" /> : st.n}
                    </span>
                    <span className={cx('flex-1 font-medium', st.off ? 'text-white/35' : 'text-white', st.skipped && 'line-through')}>{t(st.label)}</span>
                  </button>
                </li>
              ))}
            </ol>

            <p className="mt-6 hidden text-sm text-white/70 lg:block">
              {t('Already registered?')} <Link to="/find-pass" className="font-semibold text-amber-200 hover:underline underline-offset-2">{t('Find my pass')}</Link>
            </p>
          </div>
        </aside>

        {/* Right: the form */}
        <div className="min-w-0 px-5 py-7 sm:px-8 lg:px-10 lg:py-10">
          {(!online || formError?.offline) && <OfflineBanner what="Registration" />}

          <form id="register-form" noValidate onSubmit={onSubmit} aria-busy={submitting} ref={topRef} className="scroll-mt-24">
            {/* Phones: progress bar instead of the step list */}
            {yes && (
              <div className="mb-6 flex gap-1.5 lg:hidden" aria-hidden>
                {[1, 2, 3, 4].map((n) => <span key={n} className={cx('h-1.5 flex-1 rounded-full', n <= step ? 'bg-brand-600' : 'bg-slate-200')} />)}
              </div>
            )}
            <div key={step} className="min-h-[22rem]">
            {step === 1 && (
              <div className="mb-6 flex flex-col gap-3 rounded-xl bg-amber-50 p-3.5 ring-1 ring-amber-200 sm:flex-row sm:items-center">
                <ScrollText className="hidden size-5 shrink-0 text-amber-700 sm:block" />
                <p className="flex-1 text-sm text-ink-700">
                  <strong>{lang === 'kn' ? 'ಕೊನೆಯ ದಿನಾಂಕ' : 'Last date'}:</strong> {DEADLINE[lang] || DEADLINE.en}.{' '}
                  {lang === 'kn' ? 'ನೋಂದಣಿ ಮಾಡುವ ಮೊದಲು ಮಾರ್ಗಸೂಚಿಗಳನ್ನು ಓದಿ.' : 'Please read the nomination guidelines before you register.'}
                </p>
                <Button type="button" size="sm" variant="secondary" icon={ScrollText} onClick={openRules} className="shrink-0">
                  {lang === 'kn' ? 'ಮಾರ್ಗಸೂಚಿಗಳು' : 'Read guidelines'}
                </Button>
              </div>
            )}
            {showRules && <GuidelinesDialog onClose={closeRules} />}
            {step === 1 && <Section n={1} total={yes ? 4 : 1} title="Your details">
              <div className="grid gap-x-5 gap-y-5 md:grid-cols-2">
                <TextField label={bi('Employee ID')} icon={Hash} ref={ref('employeeCode')} value={v.employeeCode} inputMode="numeric" pattern="[0-9]*" autoComplete="off" spellCheck={false} placeholder="e.g. 12345" maxLength={15}
                  onChange={(e) => set({ employeeCode: e.target.value.replace(/\D/g, ''), idTaken: false, idNotFound: false, verified: false, fullName: '', designation: '' })} error={errors.employeeCode}
                  hint={idCheck === 'checking' ? 'Verifying with company records…' : idCheck === 'error' ? 'Could not verify right now. Check your connection and retype the ID.' : 'Numbers only, as on your ID card'} />
                <EmployeeCard v={v} checking={idCheck === 'checking'} />
              </div>
              {v.verified && (
              <div className="grid gap-x-5 gap-y-5 md:grid-cols-2">
                <TextField label={bi('WhatsApp mobile number')} icon={Phone} ref={ref('phone')} value={v.phone} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} placeholder="9876543210"
                  hint="10-digit number. Your QR pass will be shared here." onChange={(e) => set({ phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} error={errors.phone} />
                <Choice label="Are you willing to attend Foundation Day?" name="attending" value={v.attending} options={YES_NO} innerRef={ref('attending')}
                  onChange={(x) => set({ attending: x })} error={errors.attending} />
              </div>
              )}
              {v.verified && !v.attending && (
                <p className="text-sm text-ink-500">{t('Choose Yes to add your food preference, photo, transport and family. Choose No to just record your response.')}</p>
              )}
              {v.verified && v.attending === 'no' && <Consent checked={v.consent} onChange={(consent) => set({ consent })} error={errors.consent1} innerRef={ref('consent1')} attending={false} />}
              {v.verified && v.attending === 'no' && (
                <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-4 text-sm text-ink-600">
                  <HeartHandshake className="mt-0.5 size-5 shrink-0 text-brand-600" />
                  <p><strong className="text-ink-900">{t('Not attending this time?')}</strong> {t('We\'ll record your response; no pass is created. If your plans change, fill in the form again and choose “Yes”.')}</p>
                </div>
              )}
            </Section>}

            {yes && (
              <>
                {step === 2 && <Section n={2} total={4} title="About you" subtitle="For your event ID card and meals">
                  <div className="grid gap-x-5 gap-y-5 md:grid-cols-2 md:items-start">
                    <Choice label="Associate food preference" name="food" value={v.foodPreference} options={FOOD} innerRef={ref('foodPreference')}
                      onChange={(x) => set({ foodPreference: x })} error={errors.foodPreference} />
                    <PhotoField label="Close-up picture for event ID card" selfie value={v.photo} innerRef={ref('photo')}
                      onChange={(photo) => set({ photo })} error={errors.photo} />
                  </div>
                </Section>}

                {step === 3 && <Section n={3} total={4} title="Transport">
                  <div className="grid gap-y-5">
                    <Choice label="Transport required?" name="transport" value={v.transportRequired} options={YES_NO} innerRef={ref('transportRequired')}
                      onChange={(x) => set({ transportRequired: x })} error={errors.transportRequired} />
                    {v.transportRequired === 'yes' && (
                        <Select label="Route name" icon={Bus} value={v.route} innerRef={ref('route')} error={errors.route}
                          placeholder={routes === null ? 'Loading…' : 'Select route'} options={(routes || []).map((r) => ({ id: r, label: r }))}
                          onChange={(route) => set({ route })} />
                    )}
                  </div>
                </Section>}

                {step === 4 && <Section n={4} total={4} title="Family" subtitle="Spouse, Child-1, Child-2, Father & Mother (up to 5). No nomination needed for a child up to 2 years. Each gets their own pass.">
                  <div className="md:max-w-md">
                    <Choice label="Are you coming along with your family?" name="withFamily" value={v.withFamily} options={YES_NO} innerRef={ref('withFamily')}
                      onChange={(x) => set({ withFamily: x, family: x === 'yes' && !v.family.length ? [emptyMember()] : v.family })} error={errors.withFamily} />
                  </div>

                  {v.withFamily === 'yes' && (
                    <div className="space-y-3">
                      {v.family.map((m, i) => {
                        const err = (f) => errors[`family.${i}.${f}`];
                        const childNo = m.relation === 'child' ? v.family.slice(0, i + 1).filter((x) => x.relation === 'child').length : 0;
                        return (
                          <div key={m.key} className="rounded-xl border border-slate-200 p-4 animate-fade-up">
                            <div className="mb-3 flex items-center gap-2">
                              <span className="grid size-6 place-items-center rounded-full bg-slate-100 text-xs font-bold text-ink-600">{i + 1}</span>
                              <p className="flex-1 font-semibold text-ink-900">
                                {m.relation ? (childNo ? `${t('Child')} ${childNo}` : t(RELATIONS.find((r) => r.id === m.relation).label)) : t('Family member')}
                                {m.name.trim() && <span className="font-normal text-ink-500"> · {m.name.trim()}</span>}
                              </p>
                              <button type="button" onClick={() => set({ family: v.family.filter((_, j) => j !== i) })} aria-label={`Remove family member ${i + 1}`}
                                className="grid size-8 place-items-center rounded-lg text-ink-400 transition hover:bg-danger-50 hover:text-danger-600"><Trash2 className="size-4" /></button>
                            </div>
                            {/* Row 1: who they are. Row 2: food (+ gender for children) beside the photo. */}
                            <div className={cx('grid gap-4', m.relation === 'child' ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
                              <Select label="Relationship" value={m.relation} placeholder="Select" innerRef={ref(`family.${i}.relation`)} error={err('relation')}
                                options={RELATIONS.map((r) => ({ ...r, disabled: r.id === 'child' ? (m.relation !== 'child' && childCount >= 2) : (r.id !== m.relation && usedRelations.has(r.id)) }))}
                                onChange={(relation) => setMember(i, { relation })} />
                              <TextField label={bi('Name')} ref={ref(`family.${i}.name`)} value={m.name} autoCapitalize="words" maxLength={80} placeholder="Full name"
                                onChange={(e) => setMember(i, { name: e.target.value })} error={err('name')} />
                              {m.relation === 'child' && (
                                <TextField label={bi('Age')} ref={ref(`family.${i}.age`)} value={m.age} type="number" inputMode="numeric" min={0} max={120} placeholder="Years"
                                  onChange={(e) => setMember(i, { age: e.target.value.replace(/\D/g, '').slice(0, 3) })} error={err('age')} />
                              )}
                            </div>
                            <div className="mt-4 grid gap-4 md:grid-cols-2 md:items-start">
                              <div className="space-y-4">
                                <Choice label="Food preference" name={`food-${m.key}`} value={m.food} options={FOOD} size="sm" innerRef={ref(`family.${i}.food`)}
                                  onChange={(food) => setMember(i, { food })} error={err('food')} />
                                {m.relation === 'child' && (
                                  <Choice label="Gender" name={`gender-${m.key}`} value={m.gender} options={GENDERS} columns={3} size="sm" innerRef={ref(`family.${i}.gender`)}
                                    onChange={(gender) => setMember(i, { gender })} error={err('gender')} />
                                )}
                              </div>
                              <PhotoField label="Photo" compact value={m.photo} innerRef={ref(`family.${i}.photo`)}
                                onChange={(photo) => setMember(i, { photo })} error={err('photo')} />
                            </div>
                          </div>
                        );
                      })}
                      {errors.family && <div ref={ref('family')}><FieldError>{errors.family}</FieldError></div>}
                      <Button type="button" variant="secondary" icon={Plus} className="w-full border-dashed" disabled={v.family.length >= MAX_FAMILY}
                        onClick={() => set({ family: [...v.family, emptyMember()] })}>
                        {v.family.length >= MAX_FAMILY ? t(`Maximum ${MAX_FAMILY} family members`) : t('Add family member')}
                      </Button>
                    </div>
                  )}
                  <Consent checked={v.consent} onChange={(consent) => set({ consent })} error={errors.consent} innerRef={ref('consent')} />
                </Section>}
              </>
            )}
            </div>

            {formError && !formError.offline && <Alert title={formError.title}>{formError.text}</Alert>}

            {/* Navigation row */}
            <div className="flex items-start gap-3 border-t border-slate-100 pt-6">
              {step > 1 ? (
                <Button type="button" variant="secondary" size="lg" icon={ArrowLeft} onClick={() => goTo(step - 1)} disabled={submitting}>{bi('Back')}</Button>
              ) : (
                <p className="hidden items-center gap-1.5 text-xs text-ink-500 sm:flex"><Lock className="size-3.5" /> {t('Your details are only used for this event.')}</p>
              )}
              <div className="ml-auto flex flex-col items-end gap-1">
                <Button type="submit" size="lg" loading={submitting} className="min-w-40 sm:min-w-52">
                  {isFinal ? submitLabel : <>{bi('Next')} <ArrowRight className="size-4" /></>}
                </Button>
                {stepErrors > 0 && <p className="text-[13px] text-danger-600">{lang === 'kn' ? `${stepErrors} ಕ್ಷೇತ್ರ(ಗಳನ್ನು) ಸರಿಪಡಿಸಿ` : `${stepErrors} field${stepErrors === 1 ? ' needs' : 's need'} attention`}</p>}
              </div>
            </div>
          </form>

          <p className="mt-6 text-center text-sm text-ink-600 lg:hidden">
            Already registered?{' '}
            <Link to="/find-pass" className="font-semibold text-brand-700 hover:underline underline-offset-2">Find my pass</Link>
          </p>
        </div>
      </div>
    </PublicLayout>
  );
}
