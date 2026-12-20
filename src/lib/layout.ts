/*
 * Mushafın sayfa düzeni. Her sayfa aynı yazı boyutunda en çok 13 eşit satırdır; ayet sayfa sonunda bölünebilir.
 * Satırların nerede bittiği mushaf.txt'de yazılıdır (sure satırının son alanı: her satırdaki kelime sayısı,
 * 36'lık tabanda; sondaki nokta "son satır kısa, ortala" demektir). Kelimeler Noto Sans Arabic ile bir kez
 * ölçülüp LINE_EM genişliğe bölünmüştür; böylece her cihazda aynı sayfada aynı satırlar durur.
 */
import type { Sura, Verse } from './quran';

export const LINES = 13;
export const LINE_EM = 20; // satır genişliği (yazı boyutunun katı)
const REMARK_LINES = 2; // Sure 9'un sonundaki açıklama

// Ayetin bir satıra düşen kelimeleri; to ayetin sonuysa ardından ayet numarası gelir
export interface Part { verse: Verse; from: number; to: number }
export interface Line { kind: 'head' | 'text' | 'remark'; sura: Sura; parts: Part[]; center?: boolean; short?: boolean } // short: surenin kısa son satırı, sağa yaslanır

const layouts = new WeakMap<Sura[], Line[][]>();
export const layoutOf = (quran: Sura[]) => layouts.get(quran)!;

// Ayetteki bir kelimenin bulunduğu sayfa
export const pageAt = (v: Verse, token: number) => {
  let page = v.page;
  v.breaks?.forEach(b => { if (token >= b.token) page = b.page; });
  return page;
};

// Satırları sayfalara dizer; ayet ve surelerin sayfalarını yazar
export function paginate(quran: Sura[]) {
  const pages: Line[][] = [[]];
  let used = 0;
  const open = () => { pages.push([]); used = 0; };
  const put = (line: Line, size = 1) => {
    if (used + size > LINES) open();
    pages[pages.length - 1].push(line);
    used += size;
    line.parts.forEach(({ verse, from }) => {
      if (from === 0) verse.page = pages.length;
      else if (pageAt(verse, from) !== pages.length) (verse.breaks ??= []).push({ token: from, page: pages.length });
    });
  };
  quran.forEach(sura => {
    // Kendi satırında duran Besmele: 1:1 ya da numarasız Besmele
    const hasLone = sura.number === 1 || sura.verses[0].kind === 'basmala';
    const verses = hasLone ? sura.verses.slice(1) : sura.verses;
    // Fatiha tek başına durur; başlık da ardından gelecek ilk satırdan ayrılmaz
    if (sura.number === 2 || used + (hasLone ? 3 : 2) > LINES) open();
    put({ kind: 'head', sura, parts: [] });
    sura.page = pages.length;
    const whole = (verse: Verse): Part => ({ verse, from: 0, to: verse.text.split(' ').length });
    if (hasLone) put({ kind: 'text', sura, center: true, parts: [whole(sura.verses[0])] });
    const words = verses.map(whole);
    const isShort = sura.lines.endsWith('.');
    const sizes = Array.from(sura.lines.replace('.', '')).map(c => parseInt(c, 36));
    let at = 0;
    let token = 0;
    sizes.forEach((size, i) => {
      const parts: Part[] = [];
      for (let left = size; left > 0;) {
        const { verse, to } = words[at];
        const take = Math.min(left, to - token);
        parts.push({ verse, from: token, to: token + take });
        left -= take;
        token += take;
        if (token === to) { at++; token = 0; }
      }
      put({ kind: 'text', sura, parts, short: isShort && i === sizes.length - 1 });
    });
    if (at !== words.length) throw new Error(`Sure ${sura.number}: satır tablosu metinle uyuşmuyor`);
    if (sura.number === 9) put({ kind: 'remark', sura, parts: [] }, REMARK_LINES);
  });
  layouts.set(quran, pages);
  return quran;
}
