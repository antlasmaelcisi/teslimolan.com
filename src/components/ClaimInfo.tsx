import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { Claim, Result, toneOfLabel } from '../lib/claims';
import type { Fix } from '../lib/quran';

/*
 * Maddenin ara hesapları, yazım düzeltmeleri. Kart sade kalsın diye burada,
 * kitabın üstündeki altyazı alanında açılır.
 */
interface ClaimInfoProps {
  claim: Claim;
  result: Result;
  unfixed?: string; // düzeltmeler olmasaydı çıkacak sayı
  onFix: (fix: Fix) => void;
  onVerse: (sura: number, ayah: number) => void;
  onClose: () => void;
}

export const hasInfo = (claim: Claim, result: Result) => !!claim.note || result.rows.length > 0 || !!result.legend || result.fixes.length > 0;

const ClaimInfo: React.FC<ClaimInfoProps> = ({ claim, result, unfixed, onFix, onVerse, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);
  // Kitap tekerlekle yakınlaşır, sürükleyince kayar; bu alanda yalnızca yazı kaymalı
  useEffect(() => {
    const el = ref.current!;
    const stop = (e: Event) => e.stopPropagation();
    el.addEventListener('wheel', stop, { passive: true });
    return () => el.removeEventListener('wheel', stop);
  }, []);
  return (
    <div className="absolute inset-x-0 top-[8%] bottom-[11%] z-10 flex items-end justify-center px-4 pointer-events-none">
      <div
        ref={ref}
        role="region"
        aria-label={`${claim.id}. maddenin açıklaması`}
        data-lenis-prevent
        onPointerDown={e => e.stopPropagation()}
        className="pointer-events-auto relative w-full max-w-md max-h-full overflow-y-auto overscroll-contain rounded-xl bg-black/80 py-3 pl-4 pr-12 text-sm leading-relaxed text-white space-y-2"
        style={{ touchAction: 'pan-y' }}
      >
        <button type="button" aria-label="Açıklamayı kapat" title="Kapat" onClick={onClose} className="absolute right-1 top-1 p-2 rounded-lg text-white/80 hover:text-white"><X size={18} /></button>
        {claim.note?.split('\n').map(part => <p key={part}>{part}</p>)}
        {result.legend && !result.rows.some(row => toneOfLabel(result.legend, row.label) !== undefined) && (
          <p className="flex flex-wrap gap-x-4">
            {result.legend.labels.map((label, tone) => <span key={label} className={`mushaf-count mushaf-tone-${tone} font-bold`}>{label}</span>)}
          </p>
        )}
        {result.rows.length > 0 && (
          <dl className="tabular-nums">
            {result.rows.map(row => (
              <div key={row.label} className="flex items-baseline justify-between gap-3">
                <dt className={toneOfLabel(result.legend, row.label) === undefined ? '' : `mushaf-count mushaf-tone-${toneOfLabel(result.legend, row.label)} font-bold`}>{row.label}</dt>
                <dd className="text-right font-bold">{row.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {result.table && (
          <table className="w-full tabular-nums">
            <caption className="text-left font-bold">Farklı çıkan ayetler</caption>
            <thead className="text-xs text-white/80">
              <tr><th scope="col" className="text-left font-normal">Ayet</th><th scope="col" className="text-left font-normal">Harf</th><th scope="col" className="text-right font-normal">Reşad Halife</th><th scope="col" className="text-right font-normal">Mushaf</th></tr>
            </thead>
            <tbody>
              {result.table.diffs.map(d => (
                <tr key={`${d.ayah}${d.label}`}>
                  <td><button type="button" className="py-1 underline" title="Ayete git" onClick={() => onVerse(d.sura, d.ayah)}>{d.sura}:{d.ayah}</button></td>
                  <td className={`mushaf-count mushaf-tone-${d.tone} font-bold`}>{d.label}</td>
                  <td className="text-right">{d.table}</td>
                  <td className="text-right font-bold">{d.mushaf}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {result.fixes.length > 0 && (
          <div>
            <p className="font-bold">Düzeltilen yazım</p>
            <ul>
              {result.fixes.map((fix, i) => (
                <li key={i} className="py-1">
                  <button type="button" className="w-full text-left" onClick={() => onFix(fix)}>
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="underline tabular-nums">{fix.sura}:{fix.ayah}</span>
                      <span dir="rtl" lang="ar" className="mushaf-fix-word"><s className="text-white/70">{fix.from}</s> ← {fix.to}</span>
                    </span>
                    <span className="block text-xs leading-relaxed text-white/80">{fix.reason}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {unfixed && <p>{unfixed}</p>}
        {result.units.length > 1 && <p>Renkli bir yerin sıra numarası, üzerine gelince ya da dokununca görünür. Uzun sayımlarda ayet numarası da oraya kadarki toplamı gösterir.</p>}
      </div>
    </div>
  );
};

export default ClaimInfo;
