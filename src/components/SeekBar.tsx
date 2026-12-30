import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toneOf } from '../lib/claims';

/*
 * Sayımın ilerleme çubuğu: her sayım bir parçadır, dokunulan parçaya atlanır.
 * Parçalar tek tek seçilemeyecek kadar inceyse (uzun sayımlar) 19'arlı gruplar çizilir;
 * dokunma yine tam o noktadaki sayıma götürür. Renkler kitaptaki numaraların renkleridir;
 * gelecek sayımlar soluk, sayılanlar canlı görünür.
 */
interface SeekBarProps {
  total: number; // parça sayısı
  done: number;
  tones?: (number | null)[]; // her parçanın rengi, null: hiçbir sayıma ait değil (gri); verilmezse dörtlü döngü
  picked?: number; // yalnızca bu renk gösterilir, öteki parçalar gridir
  mark?: { after: number; tone: number }; // sayıma katılmayan vurgunun yeri: bu sayımdan hemen sonra, noktayla gösterilir
  labelOf: (part: number) => string;
  onSeek: (part: number, exact?: boolean) => void; // exact: klavyeyle adım adım gidiş
  isDark: boolean;
}

const MIN_PART = 2.6; // px, 1 px'lik aralıkla birlikte
const PICK_PX = 1.5; // seçilen harfin çubuktaki en ince çizgisi

const SeekBar: React.FC<SeekBarProps> = ({ total, done, tones, picked, mark, labelOf, onSeek, isDark }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [aim, setAim] = useState<number | null>(null); // imlecin ya da parmağın gösterdiği parça
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  let group = 1;
  while (width && (width / total) * group < MIN_PART) group = group === 1 ? 19 : group + 19;
  const part = (group / total) * 100;
  const mask = picked !== undefined && group > 1 ? undefined : `repeating-linear-gradient(to right, #000 0 calc(${part}% - 1px), transparent calc(${part}% - 1px) ${part}%)`;

  // Gruplar da aynı döngüyle boyanır; sabit renkli harflerde grubun ortasındaki sayımın rengi örnek alınır
  const colors = useMemo(() => {
    const stops: string[] = [];
    if (picked !== undefined && width) {
      // Seçilen harf grupla değil, gerçek yerinde ince çizgiyle durur; sık geçtiği yer dolu, seyrek geçtiği yer aralıklı görünür
      const size = Math.max(1, Math.ceil((total * PICK_PX) / width));
      for (let i = 0; i < total; i += size) {
        const color = tones?.slice(i, i + size).includes(picked) ? `var(--mushaf-tone-${picked})` : '#9ca3af59';
        stops.push(`${color} ${((i / total) * 100).toFixed(4)}% ${Math.min(100, ((i + size) / total) * 100).toFixed(4)}%`);
      }
      return `linear-gradient(to right, ${stops.join(', ')})`;
    }
    for (let i = 0; i * group < total; i++) {
      const tone = tones ? tones[Math.min(total - 1, i * group + (group >> 1))] : toneOf(i + 1);
      stops.push(`${tone === null ? '#9ca3af' : `var(--mushaf-tone-${tone})`} ${(i * part).toFixed(4)}% ${Math.min(100, (i + 1) * part).toFixed(4)}%`);
    }
    return `linear-gradient(to right, ${stops.join(', ')})`;
  }, [total, tones, picked, width, group, part]);
  const layer = (upTo: number, opacity: string) => (
    <div className={`absolute inset-0 ${opacity}`} style={{ backgroundImage: colors, clipPath: `inset(0 ${100 - (upTo / total) * 100}% 0 0)` }} />
  );

  const at = (e: React.PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    return Math.min(total, Math.max(1, Math.ceil(((e.clientX - box.left) / box.width) * total)));
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const to = { ArrowRight: done + 1, ArrowUp: done + 1, ArrowLeft: done - 1, ArrowDown: done - 1, PageUp: done + 19, PageDown: done - 19, Home: 1, End: total }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onSeek(Math.min(total, Math.max(1, to)), true);
  };
  const place = aim === null ? 0 : ((aim - 0.5) / total) * 100;

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Sayımda ilerle"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-valuetext={done ? labelOf(done) : 'Başlamadı'}
      className="relative flex items-center h-6 cursor-pointer select-none"
      style={{ touchAction: 'pan-y' }}
      onPointerDown={e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); setAim(at(e)); }}
      onPointerMove={e => setAim(at(e))}
      onPointerUp={e => { if (e.button) return; onSeek(at(e)); if (e.pointerType !== 'mouse') setAim(null); }}
      onPointerLeave={() => setAim(null)}
      onPointerCancel={() => setAim(null)}
      onKeyDown={onKeyDown}
    >
      <div className="relative w-full h-2.5 rounded-sm overflow-hidden" style={{ maskImage: mask, WebkitMaskImage: mask }}>
        {layer(total, isDark ? 'opacity-35' : 'opacity-25')}
        {aim !== null && layer(aim, 'opacity-40')}
        {layer(done, '')}
      </div>
      {mark && (
        <span aria-hidden="true" className={`absolute w-3 h-3 -translate-x-1/2 rounded-full border-2 pointer-events-none ${isDark ? 'border-[#1c1c1e]' : 'border-white'}`} style={{ left: `${(mark.after / total) * 100}%`, backgroundColor: `var(--mushaf-tone-${mark.tone})` }} />
      )}
      {aim !== null && (
        <span className="absolute bottom-full z-20 px-2 py-1 rounded-md bg-black/80 text-white text-xs leading-4 whitespace-nowrap tabular-nums pointer-events-none" style={{ left: `${place}%`, transform: `translateX(-${place}%)` }}>
          {labelOf(aim)}
        </span>
      )}
    </div>
  );
};

export default SeekBar;
