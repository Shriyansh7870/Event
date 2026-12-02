import { useState } from 'react';
import { CalendarDays, MapPin } from 'lucide-react';
import { EVENT } from '../lib/event.js';

export function ClientArtwork() {
  return (
    <>
      <p className="mt-3 font-serif font-bold text-3xl sm:text-5xl text-amber-100">Honda <span className="text-red-400">Foundation Day</span> 2026</p>
      <p className="mt-4 inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-amber-100/90">
        <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" /> {EVENT.passDate}</span>
        <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" /> {EVENT.venueFull}</span>
      </p>
    </>
  );
}

export function ProviderLogo() {
  const [failed, setFailed] = useState(false);
  return <div className="text-center"><p className="text-[10px] uppercase tracking-[.18em]">Service provider</p>{failed ? <><p className="text-xl font-extrabold tracking-tight"><span className="bg-gradient-to-r from-sky-600 to-purple-800 bg-clip-text text-transparent">Techfluence</span><span className="text-red-600">X</span></p><p className="text-[10px] tracking-widest">Innovate Beyond the X</p></> : <img src="/branding/techfluencex.jpg" alt="TechfluenceX — service provider" className="mx-auto mt-2 h-20 w-44 rounded-lg bg-white object-cover object-center" onError={() => setFailed(true)} />}</div>;
}
