// HMSI "Consent & Declaration Form" for Foundation Day, shown in a modal from the registration form's consent checkbox.
import { useEffect, useRef } from 'react';
import { CheckCircle2, ScrollText, X } from 'lucide-react';
import { Button } from '../../components/ui.jsx';
import { useLang } from '../../lib/i18n.jsx';

const GRIEVANCE_EMAIL = 'PersInfo.Grievance@honda.hmsi.in';

function Heading({ children }) {
  return <h3 className="mt-5 font-semibold text-ink-900">{children}</h3>;
}

/** `points`: the nomination declaration points that apply (shown after the consent form). */
export function ConsentDialog({ onClose, onAgree, points = [], intro }) {
  const ref = useRef(null);
  const { lang } = useLang();
  useEffect(() => { ref.current?.showModal(); }, []);
  const agree = () => { onAgree?.(); ref.current?.close(); };
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="consent-title"
      className="m-auto w-[min(44rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-slate-900/40 backdrop:backdrop-blur-md">
      <div className="sticky top-0 flex items-center gap-3 border-b border-slate-100 bg-white px-5 py-4">
        <ScrollText className="size-5 text-brand-600" />
        <h2 id="consent-title" className="flex-1 font-bold text-ink-900">Consent &amp; Declaration Form</h2>
        <button type="button" onClick={() => ref.current?.close()} aria-label="Close" className="grid size-9 place-items-center rounded-lg text-ink-500 hover:bg-slate-100"><X className="size-5" /></button>
      </div>

      <div className="p-5 text-sm leading-relaxed text-ink-700 sm:p-6">
        <p className="italic text-ink-500">(For Use by HMSI for HMSI Foundation Day)</p>
        <p className="mt-3">
          I voluntarily provide my personal information to <strong>Honda Motorcycle and Scooter India Private Limited (HMSI)</strong> for
          participation in <strong>Foundation Day</strong> event.
        </p>
        <p className="mt-3">For the purposes described below, HMSI may collect and process below personal information.</p>

        <Heading>1. Event Registration and Management</Heading>
        <p className="mt-1">
          To register me for HMSI Foundation Day, verify participant details, coordinate event-related activities, maintain necessary
          records, and communicate event-related information.
        </p>

        <Heading>2. Photography and Video Recording for Event</Heading>
        <p className="mt-1">
          I understand that photographs and videos may be captured during HMSI Foundation Day. HMSI may use these photographs and video
          recordings for internal event documentation, record-keeping and related organizational purposes.
        </p>

        <Heading>Consent Withdrawal and Grievance Redressal</Heading>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>If you have any grievance kindly reach out to us at <a href={`mailto:${GRIEVANCE_EMAIL}`} className="font-medium text-brand-700 underline">{GRIEVANCE_EMAIL}</a></li>
          <li>Withdrawal will not affect any use already made before your request.</li>
        </ul>

        <Heading>Declaration</Heading>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>The information provided by me is true and correct to the best of my knowledge.</li>
          <li>I confirm that I am 18 years of age or above.</li>
          <li>I am the parent / legal guardian of the minor participant and provide consent on their behalf (if any).</li>
        </ul>

        {points.length > 0 && (
          <>
            <Heading>{lang === 'kn' ? 'ನಾಮನಿರ್ದೇಶನ ಘೋಷಣೆ' : 'Nomination declaration'}</Heading>
            {intro && <p className="mt-1">{intro}</p>}
            <ul className="mt-1 list-disc space-y-1 pl-5">{points.map((p) => <li key={p}>{p}</li>)}</ul>
          </>
        )}
      </div>

      <div className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white px-5 py-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={() => ref.current?.close()}>{lang === 'kn' ? 'ಮುಚ್ಚಿ' : 'Close'}</Button>
        {onAgree && <Button type="button" onClick={agree}><CheckCircle2 className="size-4" /> {lang === 'kn' ? 'ನಾನು ಒಪ್ಪುತ್ತೇನೆ' : 'I agree'}</Button>}
      </div>
    </dialog>
  );
}
