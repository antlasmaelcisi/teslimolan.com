import React, { useEffect, useRef, useState } from 'react';

/*
 * Kitaptaki ayetlerin fosforu ve kopyalanması. İmlecin altındaki ayet saydam, tıklanan ayet daha dolgun bir camla çizilir.
 * Metin ancak ayet tıklandıktan sonra seçilebilir: o ayetin üstünde sürüklemek harf, kelime ya da ayetin tamamını seçer.
 * Başka her yerde sürüklemek sayfayı çevirir (FlipBook).
 * Ctrl+C seçilen metni, seçim yoksa tıklanan ayetin tamamını kopyalar.
 * Kitabın (.mushaf-cover) içinde durur ve olayları ondan dinler; sayfalar bu yüzden yeniden çizilmez.
 */

const ayahOf = (node: Node | null) => (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>('.mushaf-cover [data-ayet]') ?? null;
const MOVED = 5; // px: basılan yerden bu kadar uzaklaşan hareket tıklama değildir

// Kitapta seçili alan; seçim yoksa ya da kitabın dışındaysa null
const rangeInBook = () => {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  return ayahOf(selection.anchorNode) || ayahOf(selection.focusNode) ? selection.getRangeAt(0) : null;
};

// Ayetlerin metni: satır sonları boşluk olur, her ayet kendi satırında durur; ayet numaraları metne katılmaz
const textOf = (parts: Iterable<HTMLElement>, range?: Range) => {
  const verses = new Map<string, string>();
  for (const part of parts) {
    const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
    let text = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement!.closest('.mushaf-ayah') || (range && !range.intersectsNode(node))) continue;
      const from = range?.startContainer === node ? range.startOffset : 0;
      const to = range?.endContainer === node ? range.endOffset : undefined;
      text += node.textContent!.slice(from, to);
    }
    const key = part.dataset.ayet!;
    verses.set(key, `${verses.get(key) ?? ''} ${text}`);
  }
  return Array.from(verses.values(), v => v.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
};

// Alt satırın altıgenleri üstteki satıra taşar: tıklanan ayetin alanına giren kısımları kesilir.
// Uzaklıklar altıgenin ortasından ölçülür ve o anki büyüklüğüne (--hex-size) bölünür; altıgen büyüyüp küçülürken kesik yerinde kalır.
// Önce hepsi ölçülür, sonra yalnızca değişen kesikler yazılır.
const trimHexes = (book: HTMLElement, marked: string | null) => {
  const cuts = new Map<SVGElement, string>();
  const papers = new Map<HTMLElement, DOMRect[]>(); // ayetin sayfaları ve oradaki satırları
  if (marked) book.querySelectorAll<HTMLElement>(`[data-ayet="${marked}"]`).forEach(part => {
    if (part.closest('.mushaf-leaf')) return; // dönen yaprak sayfanın kopyasıdır, kesiği de onunla gelir
    const paper = part.closest<HTMLElement>('.mushaf-paper')!;
    papers.set(paper, [...(papers.get(paper) ?? []), part.getBoundingClientRect()]);
  });
  papers.forEach((bands, paper) => {
    const zoom = paper.getBoundingClientRect().width / paper.offsetWidth;
    paper.querySelectorAll<SVGElement>('.mushaf-hex').forEach(hex => {
      const box = hex.getBoundingClientRect();
      const middle = (box.top + box.bottom) / 2;
      // Ortası alanın üst yarısında ya da üstünde olan altıgen, ayetin kendi satırınındır
      const band = bands.find(b => box.top < b.bottom && middle > (b.top + b.bottom) / 2 && box.right > b.left && box.left < b.right);
      if (!band) return;
      const center = (box.left + box.right) / 2;
      const at = (distance: number) => `calc(50% + ${(distance / zoom).toFixed(2)}px / var(--hex-size))`;
      const from = band.left <= box.left ? '-100%' : at(band.left - center);
      const to = band.right >= box.right ? '200%' : at(band.right - center);
      const cut = at(band.bottom - middle);
      cuts.set(hex, `polygon(-100% -100%, ${from} -100%, ${from} ${cut}, ${to} ${cut}, ${to} -100%, 200% -100%, 200% 200%, -100% 200%)`);
    });
  });
  book.querySelectorAll<SVGElement>('.mushaf-hex[data-cut]').forEach(hex => {
    if (cuts.has(hex) || hex.closest('.mushaf-leaf')) return;
    hex.style.removeProperty('clip-path');
    delete hex.dataset.cut;
  });
  cuts.forEach((path, hex) => {
    if (hex.dataset.cut === path) return;
    hex.dataset.cut = path;
    hex.style.setProperty('clip-path', path);
  });
};

// Eklenenler arasında altıgen ya da ayet var mı; dönen yaprağın kopyaları sayılmaz
const bringsHexes = (changes: MutationRecord[]) => changes.some(({ target, addedNodes }) =>
  !(target as Element).closest('.mushaf-leaf') && Array.from(addedNodes).some(n =>
    n instanceof Element && !n.matches('.mushaf-leaf') && (n.matches('.mushaf-hex, [data-ayet]') || !!n.querySelector('.mushaf-hex, [data-ayet]'))));

