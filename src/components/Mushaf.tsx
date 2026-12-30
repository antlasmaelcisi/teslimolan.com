import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import FlipBook, { FlipBookHandle } from './FlipBook';
import MushafPage, { Hex, toggleNumbers, useNumbersShown } from './MushafPage';
import Subtitle, { clearSide, Picker, Side, SourcePanel } from './Subtitle';
import PlayerBar from './PlayerBar';
import SeekBar from './SeekBar';
import AyahTools from './AyahTools';
import ClaimInfo, { hasInfo } from './ClaimInfo';
import { beatsOf, CLAIMS, Claim, countClaim, kindOfTerm, kindOfTotal, onlyTone, placeOf, Term, titleOf, toneOf, VerseMarks } from '../lib/claims';
import { tick } from '../lib/tick';
import { narrationOf } from '../lib/narration';
import { speak, tuneVoice } from '../lib/voice';
import { FIXES, loadQuran, Sura } from '../lib/quran';
import { layoutOf, pageAt } from '../lib/layout';

// "KURAN: MUCİZENİN GÖRSEL SUNUMU" yazısındaki maddeleri gerçek metin üzerinde gösteren mushaf.
// Adres: /mushaf?madde=1&sayfa=1 (yazıdaki düğmeler doğrudan bir maddeye bağlanabilir)
const BLOG = { title: 'KURAN: MUCİZENİN GÖRSEL SUNUMU', path: '/kuran-mucizenin-gorsel-sunumu' };

// Oynatırken sayfayı çevirmeden önceki ve yeni sayfadaki ilk sayımdan önceki bekleme (ms)
const TURN_MS = 800;
const OPENED_MS = 400;
const SPEEDS = [1, 2, 4];
const NORMAL_TURN_MS = 1100; // FlipBook'un 1× çevirme süresi
const SEEK_MS = 1200; // şeritten atlanınca seçilen sayımdan önce, sayfası açıkken geçen süre; hıza bağlı değildir
const BREATH_MS = 150; // iki cümle arası
const NEXT_CLAIM_MS = 2000; // tümü oynarken biten maddeyle sonraki arası; numaralar bu sürede yanıp söner
const READ_INFO_MS = 10000; // tümü oynarken sayımı olmayan maddenin açıklamasında beklenen süre
const FONT_URL = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400&display=swap';

// Sayfa adreste yoksa (null), maddenin sayımının başladığı sayfa açılır
const readParams = () => {
  const q = new URLSearchParams(window.location.search);
  const claim = CLAIMS.find(c => c.id === Number(q.get('madde'))) ?? CLAIMS[0];
  const page = Math.floor(Number(q.get('sayfa')));
  return { claim: claim.id, page: page >= 1 ? page : null };
};

const Source = ({ className }: { className: string }) => (
  <p className={`text-xs ${className}`}>
    Bu mushaf, <a className="underline" href="https://tanzil.net" target="_blank" rel="noopener noreferrer">Tanzil</a> Uthmani metninden hazırlanmış ve değiştirilmiştir:
    altı noktalı {FIXES.length} kelime Reşad Halife'nin kitabındaki gibi yazılmış, 9:128-129, bölüm ve secde işaretleri çıkarılmıştır.
  </p>
);

