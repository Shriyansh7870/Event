import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Phone, Search, SearchX, ShieldCheck } from 'lucide-react';
import { Button, Card } from '../../components/ui.jsx';
import { api, ApiError } from '../../lib/api.js';
import { useLang } from '../../lib/i18n.jsx';
import { passStore } from '../../lib/passStore.js';
import { PublicLayout, PageTitle, TextField, Alert, OfflineBanner, useOnline, validators } from './shared.jsx';

const FIELDS = ['fullName', 'phone'];

export default function FindPass() {
  const { t, lang } = useLang();
  const navigate = useNavigate();
  const online = useOnline();
  const [values, setValues] = useState({ fullName: '', phone: '' });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null); // 'notfound' | 'offline' | { error }
  const busyRef = useRef(false);
  const refs = { fullName: useRef(null), phone: useRef(null) };

  function onChange(e) {
    const { name } = e.target;
    const value = name === 'phone' ? e.target.value.replace(/\D/g, '').slice(0, 10) : e.target.value;
    setValues((s) => ({ ...s, [name]: value }));
    if (result === 'notfound') setResult(null);
    if (touched[name]) setErrors((s) => ({ ...s, [name]: validators[name](value) }));
  }

  function onBlur(e) {
    const { name, value } = e.target;
    setTouched((s) => ({ ...s, [name]: true }));
    if (value || touched[name]) setErrors((s) => ({ ...s, [name]: validators[name](value) }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (busyRef.current) return;
    setResult(null);
    const next = Object.fromEntries(FIELDS.map((f) => [f, validators[f](values[f])]));
    setErrors(next);
    setTouched({ fullName: true, phone: true });
    const firstBad = FIELDS.find((f) => next[f]);
    if (firstBad) {
      refs[firstBad].current?.focus();
      return;
    }
    if (navigator.onLine === false) {
      setResult('offline');
      return;
    }

    busyRef.current = true;
    setLoading(true);
    try {
      const res = await api('/pass/lookup', {
        method: 'POST',
        body: { fullName: values.fullName.trim(), phone: values.phone.trim() },
      });
      passStore.set(res);
      navigate(`/pass/${res.user.id}`, { replace: true, state: { pass: res } });
    } catch (err) {
      const status = err instanceof ApiError ? err.status : -1;
      if (status === 404) setResult('notfound');
      else if (status === 0) setResult('offline');
      else setResult({ error: err.message || 'Something went wrong. Please try again.' });
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }

  return (
    <PublicLayout back="/">
      <PageTitle
        eyebrow="Find my pass"
        title="Load your QR pass"
        subtitle="Enter the full name and mobile number you registered with. Both need to match."
      />

      {(!online || result === 'offline') && <OfflineBanner what="Finding your pass" />}

      <Card className="p-5 sm:p-6 animate-fade-up [animation-delay:60ms]">
        <form noValidate onSubmit={onSubmit} className="space-y-5" aria-busy={loading}>
          <TextField label="Full name" name="fullName" ref={refs.fullName} icon={User} autoComplete="name" placeholder="As entered during registration" value={values.fullName} onChange={onChange} onBlur={onBlur} error={errors.fullName || undefined} />
          <TextField
            label="Mobile number"
            name="phone"
            ref={refs.phone}
            icon={Phone}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={10}
            placeholder="9876543210"
            enterKeyHint="search"
            value={values.phone}
            onChange={onChange}
            onBlur={onBlur}
            error={errors.phone || undefined}
          />

          {result === 'notfound' && (
            <Alert tone="warn" icon={SearchX} title="No registration matches those details">
              {lang === 'kn' ? 'ಪೂರ್ಣ ಹೆಸರು ಮತ್ತು ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನೋಂದಣಿಯಂತೆಯೇ ಇರಬೇಕು.' : 'Check for typos — the full name and mobile number must both match what you registered with. New here?'}{' '}
              <Link to="/register" className="font-semibold underline underline-offset-2">{t('Register now')}</Link>.
            </Alert>
          )}
          {result?.error && <Alert title="Couldn't look up your pass">{result.error}</Alert>}

          <Button type="submit" size="lg" icon={Search} loading={loading} className="w-full">
            {t(loading ? 'Searching…' : 'Find my pass')}
          </Button>

          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-ink-500">
            <ShieldCheck className="size-3.5" /> {t('Your pass will be saved on this device for offline use.')}
          </p>
        </form>
      </Card>

      <p className="mt-6 text-center text-sm text-ink-600">
        {t('Not registered yet?')}{' '}
        <Link to="/register" className="font-semibold text-brand-700 hover:underline underline-offset-2">{t('Register now')}</Link>
      </p>
    </PublicLayout>
  );
}
