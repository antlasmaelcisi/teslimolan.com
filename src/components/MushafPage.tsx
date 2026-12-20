import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Fix, splitLetters, Sura, Verse, verseKey } from '../lib/quran';
import { MAX_NUMBERS, Mark, toneOf, VerseMarks } from '../lib/claims';

// Ayet sonu işareti: uçlu madalyon içinde 1, 2, 3 rakamlarıyla.
// Rakam çizimin parçasıdır ve tam ortadadır: Arial rakamlarının yüksekliği yazı boyutunun 0.716'sıdır.
const AYAH_FONT = [18, 17, 14]; // bir, iki ve üç haneli numaralar
const AyahNumber: React.FC<{ n: number; mark?: Mark }> = ({ n, mark }) => {
  const size = AYAH_FONT[String(n).length - 1];
  return (
    <span dir="ltr" className={`mushaf-ayah ${mark ? `mushaf-ayah-lit mushaf-tone-${mark.tone ?? 0}` : ''}`} data-mark={mark?.n} data-tone={mark?.tone}>
      <svg viewBox="0 0 40 40" role="img" aria-label={`${n}. ayet`}>
        <circle cx="20" cy="20" r="14.8" />
        <path d="M20 .5 23.6 5 20 7 16.4 5ZM20 39.5 23.6 35 20 33 16.4 35Z" />
        <text x="20" y={20 + size * 0.358} fontSize={size} textAnchor="middle">{n}</text>
      </svg>
    </span>
  );
};

// Altıgen sıra numarası; büyük sayılarda yana doğru uzar
const hexUnits = (n: number) => 26 + Math.max(0, String(n).length - 2) * 8;
const Hex: React.FC<{ n: number; size: number; tone?: number; className?: string; style?: React.CSSProperties }> = ({ n, size, tone = 0, className = '', style }) => {
  const w = hexUnits(n);
  return (
    <svg
      viewBox={`0 0 ${w} 28`}
      aria-hidden="true"
      className={`mushaf-hex mushaf-tone-${tone} ${className}`}
      style={{ width: (size * w) / 26, height: size * 1.08, ...style }}
    >
      <polygon points={w === 26 ? '13,1.5 24,7.75 24,20.25 13,26.5 2,20.25 2,7.75' : `9,2 ${w - 9},2 ${w - 1.5},14 ${w - 9},26 9,26 1.5,14`} />
      <text x={w / 2} y="14.5" textAnchor="middle" dominantBaseline="central" fontSize={13}>{n}</text>
    </svg>
  );
};

const hexSize = (pageWidth: number) => Math.min(22, Math.max(15, pageWidth * 0.048));

// Sayfaya sığan yazı boyutları; aynı sayfa yeniden çizilince (çevirirken) bir daha aranmaz
const fitted = new Map<string, number>();

interface Label { n: number; tone: number; x: number; y: number }

