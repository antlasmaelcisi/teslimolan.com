import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Fix, splitLetters, Sura, Verse, verseKey } from '../lib/quran';
import { layoutOf, Line, LINE_EM, LINES, Part } from '../lib/layout';
import { Mark, toneOf, VerseMarks } from '../lib/claims';

// Ayet sonu işareti: uçlu madalyon içinde 1, 2, 3 rakamlarıyla.
// Rakam çizimin parçasıdır ve tam ortadadır: Arial rakamlarının yüksekliği yazı boyutunun 0.716'sıdır.
const AYAH_FONT = [18, 17, 14]; // bir, iki ve üç haneli numaralar
const AyahNumber: React.FC<{ n: number; id: string; mark?: Mark; lit: boolean; running?: number }> = ({ n, id, mark, lit, running }) => {
  const size = AYAH_FONT[String(n).length - 1];
  return (
    <span dir="ltr" className={`mushaf-ayah ${mark && lit ? `mushaf-ayah-lit mushaf-tone-${mark.tone ?? 0}` : ''}`} data-ayah={id} data-mark={mark?.n} data-unit={mark?.n} data-tone={mark?.tone}>
      <svg viewBox="0 0 40 40" role="img" aria-label={`${n}. ayet`}>
        <circle cx="20" cy="20" r="14.8" />
        <path d="M20 .5 23.6 5 20 7 16.4 5ZM20 39.5 23.6 35 20 33 16.4 35Z" />
        <text x="20" y={20 + size * 0.358} fontSize={size} textAnchor="middle">{n}</text>
      </svg>
      {running !== undefined && <span className="mushaf-running">{running}</span>}
    </span>
  );
};

// Altıgen sıra numarası ya da değer (value): tepesi hep düzdür, büyük sayılarda yana doğru uzar
const hexUnits = (n: number) => 28 + Math.max(0, String(n).length - 2) * 8;
const hexBox = (n: number, size: number) => [(size * hexUnits(n)) / 26, size * 1.08];
export const Hex: React.FC<{ n: number; value?: number; size: number; tone?: number; className?: string; style?: React.CSSProperties }> = ({ n, value = n, size, tone = 0, className = '', style }) => {
  const w = hexUnits(value);
  const [width, height] = hexBox(value, size);
  const points = `7.5,2 ${w - 7.5},2 ${w - 1},14 ${w - 7.5},26 7.5,26 1,14`;
  return (
    <svg
      viewBox={`0 0 ${w} 28`}
      aria-hidden="true"
      data-hex={n}
      className={`mushaf-hex mushaf-tone-${tone} ${className}`}
      style={{ width, height, ...style }}
    >
      {/* Işıltı: dışa doğru seyrelen üç soluk halka */}
      {[12, 8, 5].map(glow => <polygon key={glow} points={points} className="mushaf-hex-glow" strokeWidth={glow} />)}
      <polygon points={points} className="mushaf-hex-body" />
      <text x={w / 2} y="14.5" textAnchor="middle" dominantBaseline="central" fontSize={13}>{value}</text>
    </svg>
  );
};

const hexSize = (pageWidth: number) => Math.min(22, Math.max(15, pageWidth * 0.048));

// Oynatılırken sırası henüz gelmemiş birimler işaretsiz durur; numarasız vurgular hep görünür
// Sırası olmayan işaret sayıma katılmayan vurgudur; o anlatılana kadar (dim) işaretsiz görünür
const isLit = (m: Mark, upTo: number, dim = false) => { const at = m.n ?? m.unit; return at === undefined ? !dim : at <= upTo; };

interface Place { sura: number; rest: string }
interface Label { n: number; value: number; tone: number; left: number; top: number; width: number; height: number }

// Sayılan birimin üstündeki numara. Sayım ilerlerken yalnızca durumu değişenler yeniden çizilir (bir maddede 285'e varır)
const PlacedHex = React.memo(({ label: { n, value, tone, ...place }, size, state }: { label: Label; size: number; state: string }) => (
  <Hex n={n} value={value} size={size} tone={tone} className={`mushaf-hex-live mushaf-hex-mark absolute ${state}`} style={place} />
));

