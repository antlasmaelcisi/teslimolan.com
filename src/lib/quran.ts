/*
 * Sitenin kendi mushafı (src/data/mushaf.txt) ve bu metinden yapılan sayımlar.
 * Dosya, Tanzil Uthmani metninden hazırlandı; FIXES listesindeki kelimelerin yazımı düzeltildi ve
 * 9:128-129 çıkarıldı. Düzeltilen kelimeler sayfada işaretlidir. Sayılar koda yazılmaz, her
 * seferinde metinden hesaplanır. Dosya biçimi: "#sure|Arapça ad|blogdaki ad|satırlar" (bkz. layout.ts), ardından
 * "ayet|sayfa|metin"; ayet 0, sure başındaki numarasız Besmeledir. Dosyadaki sayfa 604 sayfalık basımın
 * sayfasıdır ve kullanılmaz: bu mushafın sayfalarını layout.ts dizer.
 */
import mushafUrl from '../data/mushaf.txt?url';
import { paginate } from './layout';

export interface Verse {
  kind: 'verse' | 'basmala'; // basmala: sure başındaki numarasız Besmele
  sura: number;
  ayah: number; // numarasız Besmele için 0
  text: string;
  page: number; // ilk kelimesinin sayfası
  breaks?: { token: number; page: number }[]; // ayet sayfa sonunda bölünmüşse devamı
  original?: string; // yazımı düzeltilen ayetin önceki hali
  fixed?: Map<number, Fix>; // düzeltilen kelimelerin sırası
}

export interface Sura {
  number: number;
  name: string;
  latin: string; // blogdaki adı (gelenektekinden farklı olabilir: Berâe, Benî İsrail)
  page: number;
  lines: string; // satırlardaki kelime sayıları (layout.ts)
  verses: Verse[]; // varsa numarasız Besmele en başta
}

// Yalnızca yazılı harfler: hareke, şedde, hançer elif (U+0670) ve uzatma çizgisi harf değildir
const isLetter = (ch: string) => /\p{Lo}/u.test(ch);

export const lettersOnly = (text: string) => Array.from(text).filter(isLetter).join('');

export interface LetterWord {
  lead: string; // ilk harften önceki işaretler (durak işareti gibi)
  letters: string[]; // her harf, üzerindeki işaretlerle
}

// Kelime içinde kendi harfi olmayan hemze (ـٔ). Yalnızca Elif sayımında harf yerine geçer.
const LOOSE_HAMZA = /^ـ?\p{M}*\u0654/u;
export const isLooseHamza = (unit: string) => !isLetter(unit[0]);

// Metni kelimelere, kelimeleri harflere ayırır; işaretler ait oldukları harfle birlikte kalır
export function splitLetters(text: string): LetterWord[] {
  return text.split(' ').filter(Boolean).map(word => {
    const letters: string[] = [];
    let lead = '';
    const chars = Array.from(word);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const startsHamza = ch === 'ـ' ? LOOSE_HAMZA.test(chars.slice(i).join('')) : ch === '\u0654' && !letters[letters.length - 1]?.startsWith('ـ');
      if (isLetter(ch) || (letters.length && startsHamza)) letters.push(ch);
      else if (letters.length) letters[letters.length - 1] += ch;
      else lead += ch;
    }
    return { lead, letters };
  });
}

// Blogun tablolarında "ma" sonraki kelimeye bitişik yazılır: مالم (96:5), ومايسطرون (68:1)
const isJoinedToNext = (word: string) => /^و?ما$/.test(lettersOnly(word));

// Metni kelimelere ayırır. joined: blogdaki gibi bitişik sayılanları tek kelime yapar.
export function splitWords(text: string, joined = true): string[] {
  const words: string[] = [];
  for (const token of text.split(' ').filter(Boolean)) {
    const previous = words[words.length - 1];
    const isMark = !lettersOnly(token); // durak işaretleri kelime değildir
    const isJoined = joined && previous !== undefined &&
      isJoinedToNext(previous);
    if (previous !== undefined && (isMark || isJoined)) words[words.length - 1] += ` ${token}`;
    else words.push(token);
  }
  return words;
}

function parse(file: string): Sura[] {
  const quran: Sura[] = [];
  file.split(/\r?\n/).filter(Boolean).forEach(line => {
    const [head, ...rest] = line.split('|');
    if (head.startsWith('#')) {
      quran.push({ number: Number(head.slice(1)), name: rest[0], latin: rest[1], lines: rest[2], page: 0, verses: [] });
      return;
    }
    const sura = quran[quran.length - 1];
    const ayah = Number(head);
    sura.verses.push({ kind: ayah ? 'verse' : 'basmala', sura: sura.number, ayah, text: rest[1], page: 0 });
  });
  return quran;
}

export interface Fix { sura: number; ayah: number; from: string; to: string; reason: string }

// Yalnızca Reşad Halife'nin kitabında ("Mucizenin Görsel Sunumu") böyle yazılmış kelimeler. Başka kaynağa (submission.org dahil)
// dayanan düzeltme eklenmez; mushaf onun sayısıyla uyuşmuyorsa metin değişmez, fark söylenir.
const NUN = "Reşad Halife'nin kitabında (s. 91) iki Nun ile “نون” yazılıdır.";
const SIN = "Reşad Halife'nin kitabında (s. 99) Sin ile yazılıdır ve Sad sayılmamıştır.";
export const FIXES: Fix[] = [
  { sura: 7, ayah: 69, from: 'بَصْۜطَةًۭ', to: 'بَسْطَةًۭ', reason: SIN },
  { sura: 68, ayah: 1, from: 'نٓ', to: 'نُونْ', reason: NUN },
];

// Dosyadaki düzeltilmiş kelimeleri işaretler, ayetin düzeltmeden önceki halini de saklar
function markFixes(quran: Sura[]): Sura[] {
  FIXES.forEach(fix => {
    const verse = quran[fix.sura - 1].verses.find(v => v.ayah === fix.ayah)!;
    (verse.fixed ??= new Map()).set(verse.text.split(' ').indexOf(fix.to), fix);
    verse.original = (verse.original ?? verse.text).split(' ').map(w => (w === fix.to ? fix.from : w)).join(' ');
  });
  return quran;
}

// Düzeltme yapılmamış metin: “düzeltmesiz sayı” bundan hesaplanır
export const withoutFixes = (quran: Sura[]): Sura[] =>
  quran.map(s => ({ ...s, verses: s.verses.map(v => (v.original ? { ...v, text: v.original, fixed: undefined } : v)) }));

let cache: Promise<Sura[]> | null = null;

export function loadQuran(): Promise<Sura[]> {
  if (!cache) {
    cache = fetch(mushafUrl)
      .then(res => {
        if (!res.ok) throw new Error(`Kuran metni alınamadı: ${res.status}`);
        return res.text();
      })
      .then(file => paginate(markFixes(parse(file))));
    cache.catch(() => { cache = null; }); // hata olursa yeniden denenebilsin
  }
  return cache;
}

export const verseKey = (v: Verse) => `${v.sura}:${v.ayah}`;