// Metni sayfaya tam sığan en büyük boyutla yerleştirir, sonra işaretlerin üzerine numaraları koyar.
// Numaralar ayrı bir katmandadır; böylece Arapça harflerin birbirine bağlanması bozulmaz.
// Konumlar offset* ile okunur, çünkü dönen sayfadaki 3B dönüşüm getBoundingClientRect'i bozar.
const FitPage = ({ width, height, number, places, fitKey, showNumbers, zoom, children }: { width: number; height: number; number: number; places: string[]; fitKey: string; showNumbers: boolean; zoom: boolean; children: React.ReactNode }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<Label[]>([]);
  const [hover, setHover] = useState<Label | null>(null);
  const hex = zoom ? hexSize(width) * 0.85 : Math.max(13, hexSize(width) * 0.78);

  const labelOf = (el: HTMLElement): Label => ({
    n: Number(el.dataset.mark),
    tone: Number(el.dataset.tone || 0),
    x: el.offsetLeft + el.offsetWidth / 2,
    y: el.offsetTop + el.offsetHeight / 2 - parseFloat(getComputedStyle(el).fontSize) * (el.classList.contains('mushaf-ayah') ? 0.68 : 0.98) - hex * 0.45,
  });

  useLayoutEffect(() => {
    const layout = () => {
      const box = boxRef.current;
      const inner = innerRef.current;
      if (!box || !inner) return;
      const key = `${fitKey}-${width}x${box.clientHeight}-${showNumbers}`;
      const known = fitted.get(key);
      let low = known ?? 6;
      let high = width * 0.075;
      for (let i = 0; i < 8 && known === undefined; i++) {
        const mid = (low + high) / 2;
        inner.style.fontSize = `${mid}px`;
        if (inner.offsetHeight <= box.clientHeight) low = mid;
        else high = mid;
      }
      fitted.set(key, low);
      inner.style.fontSize = `${low}px`;
      setHover(null);
      if (!showNumbers) { setLabels([]); return; }

      let line = NaN;
      let lastLeft: number[] = []; // satırdaki her katta son numaranın sol kenarı
      setLabels((Array.from(inner.querySelectorAll('[data-mark]')) as HTMLElement[]).map(el => {
        const label = labelOf(el);
        if (!(Math.abs(label.y - line) < low * 0.8)) { line = label.y; lastLeft = []; }
        // Dar harflerde numaralar çakışmasın diye gerekirse bir üst kata çıkar
        const half = (hex * hexUnits(label.n)) / 52;
        let tier = 0;
        while (lastLeft[tier] !== undefined && label.x + half > lastLeft[tier]) tier++;
        lastLeft[tier] = label.x - half;
        return { ...label, y: label.y - tier * hex * 0.9 };
      }));
    };
    const refit = () => {
      fitted.clear();
      layout();
    };
    layout();
    document.fonts?.addEventListener?.('loadingdone', refit);
    return () => document.fonts?.removeEventListener?.('loadingdone', refit);
  }, [width, height, fitKey, showNumbers]);

  const onPointerOver = (e: React.PointerEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-mark]');
    setHover(el ? labelOf(el) : null);
  };

  return (
    <div className="absolute inset-0 flex flex-col" style={{ padding: `${width * 0.06}px ${width * 0.08}px ${width * 0.03}px`, '--hex': `${hex}px` } as React.CSSProperties}>
      <div ref={boxRef} dir="rtl" lang="ar" className="mushaf-text flex-1 min-h-0 flex flex-col justify-center" onPointerOver={onPointerOver} onPointerDown={onPointerOver} onPointerLeave={() => setHover(null)}>
        <div ref={innerRef} className="relative">
          {children}
          {labels.map(l => (
            <Hex key={`${l.n}-${l.x}-${l.y}`} n={l.n} size={hex} tone={l.tone} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: l.x, top: l.y }} />
          ))}
          {hover && hover.n > 0 && (
            <Hex n={hover.n} size={hex * 1.6} tone={hover.tone} className="mushaf-hex-hover absolute -translate-x-1/2 -translate-y-1/2" style={{ left: hover.x, top: hover.y - hex * 0.3 }} />
          )}
        </div>
      </div>
      <div className="mushaf-footer shrink-0 pt-1 text-center text-[11px] leading-4 tabular-nums text-gray-600">
        <p className="flex flex-wrap justify-center gap-x-3">{places.map(place => <span key={place} className="whitespace-nowrap">{place}</span>)}</p>
        <p>{number}</p>
      </div>
    </div>
  );
};

// Yazımı düzeltilen kelime: altı noktalı çizilir, üzerine gelince özgün yazım ve gerekçe görünür
const FixedWord: React.FC<{ fix?: Fix; children: React.ReactNode }> = ({ fix, children }) =>
  fix ? <span className="mushaf-fixed" title={`Düzeltilen yazım (${fix.sura}:${fix.ayah}): ${fix.from} yerine ${fix.to}. ${fix.reason}`}>{children}</span> : <>{children}</>;

// Ayet metni: işaretli harf ve kelimeler sarılır, kalanı düz metin olarak kalır
const VerseText = ({ verse, marks }: { verse: Verse; marks?: VerseMarks }) => {
  if (!marks?.letters && !marks?.words && !verse.fixed) return <>{verse.text}</>;
  const { letters, words } = marks ?? {};
  const glow = (key: number, text: string, m: Mark) => (
    <span key={key} data-mark={m.n} data-tone={m.tone} className={`mushaf-glow mushaf-tone-${m.tone ?? 0}`}>{text}</span>
  );

  if (!letters) {
    return <>{verse.text.split(' ').map((token, i) => (
      <React.Fragment key={i}>{i > 0 && ' '}<FixedWord fix={verse.fixed?.get(i)}>{words?.has(i) ? glow(i, token, words.get(i)!) : token}</FixedWord></React.Fragment>
    ))}</>;
  }

  let index = 0;
  return <>{splitLetters(verse.text).map((word, w) => (
    <React.Fragment key={w}>
      {w > 0 && ' '}
      {word.lead}
      <FixedWord fix={verse.fixed?.get(w)}>
        {word.letters.map((letter, i) => {
          const mark = letters.get(index++);
          return mark ? glow(i, letter, mark) : <React.Fragment key={i}>{letter}</React.Fragment>;
        })}
      </FixedWord>
    </React.Fragment>
  ))}</>;
};

// Okuyucu nerede olduğunu bilsin: "Sure 2: El-Bakara 45-57"
const placeOf = (sura: Sura, verses: Verse[]) => {
  const ayahs = verses.filter(v => v.ayah > 0).map(v => v.ayah);
  const first = ayahs[0];
  const last = ayahs[ayahs.length - 1];
  return `Sure ${sura.number}: ${sura.latin}${first ? ` ${first === last ? first : `${first}-${last}`}` : ''}`;
};