// Sayfanın yan boşluğu (genişliğin katı); telefonda yazı büyüsün diye daralır
const sideOf = (width: number) => (width < 360 ? 0.07 : 0.105);
const TOP = 0.08;
const BOTTOM = 0.035;
const RULE = 0.035; // yazı alanını çevreleyen ince çerçevenin yazıdan uzaklığı
const FOOTER = 26; // px: sure adları ve sayfa numarası
const fontOf = (width: number) => (width * (1 - sideOf(width) * 2)) / LINE_EM;
const lineHeightOf = (width: number, height: number) => (height - width * (TOP + BOTTOM) - FOOTER) / LINES;

// Tarayıcı her şekli çizerken ekran pikseline oturtur. Ayet numarası ile üstündeki altıgenin boyları ve araları tam ekran pikseli
// olursa ikisi hep aynı yöne yuvarlanır ve altıgen her ayette aynı yerde durur
const toPixel = (v: number) => Math.round(v * window.devicePixelRatio) / window.devicePixelRatio;
const AYAH_SIZE = 1.45; // ayet numarasının yazıya oranı

// Yazı boyutu ve satır yüksekliği her sayfada, sayım sırasında da aynıdır. Sayılmış birimlerin numaraları
// her sayfada üzerlerinde durur. Hepsini yalnızca oynatıcıdaki altıgen düğmesi kapatır ve açar;
// kapalıyken üzerine gelinen numara yine görünür. Bütün sayfalar ve maddeler aynı durumu paylaşır.
const numbers = { shown: true, listeners: new Set<() => void>() };
const subscribeNumbers = (fn: () => void) => { numbers.listeners.add(fn); return () => { numbers.listeners.delete(fn); }; };
export const toggleNumbers = () => { numbers.shown = !numbers.shown; numbers.listeners.forEach(fn => fn()); };
export const useNumbersShown = () => useSyncExternalStore(subscribeNumbers, () => numbers.shown);