interface AyahToolsProps {
  openPages: number[];
  textOfAyah: (key: string) => string; // ayetin tamamı: ayet iki sayfaya bölünmüşse öbür sayfadaki bölümü de
}

const AyahTools = ({ openPages, textOfAyah }: AyahToolsProps) => {
  const root = useRef<HTMLDivElement>(null);
  const [marked, setMarked] = useState<string | null>(null);

  useEffect(() => {
    const book = root.current!.closest<HTMLElement>('.mushaf-cover')!;
    const hover = (part?: HTMLElement | null) => {
      if (part?.hasAttribute('data-fosfor')) return;
      book.querySelectorAll('[data-fosfor]').forEach(el => el.removeAttribute('data-fosfor'));
      if (part) book.querySelectorAll(`[data-ayet="${part.dataset.ayet}"]`).forEach(el => el.setAttribute('data-fosfor', ''));
    };
    const onOver = (e: PointerEvent) => { if (e.pointerType === 'mouse' && !e.buttons) hover(ayahOf(e.target as Node)); };
    const onLeave = () => hover();
    let down = { x: 0, y: 0 };
    let hadRange = false; // seçimi kaldırmak için yapılan tıklama ayetin işaretini kaldırmaz
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
      hadRange = !!rangeInBook();
      // Eski seçimin üstüne basınca tarayıcı onu taşımaya kalkar; yeni seçim baştan başlasın
      if (hadRange && e.pointerType === 'mouse' && e.button === 0 && !e.shiftKey) window.getSelection()!.removeAllRanges();
    };
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest('[data-hex], button') || rangeInBook() || Math.hypot(e.clientX - down.x, e.clientY - down.y) > MOVED) return;
      const key = ayahOf(e.target as Node)?.dataset.ayet ?? null;
      setMarked(old => (old === key && !hadRange ? null : key));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (rangeInBook()) window.getSelection()!.removeAllRanges();
      setMarked(null);
    };
    const onSelect = () => { book.toggleAttribute('data-secim', !!rangeInBook()); };
    book.addEventListener('pointerover', onOver);
    book.addEventListener('pointerleave', onLeave);
    book.addEventListener('pointerdown', onDown);
    book.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    document.addEventListener('selectionchange', onSelect);
    return () => {
      hover();
      book.removeEventListener('pointerover', onOver);
      book.removeEventListener('pointerleave', onLeave);
      book.removeEventListener('pointerdown', onDown);
      book.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('selectionchange', onSelect);
    };
  }, []);

  // Kitap, tıklanmış ayetin üstündeki sürüklemeyi seçime bırakır (FlipBook)
  useEffect(() => {
    const book = root.current!.closest<HTMLElement>('.mushaf-cover')!;
    if (marked) book.dataset.marked = marked;
    else delete book.dataset.marked;
    trimHexes(book, marked);
    if (!marked) return;
    // Sayım yeni altıgen ekleyince, sayfa değişince ya da kitabın boyutu değişince yeniden kesilir
    const changes = new MutationObserver(records => { if (bringsHexes(records)) trimHexes(book, marked); });
    const size = new ResizeObserver(() => trimHexes(book, marked));
    changes.observe(book, { childList: true, subtree: true });
    size.observe(book);
    return () => { changes.disconnect(); size.disconnect(); };
  }, [marked]);

  // Sayfa değişince seçim kalkar
  const pages = openPages.join();
  useEffect(() => { if (rangeInBook()) window.getSelection()!.removeAllRanges(); }, [pages]);

  useEffect(() => {
    const onCopy = (e: ClipboardEvent) => {
      const range = rangeInBook();
      // Başka yerde seçim varsa ya da bir kutuya yazılıyorsa karışılmaz
      if (!range && (!marked || !window.getSelection()?.isCollapsed || (e.target as Element).closest?.('input, textarea, [contenteditable="true"]'))) return;
      const parts = Array.from(root.current!.closest<HTMLElement>('.mushaf-cover')!.querySelectorAll<HTMLElement>('[aria-hidden="false"] [data-ayet]')) as HTMLElement[];
      const copy = range ? textOf(parts.filter(part => range.intersectsNode(part)), range) : textOfAyah(marked!);
      if (!copy) return;
      e.clipboardData?.setData('text/plain', copy);
      e.preventDefault();
    };
    document.addEventListener('copy', onCopy);
    return () => document.removeEventListener('copy', onCopy);
  }, [marked, textOfAyah]);

  return (
    <div ref={root}>
      {marked && <style>{`[data-ayet="${marked}"] { --fosfor: var(--cam); --fosfor-kenar: var(--cam-kenar); user-select: text; -webkit-user-select: text; cursor: text; }`}</style>}
    </div>
  );
};

export default AyahTools;