const Mushaf = ({ isDark, isGlass }: { isDark: boolean; isGlass: boolean }) => {
  const [quran, setQuran] = useState<Sura[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [claimId, setClaimId] = useState(() => readParams().claim);
  const [chosenPage, setPage] = useState(() => readParams().page);

  const claim = CLAIMS.find(c => c.id === claimId)!;
  const result = useMemo(() => (quran ? countClaim(claim, quran) : null), [quran, claim]);
  const lastPage = quran ? layoutOf(quran).length : 1;
  const chapters = useMemo(() => (quran ? [...new Set(quran.map(s => s.page))] : []), [quran]);
  const page = Math.min(chosenPage ?? result?.pages[0] ?? 1, lastPage);

  // Adım adım sayım: step tamamlanan adım sayısı; null ise bütün sayım birden görünür
  const [step, setStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [autoNext, setAutoNext] = useState(false); // madde bitince sıradakine geçilir
  const [speed, setSpeed] = useState(1);
  const [openPages, setOpenPages] = useState<number[]>([]);
  const [turnWait, setTurnWait] = useState(0); // seri sayımda sayfa çevrilip numara beklenirken saat yeniden kurulur
  const steps = useMemo(() => (quran && result ? beatsOf(claim, result, quran) : []), [quran, result, claim]);
  // Seslendirme: en son gelen cümle (line) okunup bitene (readLine) kadar sıradaki adım bekler
  const lines: Map<number, string> = useMemo(() => (result && steps.length ? narrationOf(claim, result, steps) : new Map<number, string>()), [claim, result, steps]);
  const line = step !== null ? Array.from(lines.keys()).filter(at => at < step).pop() : undefined;
  const [readLine, setReadLine] = useState<number>();
  const [silent, setSilent] = useState(false);
  const numbersShown = useNumbersShown();
  const stepShown = useRef({ step: 0, at: 0 }); // son adımın ekrana geldiği an
  const series = useRef({ step: 0, next: -1, at: 0, turned: false }); // seri sayımın saati: step'ten sonraki adımın zamanı; turned: son adım sayfa çevirdi
  const seekedTo = useRef(-1); // şeritten atlanan adım: ondan sonraki sayım SEEK_MS bekler
  const isReading = line !== undefined && line !== readLine;
  // Son adımdan sonra (tümü oynarken sonraki maddeye geçilmeden önce de) sayım bitmiş sayılır
  const reached = step === null || step === steps.length ? Infinity : step ? steps[step - 1].to : 0;
  // Sayıma katılmayan vurgu, anlatıldığı adıma kadar işaretsizdir
  const isDim = step !== null && steps.findIndex(s => s.lights !== undefined) >= step;
  // Her sayfadaki ilk ve son birim: sayım yalnızca o an sayılan sayfayı yeniden çizer
  const spans = useMemo(() => {
    const map = new Map<number, { first: number; last: number }>();
    result?.units.forEach((u, i) => {
      const span = map.get(u.page);
      if (span) span.last = i + 1;
      else map.set(u.page, { first: i + 1, last: i + 1 });
    });
    return map;
  }, [result]);
  // Maddenin açıklaması kitabın üstünde açılır; sayımı olmayan maddede kendiliğinden görünür
  const [infoOpen, setInfoOpen] = useState(!!claim.info);
  const stopPlay = () => { setPlaying(false); setStep(null); setReadLine(undefined); };

  // Seslendirme her hızda normal okunur; hız seçimi yalnızca sayımı ve sayfa çevirmeyi hızlandırır
  useEffect(() => tuneVoice(1, silent), [silent]);

  // Duraklatılan cümle, devam edince baştan okunur
  useEffect(() => {
    if (!playing || !isReading) return;
    return speak(lines.get(line!)!, () => setReadLine(line));
  }, [playing, isReading, line, lines]);

  const load = () => {
    setFailed(false);
    loadQuran().then(setQuran).catch(() => setFailed(true));
  };
  useEffect(load, []);

  useEffect(() => {
    if (document.querySelector(`link[href="${FONT_URL}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_URL;
    document.head.appendChild(link);
  }, []);

  useEffect(() => {
    const onPop = () => {
      if (window.location.pathname.replace(/\/$/, '') !== '/mushaf') return;
      const p = readParams();
      setClaimId(p.claim);
      setPage(p.page);
      setInfoOpen(!!CLAIMS.find(c => c.id === p.claim)?.info);
      stopPlay();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const go = useCallback((nextPage: number, nextClaim: number) => {
    setPage(nextPage);
    setClaimId(nextClaim);
    window.history.replaceState({}, '', `/mushaf?madde=${nextClaim}&sayfa=${nextPage}`);
  }, []);
  // Okuyucu sayfayı kendisi değiştirirse oynatma durur
  const changePage = useCallback((p: number) => {
    setPlaying(false);
    setStep(s => (s === steps.length ? null : s)); // biten oynatmanın altyazısı kalkar
    go(p, claimId);
  }, [go, claimId, steps.length]);

  // Sıradaki birim açık sayfalardaysa sayılır; değilse önce sayfası açılır, sayım açılmasını bekler
  const next = playing && step !== null ? steps[step] : undefined;
  useEffect(() => {
    if (!playing || step === null) return;
    if (stepShown.current.step !== step) stepShown.current = { step, at: performance.now() };
    if (isReading) return;
    if (!next) {
      if (!autoNext) { setPlaying(false); return; }
      const hold = line === step - 1 ? 0 : steps[step - 1]?.hold ?? 0;
      const timer = setTimeout(playNextClaim, Math.max(NEXT_CLAIM_MS, hold) / speed);
      return () => clearTimeout(timer);
    }
    // Seri sayım kendi saatiyle ilerler, sayfanın açılmasını beklemez; geride kalsa da adım atlamaz, her numara belirir
    const before = steps[step - 1];
    const seeked = seekedTo.current === step;
    if (next.turn && before?.turn && !seeked) {
      const now = performance.now();
      const clock = series.current;
      if (clock.step !== step) {
        const wasRead = line === step - 1;
        const from = clock.next === step && !before.hold && !wasRead && now - clock.at < 500 ? clock.at : now;
        series.current = { step, next: -1, at: from + Math.max(next.ms, wasRead ? BREATH_MS : before.hold ?? 0) / speed, turned: false };
      }
      const timer = setTimeout(() => {
        const to = step + 1;
        // Sıradaki birim kapalı sayfadaysa önce yalnızca sayfa çevrilir; çevirme bitince sayfa adımın süresi kadar
        // boş bekler, numara ondan sonra belirir. Eski sayfanın numaraları çevirmeyle birlikte kaybolur.
        if (!openPages.includes(next.page) && !series.current.turned) {
          series.current = { step, next: -1, at: performance.now() + ((next.turn ?? 0) + next.ms) / speed, turned: true };
          setPage(next.page);
          setTurnWait(n => n + 1);
          return;
        }
        series.current = { step: -1, next: to, at: series.current.at, turned: false };
        setStep(to);
      }, series.current.at - now);
      return () => clearTimeout(timer);
    }
    const isOpen = openPages.includes(next.page);
    const counted = steps[step - 1];
    const opened = isOpen && (!counted || !openPages.includes(counted.page));
    const wait = !isOpen ? Math.max(TURN_MS, counted?.hold ?? 0) : opened ? OPENED_MS : next.ms;
    // Okunan cümlenin süresi adımın süresinden düşülür; arada yalnızca kısa bir nefes kalır
    const spoken = step > 0 && line === step - 1 && !opened ? performance.now() - stepShown.current.at : 0;
    const timer = setTimeout(() => {
      if (!isOpen) { go(next.page, claimId); return; }
      seekedTo.current = -1;
      setStep(step + 1);
    }, seeked && isOpen ? Math.max(SEEK_MS, wait / speed) : spoken ? Math.max(BREATH_MS, wait / speed - spoken) : wait / speed);
    return () => clearTimeout(timer);
  }, [playing, step, next, steps, openPages, speed, go, claimId, isReading, line, autoNext, turnWait]);

  // Sayımı olmayan maddede açıklama okunacak kadar beklenir
  useEffect(() => {
    if (!playing || !result || steps.length) return;
    if (!autoNext) { setPlaying(false); return; }
    const timer = setTimeout(playNextClaim, READ_INFO_MS / speed);
    return () => clearTimeout(timer);
  }, [playing, autoNext, result, steps, speed]);

  // Ebced paneli sıradaki sayımın önünden çekilir
  const [side, setSide] = useState<Side>('bottom');
  useLayoutEffect(() => {
    if (step === null) setSide('bottom');
    else if (next) setSide(clearSide(side, next));
  }, [step, next, openPages]);

  // Seri sayım adresi her adımda değiştirmez (tarayıcılar sınırlar); durunca son sayfa yazılır
  useEffect(() => {
    if (!playing && step !== null && chosenPage) go(chosenPage, claimId);
  }, [playing]);

  // Yeni birim sayılınca minik bir ses
  const playedStep = useRef(0);
  useEffect(() => {
    if (!step) playedStep.current = 0;
    if (!playing || !step) return;
    if (silent) { playedStep.current = step; return; }
    for (let at = playedStep.current < step ? playedStep.current : step - 1; at < step; at++) {
      const { to, turn, ms, lights } = steps[at];
      if (lights !== undefined) tick(lights);
      else if (to > (steps[at - 1]?.to ?? 0)) tick(result?.tones?.[to - 1] ?? toneOf(to), turn ? ms / speed / 1000 : undefined);
    }
    playedStep.current = step;
  }, [step]);

  // Dar ekranda kitap maddelerin altında kalır; madde seçilince kitaba kaydır
  const bookRef = useRef<HTMLDivElement>(null);
  const showBook = () => {
    if (window.innerWidth < 1024) requestAnimationFrame(() => bookRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  const flipRef = useRef<FlipBookHandle>(null);
  // Başka maddeye geçerken kitap kapanır, yeni maddenin sayfasında yeniden açılır
  const shutBook = (c: Claim) => { if (c !== claim) flipRef.current?.shut(playing ? speed : 1); };
  const playClaim = (c: Claim) => {
    shutBook(c);
    const target = countClaim(c, quran!);
    const beats = beatsOf(c, target, quran!);
    setInfoOpen(!beats.length);
    setReadLine(undefined);
    setStep(beats.length ? 0 : null);
    setPlaying(true);
    go(beats[0]?.page ?? target.pages[0], c.id);
  };
  const playNextClaim = () => {
    const c = CLAIMS[CLAIMS.indexOf(claim) + 1];
    if (c) playClaim(c);
    else setPlaying(false);
  };
  const selectClaim = (c: Claim) => {
    if (playing && autoNext) { playClaim(c); showBook(); return; } // sıra seçilen maddeden sürer
    shutBook(c);
    stopPlay();
    setInfoOpen(!!c.info);
    go(countClaim(c, quran!).pages[0], c.id);
    showBook();
  };
  // Oynarken komşu madde de oynar; dururken yalnızca açılır
  const neighbor = (by: number) => {
    const c = CLAIMS[CLAIMS.indexOf(claim) + by];
    return c && (() => { if (playing) { playClaim(c); showBook(); } else selectClaim(c); });
  };
  const restart = () => {
    setInfoOpen(false);
    setReadLine(undefined);
    setStep(0);
    setPlaying(true);
    go(steps[0].page, claimId);
    showBook();
  };
  const togglePlay = () => {
    if (!steps.length) { setPlaying(!playing); return; }
    setInfoOpen(false);
    if (playing) setPlaying(false);
    else if (step === null || step >= steps.length) restart();
    else { setPlaying(true); showBook(); }
  };

  // İlerleme çubuğunun her parçası bir sayımdır; az şey sayıp çok anlatan maddelerde ise bir adımdır
  const perStep = !!result && result.units.length * 2 < steps.length;
  const parts = perStep ? steps.length : result?.units.length ?? 0;
  // Adım parçaları, anlattıkları sayımın kitaptaki rengindedir; sunuş ve hepsini toplayan son adımlar gridir
  const partTones = useMemo(() => {
    if (!perStep) return result?.tones;
    const sum = steps.findIndex(s => s.scene?.grand || s.cue === 'pairs');
    const sumPlace = steps[sum]?.scene?.place;
    const last = steps[steps.length - 1].to;
    return steps.map((s, i) => (s.lights !== undefined ? s.lights : !s.to || (sum >= 0 && s.to === last && (i >= sum || s.scene?.place === sumPlace)) ? null : result!.tones?.[s.to - 1] ?? toneOf(s.to)));
  }, [perStep, result, steps]);
  // Madde 32: yedi sureyi ikiye ayıran Ayn-Sin-Kaf'ın yeri çubukta noktayla görünür
  const split = steps.find(s => s.cue === 'split');
  const stepAt = (part: number) => (perStep ? part : steps.findIndex(s => s.to >= part) + 1);
  // Oynarken ya da duraklatılmışken durum korunur; başlamamış ya da bitmiş sayım oradan oynamaya başlar
  // Dokunulan sayım hemen geçmez: bir önceki sayımın bittiği andan başlanır, göz yerini bulunca o sayılır.
  // Duraklatılmışken doğrudan seçilen sayım gösterilir
  const seek = (part: number, exact = false) => {
    const starts = playing || step === null || step >= steps.length;
    const target = stepAt(part);
    const to = starts && !exact ? target - 1 : target;
    seekedTo.current = to < target ? to : -1;
    const said = Array.from(lines.keys()).filter(at => at < to).pop();
    setReadLine(said === to - 1 ? undefined : said); // atlanan cümleler okunmaz
    playedStep.current = to;
    setInfoOpen(false);
    setStep(to);
    if (starts) setPlaying(true);
    go(steps[target - 1].page, claimId);
  };

  // Seçili madde listenin en üstünde durur; madde değişince (elle ya da otomatik) yeniden üste çıkar, arada liste serbestçe kaydırılır
  const listRef = useRef<HTMLDivElement>(null);
  const listShown = useRef(false);
  // Her maddenin tepeye oturduğu kaydırma yerleri (4px: çerçeve kenarda kırpılmasın diye bırakılan iç pay)
  const listStops = (list: HTMLDivElement) => {
    const cards = Array.from(list.children) as HTMLElement[];
    const tops = cards.map(card => card.offsetTop - list.offsetTop - 4);
    // Listenin sonu da bir maddenin tepesine denk gelsin, seçili madde her zaman üste çıkabilsin diye alta yetecek kadar boşluk
    const natural = list.scrollHeight - (parseFloat(list.style.paddingBottom) || 0) - list.clientHeight;
    const selected = tops[cards.findIndex(card => 'selected' in card.dataset)] ?? 0;
    const max = Math.max(selected, tops.find(top => top >= natural) ?? natural);
    list.style.paddingBottom = `${Math.max(0, max - natural)}px`;
    return { selected, tops: tops.filter(top => top <= max) };
  };
  const slideList = (list: HTMLDivElement, top: number, still = false) =>
    list.scrollTo({ top, behavior: still || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    slideList(list, listStops(list).selected, !listShown.current);
    listShown.current = true;
  }, [claimId, quran]);
  // Fare tekerleğinin her tıkı listeyi bir madde kaydırır; dokunmatik yüzeyin küçük hareketleri birikince bir madde eder
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    let target = 0, last = -Infinity, sum = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      const delta = e.deltaMode ? Math.sign(e.deltaY) * 100 : e.deltaY;
      const isFresh = e.timeStamp - last > 400; // önceki kaydırma bitti; liste çubukla başka yere çekilmiş olabilir
      last = e.timeStamp;
      sum = isFresh || sum * delta < 0 ? delta : sum + delta;
      if (isFresh) target = list.scrollTop;
      if (Math.abs(delta) < 50 && Math.abs(sum) < 100) return;
      sum = 0;
      const { tops } = listStops(list);
      target = (delta > 0 ? tops.find(top => top > target + 2) : tops.reverse().find(top => top < target - 2)) ?? target;
      slideList(list, target);
    };
    list.addEventListener('wheel', onWheel, { passive: false });
    return () => list.removeEventListener('wheel', onWheel);
  }, [quran]);

  // Sayım başlamamışken sayaçtan seçilen harf: kitapta yalnızca o görünür ve 1'den numaralanır. Oynatma başlayınca seçim kalkar
  const [pick, setPick] = useState<{ claimId: number; tone: number }>();
  const legend = step === null && !perStep && !result?.per ? result?.legend : undefined;
  const picked = legend && pick?.claimId === claimId ? pick.tone : undefined;
  useEffect(() => { if (step !== null) setPick(undefined); }, [step]);
  // Düğme gibi bir şeye denk gelmeyen her tıklama seçimi kaldırır; sayfayı sürüklemek ya da yazı seçmek tıklama sayılmaz
  useEffect(() => {
    if (picked === undefined) return;
    let from = { x: 0, y: 0 };
    const onDown = (e: PointerEvent) => { from = { x: e.clientX, y: e.clientY }; };
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest('button, a, select, input, label, [role="slider"]')) return;
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) return;
      setPick(undefined);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('click', onClick, true);
    };
  }, [picked]);
  const togglePick = (tone: number) => {
    setPick(tone === picked ? undefined : { claimId, tone });
    if (tone === picked) return;
    // Açık sayfalarda o harf yoksa kitap en yakınına açılır
    const pages = result!.units.filter((_, i) => legend!.units[i] === tone).map(u => u.page);
    if (!pages.some(p => openPages.includes(p))) go(pages.reduce((best, p) => (Math.abs(p - page) < Math.abs(best - page) ? p : best)), claimId);
  };
  const only = useMemo(() => (picked !== undefined && result ? onlyTone(result, picked) : undefined), [picked, result]);

  // Önceki / sonraki işaretli sayfa; açık olan iki sayfa birlikte atlanır
  const jump = (step: 1 | -1) => {
    if (!result) return;
    const isDouble = (bookRef.current?.clientWidth ?? 0) >= 600;
    const leaf = (p: number) => (isDouble ? Math.ceil(p / 2) : p);
    const pages = [...(only ?? result).pages].sort((a, b) => a - b);
    const next = step > 0 ? pages.find(p => leaf(p) > leaf(page)) : pages.reverse().find(p => leaf(p) < leaf(page));
    if (next) changePage(next);
  };

  const seriesTurn = step !== null && (playing || step === steps.length) ? steps[step - 1]?.turn : undefined;
  const turnSpeed = (playing ? speed : 1) * (seriesTurn ? NORMAL_TURN_MS / seriesTurn : 1);

  // Tek ayete bakılan adımda yalnızca o ayetin harfi renkli ve kendi içinde numaralıdır
  const focus = step ? steps[step - 1]?.scene?.focus : undefined;
  const focused = useMemo(() => {
    const letters = focus && result?.verses.get(focus.verse)?.letters;
    if (!letters) return undefined;
    const own = Array.from(letters).filter(([, mark]) => mark.tone === focus.tone).map(([index, mark], i) => [index, { tone: mark.tone, n: i + 1 }] as const);
    return new Map<string, VerseMarks>([[focus.verse, { letters: new Map(own) }]]);
  }, [focus, result]);

  const view = focused ? `${focus!.verse}/${focus!.tone}` : String(picked ?? '');

  const renderPage = useCallback(
    (p: number, width: number, height: number) => {
      const span = spans.get(p);
      // Sayım sonraki sayfalara geçse de bu sayfanın numaraları görünür kalır; ancak sayım bitince yanıp sönmeye başlar
      const upTo = focused || !span || reached === Infinity ? Infinity : reached > span.last ? span.last : reached < span.first ? (step === 0 ? -1 : 0) : reached; // sunuş okunurken (-1) hiçbir işaret görünmez
      return quran && result && (
        <MushafPage quran={quran} page={p} claimId={claimId} view={view} width={width} height={height} verses={focused ?? only?.verses ?? result.verses} suras={result.suras} upTo={upTo} dim={isDim} gap={!!claim.gap} />
      );
    },
    [quran, result, claimId, claim, spans, reached, step === 0, isDim, focused, only, view],
  );

  const muted = isDark ? 'text-gray-400' : 'text-gray-500';
  const strong = isDark ? 'text-white' : 'text-gray-900';
  const card = isGlass ? 'apple-glass rounded-2xl' : 'apple-card';

  if (!quran || !result) {
    return (
      <div className={`${card} p-card text-center`} role="status">
        {failed ? (
          <>
            <p className={`mb-4 ${strong}`}>Kuran metni yüklenemedi.</p>
            <button type="button" className="blogger-btn-primary" onClick={load}>Yeniden dene</button>
          </>
        ) : (
          <p className={muted}>Mushaf yükleniyor…</p>
        )}
      </div>
    );
  }

  const field = `w-full h-control px-2 rounded-lg border text-sm ${isDark ? 'bg-[#2c2c2e] border-white/10 text-white' : 'bg-white border-gray-200 text-gray-900'}`;
  const counting = step !== null && step < steps.length; // sayım yarıda
  const lastCounted = step ? steps[step - 1] : undefined;
  const gap = (total: number) => {
    const d = Math.round((total - claim.expected) * 100) / 100;
    return d ? `fark ${d > 0 ? '+' : '−'}${Math.abs(d)}` : 'fark yok';
  };

  const toggleInfo = () => {
    setPlaying(false);
    setInfoOpen(!infoOpen);
    if (!infoOpen) showBook();
  };
  const info = hasInfo(claim, result);
  const playLabel = playing ? 'Durdur' : counting ? 'Devam et' : step === null ? 'Sayımı oynat' : 'Yeniden oynat';
  // Sayım başlamadan sayaçlar sıfırdadır
  const zero = steps[0]?.scene?.tally?.filter(t => typeof t.value === 'number').map(t => ({ ...t, value: 0 }));
  // Harf seçilince sayaçlar kitapta duran bütün numaraların sayısını gösterir
  const all = picked === undefined ? undefined : zero?.map(t => ({ ...t, value: legend!.units.filter(tone => tone === t.tone).length }));
  const scene = lastCounted ? lastCounted.scene : zero?.length ? { tally: all ?? zero } : undefined;
  const picker: Picker | undefined = legend && { picked, onPick: togglePick };
  const tone = perStep && step ? partTones?.[step - 1] : undefined;
  const lastUnit = steps.at(-1)?.to ?? 0;
  // Adım adım anlatılan maddede her ara sonuç (sum2, quotient3…) ait olduğu sayımın rengindedir.
  // Öteki sayılar blogun tablolarındaki gibi ne olduklarının rengini alır (sure mavi, ayet yeşil, ebced koyu sarı…);
  // sayaçlar ve toplamlar da saydıkları şeyin rengindedir
  const kindInk = (kind: ReturnType<typeof kindOfTotal>) => (kind ? `mushaf-kind mushaf-kind-${kind}` : '');
  const inkOf = (term: Term) => {
    const kind = kindOfTerm(term);
    if (kind) return kindInk(kind);
    const unit = perStep && /^(?:sum|quotient|letter)(\d+)$/.exec(term.id)?.[1];
    const tone = term.tone ?? (unit ? toneOf(Number(unit)) : undefined);
    if (tone !== undefined) return `mushaf-ink mushaf-tone-${tone}`;
    return kindInk(kindOfTotal(claim, term.label));
  };

  const overlay = infoOpen && info ? (
    <ClaimInfo
      key={claimId}
      claim={claim}
      result={result}
      unfixed={result.unfixed === undefined ? undefined : `Yazım düzeltilmeseydi ${result.unfixed} (${gap(result.unfixed)})`}
      onFix={fix => {
        const verse = quran[fix.sura - 1].verses.find(v => v.ayah === fix.ayah)!;
        changePage(pageAt(verse, verse.text.split(' ').indexOf(fix.to)));
      }}
      onVerse={(sura, ayah) => changePage(pageAt(quran[sura - 1].verses.find(v => v.ayah === ayah)!, 0))}
      onClose={() => setInfoOpen(false)}
    />
  ) : scene?.source && <SourcePanel source={scene.source} side={side} />;

  const textOfAyah = (key: string) => { const [sura, ayah] = key.split(':').map(Number); return quran[sura - 1].verses.find(v => v.ayah === ayah)?.text ?? ''; };

  const details = (!claim.info || result.pages.length > 1) && (
    <div className="px-5 pb-4 space-y-3">
      {!claim.info && (
        <>
          {/* Artan sayı ve oynatma durumu oynatıcıdadır; kart sonucu (delil bir ilişkiyse sayı yerine onu), bir de Reşad Halife'nin sayımından farkı söyler */}
          {claim.finding && result.total === claim.expected ? <p className={`text-base font-bold leading-snug ${strong}`}>{claim.finding}</p> : <div className="flex flex-wrap items-baseline gap-x-2">
            <span className={`text-2xl font-bold tabular-nums tracking-tight ${strong} ${kindInk(kindOfTotal(claim))}`}>{result.total}</span>
            <span className={`text-sm ${muted}`}>{claim.unit}{result.total % 19 === 0 && ` (19×${result.total / 19})`}</span>
          </div>}
          {result.total !== claim.expected && (
            <p className="flex items-center gap-1 text-sm font-medium text-[#ff3b30]">
              <X size={16} className="shrink-0" />
              {result.table ? "Reşad Halife'nin sayımı" : 'Blogdaki sayı'} {claim.expected} ({gap(result.total)})
            </p>
          )}
          {result.table && <p className={`text-sm ${muted}`}>Reşad Halife'nin tablosuyla {new Set(result.table.diffs.map(d => d.ayah)).size} ayette fark var. Çalışmalar sürüyor.</p>}
        </>
      )}
      {result.pages.length > 1 && (
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Önceki işaretli sayfa" title="Önceki işaretli sayfa" onClick={() => jump(-1)} className={`mushaf-pager shrink-0 ${muted}`}><ChevronLeft size={18} /></button>
          <select aria-label="Sayılan yere git" value="" onChange={e => changePage(Number(e.target.value.split('|')[1]))} className={field}>
            <option value="" disabled>Yerine git…</option>
            {result.places.map((p, i) => <option key={i} value={`${i}|${p.page}`}>{p.label}</option>)}
          </select>
          <button type="button" aria-label="Sonraki işaretli sayfa" title="Sonraki işaretli sayfa" onClick={() => jump(1)} className={`mushaf-pager shrink-0 ${muted}`}><ChevronRight size={18} /></button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row gap-6 lg:gap-10 lg:pb-8">
      {/* Geniş ekranda liste kitapla aynı hizada başlar ve biter: başlık kartı tek satırlık oynatıcı kadar yüksektir,
          alttaki not sayfa düğmelerinin satırındadır (taşan satırları dış boşluğa iner) */}
      <aside className="lg:w-80 shrink-0 space-y-4 lg:flex lg:flex-col">
        <a href={BLOG.path} className={`flex items-center min-[1304px]:h-27.5 shrink-0 ${card} px-5 py-4 text-base font-bold tracking-tight ${strong}`}>{BLOG.title}</a>

        {/* Dar ekran: açılır liste ve yalnızca seçili madde */}
        <div className="lg:hidden space-y-3">
          <select aria-label="Sayımı gösterilecek madde" value={claimId} onChange={e => selectClaim(CLAIMS.find(c => c.id === Number(e.target.value))!)} className={field}>
            {CLAIMS.map(c => <option key={c.id} value={c.id}>{c.id}. {c.text}</option>)}
          </select>
          <div className={`${card} overflow-hidden`}>
            <p className={`px-5 py-4 text-sm leading-relaxed ${strong}`}><span className="font-bold mr-1">{claim.id}.</span> {claim.text}</p>
            {details}
          </div>
        </div>

        <div ref={listRef} data-lenis-prevent className="hidden lg:block space-y-3 overflow-y-auto overflow-x-hidden overscroll-contain flex-1 basis-0 min-h-0 -mr-6 pt-1 -mt-1 pl-1 -ml-1" role="group" aria-label="Sayımı gösterilecek madde">
          {CLAIMS.map(c => (
            <div key={c.id} data-selected={c.id === claimId ? '' : undefined} className={`${card} w-80 overflow-hidden transition-colors duration-300 ${c.id === claimId ? 'mushaf-claim-selected' : ''}`}>
              <button
                type="button"
                aria-pressed={c.id === claimId}
                onClick={() => selectClaim(c)}
                className={`w-full text-left px-5 py-4 text-sm leading-relaxed ${strong}`}
              >
                <span className="font-bold mr-1">{c.id}.</span> {c.text}
              </button>
              {c.id === claimId && details}
            </div>
          ))}
        </div>
        <Source className={`hidden lg:block shrink-0 h-control px-1 ${isDark ? 'text-gray-400' : 'text-gray-600'}`} />
      </aside>

      <div ref={bookRef} className="flex-1 min-w-0 scroll-mt-20">
        <PlayerBar
          title={titleOf(claim)}
          place={lastCounted && placeOf(claim, result, lastCounted)}
          badge={!!lastCounted?.to && typeof tone === 'number' && <Hex n={lastCounted.to} tone={tone} size={18} className="shrink-0" />}
          status={steps.length ? undefined : 'Bu maddede sayım yok'}
          scene={scene && <Subtitle key={claimId} scene={scene} speed={speed} open={perStep && !scene.grand && (scene.totals?.length ?? 0) < lastUnit} inkOf={inkOf} inkOfCount={label => kindInk(kindOfTotal(claim, label))} picker={picker} />}
          playLabel={steps.length || autoNext ? playLabel : 'Bu maddede sayım yok'}
          playing={playing}
          canPlay={steps.length > 0 || autoNext}
          onPlay={togglePlay}
          onPrev={neighbor(-1)}
          onNext={neighbor(1)}
          onRestart={step === null ? undefined : restart}
          speeds={SPEEDS}
          speed={speed}
          onSpeed={setSpeed}
          silent={silent}
          onSilent={() => setSilent(!silent)}
          numbersShown={numbersShown}
          onNumbers={toggleNumbers}
          infoOpen={infoOpen}
          onInfo={info ? toggleInfo : undefined}
          autoNext={autoNext}
          onAutoNext={() => setAutoNext(!autoNext)}
          isDark={isDark}
          className={`${card} relative z-30 mb-4`}
        >
          {steps.length > 0 && (
            <SeekBar
              total={parts}
              done={step === null ? 0 : perStep ? step : Math.min(reached, parts)}
              tones={partTones}
              picked={picked}
              mark={picked === undefined && split ? { after: split.to, tone: split.lights! } : undefined}
              labelOf={part => [perStep ? `Adım ${part} / ${parts}` : `${part}. sayım`, steps[stepAt(part) - 1]?.label].filter(Boolean).join(' · ')}
              onSeek={seek}
              isDark={isDark}
            />
          )}
        </PlayerBar>
        <FlipBook ref={flipRef} page={page} lastPage={lastPage} onPageChange={changePage} renderPage={renderPage} isDark={isDark} onOpen={setOpenPages} overlay={<>{overlay}<AyahTools openPages={openPages} textOfAyah={textOfAyah} /></>} speed={turnSpeed} zoomKey={claimId} chapters={chapters} />
        <Source className={`lg:hidden mt-4 text-center ${isDark ? 'text-gray-400' : 'text-gray-600'}`} />
      </div>
    </div>
  );
};

export default Mushaf;
