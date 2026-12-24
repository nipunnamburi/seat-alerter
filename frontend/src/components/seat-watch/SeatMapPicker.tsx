'use client';
import { useMemo } from 'react';
import type { SeatLayout } from '@/shared/seat-watch/types';

export function SeatMapPicker({ layout, selected, onChange }: {layout:SeatLayout;selected:string[];onChange:(ids:string[])=>void}) {
  const groups = useMemo(() => {
    const sections = new Map<string, Map<string, typeof layout.seats>>();
    for (const seat of layout.seats) {
      const rows = sections.get(seat.section) || new Map<string, typeof layout.seats>();
      const seats = rows.get(seat.row) || []; seats.push(seat); rows.set(seat.row,seats); sections.set(seat.section,rows);
    }
    return sections;
  },[layout]);
  const toggle = (id:string) => onChange(selected.includes(id) ? selected.filter(s=>s!==id) : [...selected,id]);
  return <section className="rounded-2xl border border-violet-500/30 bg-[#09090B] p-4" aria-label="Seat selection">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="text-sm font-semibold text-zinc-100">Choose seats to watch</h3><p className="mt-1 text-xs text-zinc-400">{layout.seats.length} positions · captured {new Date(layout.capturedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p></div>
      <button type="button" onClick={()=>onChange([])} className="text-xs text-violet-300">Clear {selected.length ? `(${selected.length})` : ''}</button>
    </div>
    <p className="mt-3 text-xs leading-relaxed text-zinc-400">Select occupied seats too, to watch for openings. A dot means the platform hides the ticket number; its row and physical position are tracked. This capture is not a live feed.</p>
    <div className="my-4 flex flex-wrap gap-3 text-[11px] text-zinc-400"><span className="text-emerald-400">□ Available</span><span>■ Unavailable</span><span className="text-amber-400">□ Held</span><span className="text-violet-300">✓ Watching</span></div>
    <div className="max-h-[520px] overflow-auto rounded-xl border border-zinc-800 p-4">
      {[...groups].map(([section,rows])=><div key={section} className="mb-6 min-w-max"><h4 className="mb-3 text-xs font-semibold tracking-wider text-zinc-400">{section}</h4>
        {[...rows].map(([row,seats])=><div key={row} className="mb-1.5 flex items-center gap-3">
          <span className="sticky left-0 w-8 bg-[#09090B] text-center font-mono text-xs text-zinc-400">{row}</span>
          <div className="grid gap-1.5" style={{gridTemplateColumns:`repeat(${Math.max(...seats.map(s=>s.column))}, 28px)`}}>
            {seats.map(seat=>{const active=selected.includes(seat.id);return <button key={seat.id} type="button" aria-pressed={active} aria-label={`${seat.section}, ${seat.label || `row ${seat.row}, position ${seat.column}`}, ${seat.state}${active?', watching':''}`} title={`${seat.label || 'Ticket number hidden'} · position ${seat.column} · ${seat.state}`} onClick={()=>toggle(seat.id)} style={{gridColumn:seat.column}} className={`h-7 rounded-t-md rounded-b-sm border font-mono text-[10px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${active?'border-violet-400 bg-violet-600 text-white':seat.state==='available'?'border-emerald-600/70 bg-emerald-500/10 text-emerald-300':seat.state==='held'?'border-amber-600/70 bg-amber-500/10 text-amber-300':'border-zinc-700 bg-zinc-800 text-zinc-400'}`}>{active?'✓':seat.label?.replace(/^[A-Z]+/,'')||'·'}</button>})}
          </div>
        </div>)}
      </div>)}
      <div className="mx-auto w-3/4 rounded-t-[50%] border-t-2 border-zinc-600 pt-3 text-center font-mono text-[10px] tracking-[0.3em] text-zinc-500">SCREEN DIRECTION: CHECK BOOKING PAGE</div>
    </div>
    <p className="mt-3 text-xs text-violet-300" aria-live="polite">{selected.length ? `${selected.length} exact positions selected. Alert preferences automatically reflect your selection.` : 'No exact seats selected — row and range filters will apply to all captured seats.'}</p>
  </section>;
}
