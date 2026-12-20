import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Info, X } from 'lucide-react';
import FlipBook from './FlipBook';
import MushafPage from './MushafPage';
import { CLAIMS, Claim, countClaim } from '../lib/claims';
import { FIXES, loadQuran, Sura } from '../lib/quran';

// "KURAN: MUCİZENİN GÖRSEL SUNUMU" yazısındaki maddeleri gerçek metin üzerinde gösteren mushaf.
// Adres: /mushaf?madde=1&sayfa=1 (yazıdaki düğmeler doğrudan bir maddeye bağlanabilir)
const BLOG = { title: 'KURAN: MUCİZENİN GÖRSEL SUNUMU', path: '/kuran-mucizenin-gorsel-sunumu' };

const LAST_PAGE = 604;
const FONT_URL = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400&display=swap';

// Sayfa adreste yoksa (null), maddenin sayımının başladığı sayfa açılır
const readParams = () => {
  const q = new URLSearchParams(window.location.search);
  const claim = CLAIMS.find(c => c.id === Number(q.get('madde'))) ?? CLAIMS[0];
  const page = Math.floor(Number(q.get('sayfa')));
  return { claim: claim.id, page: page >= 1 && page <= LAST_PAGE ? page : null };
};

const Source = ({ className }: { className: string }) => (
  <p className={`text-xs ${className}`}>
    Bu mushaf, <a className="underline" href="https://tanzil.net" target="_blank" rel="noopener noreferrer">Tanzil</a> Uthmani metninden hazırlanmış ve değiştirilmiştir:
    altı noktalı {FIXES.length} kelimenin yazımı <a className="underline" href="https://submission.org/QI" target="_blank" rel="noopener noreferrer">submission.org</a>'a göre düzeltilmiş, 9:128-129 çıkarılmıştır.
  </p>
);

