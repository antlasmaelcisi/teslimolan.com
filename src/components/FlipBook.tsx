import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { createCover } from '../lib/bookCover';
import { createCurl, Curl, sharpStyles } from '../lib/pageCurl';

/*
 * Sağdan sola açılan kitap. Geniş alanda iki sayfa (tek numara sağda, çift numara solda),
 * dar alanda tek sayfa gösterir. Sayfa; sürükleyerek, oklarla ya da klavyeyle çevrilir.
 * Fare tekerleği, imlecin olduğu yere yakınlaştırır; yakınken sürüklemek kitabı gezdirir.
 */
// Madde değişmeden hemen önce çağrılır: kitap o anki sayfalarının üstüne kapanır, kapağı görünür, yeni sayfada açılır
export interface FlipBookHandle { shut: (pace: number) => void }

interface FlipBookProps {
  ref?: React.Ref<FlipBookHandle>;
  page: number;
  lastPage: number;
  onPageChange: (page: number) => void;
  renderPage: (page: number, width: number, height: number) => React.ReactNode;
  isDark: boolean;
  onOpen: (pages: number[]) => void; // açık duran sayfalar; çevirme sürerken boş
  overlay?: React.ReactNode; // kitabın üstünde duran altyazı
  speed: number; // çevirme hızı (1: normal)
  zoomKey: React.Key; // değişince yakınlaştırma sıfırlanır
  chapters: number[]; // surelerin başladığı sayfalar, sırayla
}

interface Turn {
  from: number;
  to: number;
  forward: boolean;
}

// Kapağın sayfalardan taşan payı ve yanlarda görünen kâğıt kalınlığı (px)
const frameOf = (double: boolean) => (double ? { board: 12, stack: 12 } : { board: 6, stack: 7 });
// Ekran ölçeği %125 gibi bir değerdeyken de tam piksele denk gelen en küçük uzunluk (px)
const pixelStep = () => [1, 2, 3, 4, 5, 10].find(n => Math.abs(n * devicePixelRatio - Math.round(n * devicePixelRatio)) < 0.01) ?? 1;
const TURN_SECONDS = 1.1;
const SHUT_SECONDS = 0.8; // kapağın kapanması ve açılması
const COVER_MS = 500; // kapalı kitabın görünme süresi
// Dönen yaprağın ön ve arka yüzündeki sayfalar
const turnFaces = ({ from, to, forward }: Turn, double: boolean) => (
  double
    ? { front: forward ? from + 1 : from, back: forward ? to : to + 1 }
    : { front: forward ? from : to, back: 0 }
);
const SINGLE_ANGLE = 125; // tek sayfada yaprak bu açıya gelince gözden kaybolur
const MAX_ZOOM = 4;
const MELT_MS = 180;
// Hareketi biten kopya birden silinmez, yerine gelen duran sayfanın üstünde erir: kopyada ve duran sayfada harfler
// piksellere kıl payı farklı oturduğu için birden değişince yazı sıçramış ya da kalınlaşmış görünür
const clearMelt = (el: HTMLElement) => { el.getAnimations().forEach(a => a.cancel()); el.replaceChildren(); };
const melt = (el: HTMLElement) => {
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MELT_MS, easing: 'linear', fill: 'forwards' }).onfinish = () => clearMelt(el);
};
const HOLD_DELAY_MS = 400; // basılı tutunca seri ilerleme bu kadar sonra başlar
const HOLD_EVERY_MS = 170;

// Düğme basılı tutuldukça işini yineler; her yinelemede o anki (en son çizimdeki) işi çalıştırır
function useHold() {
  const actions = useRef(new Map<string, () => void>());
  const timer = useRef(0);
  const stop = useCallback(() => { clearTimeout(timer.current); timer.current = 0; }, []);
  useEffect(() => {
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
    return () => {
      stop();
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('blur', stop);
    };
  }, [stop]);
  return (key: string, run: () => void) => {
    actions.current.set(key, run);
    const repeat = (wait: number) => { timer.current = window.setTimeout(() => { actions.current.get(key)?.(); repeat(HOLD_EVERY_MS); }, wait); };
    return {
      onPointerDown: (e: React.PointerEvent) => { if (e.button !== 0) return; stop(); run(); repeat(HOLD_DELAY_MS); },
      onClick: (e: React.MouseEvent) => { if (e.detail === 0) run(); }, // klavyeyle basış
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(), // dokunmatikte uzun basış menü açmasın
    };
  };
}
const NO_ZOOM = { scale: 1, x: 0, y: 0, smooth: false };