// Her sayfadaki sure ve ayetler, metin başına bir kez çıkarılır
type Section = { sura: Sura; verses: Verse[] };
const indexes = new WeakMap<Sura[], Map<number, Section[]>>();
const sectionsOf = (quran: Sura[], page: number) => {
  let index = indexes.get(quran);
  if (!index) {
    index = new Map();
    for (const sura of quran) {
      for (const verse of sura.verses) {
        const list = index.get(verse.page) ?? [];
        index.set(verse.page, list);
        const last = list[list.length - 1];
        if (last?.sura === sura) last.verses.push(verse);
        else list.push({ sura, verses: [verse] });
      }
    }
    indexes.set(quran, index);
  }
  return index.get(page) ?? [];
};

interface MushafPageProps {
  quran: Sura[];
  page: number;
  claimId: number;
  width: number;
  height: number;
  verses: Map<string, VerseMarks>;
  suras: Map<number, number>;
  zoom: boolean; // harfleri tek tek numaralanan kısa ayetler büyütülür
}

// Mushafın tek sayfası; seçili maddenin saydığı harf, kelime, ayet ya da sureler parlar
const MushafPage = ({ quran, page, claimId, width, height, verses: marks, suras, zoom }: MushafPageProps) => {
  const { sections, count } = useMemo(() => {
    const sections = sectionsOf(quran, page);
    let count = 0;
    sections.forEach(s => s.verses.forEach(v => {
      const m = marks.get(verseKey(v));
      count += (m?.letters?.size ?? 0) + (m?.words?.size ?? 0) + (m?.verse ? 1 : 0);
    }));
    return { sections, count };
  }, [quran, page, marks]);

  const showNumbers = count > 0 && (zoom || count <= MAX_NUMBERS);

  const renderVerse = (v: Verse) => {
    const m = marks.get(verseKey(v));
    return (
      <React.Fragment key={verseKey(v)}>
        <VerseText verse={v} marks={m} />{' '}
        {v.ayah > 0 && <AyahNumber n={v.ayah} mark={m?.verse} />}
        {!showNumbers && m?.running !== undefined && <span dir="ltr" className="mushaf-running">{m.running}</span>}{' '}
      </React.Fragment>
    );
  };

  const isZoomed = (v: Verse) => zoom && !!marks.get(verseKey(v))?.letters;

  return (
    <FitPage width={width} height={height} number={page} places={sections.map(s => placeOf(s.sura, s.verses))} fitKey={`${page}-${claimId}`} showNumbers={showNumbers} zoom={zoom}>
      {sections.map(({ sura, verses }) => {
        const starts = verses[0] === sura.verses[0];
        // Kendi satırında duran Besmele: 1:1 ya da numarasız Besmele
        const lone = starts && (sura.number === 1 || verses[0].kind === 'basmala') ? verses[0] : null;
        const rest = lone ? verses.slice(1) : verses;
        const zoomed = rest.filter(isZoomed);
        const plain = rest.filter(v => !isZoomed(v));
        const order = suras.get(sura.number);
        const tone = order ? `mushaf-tone-${toneOf(order)}` : '';
        return (
          <div key={sura.number}>
            {starts && (
              <div className={`relative my-[0.35em] px-[0.8em] rounded-lg border flex items-center justify-between gap-3 leading-[1.9] ${order ? `mushaf-frame ${tone}` : 'border-black/20'}`} style={order ? { marginTop: hexSize(width) * 1.35 } : undefined}>
                {order && <Hex n={order} tone={toneOf(order)} size={hexSize(width) * 1.35} className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-[78%]" />}
                <span className={order ? `mushaf-glow ${tone}` : ''}>{sura.name}</span>
                <span dir="ltr" lang="tr" className={`mushaf-sura-name ${order ? `mushaf-glow ${tone}` : ''}`}>{sura.number}. {sura.latin}</span>
              </div>
            )}
            {lone && (
              <div
                className={`text-center ${isZoomed(lone) ? 'mushaf-zoom whitespace-nowrap' : showNumbers ? 'mushaf-numbered' : ''}`}
                style={isZoomed(lone) && sura.number === 1 ? { fontSize: width * 0.088 } : undefined}
              >
                {renderVerse(lone)}
              </div>
            )}
            {zoomed.length > 0 && <div className="mushaf-zoom text-center text-[1.7em]">{zoomed.map(renderVerse)}</div>}
            <div className={`${page <= 2 ? 'text-center' : 'text-justify'} ${showNumbers && !zoom ? 'mushaf-numbered' : ''}`}>{plain.map(renderVerse)}</div>
            {sura.number === 9 && verses[verses.length - 1] === sura.verses[sura.verses.length - 1] && (
              <p dir="ltr" lang="tr" className="mushaf-remark">
                Bu mushafta Sure 9, 127 ayettir. Birçok mushafta yer alan 128. ve 129. ayetler, sonradan eklendiği kabul edilerek çıkarılmıştır.
              </p>
            )}
          </div>
        );
      })}
    </FitPage>
  );
};

export default React.memo(MushafPage);
