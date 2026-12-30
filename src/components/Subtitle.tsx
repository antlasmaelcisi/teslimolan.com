import React, { forwardRef, useLayoutEffect, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { Beat, Scene, Source, Term } from '../lib/claims';

/*
 * Sayımın altyazısı. Yeri sabittir: oynatıcının içinde, kitabın üstünde durur, ayetleri örtmez.
 * Rakamlar sayfadaki gerçek yerlerinden (sure adı, ayet madalyonu, sıra numarası) ya da sayfadaki
 * ebced panelinden uçarak gelir; işlem burada kurulur, sonuçlar yanda birikip birleşir.
 */

// Rakamın sayfada durduğu yer; sayfa açık değilse null (o zaman rakam uçmadan belirir)
const findSource = (from: NonNullable<Term['from']>) => {
  if (from.part === 'source') return document.querySelector(`[data-source="${from.key}"]`);
  // Bölünen ayetin başı ve numarası ayrı sayfalarda olabilir: açık sayfaların hepsine bakılır
  const find = (selector: string) => document.querySelector(`.mushaf-cover [aria-hidden="false"] ${selector}`);
  if (from.part === 'ayah') return find(`[data-ayah="${from.verse}"]`);
  if (from.part === 'sura') return find(`[data-sura="${from.verse.split(':')[0]}"]`);
  return find(`[data-hex="${from.n}"]`) ?? find(`[data-mark="${from.n}"]`); // numara sönmüşse harfin kendisi
};

// Ebced paneli kitabın üstünde açılır; sıradaki sayımın üstüne gelecekse boş yere kayar.
// Bir adım önceden karar verilir ki rakamlar panel yerine oturduktan sonra uçsun.
export type Side = 'bottom' | 'top' | 'middle';
const TOP = 0.03; // kitabın yüksekliğine göre, aşağıdaki sınıflarla aynı
const BOTTOM = 0.11;
export const clearSide = (side: Side, next: Beat): Side => {
  const book = document.querySelector('.mushaf-cover')?.getBoundingClientRect();
  if (!book || !next.scene?.source) return side;
  const box = document.querySelector('[data-source-panel]')?.getBoundingClientRect();
  const high = box?.height ?? 100;
  const wide = box?.width ?? Math.min(book.width, 420);
  const tops = { bottom: book.bottom - book.height * BOTTOM - high, top: book.top + book.height * TOP, middle: book.top + (book.height * (1 + TOP - BOTTOM) - high) / 2 };
  const left = book.left + (book.width - wide) / 2;
  const marks = Array.from(document.querySelectorAll(`.mushaf-cover [aria-hidden="false"] [data-unit="${next.to}"]`)).map(el => el.getBoundingClientRect());
  // Üstte numaraya, altta bir satıra yer bırakılır
  const cost = (at: Side) => marks.filter(r => r.right > left - 12 && r.left < left + wide + 12 && r.bottom + 12 > tops[at] && r.top - 28 < tops[at] + high).length;
  return ([side, 'bottom', 'top', 'middle'] as Side[]).reduce((best, at) => (cost(at) < cost(best) ? at : best), side);
};

// Sayım başlamadan sayaçtaki harfe basınca kitapta yalnızca o harf görünür
export interface Picker { picked?: number; onPick: (tone: number) => void }

// Sayı ve altındaki etiket; seçilebiliyorsa düğmedir. Boyu değişmez, seçim dolgu yapmadan zemin rengiyle belli olur
const Pickable: React.FC<{ item: { label: string; value: number | string; tone?: number }; picker?: Picker; className: string; children: React.ReactNode }> = ({ item, picker, className, children }) => {
  const tone = picker && item.tone;
  const isPicked = tone !== undefined && tone === picker!.picked;
  const box = `inline-flex flex-col items-center transition-opacity duration-200 ${picker?.picked !== undefined && !isPicked ? 'opacity-35' : ''} ${className}`;
  if (tone === undefined) return <span className={box}>{children}</span>;
  const label = isPicked ? 'Hepsini göster' : `Yalnızca ${item.label} göster`;
  return (
    <button type="button" aria-pressed={isPicked} aria-label={`${item.label} ${item.value}: ${label}`} title={label} onClick={() => picker!.onPick(tone)} className={`${box} rounded-lg cursor-pointer hover:opacity-100 ${isPicked ? 'bg-gray-500/20' : 'hover:bg-gray-500/10'}`}>
      {children}
    </button>
  );
};

// Çıkan parçaların yerini hemen boşaltabilmesi için dış öğe ref alır
const Chip = forwardRef<HTMLSpanElement, { term: Term; seconds: number; ink: string }>(({ term, seconds, ink }, outer) => {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const source = term.from && findSource(term.from);
    if (!el || !source || !seconds) return;
    const a = source.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    const x = a.left + a.width / 2 - b.left - b.width / 2;
    const y = a.top + a.height / 2 - b.top - b.height / 2;
    // Yoldayken altına zemin serilir ki rakam yazının üstünden geçerken okunsun
    const ground = getComputedStyle(el).getPropertyValue('--flight');
    const flight = el.animate([
      { transform: `translate(${x}px, ${y}px) scale(${Math.max(0.6, a.height / b.height)})`, background: ground },
      { transform: `translate(${x * 0.35}px, ${y * 0.35}px) scale(1.3)`, background: ground, offset: 0.65 },
      { transform: 'none', background: 'transparent' },
    ], { duration: seconds * 1000, easing: 'ease-in-out' });
    return () => flight.cancel();
  }, []);
  return (
    <motion.span
      ref={outer}
      layout
      layoutId={`term-${term.id}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.6 }}
      transition={{ duration: seconds ? Math.min(0.4, seconds) : 0 }}
      className="inline-flex flex-col items-center"
    >
      <span ref={ref} className={`mushaf-term inline-block px-1 rounded-lg text-xl leading-7 font-bold tabular-nums ${ink}`}>{term.value}</span>
      <span className="h-3 text-[10px] leading-3 whitespace-nowrap opacity-70">{term.label}</span>
    </motion.span>
  );
});

const Sign = forwardRef<HTMLSpanElement, { children: React.ReactNode; seconds: number }>(({ children, seconds }, outer) => (
  <motion.span ref={outer} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: seconds ? 0.2 : 0 }} className="text-base leading-7 opacity-70">{children}</motion.span>
));

// "a + b = c" (tek terimde op, sonucun önündeki işarettir); eksilen terimler solar, kalanlar yerine kayar
const Sum = ({ terms, op = '+', result, open, seconds, inkOf }: { terms: Term[]; op?: string; result?: Term; open?: boolean; seconds: number; inkOf: (term: Term) => string }) => (
  <div className="relative flex flex-wrap items-start gap-x-1 @sm:gap-x-1.5">
    <AnimatePresence mode="popLayout" initial={false}>
      {terms.flatMap((term, i) => [
        ...(i ? [<Sign key={`+${term.id}`} seconds={seconds}>{op}</Sign>] : []),
        <Chip key={term.id} term={term} seconds={seconds} ink={inkOf(term)} />,
      ])}
      {open && terms.length > 0 && <Sign key="open" seconds={seconds}>{op} ?</Sign>}
      {result && terms.length > 0 && <Sign key="=" seconds={seconds}>{terms.length === 1 ? op : '='}</Sign>}
      {result && <Chip key={result.id} term={result} seconds={seconds} ink={inkOf(result)} />}
      {result?.times && <Sign key="times=" seconds={seconds}>=</Sign>}
      {result?.times && <motion.span key="times" layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: seconds ? 0.2 : 0 }} className="px-1 text-xl leading-7 font-bold whitespace-nowrap tabular-nums mushaf-kind mushaf-kind-kat">{result.times}</motion.span>}
    </AnimatePresence>
  </div>
);

const PLACE: Record<Side, string> = { bottom: 'justify-end', top: 'justify-start', middle: 'justify-center' };

// Harflerin ebced değerleri: kitabın üstünde, sayfanın renginde açılır
export const SourcePanel: React.FC<{ source: Source; side: Side }> = ({ source, side }) => (
  <div className={`absolute inset-x-0 top-[3%] bottom-[11%] z-20 flex flex-col items-center px-4 pointer-events-none ${PLACE[side]}`}>
    <motion.div key={source.title} data-source-panel initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} className="max-w-full rounded-xl border border-[#1F7144]/40 bg-[#fffdf6] px-3 py-2 text-center text-[#1d1d1f] shadow-sm">
      <p className="text-xs leading-5 text-gray-600">{source.title}</p>
      <div className="flex items-center justify-center gap-3">
        {source.total !== undefined && <span data-source="total" className="mushaf-source-value text-2xl leading-7 font-bold tabular-nums">{source.total}</span>}
        <div dir="rtl" className={source.total === undefined ? 'grid grid-cols-7 sm:grid-cols-[repeat(14,minmax(0,1fr))] gap-x-1' : 'flex flex-wrap justify-center gap-x-1'}>
          {source.cells.map(cell => (
            <span key={cell.key} data-source={cell.key} className={`inline-flex flex-col items-center min-w-6 px-0.5 rounded transition-colors duration-300 ${cell.lit ? '' : 'text-gray-500'} ${cell.lit && source.total === undefined ? 'bg-[#1F7144]/15' : ''}`}>
              <span lang="ar" className="mushaf-source-letter">{cell.char}</span>
              <span className="mushaf-source-value text-[10px] leading-3 tabular-nums font-bold">{cell.value}</span>
            </span>
          ))}
        </div>
      </div>
    </motion.div>
  </div>
);

// Adımın sayıları: solda o anki işlem ya da sayaç, sağda biriken sonuçlar.
// open: toplanacak başka sonuçlar da gelecek; inkOf, inkOfCount: sayının ve harf rengi olmayan sayacın renk sınıfı
const Subtitle: React.FC<{ scene: Scene; speed: number; open: boolean; inkOf: (term: Term) => string; inkOfCount: (label: string) => string; picker?: Picker }> = ({ scene, speed, open, inkOf, inkOfCount, picker }) => {
  const seconds = useReducedMotion() ? 0 : 0.8 / speed;
  const first = !!scene.tally || !!scene.terms?.length;
  return (
    <div data-subtitle className={`flex ${scene.tally && scene.totals ? '' : 'flex-wrap'} @4xl:flex-nowrap items-start gap-x-4`}>
      {scene.tally && (
        <div className="shrink-0 flex gap-x-4">
          {scene.tally.map(({ label, value, tone }) => (
            <Pickable key={label} item={{ label, value, tone }} picker={picker} className="min-w-8">
              <span className={`px-1 leading-7 font-bold tabular-nums ${typeof value === 'string' ? 'text-sm @4xl:text-xl' : 'text-xl'} ${tone === undefined ? inkOfCount(label) : `mushaf-ink mushaf-tone-${tone}`}`}>{value}</span>
              <span className="h-3 text-[10px] leading-3 whitespace-nowrap opacity-70">{label}</span>
            </Pickable>
          ))}
        </div>
      )}
      {/* Dar yerde işlem ve sonuçlar alt alta; işlem boşken de satırı durur ki sonuçlar zıplamasın */}
      {scene.terms && <div className="w-full @4xl:w-auto min-h-10"><Sum terms={scene.terms} op={scene.op} result={scene.result} seconds={seconds} inkOf={inkOf} /></div>}
      {scene.totals && (
        <div className={`w-full @4xl:w-auto flex items-start gap-x-2 ${first && scene.totals.length ? '@4xl:border-l @4xl:border-gray-500/30 @4xl:pl-4' : ''}`}>
          <Sum terms={scene.totals} result={scene.grand} open={open} seconds={seconds} inkOf={inkOf} />
        </div>
      )}
    </div>
  );
};

export default Subtitle;
