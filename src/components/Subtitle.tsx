import React, { forwardRef, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { Beat, Scene, Source, Term } from '../lib/claims';

/*
 * Sayım oynatılırken kitabın altında duran altyazı. Rakamlar sayfadaki gerçek yerlerinden
 * (sure adı, ayet madalyonu, sıra numarası) ya da üstteki ebced panelinden uçarak gelir; işlem burada kurulur ve toplamlar birleşir.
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

// Altyazı altta durur; sıradaki sayımın ya da uçacak rakamın üstüne gelecekse boş yere kayar.
// Bir adım önceden karar verilir ki rakamlar altyazı yerine oturduktan sonra uçsun.
export type Side = 'bottom' | 'top' | 'middle';

// Okuyan altyazıyı sürükleyip istediği yere (kitabın dışına da) taşıyabilir; yeri sonraki ziyarette de korunur.
// Taşınmış altyazı kendi kendine yer değiştirmez. Çift tıklayınca eski yerine döner.
const MOVED_KEY = 'mushaf-altyazi-yeri';
let moved: { x: number; y: number } = (() => {
  try { return JSON.parse(localStorage.getItem(MOVED_KEY) ?? '') ?? { x: 0, y: 0 }; } catch { return { x: 0, y: 0 }; }
})();
const isMoved = () => moved.x !== 0 || moved.y !== 0;
const TOP = 0.03; // kitabın yüksekliğine göre, aşağıdaki sınıflarla aynı
const BOTTOM = 0.11;
export const clearSide = (side: Side, next: Beat, now?: Beat): Side => {
  const book = document.querySelector('.mushaf-cover')?.getBoundingClientRect();
  // Seri sayımda altyazı yerinde kalır, yoksa her sayfada zıplar
  if (!book || isMoved()) return 'bottom';
  if (next.turn || !next.scene?.text) return side;
  const box = document.querySelector('[data-subtitle]')?.getBoundingClientRect();
  const grows = next.scene.source && !now?.scene?.source ? 100 : 0;
  const high = (now?.scene?.text && box ? box.height : 90) + grows;
  const wide = now?.scene?.text && box ? Math.max(box.width, 280) : Math.min(book.width, 420);
  const tops = { bottom: book.bottom - book.height * BOTTOM - high, top: book.top + book.height * TOP, middle: book.top + (book.height * (1 + TOP - BOTTOM) - high) / 2 };
  const rects = (beat?: Beat) => {
    if (!beat) return [];
    const marks = Array.from(document.querySelectorAll(`.mushaf-cover [aria-hidden="false"] ${beat.scene?.focus ? `[data-verse="${beat.scene.focus.verse}"]` : `[data-unit="${beat.to}"]`}`));
    const { terms = [], totals = [], result, grand } = beat.scene ?? {};
    const sources = [...terms, ...totals, result, grand].map(term => term?.from && term.from.part !== 'source' ? findSource(term.from) : null);
    return [...marks, ...sources].filter((el): el is Element => !!el).map(el => el.getBoundingClientRect());
  };
  const left = book.left + (book.width - wide) / 2;
  // Üstte numaraya, altta bir satıra yer bırakılır
  const covers = (at: Side, r: DOMRect) => r.right > left - 12 && r.left < left + wide + 12 && r.bottom + 12 > tops[at] && r.top - 28 < tops[at] + high;
  const ahead = rects(next);
  const current = rects(now);
  const cost = (at: Side) => ahead.filter(r => covers(at, r)).length * 2 + current.filter(r => covers(at, r)).length;
  return [side, 'bottom', 'top', 'middle'].reduce((best, at) => (cost(at as Side) < cost(best as Side) ? at : best), side) as Side;
};

// Çıkan parçaların yerini hemen boşaltabilmesi için dış öğe ref alır
const Chip = forwardRef<HTMLSpanElement, { term: Term; seconds: number }>(({ term, seconds }, outer) => {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const source = term.from && findSource(term.from);
    if (!el || !source || !seconds) return;
    const a = source.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    const x = a.left + a.width / 2 - b.left - b.width / 2;
    const y = a.top + a.height / 2 - b.top - b.height / 2;
    // Yoldayken koyu zemin taşır ki beyaz rakam krem sayfada okunsun
    const dark = 'rgba(0, 0, 0, 0.8)';
    const flight = el.animate([
      { transform: `translate(${x}px, ${y}px) scale(${Math.max(0.6, a.height / b.height)})`, background: dark },
      { transform: `translate(${x * 0.35}px, ${y * 0.35}px) scale(1.3)`, background: dark, offset: 0.65 },
      { transform: 'none', background: 'transparent' },
    ], { duration: seconds * 1000, easing: 'ease-in-out' });
    return () => flight.cancel();
  }, []);
  const color = term.tone === undefined ? '' : `mushaf-count mushaf-tone-${term.tone}`;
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
      <span ref={ref} className={`inline-block px-1 rounded-lg text-2xl leading-7 font-bold tabular-nums ${color}`}>{term.value}</span>
      <span className="h-3 text-[10px] leading-3 text-white/80">{term.label}</span>
    </motion.span>
  );
});

const Sign = forwardRef<HTMLSpanElement, { children: React.ReactNode; seconds: number }>(({ children, seconds }, outer) => (
  <motion.span ref={outer} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: seconds ? 0.2 : 0 }} className="text-lg leading-7 text-white/80">{children}</motion.span>
));

// "a + b = c" (tek terimde op, sonucun önündeki işarettir); eksilen terimler solar, kalanlar yerine kayar
const Sum = ({ terms, op = '+', result, seconds }: { terms: Term[]; op?: string; result?: Term; seconds: number }) => (
  <div className="relative flex flex-wrap items-start justify-center gap-x-2 gap-y-1 min-h-10">
    <AnimatePresence mode="popLayout" initial={false}>
      {terms.flatMap((term, i) => [
        ...(i ? [<Sign key={`+${term.id}`} seconds={seconds}>{op}</Sign>] : []),
        <Chip key={term.id} term={term} seconds={seconds} />,
      ])}
      {result && terms.length > 0 && <Sign key="=" seconds={seconds}>{terms.length === 1 ? op : '='}</Sign>}
      {result && <Chip key={result.id} term={result} seconds={seconds} />}
    </AnimatePresence>
  </div>
);

const SourcePanel: React.FC<{ source: Source; seconds: number }> = ({ source, seconds }) => (
  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: seconds ? 0.25 : 0 }} className="max-w-full rounded-xl bg-black/80 px-3 py-2 text-center text-white">
    <p className="text-xs leading-5 text-white/80">{source.title}</p>
    <div className="flex items-center justify-center gap-3">
      {source.total !== undefined && <span data-source="total" className="text-2xl leading-7 font-bold tabular-nums">{source.total}</span>}
      <div dir="rtl" className={source.total === undefined ? 'grid grid-cols-7 sm:grid-cols-[repeat(14,minmax(0,1fr))] gap-x-1' : 'flex flex-wrap justify-center gap-x-1'}>
        {source.cells.map(cell => (
          <span key={cell.key} data-source={cell.key} className={`inline-flex flex-col items-center min-w-6 px-0.5 rounded transition-colors duration-300 ${cell.lit ? 'text-white' : 'text-white/60'} ${cell.lit && source.total === undefined ? 'bg-white/20' : ''}`}>
            <span lang="ar" className="mushaf-source-letter">{cell.char}</span>
            <span className="text-[10px] leading-3 tabular-nums font-bold">{cell.value}</span>
          </span>
        ))}
      </div>
    </div>
  </motion.div>
);

const PLACE: Record<Side, string> = { bottom: 'justify-end', top: 'justify-start', middle: 'justify-center' };

const Subtitle = ({ scene, speed, side }: { scene: Scene; speed: number; side: Side }) => {
  const seconds = useReducedMotion() ? 0 : 0.8 / speed;
  const boxRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(moved);
  const drag = useRef<{ id: number; x: number; y: number; from: typeof moved; start: DOMRect } | null>(null);
  const place = (next: typeof moved) => { moved = next; setOffset(next); };
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation(); // kitabın sayfa çevirme sürüklemesi başlamaz
    e.currentTarget.setPointerCapture(e.pointerId);
    let from = offset;
    // Taşınmış altyazı kitabın altına bağlanır: ilk tutuşta bulunduğu yerden kıpırdamadan oraya bağlanır
    const box = boxRef.current?.getBoundingClientRect();
    const cover = boxRef.current?.closest('.mushaf-cover')?.getBoundingClientRect();
    if (!box) return;
    if (!isMoved() && cover) from = { x: 0, y: box.bottom - (cover.bottom - cover.height * 0.015) };
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from, start: box };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    // Altyazı pencerenin dışına kaçmaz
    const dx = Math.min(Math.max(e.clientX - d.x, -d.start.left), window.innerWidth - d.start.right);
    const dy = Math.min(Math.max(e.clientY - d.y, -d.start.top), window.innerHeight - d.start.bottom);
    place({ x: d.from.x + dx, y: d.from.y + dy });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (!drag.current) return;
    e.stopPropagation();
    drag.current = null;
    try { localStorage.setItem(MOVED_KEY, JSON.stringify(moved)); } catch { /* yer yalnızca bu ziyarette korunur */ }
  };
  const onDoubleClick = () => {
    place({ x: 0, y: 0 });
    try { localStorage.removeItem(MOVED_KEY); } catch { /* yok */ }
  };
  // Yer değişince eski yerinden kayarak gelir
  const before = useRef({ side, top: 0 });
  useLayoutEffect(() => {
    const el = boxRef.current!;
    const { side: oldSide, top } = before.current;
    if (oldSide !== side && seconds) el.animate([{ transform: `translateY(${top - el.offsetTop}px)` }, { transform: 'none' }], { duration: 300 / speed, easing: 'ease-out' });
    before.current = { side, top: el.offsetTop };
  });
  return (
    // Yalnızca harf sayaçları varken şerit sayfa numarasının üstüne iner; ayetleri örtmez
    <div className={`absolute inset-x-0 z-20 flex flex-col items-center px-4 pointer-events-none ${scene.text && !isMoved() ? `top-[3%] bottom-[11%] ${PLACE[side]}` : 'bottom-[1.5%]'}`}>
      <div
        className="max-w-full pointer-events-auto cursor-grab active:cursor-grabbing touch-none select-none"
        style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
        title="Sürükleyerek taşı · çift tıkla: yerine dön"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onDoubleClick={onDoubleClick} onClick={e => e.stopPropagation()}
      >
      <div ref={boxRef} data-subtitle className="max-w-full flex flex-col items-center gap-2">
        {scene.source && <SourcePanel key={scene.source.title} source={scene.source} seconds={seconds} />}
        <div className={`max-w-full rounded-xl bg-black/80 px-4 text-center text-white ${scene.text ? 'py-2' : 'py-1'}`}>
          {scene.text && <p aria-live="polite" className="text-sm sm:text-base leading-relaxed">{scene.text}</p>}
          {!scene.text && scene.heading && <p className="text-[11px] leading-4 text-white/80">{scene.heading}</p>}
          {scene.tally && (
            <dl className={`flex justify-center ${scene.text ? 'mt-1' : ''} ${scene.tally.length > 3 ? 'gap-x-2 sm:gap-x-6' : 'gap-x-8'}`}>
              {scene.tally.map(({ label, value, tone }) => (
                <div key={label} className="flex flex-col-reverse items-center min-w-12">
                  <dt className="h-4 text-[10px] leading-4 text-white/80">{label}</dt>
                  <dd className={`text-2xl leading-7 font-bold tabular-nums ${tone === undefined ? '' : `mushaf-count mushaf-tone-${tone}`}`}>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {scene.totals && (
            <div className="mt-1 min-w-60">
              {/* terms boş dizi ise işlem satırının yeri korunur ki altyazı zıplamasın; hiç yoksa yer ayrılmaz */}
              {scene.terms && <Sum terms={scene.terms} op={scene.op} result={scene.result} seconds={seconds} />}
              <Sum terms={scene.totals} result={scene.grand} seconds={seconds} />
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};

export default Subtitle;