// Numaralar ayrı bir katmandadır; böylece Arapça harflerin birbirine bağlanması bozulmaz.
// Konumlar boxOf ile piksel küsuratına kadar okunur.
const FitPage = ({ width, height, number, places, fitKey, upTo, children }: { width: number; height: number; number: number; places: Place[]; fitKey: string; upTo: number; children: React.ReactNode }) => {
  const innerRef = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<Label[]>([]); // bu sayfada o ana kadar sayılanların numaraları
  const [hover, setHover] = useState<Label | null>(null);
  // Üzerine gelinmiş son sayılan numara: numaralar kapalıyken imleç çekilince yeniden yanıp sönmez
  const [seen, setSeen] = useState(0);
  useEffect(() => setSeen(0), [upTo]);
  const [fontLoads, setFontLoads] = useState(0); // yazı tipi gelince harfler yer değiştirir, numaralar yeniden ölçülür
  const allShut = !useNumbersShown();
  const hex = hexSize(width);

  // Birimin bu sayfadaki bütün kelimeleri; el, numarayı taşıyan ilk kelimedir
  const partsOf = (el: HTMLElement) => {
    const size = Number(el.dataset.size || 1);
    if (size < 2) return [el];
    const all = Array.from(innerRef.current?.querySelectorAll('[data-unit]') ?? []) as HTMLElement[];
    const at = all.indexOf(el);
    return all.slice(at, at + size).filter(part => part.dataset.unit === el.dataset.unit);
  };

  // Kutunun sayfadaki yeri. offset* tam piksele yuvarlar ve numaralar birbirinden yarım piksel kayar; bu yüzden ekrandaki yeri
  // yakınlaştırmaya bölünerek okunur. Dönen sayfada ekrandaki yer bozuktur, orada yuvarlak değer kullanılır
  const boxOf = (el: HTMLElement) => {
    const inner = innerRef.current!;
    const page = inner.getBoundingClientRect();
    const zoom = page.width / parseFloat(getComputedStyle(inner).width); // offsetWidth yuvarlaktır, oranı bozar
    const rect = el.getBoundingClientRect();
    const box = { left: (rect.left - page.left) / zoom, top: (rect.top - page.top) / zoom, width: rect.width / zoom, height: rect.height / zoom };
    const exact = Math.abs(box.left - el.offsetLeft) <= 1 && Math.abs(box.top - el.offsetTop) <= 1 && Math.abs(box.width - el.offsetWidth) <= 1;
    return exact ? box : { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
  };

  // Numara birimin tamamını ortalar. Tek başına duran durak işareti kelimeden sayılmaz; birim alt satıra taşarsa başladığı satırdaki bölümü ortalanır
  const middleOf = (el: HTMLElement) => {
    const line = el.closest('.mushaf-line');
    const parts = partsOf(el).filter(part => part === el || (/\p{L}/u.test(part.textContent ?? '') && part.closest('.mushaf-line') === line));
    const boxes = parts.map(boxOf);
    return (Math.min(...boxes.map(box => box.left)) + Math.max(...boxes.map(box => box.left + box.width))) / 2;
  };

  const labelOf = (el: HTMLElement): Label => {
    const value = Number(el.dataset.value ?? el.dataset.mark);
    const label = { n: Number(el.dataset.mark), value, tone: Number(el.dataset.tone || 0) };
    const box = boxOf(el);
    const font = parseFloat(getComputedStyle(el).fontSize);
    const [w, h] = hexBox(value, hex);
    if (!el.classList.contains('mushaf-ayah')) return { ...label, left: middleOf(el) - w / 2, top: box.top + box.height / 2 - font * 0.98 - hex * 0.45 - h / 2, width: w, height: h };
    // Altıgen, numaranın iki yanından da tam piksel kadar içeride ya da dışarıda başlar
    const insetX = toPixel((box.width - w) / 2);
    const insetY = toPixel((box.height - h) / 2);
    const lift = toPixel(font * 0.68 + hex * 0.45);
    return { ...label, left: box.left + insetX + 0.004, top: box.top + insetY - lift + 0.004, width: box.width - insetX * 2, height: box.height - insetY * 2 };
  };

  // Yazı tipi yüklenemezse satırlar taşabilir: en uzun satır sığana kadar küçültülür
  useLayoutEffect(() => {
    const fit = () => {
      const inner = innerRef.current;
      if (!inner) return;
      const size = fontOf(width);
      inner.style.fontSize = `${size}px`;
      const over = Math.max(1, ...(Array.from(inner.querySelectorAll('.mushaf-line')) as HTMLElement[]).map(el => el.scrollWidth / el.clientWidth));
      if (over > 1.005) inner.style.fontSize = `${size / over}px`;
    };
    fit();
    setHover(null);
    setLabels([]);
    const onFont = () => { fit(); setFontLoads(n => n + 1); };
    document.fonts?.addEventListener?.('loadingdone', onFont);
    return () => document.fonts?.removeEventListener?.('loadingdone', onFont);
  }, [width, height, fitKey]);

  // Konumlar sayfa yeniden dizilene kadar saklanır; her adımda yalnızca yeni sayılanlar ölçülür
  const placed = useRef(new Map<number, Label>());
  useLayoutEffect(() => placed.current.clear(), [width, height, fitKey, fontLoads]);
  useLayoutEffect(() => {
    if (!(upTo > 0)) { setLabels([]); return; }
    const marks = Array.from(innerRef.current?.querySelectorAll('[data-mark]') ?? []) as HTMLElement[];
    setLabels(marks.filter(el => Number(el.dataset.mark) <= upTo).map(el => {
      const n = Number(el.dataset.mark);
      if (!placed.current.has(n)) placed.current.set(n, labelOf(el));
      return placed.current.get(n)!;
    }));
  }, [upTo, width, height, fitKey, fontLoads]);

  // Harfin ya da üstündeki numaranın sıra numarası
  const markAt = (target: EventTarget) => {
    const hexEl = (target as Element).closest?.('[data-hex]') as HTMLElement | null;
    const markOf = (n?: string) => innerRef.current?.querySelector<HTMLElement>(`[data-mark="${n}"]`);
    const word = (target as HTMLElement).closest<HTMLElement>('[data-verse]'); // birimin sonraki kelimeleri numara taşımaz, ilkine bakılır
    const first = word && !word.dataset.mark ? markOf(word.dataset.unit) : null;
    const el = hexEl ? markOf(hexEl.dataset.hex) : first && partsOf(first).includes(word!) ? first : (target as HTMLElement).closest<HTMLElement>('[data-mark]');
    return el && Number(el.dataset.mark) <= upTo ? el : null;
  };
  const onPointerOver = (e: React.PointerEvent) => {
    const el = markAt(e.target);
    setHover(el ? labelOf(el) : null);
    if (el && Number(el.dataset.mark) === upTo) setSeen(upTo);
  };

  return (
    <div data-hexes={allShut ? 'shut' : 'shown'} className="absolute inset-0 flex flex-col" style={{ padding: `${width * TOP}px ${width * sideOf(width)}px ${width * BOTTOM}px`, '--hex': `${hex}px`, '--ayah': `${toPixel(fontOf(width) * AYAH_SIZE)}px`, '--line': `${lineHeightOf(width, height)}px` } as React.CSSProperties}>
      <div aria-hidden="true" className="mushaf-rule" style={{ top: width * (TOP - RULE), bottom: width * BOTTOM + FOOTER - 6, left: width * (sideOf(width) - RULE), right: width * (sideOf(width) - RULE) }} />
      <div dir="rtl" lang="ar" className={`mushaf-text flex-1 min-h-0 flex flex-col ${number === 1 ? 'justify-center' : ''}`} onPointerOver={onPointerOver} onPointerDown={onPointerOver} onPointerLeave={() => setHover(null)}>
        <div ref={innerRef} className="relative">
          {children}
          {labels.map(l => (
            <PlacedHex key={l.n} label={l} size={hex} state={`${l.n === upTo ? 'mushaf-hex-now' : ''} ${l.n === hover?.n ? 'mushaf-hex-raised' : !allShut ? '' : l.n === upTo && l.n !== seen ? 'mushaf-hex-flash' : 'mushaf-hex-shut'}`} />
          ))}
          {/* Üzerine gelinen numara: sayımdaki altıgen öne çıkar; sayım oynatılmadıysa aynı altıgen yerinde belirir */}
          {hover && hover.n > 0 && !labels.some(l => l.n === hover.n) && (
            <Hex n={hover.n} value={hover.value} size={hex} tone={hover.tone} className="mushaf-hex-raised absolute" style={{ left: hover.left, top: hover.top, width: hover.width, height: hover.height }} />
          )}
        </div>
      </div>
      {/* Sayfa numarası dış köşede (tek sayfa sağda, çift sayfa solda), ayet aralığı karşı tarafta */}
      <div style={{ height: FOOTER }} className={`mushaf-footer shrink-0 flex items-end justify-between gap-3 text-[11px] leading-4 tabular-nums text-gray-600 ${number % 2 ? 'flex-row-reverse' : ''}`}>
        <span className="shrink-0 font-bold">{number}</span>
        <span className="min-w-0 flex gap-x-3 overflow-hidden">{places.map(({ sura, rest }) => <span key={sura} className="whitespace-nowrap">Sure <span data-sura={sura}>{sura}</span>: {rest}</span>)}</span>
      </div>
    </div>
  );
};

// Yazımı düzeltilen kelime: altı noktalı çizilir, üzerine gelince özgün yazım ve gerekçe görünür
const FixedWord: React.FC<{ fix?: Fix; children: React.ReactNode }> = ({ fix, children }) =>
  fix ? <span className="mushaf-fixed" title={`Düzeltilen yazım (${fix.sura}:${fix.ayah}): ${fix.from} yerine ${fix.to}. ${fix.reason}`}>{children}</span> : <>{children}</>;

// Ayet metni: işaretli harf ve kelimeler sarılır, kalanı düz metin olarak kalır
// (yalnızca from–to arasındaki kelimeler; işaretler ayetin başından sayılır)
const VerseText = ({ part: { verse, from, to }, marks, upTo, dim }: { part: Part; marks?: VerseMarks; upTo: number; dim: boolean }) => {
  if (!marks?.letters && !marks?.words && !verse.fixed) return <>{verse.text.split(' ').slice(from, to).join(' ')}</>;
  const { letters, words } = marks ?? {};
  const glow = (key: number, text: string, m: Mark) => (
    <span key={key} data-verse={verseKey(verse)} data-mark={m.n} data-unit={m.n ?? m.unit ?? 0} data-value={m.value} data-size={m.n && m.size} data-tone={m.tone} className={isLit(m, upTo, dim) ? `mushaf-glow mushaf-tone-${m.tone ?? 0}` : undefined}>{text}</span>
  );

  if (!letters) {
    return <>{verse.text.split(' ').map((token, i) => i >= from && i < to && (
      <React.Fragment key={i}>{i > from && ' '}<FixedWord fix={verse.fixed?.get(i)}>{words?.has(i) ? glow(i, token, words.get(i)!) : token}</FixedWord></React.Fragment>
    ))}</>;
  }

  let index = 0;
  return <>{splitLetters(verse.text).map((word, w) => {
    if (w < from || w >= to) { index += word.letters.length; return null; }
    return <React.Fragment key={w}>
      {w > from && ' '}
      {word.lead}
      <FixedWord fix={verse.fixed?.get(w)}>
        {word.letters.map((letter, i) => {
          const mark = letters.get(index++);
          return mark ? glow(i, letter, mark) : <React.Fragment key={i}>{letter}</React.Fragment>;
        })}
      </FixedWord>
    </React.Fragment>;
  })}</>;
};

// Okuyucu nerede olduğunu bilsin: "Sure 2: El-Bakara 45-57"; ikiden çok sure varsa ilki ve sonuncusu yazılır
const placesOf = (sections: { sura: Sura; parts: Part[] }[]): Place[] => {
  const shown = sections.length > 2 ? [sections[0], sections[sections.length - 1]] : sections;
  return shown.map(({ sura, parts }, i) => {
    const ayahs = parts.filter(p => p.verse.ayah > 0).map(p => p.verse.ayah);
    const first = ayahs[0];
    const last = ayahs[ayahs.length - 1];
    const range = first ? ` ${first === last ? first : `${first}-${last}`}` : '';
    return { sura: sura.number, rest: `${sura.latin}${range}${sections.length > 2 && i === 0 ? ' …' : ''}` };
  });
};

interface MushafPageProps {
  quran: Sura[];
  page: number;
  claimId: number;
  view: string; // verses yalnızca seçilen harfi ya da tek ayeti içeriyorsa hangisi olduğu; değişince numaralar yeniden dizilir
  width: number;
  height: number;
  verses: Map<string, VerseMarks>;
  suras: Map<number, number>;
  upTo: number; // oynatılırken o ana kadar sayılan birim; sonrakiler henüz işaretsiz görünür
  dim: boolean; // sayıma katılmayan vurgu henüz anlatılmadı
  gap: boolean; // Sure 9'un başında eksik Besmele'nin yeri gösterilir
}

// Mushafın tek sayfası; seçili maddenin saydığı harf, kelime, ayet ya da sureler parlar
const MushafPage = ({ quran, page, claimId, view, width, height, verses: marks, suras, upTo, dim, gap }: MushafPageProps) => {
  const { lines, sections } = useMemo(() => {
    const lines = layoutOf(quran)[page - 1] ?? [];
    const sections: { sura: Sura; starts: boolean; parts: Part[] }[] = [];
    lines.forEach(line => {
      if (sections[sections.length - 1]?.sura !== line.sura) sections.push({ sura: line.sura, starts: line.kind === 'head', parts: [] });
      sections[sections.length - 1].parts.push(...line.parts);
    });
    return { lines, sections };
  }, [quran, page]);

  const renderPart = (p: Part, i: number, all: Part[]) => {
    const v = p.verse;
    const m = marks.get(verseKey(v));
    const ends = p.to === v.text.split(' ').length;
    const running = !m?.verse && m?.running !== undefined && m.running <= upTo ? m.running : undefined;
    return (
      <React.Fragment key={`${verseKey(v)}-${p.from}`}>
        <span data-ayet={verseKey(v)} className="mushaf-verse">
          <VerseText part={p} marks={m} upTo={upTo} dim={dim} />
          {ends && v.ayah > 0 && <>{' '}<AyahNumber n={v.ayah} id={verseKey(v)} mark={m?.verse} lit={!!m?.verse && isLit(m.verse, upTo)} running={running} /></>}
        </span>
        {i < all.length - 1 ? ' ' : <span aria-hidden="true" className="mushaf-line-end">{'\u200b'}</span>}
      </React.Fragment>
    );
  };

  // Başlıktaki numara için de aynısı: imleç çekilince yeniden yanıp sönmez
  const [seenHead, setSeenHead] = useState(0);
  useEffect(() => setSeenHead(0), [upTo]);
  const renderHead = (sura: Sura) => {
    const order = suras.get(sura.number);
    const lit = !!order && order <= upTo;
    const tone = lit ? `mushaf-tone-${toneOf(order)}` : '';
    return (
      <div data-unit={order} data-seen={lit && order === seenHead ? '' : undefined} onPointerEnter={() => { if (lit && order === upTo) setSeenHead(order); }} className={`mushaf-head relative px-[0.8em] rounded-lg border flex items-center justify-between gap-3 transition-colors duration-300 ${lit ? `mushaf-frame ${tone}` : 'border-black/20'}`}>
        <span className={lit ? `mushaf-glow ${tone}` : ''}>{sura.name}</span>
        {gap && sura.number === 9 && <span dir="ltr" lang="tr" className="mushaf-gap">Besmele yok</span>}
        {lit && <Hex n={order} tone={toneOf(order)} size={hexSize(width) * 1.2} className={`mushaf-hex-live absolute left-1/2 top-[-0.5em] -translate-x-1/2 -translate-y-1/2 ${order === upTo ? 'mushaf-hex-now' : ''}`} />}
        <span dir="ltr" lang="tr" className={`mushaf-sura-name ${lit ? `mushaf-glow ${tone}` : ''}`}>{sura.number}. {sura.latin}</span>
      </div>
    );
  };

  const remark = (
    <p dir="ltr" lang="tr" className="mushaf-remark">
      Bu mushafta Sure 9, 127 ayettir. Birçok mushafta yer alan 128. ve 129. ayetler, sonradan eklendiği kabul edilerek çıkarılmıştır.
    </p>
  );

  const renderLine = (line: Line, i: number) => {
    if (line.kind === 'head') return <div key={i} className="mushaf-line flex flex-col justify-center">{renderHead(line.sura)}</div>;
    if (line.kind === 'remark') return <React.Fragment key={i}>{remark}</React.Fragment>;
    return <div key={i} className={`mushaf-line ${line.center ? 'text-center' : line.last ? 'text-start' : 'mushaf-line-full'}`}>{line.parts.map(renderPart)}</div>;
  };

  return (
    <FitPage width={width} height={height} number={page} places={placesOf(sections)} fitKey={`${page}-${claimId}-${view}`} upTo={upTo}>
      {lines.map(renderLine)}
    </FitPage>
  );
};

export default React.memo(MushafPage);
