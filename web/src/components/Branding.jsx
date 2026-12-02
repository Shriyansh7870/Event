import { CalendarDays, MapPin } from 'lucide-react';
import { EVENT } from '../lib/event.js';

export function ClientArtwork() {
  return (
    <>
      <p className="mt-3 font-serif font-bold text-3xl sm:text-5xl text-amber-100">HMSI <span className="text-red-400">Foundation Day</span> 2026</p>
      <p className="mt-4 inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-amber-100/90">
        <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" /> {EVENT.passDate}</span>
        <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" /> {EVENT.venueFull}</span>
      </p>
    </>
  );
}