const FlipBook = ({ ref, page, lastPage, onPageChange, renderPage, isDark, onOpen, overlay, speed, zoomKey, chapters }: FlipBookProps) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const leafRef = useRef<HTMLDivElement>(null);
  const pageEls = useRef(new Map<number, HTMLDivElement>());
  const nearShadowRef = useRef<HTMLDivElement>(null);
  const farShadowRef = useRef<HTMLDivElement>(null);
  const curl = useRef<Curl | null>(null);
  const meltRef = useRef<HTMLDivElement>(null);
  const landed = useRef(false); // yaprak ya da kapak hareketini sonuna kadar bitirdi
  const progress = useRef(0);
  const controls = useRef<{ stop: () => void } | null>(null);
  const drag = useRef<{ x: number; toRight: boolean; turn: Turn | null } | null>(null);
  const reduceMotion = useReducedMotion();
  const hold = useHold();

  const [size, setSize] = useState({ w: 0, h: 0, double: false });
  const { w, h, double } = size;
  const step = double ? 2 : 1;
  // Çift sayfada açık yaprak, sağdaki (tek numaralı) sayfayla anılır
  const anchor = useCallback((p: number) => (double && p % 2 === 0 ? p - 1 : p), [double]);

  const [shown, setShown] = useState(page);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [ready, setReady] = useState<Turn | null>(null);
  const current = anchor(shown);

  // Kapak: closing ve opening sırasında sahne döner, closed iken kapalı kitap durur; null: kitap açıktır
  const [cover, setCover] = useState<'closing' | 'closed' | 'opening' | null>(null);
  const [coverTouched, setCoverTouched] = useState(0); // kapalıyken yeniden istenirse bekleme baştan başlar
  const sceneRef = useRef<HTMLDivElement>(null);
  const groundRef = useRef<HTMLDivElement>(null);
  const scene = useRef<{ paint: (closed: number) => void; closed: number; pace: number; motion?: { stop: () => void } } | null>(null);

  useEffect(() => {
    if (w) onOpen(turn || cover ? [] : double ? [current, current + 1] : [current]);
  }, [w, double, current, turn, cover, onOpen]);

  // Kitabın sol üst köşesini tam piksele oturtur; iki pikselin arasında kalırsa duran ve dönen yazı farklı yöne yuvarlanır
  const bookRef = useRef<HTMLDivElement>(null);
  const align = useCallback(() => {
    const book = bookRef.current;
    if (!book) return;
    book.style.left = book.style.top = '0px';
    const { left, top } = book.getBoundingClientRect();
    const off = (v: number) => `${Math.round(v * devicePixelRatio) / devicePixelRatio - v}px`;
    book.style.left = off(left);
    book.style.top = off(top);
  }, []);
  useLayoutEffect(align, [align, w, h, double, turn, cover]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const isDouble = stage.clientWidth >= 640;
      const { board, stack } = frameOf(isDouble);
      const width = stage.clientWidth - (board + stack) * 2;
      const ratio = isDouble ? 1.45 : 1.6;
      // Üst çubuk, sayfa düğmeleri ve oynatıcı kitapla birlikte ekrana sığsın
      const maxH = Math.max(440, window.innerHeight - 64 - 120 - 128);
      const unit = pixelStep();
      const whole = (v: number) => Math.floor(v / unit) * unit;
      const pageW = whole(Math.min(isDouble ? width / 2 : width, maxH / ratio));
      const next = { w: pageW, h: whole(pageW * ratio), double: isDouble };
      setSize(s => (s.w === next.w && s.h === next.h && s.double === next.double ? s : next));
      align();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [align]);

  // İlerlemeyi (0–1) çevrilen yaprağa ve altındaki sayfalara düşen gölgeye uygular
  const paint = useCallback((value: number, t: Turn) => {
    progress.current = value;
    const leaf = leafRef.current;
    if (!leaf || !curl.current) return;
    // Tek sayfada geri gelen yaprak, gidişin tersini izler
    const open = double || t.forward ? value : 1 - value;
    const { near, far } = curl.current.paint(open);
    if (!double) leaf.style.opacity = String(Math.min(1, (1 - open) * 4));
    const dark = String(Math.sin(Math.PI * open) * 0.5);
    const away = t.forward || !double ? -1 : 1; // yaprağın kalktığı yan
    if (nearShadowRef.current) {
      nearShadowRef.current.style.transform = `translateX(${away * near}px)`;
      nearShadowRef.current.style.opacity = dark;
    }
    if (farShadowRef.current) {
      farShadowRef.current.style.transform = `translateX(${-away * far}px)`;
      farShadowRef.current.style.opacity = dark;
    }
  }, [double]);

  // Yaprağın yüzleri önce gizlice çizilir ve ölçülür; dilimlere bir sonraki adımda (ekrana yansımadan) kopyalanır
  useLayoutEffect(() => setReady(turn), [turn]);
  useLayoutEffect(() => {
    const host = leafRef.current;
    const faceOf = (p: number) => pageEls.current.get(p)?.querySelector('.mushaf-paper') ?? null;
    const front = turn && faceOf(turnFaces(turn, double).front);
    if (!turn || ready !== turn || !host || !front) return;
    if (meltRef.current) clearMelt(meltRef.current);
    landed.current = false;
    curl.current = createCurl({
      host, front, back: double ? faceOf(turnFaces(turn, double).back) : null, width: w, height: h,
      hinge: double && !turn.forward ? 'left' : 'right', maxAngle: double ? 180 : SINGLE_ANGLE,
    });
    paint(progress.current, turn);
    return () => {
      curl.current = null;
      // Tek sayfada dönüp giden yaprak zaten görünmez olmuştur
      if (landed.current && meltRef.current && host.style.opacity !== '0') {
        meltRef.current.replaceChildren(...host.children);
        melt(meltRef.current);
      } else host.replaceChildren();
      landed.current = false;
    };
  }, [ready, turn, paint, double, w, h, zoomKey]); // çevirirken madde değişirse yaprak yenilenir

  const settle = useCallback((t: Turn, complete: boolean) => {
    const end = complete ? 1 : 0;
    controls.current = animate(progress.current, end, {
      duration: (TURN_SECONDS / speed) * Math.max(0.35, Math.abs(end - progress.current)),
      ease: complete && progress.current === 0 ? [0.45, 0.05, 0.35, 1] : 'easeOut',
      onUpdate: v => paint(v, t),
      onComplete: () => {
        controls.current = null;
        progress.current = 0;
        landed.current = true;
        setTurn(null);
        if (complete) setShown(t.to);
      },
    });
  }, [paint, speed]);

  const begin = useCallback((target: number): Turn | null => {
    const to = anchor(target);
    if (turn || to === current || to < 1 || to > lastPage) return null;
    const t = { from: current, to, forward: to > current };
    progress.current = 0;
    setTurn(t);
    return t;
  }, [anchor, current, lastPage, turn]);

  // Çevirme sürerken yeni bir sayfa istenirse süren çevirme hemen biter; ardından yeni sayfaya çevrilir
  useEffect(() => {
    if (!turn || drag.current?.turn || anchor(page) === turn.to || !controls.current) return;
    controls.current.stop();
    controls.current = null;
    progress.current = 0;
    setTurn(null);
    setShown(turn.to);
  }, [page, turn, anchor]);

  const drawCover = (pace: number, closed: number) => {
    const { board, stack } = frameOf(double);
    clearMelt(sceneRef.current!);
    landed.current = false;
    const faceOf = (p: number) => pageEls.current.get(p)?.querySelector('.mushaf-paper') ?? null;
    const paint = createCover({
      host: sceneRef.current!, ground: groundRef.current!, left: faceOf(double ? current + 1 : current), right: double ? faceOf(current) : null, double,
      width: w * (double ? 2 : 1) + (board + stack) * 2, height: h + board * 2, pageWidth: w, pageHeight: h, board, stack,
    });
    paint(closed);
    scene.current = { paint, closed, pace };
  };
  const openCover = useCallback(() => {
    scene.current?.motion?.stop();
    scene.current = null;
    setCover(null);
  }, []);
  // Sahne, alttaki kitap görünür olduktan sonra kalkar; önce kaldırılırsa arada bir kare boş kalır
  useLayoutEffect(() => {
    if (cover || !sceneRef.current) return;
    Object.assign(groundRef.current!.style, { left: '0', width: '100%' });
    if (landed.current) melt(sceneRef.current);
    else clearMelt(sceneRef.current);
    landed.current = false;
  }, [cover]);
  const swingCover = (to: 0 | 1) => {
    const s = scene.current!;
    s.motion?.stop();
    // İlk kare, altta yeni sayfa çizilirken geçen süreyi hareketten yemesin
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (scene.current !== s) return;
      s.motion = animate(s.closed, to, {
        duration: (SHUT_SECONDS / s.pace) * Math.max(0.35, Math.abs(to - s.closed)),
        ease: [0.45, 0.05, 0.35, 1],
        onUpdate: v => { s.closed = v; s.paint(v); },
        onComplete: () => { if (to) setCover('closed'); else { landed.current = true; openCover(); } },
      });
    }));
  };
  useImperativeHandle(ref, () => ({
    shut: pace => {
      if (reduceMotion || !w || cover === 'closing') return;
      if (cover === 'closed') { setCoverTouched(n => n + 1); return; }
      if (!scene.current) {
        controls.current?.stop();
        controls.current = null;
        drag.current = null;
        progress.current = 0;
        drawCover(pace, 0);
        setTurn(null);
      }
      setCover('closing');
      swingCover(1);
    },
  }));
  useEffect(() => {
    if (cover !== 'closed' || !scene.current) return;
    const { pace } = scene.current;
    const timer = setTimeout(() => {
      drawCover(pace, 1);
      setCover('opening');
      swingCover(0);
    }, COVER_MS / pace);
    return () => clearTimeout(timer);
  }, [cover, coverTouched, current]);
  // Kitabın ölçüsü değişirse sahne eskir: kitap doğrudan açılır
  useEffect(() => openCover, [w, h, double, openCover]);

  // Sayfa dışarıdan değişince (madde seçimi, sayfa kutusu, oklar) yaprağı çevir
  useEffect(() => {
    if (!w || turn || drag.current?.turn || cover === 'opening' || anchor(page) === current) return;
    if (reduceMotion || cover) { setShown(page); return; }
    const t = begin(page);
    // Yaprak ekrana geldikten sonra başlat ki hazırlık süresi hareketten yemesin
    if (t) requestAnimationFrame(() => requestAnimationFrame(() => settle(t, true)));
  }, [page, w, turn, current, anchor, begin, settle, reduceMotion, cover]);

  useEffect(() => () => controls.current?.stop(), []);

  // Art arda basışlar beklemez: her basış, istenmiş son sayfadan (target) sayılır
  const target = anchor(Math.min(lastPage, Math.max(1, page)));
  const go = useCallback((direction: 1 | -1) => {
    const next = target + direction * step;
    if (!drag.current?.turn && next >= 1 && next <= lastPage) onPageChange(next);
  }, [target, step, lastPage, onPageChange]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, select, textarea, [contenteditable="true"]')) return;
      if (e.key === 'ArrowLeft') go(1);
      if (e.key === 'ArrowRight') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  // Komşu sayfalar boş anlarda birer birer gizlice hazırlanır; çevirme beklemeden başlar
  const [warm, setWarm] = useState<{ pages: number[]; key: React.Key }>({ pages: [], key: zoomKey });
  const warmPages = warm.key === zoomKey ? warm.pages : [];
  useEffect(() => {
    if (!w || turn || cover) return;
    const around = double
      ? [current, current + 1, current + 2, current + 3, current - 2, current - 1]
      : [current, current + 1, current - 1];
    const wanted = around.filter(p => p >= 1 && p <= lastPage);
    const kept = warmPages.filter(p => wanted.includes(p));
    const missing = wanted.find(p => !kept.includes(p));
    if (!missing) return;
    const add = () => setWarm({ pages: [...kept, missing], key: zoomKey });
    if (!window.requestIdleCallback) {
      const timer = setTimeout(add, 120);
      return () => clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(add, { timeout: 1000 });
    return () => window.cancelIdleCallback(idle);
  }, [w, turn, cover, double, current, lastPage, zoomKey, warm]);

  const bookWidth = w * (double ? 2 : 1);

  const coverRef = useRef<HTMLDivElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(NO_ZOOM);
  const [zoom, setZoom] = useState(NO_ZOOM);
  const pan = useRef<{ x: number; y: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const zoomed = zoom.scale > 1;

  // Kitabın kenarı çerçevenin içine girmeyecek biçimde uygular
  const applyZoom = useCallback((scale: number, x: number, y: number, smooth = false) => {
    const clamp = (v: number, length: number) => Math.min(0, Math.max(length * (1 - scale), v));
    zoomRef.current = scale === 1 ? { ...NO_ZOOM, smooth } : { scale, x: clamp(x, bookWidth), y: clamp(y, h), smooth };
    setZoom(zoomRef.current);
  }, [bookWidth, h]);

  useEffect(() => applyZoom(1, 0, 0), [zoomKey, applyZoom]);

  // React'in onWheel'i sayfanın kaymasını durduramadığı için olay doğrudan dinlenir
  useEffect(() => {
    const cover = coverRef.current;
    if (!cover) return;
    let lastZoom = 0;
    const onWheel = (e: WheelEvent) => {
      const { scale, x, y } = zoomRef.current;
      const delta = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
      if (!delta) return;
      // Kitap zaten tam boydayken aşağı çevirmek sayfayı kaydırır; uzaklaştırmanın devamıysa kaydırmaz
      if (scale === 1 && delta > 0 && !e.ctrlKey && e.timeStamp - lastZoom > 300) return;
      e.preventDefault();
      e.stopPropagation();
      lastZoom = e.timeStamp;
      const speed = e.ctrlKey ? 0.01 : 0.002; // iki parmakla sıkıştırma küçük değerler gönderir
      const raw = scale * Math.exp(-Math.max(-120, Math.min(120, delta)) * speed);
      const next = raw < 1.02 ? 1 : Math.min(MAX_ZOOM, raw);
      const rect = windowRef.current!.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      applyZoom(next, px - ((px - x) / scale) * next, py - ((py - y) / scale) * next, true);
    };
    cover.addEventListener('wheel', onWheel, { passive: false });
    return () => cover.removeEventListener('wheel', onWheel);
  }, [applyZoom]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (turn || e.button !== 0) return;
    // Fareyle, tıklanmış ayetin üstünde sürüklemek metni seçer (AyahTools); başka her yerde sayfayı çevirir, yakınken kitabı kaydırır
    const ayah = e.pointerType === 'mouse' ? (e.target as Element).closest<HTMLElement>('[data-ayet]')?.dataset.ayet : undefined;
    if (ayah && ayah === e.currentTarget.dataset.marked) return;
    if (zoomed) {
      pan.current = { x: e.clientX - zoom.x, y: e.clientY - zoom.y };
      e.currentTarget.setPointerCapture(e.pointerId);
      setPanning(true);
      return;
    }
    drag.current = { x: e.clientX, toRight: false, turn: null };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pan.current) {
      applyZoom(zoomRef.current.scale, e.clientX - pan.current.x, e.clientY - pan.current.y);
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (!d.turn && e.buttons === 0) { drag.current = null; return; } // düğme kitabın dışında bırakılmış
    const dx = e.clientX - d.x;
    if (!d.turn) {
      if (Math.abs(dx) < 8) return;
      // Sağa çekmek sonraki sayfayı, sola çekmek önceki sayfayı açar
      d.toRight = dx > 0;
      d.turn = begin(current + (d.toRight ? step : -step));
      if (!d.turn) { drag.current = null; return; }
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const distance = (d.toRight ? dx : -dx) / (bookWidth * 0.8);
    paint(Math.min(0.98, Math.max(0, distance)), d.turn);
  };
  const onPointerEnd = () => {
    if (pan.current) {
      pan.current = null;
      setPanning(false);
      return;
    }
    const t = drag.current?.turn;
    drag.current = null;
    if (!t) return;
    const complete = progress.current > 0.2;
    if (complete) onPageChange(t.to);
    settle(t, complete);
  };

  // Yakınlaştırınca katman bırakılır ki yazı yeni boyunda çizilsin
  const sharp = sharpStyles();
  const face = (p: number, side: 'left' | 'right') => {
    return (
      <div style={zoomed ? { ...sharp.outer, willChange: 'auto' } : sharp.outer}>
        <div style={sharp.inner}>
          <div className={`mushaf-paper mushaf-page-${side} absolute inset-0 overflow-hidden`}>
            {p >= 1 && p <= lastPage && renderPage(p, w, h)}
          </div>
        </div>
      </div>
    );
  };

  // Yaprak dönerken altta kalan sayfalar; yaprağın yüzleri gizli durur, dilimlere kopyalanır
  let visible = double ? [current, current + 1] : [current];
  let faces: number[] = [];
  if (turn) {
    const { from, to, forward } = turn;
    const { front, back } = turnFaces(turn, double);
    visible = double ? (forward ? [from, to + 1] : [to, from + 1]) : [forward ? to : from];
    faces = double ? [front, back] : [front];
  }
  const mounted = [...new Set([...visible, ...faces, ...warmPages])].filter(p => p >= 1 && p <= lastPage + 1).sort((a, b) => a - b);
  const leafOnRight = double && !!turn && !turn.forward;

  // Alttaki kâğıt destesi iki yanda eşit kalınlıkta görünür
  const { board, stack } = frameOf(double);
  const edge = Math.round(stack * 0.5);

  // Sonraki: açık sayfalardan sonra başlayan ilk sure. Önceki: açık sayfalardan önce başlayan son sure
  const nextChapter = chapters.find(p => p >= target + step);
  const previousChapter = [...chapters].reverse().find(p => p < target);

  const label = double ? `${current}–${Math.min(current + 1, lastPage)}` : `${current}`;
  const muted = isDark ? 'text-gray-400' : 'text-gray-700';

  return (
    <div ref={stageRef} className="w-full min-w-0">
      {w > 0 && (
        <div ref={bookRef} className="relative mx-auto" style={{ width: bookWidth + (board + stack) * 2 }}>
        <div ref={groundRef} aria-hidden="true" className="mushaf-ground" style={{ top: 0, left: 0, width: '100%', height: h + board * 2 }} />
        <div
          ref={coverRef}
          role="group"
          aria-roledescription="kitap"
          aria-label={`Mushaf, sayfa ${label}`}
          className={`mushaf-cover ${double ? 'mushaf-cover-double' : ''} ${turn ? 'mushaf-turning' : ''} ${cover ? 'invisible' : ''} relative select-none ${zoomed ? (panning ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
          style={{ width: bookWidth + (board + stack) * 2, height: h + board * 2, padding: `${board}px ${board + stack}px`, touchAction: zoomed ? 'none' : 'pan-y' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onDragStart={e => e.preventDefault()}
        >
          <div aria-hidden="true" className="mushaf-stack" style={{ top: board, bottom: board, left: board + stack - edge, right: board + stack - edge }} />
          {/* Yakınken taşan kısım gizlenir; tam boyda dönen yaprak çerçeveden taşabilir */}
          <div ref={windowRef} className={`relative ${turn && !zoomed ? '' : 'overflow-hidden'}`}>
            <div
              className={!zoom.smooth ? '' : 'transition-transform duration-200 ease-out motion-reduce:transition-none'}
              style={{ transformOrigin: '0 0', transform: zoomed ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` : 'none' }}
            >
              <div className="relative" style={{ width: bookWidth, height: h }}>
                {/* Tek sayfada cilt sağdadır */}
                {mounted.map(p => {
                  const side = double && p % 2 === 1 ? 'right' : 'left';
                  const isVisible = visible.includes(p);
                  return (
                    <div
                      key={p}
                      ref={el => { if (el) pageEls.current.set(p, el); else pageEls.current.delete(p); }}
                      aria-hidden={!isVisible}
                      className={`absolute top-0 ${isVisible ? '' : 'invisible pointer-events-none'}`}
                      style={{ width: w, height: h, left: side === 'right' ? w : 0 }}
                    >
                      {face(p, side)}
                    </div>
                  );
                })}
                <div aria-hidden="true" className="absolute inset-0 z-10 pointer-events-none" style={{ perspective: 2400 }}>
                  <div ref={meltRef} className="mushaf-leaf absolute top-0" style={{ left: w, width: 0, height: h }} />
                </div>
                {turn && (
                  <>
                    <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none">
                      <div ref={nearShadowRef} className={`mushaf-shadow ${leafOnRight ? 'mushaf-shadow-right' : 'mushaf-shadow-left'}`} style={{ width: w * 0.4, left: leafOnRight ? w : w * 0.6 }} />
                      {double && <div ref={farShadowRef} className={`mushaf-shadow ${leafOnRight ? 'mushaf-shadow-left' : 'mushaf-shadow-right'}`} style={{ width: w * 0.4, left: leafOnRight ? w * 0.6 : w }} />}
                    </div>
                    {/* Üç boyutlu sahne yalnızca yaprak içindir; alttaki sayfaların yazısı net kalır */}
                    <div aria-hidden="true" className="absolute inset-0 z-10 pointer-events-none" style={{ perspective: 2400 }}>
                      <div ref={leafRef} className="mushaf-leaf absolute top-0" style={{ left: w, width: 0, height: h, transformStyle: 'preserve-3d' }} />
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
          {overlay}
        </div>
        <div ref={sceneRef} aria-hidden="true" className="mushaf-leaf absolute inset-0 z-10 pointer-events-none" />
        </div>
      )}

      <nav aria-label="Mushaf sayfaları" className={`mt-4 flex items-center justify-center gap-1 sm:gap-6 ${muted}`}>
        {/* Mushaf sağdan sola okunur: sonraki sayfa ve sure soldadır */}
        <button type="button" aria-label="Sonraki sure" title="Sonraki sure" {...hold('nextChapter', () => nextChapter && onPageChange(nextChapter))} disabled={!nextChapter} className="mushaf-pager">
          <ChevronsLeft size={18} />
        </button>
        <button type="button" {...hold('next', () => go(1))} disabled={target + step > lastPage} className="mushaf-pager">
          <ChevronLeft size={18} /> Sonraki
        </button>
        <label className="flex items-center gap-1 sm:gap-2 text-sm whitespace-nowrap">
          <span className="sr-only">Sayfa</span>
          <input
            key={page}
            type="number"
            min={1}
            max={lastPage}
            defaultValue={page}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            onBlur={e => {
              const p = Math.min(lastPage, Math.max(1, Math.floor(Number(e.currentTarget.value)) || 1));
              e.currentTarget.value = String(p);
              if (p !== page) onPageChange(p);
            }}
            className={`w-14 sm:w-16 h-control rounded-lg border text-center tabular-nums ${isDark ? 'bg-transparent border-white/10 text-white' : 'bg-white/60 border-gray-200 text-gray-900'}`}
          />
          / {lastPage}
        </label>
        <button type="button" {...hold('previous', () => go(-1))} disabled={target - step < 1} className="mushaf-pager">
          Önceki <ChevronRight size={18} />
        </button>
        <button type="button" aria-label="Önceki sure" title="Önceki sure" {...hold('previousChapter', () => previousChapter && onPageChange(previousChapter))} disabled={!previousChapter} className="mushaf-pager">
          <ChevronsRight size={18} />
        </button>
      </nav>
    </div>
  );
};

export default FlipBook;