const Mushaf = ({ isDark, isGlass }: { isDark: boolean; isGlass: boolean }) => {
  const [quran, setQuran] = useState<Sura[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [claimId, setClaimId] = useState(() => readParams().claim);
  const [chosenPage, setPage] = useState(() => readParams().page);

  const claim = CLAIMS.find(c => c.id === claimId)!;
  const result = useMemo(() => (quran ? countClaim(claim, quran) : null), [quran, claim]);
  const page = chosenPage ?? result?.pages[0] ?? 1;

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
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const go = useCallback((nextPage: number, nextClaim: number) => {
    setPage(nextPage);
    setClaimId(nextClaim);
    window.history.replaceState({}, '', `/mushaf?madde=${nextClaim}&sayfa=${nextPage}`);
  }, []);
  const changePage = useCallback((p: number) => go(p, claimId), [go, claimId]);

  // Dar ekranda kitap maddelerin altında kalır; madde seçilince kitaba kaydır
  const bookRef = useRef<HTMLDivElement>(null);
  const selectClaim = (c: Claim) => {
    go(countClaim(c, quran!).pages[0], c.id);
    if (window.innerWidth < 1024) requestAnimationFrame(() => bookRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };

  // Seçili madde listede görünür kalsın
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const card = list?.querySelector<HTMLElement>('[data-selected]');
    if (!list || !card) return;
    const top = card.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + card.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top;
  }, [claimId, quran]);

  // Önceki / sonraki işaretli sayfa; açık olan iki sayfa birlikte atlanır
  const jump = (step: 1 | -1) => {
    if (!result) return;
    const isDouble = (bookRef.current?.clientWidth ?? 0) >= 600;
    const leaf = (p: number) => (isDouble ? Math.ceil(p / 2) : p);
    const pages = [...result.pages].sort((a, b) => a - b);
    const next = step > 0 ? pages.find(p => leaf(p) > leaf(page)) : pages.reverse().find(p => leaf(p) < leaf(page));
    if (next) changePage(next);
  };

  const renderPage = useCallback(
    (p: number, width: number, height: number) =>
      quran && result && (
        <MushafPage quran={quran} page={p} claimId={claimId} width={width} height={height} verses={result.verses} suras={result.suras} zoom={result.zoom} />
      ),
    [quran, result, claimId],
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
  const matches = result.total === claim.expected;
  const gap = (total: number) => {
    const d = Math.round((total - claim.expected) * 100) / 100;
    return d ? `fark ${d > 0 ? '+' : '−'}${Math.abs(d)}` : 'fark yok';
  };

  const details = (
    <div className="px-5 pb-4 space-y-3">
      {!claim.info && (
        <>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className={`text-2xl font-bold tabular-nums tracking-tight ${strong}`}>{result.total}</span>
            <span className={`text-sm ${muted}`}>{claim.unit}{result.total % 19 === 0 && ` (19×${result.total / 19})`}</span>
          </div>
          <p className={`flex items-center gap-1 text-sm font-medium ${matches ? (isDark ? 'text-[#34c759]' : 'text-[#1F7144]') : 'text-[#ff3b30]'}`}>
            {matches ? <Check size={16} className="shrink-0" /> : <X size={16} className="shrink-0" />}
            {matches ? 'Blogdaki sayıyla aynı' : `Blogdaki sayı ${claim.expected} (${gap(result.total)})`}
          </p>
          {result.unfixed !== undefined && (
            <p className={`text-sm ${muted}`}>Yazım düzeltilmeseydi {result.unfixed} ({gap(result.unfixed)})</p>
          )}
        </>
      )}
      {result.rows.length > 0 && (
        <dl className={`text-sm tabular-nums ${strong}`}>
          {result.rows.map(row => (
            <div key={row.label} className="flex items-center justify-between gap-3 py-1">
              <dt>{row.label}</dt>
              <dd className="text-right">{row.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {result.fixes.length > 0 && (
        <div className={`text-sm ${strong}`}>
          <p className="font-bold">Düzeltilen yazım</p>
          <ul>
            {result.fixes.map((fix, i) => (
              <li key={i} className="py-2">
                <button type="button" className="w-full text-left" onClick={() => changePage(quran[fix.sura - 1].verses.find(v => v.ayah === fix.ayah)!.page)}>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="underline tabular-nums">{fix.sura}:{fix.ayah}</span>
                    <span dir="rtl" lang="ar" className="mushaf-fix-word"><s className={muted}>{fix.from}</s> ← {fix.to}</span>
                  </span>
                  <span className={`block text-xs leading-relaxed ${muted}`}>{fix.reason}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {claim.note && (
        <p className={`flex gap-2 text-xs leading-relaxed ${muted}`}>
          <Info size={16} className="shrink-0" />
          <span>
            {claim.note}
            {claim.source && <> <a className="underline" href={claim.source} target="_blank" rel="noopener noreferrer">Kaynak: submission.org</a></>}
          </span>
        </p>
      )}
      {result.running && (
        <p className={`text-xs leading-relaxed ${muted}`}>Ayet sonundaki küçük sayı, oraya kadarki toplamdır. Bir harfin sıra numarası, üzerine gelince ya da dokununca görünür.</p>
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
    <div className="flex flex-col lg:flex-row gap-6 lg:gap-10 lg:items-start">
      <aside className="lg:w-80 shrink-0 space-y-4">
        <a href={BLOG.path} className={`block ${card} px-5 py-4 text-base font-bold tracking-tight ${strong}`}>{BLOG.title}</a>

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

        <div ref={listRef} data-lenis-prevent className="hidden lg:block space-y-3 overflow-y-auto overscroll-contain max-h-[calc(100vh-15rem)] min-h-80 pr-2 -mr-2" role="group" aria-label="Sayımı gösterilecek madde">
          {CLAIMS.map(c => (
            <div key={c.id} data-selected={c.id === claimId ? '' : undefined} className={`${card} overflow-hidden transition-colors duration-300 ${c.id === claimId ? 'mushaf-claim-selected' : ''}`}>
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
        <Source className={`hidden lg:block px-1 ${isDark ? 'text-gray-400' : 'text-gray-600'}`} />
      </aside>

      <div ref={bookRef} className="flex-1 min-w-0 scroll-mt-20">
        <FlipBook page={page} lastPage={LAST_PAGE} onPageChange={changePage} renderPage={renderPage} isDark={isDark} zoomKey={claimId} />
        <Source className={`lg:hidden mt-4 text-center ${isDark ? 'text-gray-400' : 'text-gray-600'}`} />
      </div>
    </div>
  );
};

export default Mushaf;
