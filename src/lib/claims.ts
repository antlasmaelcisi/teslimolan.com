/*
 * "KURAN: MUCİZENİN GÖRSEL SUNUMU" yazısındaki maddelerin metinden sayımı.
 * expected: blogdaki sayı. Sayfada görünen sayı ise her zaman mushaf metninden hesaplanır;
 * ikisi farklıysa sonuç blogdakine uydurulmaz, fark olduğu gibi gösterilir.
 */
import { FIXES, Fix, isLooseHamza, lettersOnly, splitLetters, splitWords, verseKey, withoutFixes } from './quran';
import type { Sura, Verse } from './quran';

// Bir sayfada bundan çok işaret varsa numaralar birbirini örter: o zaman harfler yalnızca
// parlar, numara harfin üzerine gelince çıkar, ayet sonunda o ana kadarki toplam yazar.
export const MAX_NUMBERS = 60;

export interface Mark { n?: number; tone?: number }

// Blogdaki dörtlü renk örüntüsü: mavi, kırmızı, sarı, yeşil; sıra numarasıyla ilerler (1 mavi, 2 kırmızı … 5 yine mavi)
export const toneOf = (n: number) => (n - 1) % 4;
export interface VerseMarks {
  letters?: Map<number, Mark>; // ayetteki harf sırası
  words?: Map<number, Mark>; // ayetteki kelime sırası (boşlukla ayrılan parça)
  verse?: Mark;
  running?: number; // bu ayetin sonuna kadarki toplam
}
export interface Row { label: string; value: string }
export interface Place { label: string; page: number }
export interface Result {
  total: number;
  rows: Row[];
  verses: Map<string, VerseMarks>;
  suras: Map<number, number>;
  places: Place[];
  pages: number[]; // işaretli sayfalar, sayım sırasıyla
  zoom: boolean;
  fixes: Fix[]; // bu sayımı etkileyen yazım düzeltmeleri
  unfixed?: number; // düzeltmeler olmasaydı çıkacak sayı
  running: boolean; // numaraları sığmadığı için ara toplam gösterilen sayfası var
}
export interface Claim {
  id: number;
  text: string;
  expected: number;
  unit: string;
  note?: string;
  fixed?: number[]; // yazım düzeltmeleri bu sayımı etkileyen sureler
  source?: string; // düzeltmenin ya da sayım kuralının kaynağı
  info?: boolean; // sayım değil, metinde gösterilen bir bilgi
  count: (q: Sura[]) => Draft;
}

// Harf kümeleri. Blogun tablolarındaki gibi: ى ve ئ "Ya", ة "He" sayılır.
const LETTERS: Record<string, { name: string; chars: string }> = {
  A: { name: 'Elif', chars: 'اٱأإآء' },
  L: { name: 'Lam', chars: 'ل' },
  M: { name: 'Mim', chars: 'م' },
  R: { name: 'Ra', chars: 'ر' },
  S: { name: 'Sad', chars: 'ص' },
  Q: { name: 'Kaf', chars: 'ق' },
  N: { name: 'Nun', chars: 'ن' },
  Y: { name: 'Ya', chars: 'يىئ' },
  s: { name: 'Sin', chars: 'س' },
  H: { name: 'Ha', chars: 'ح' },
  a: { name: 'Ayn', chars: 'ع' },
  k: { name: 'Kef', chars: 'ك' },
  h: { name: 'He', chars: 'هة' },
  T: { name: 'Ta', chars: 'ط' },
};

const ABJAD: Record<string, number> = {
  ا: 1, ب: 2, ج: 3, د: 4, ه: 5, و: 6, ز: 7, ح: 8, ط: 9, ي: 10, ك: 20, ل: 30, م: 40, ن: 50, س: 60,
  ع: 70, ف: 80, ص: 90, ق: 100, ر: 200, ش: 300, ت: 400, ث: 500, خ: 600, ذ: 700, ض: 800, ظ: 900, غ: 1000,
};
const abjad = (text: string) => Array.from(lettersOnly(text)).reduce((sum, ch) => sum + (ABJAD[ch] ?? 0), 0);

// Yazımı karşılaştırmak için kelimenin yalın hali: işaretsiz, elifler tek biçimde
export const skeleton = (word: string) => lettersOnly(word).replace(/[ٱأإآ]/g, 'ا');

// Sayım sırasında işaretleri ve sıra numaralarını toplar
class Draft {
  total = 0;
  rows: Row[] = [];
  verses = new Map<string, VerseMarks>();
  suras = new Map<number, number>();
  zoom = false;
  private marked: Verse[] = [];
  private next = 1;

  constructor(private quran: Sura[]) {}

  private at(v: Verse) {
    let m = this.verses.get(verseKey(v));
    if (!m) {
      m = {};
      this.verses.set(verseKey(v), m);
      this.marked.push(v);
    }
    return m;
  }

  // Verilen ayetlerde istenen harfleri (verilmezse bütün harfleri) sayar
  letters(verses: Verse[], keys?: string) {
    const counts = new Map<string, number>();
    verses.forEach(v => {
      let i = 0;
      splitLetters(v.text).forEach(word => word.letters.forEach(letter => {
        const index = i++;
        const char = isLooseHamza(letter) ? 'ء' : letter[0];
        if (!keys && isLooseHamza(letter)) return;
        const key = keys && Array.from(keys).find(k => LETTERS[k].chars.includes(char));
        if (keys && !key) return;
        const m = this.at(v);
        (m.letters ??= new Map()).set(index, { n: this.next, tone: toneOf(this.next++) });
        m.running = this.next - 1;
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
      }));
    });
    this.total = this.next - 1;
    return counts;
  }

  // Kelime sayımı; bitişik sayılan kelimeler ve durak işaretleri tek numara alır
  words(verses: Verse[], accept?: (word: string) => boolean) {
    let found = 0;
    verses.forEach(v => {
      let token = 0;
      splitWords(v.text, !accept).forEach(word => {
        const size = word.split(' ').length;
        if (!accept || accept(word)) {
          const m = this.at(v);
          m.words ??= new Map();
          for (let i = 0; i < size; i++) m.words.set(token + i, { n: i === 0 ? this.next : undefined, tone: toneOf(this.next) });
          m.running = this.next++;
          found++;
        }
        token += size;
      });
    });
    this.total = this.next - 1;
    return found;
  }

  // Ardışık kelimelerden oluşan bir ifadeyi tek birim olarak sayar
  phrase(v: Verse, from: number, size: number) {
    const m = this.at(v);
    m.words ??= new Map();
    for (let i = 0; i < size; i++) m.words.set(from + i, { n: i === 0 ? this.next : undefined, tone: toneOf(this.next) });
    this.total = this.next++;
  }

  // Sayıma katmadan vurgular
  highlight(v: Verse, from: number, size: number) {
    const m = this.at(v);
    m.words ??= new Map();
    for (let i = 0; i < size; i++) m.words.set(from + i, { tone: toneOf(i + 1) });
  }

  countVerses(verses: Verse[]) {
    verses.forEach(v => { this.at(v).verse = { n: this.next, tone: toneOf(this.next++) }; });
    this.total = this.next - 1;
  }

  countSuras(numbers: number[]) {
    numbers.forEach(n => this.suras.set(n, this.next++));
    this.total = this.next - 1;
  }

  row(label: string, value: number | string) {
    this.rows.push({ label, value: String(value) });
    return this;
  }

  finish(): Result {
    const places: Place[] = [];
    const pages: number[] = [];
    const add = (label: string, page: number) => {
      if (!pages.includes(page)) pages.push(page);
      if (places[places.length - 1]?.label !== label) places.push({ label, page });
    };
    this.suras.forEach((_, n) => add(`Sure ${n}`, this.quran[n - 1].page));
    const byVerse = this.marked.length <= 120;
    this.marked.forEach(v => add(byVerse ? (v.ayah ? `${v.sura}:${v.ayah}` : `Sure ${v.sura} Besmelesi`) : `Sure ${v.sura}`, v.page));
    const perPage = new Map<number, number>();
    this.marked.forEach(v => {
      const m = this.verses.get(verseKey(v))!;
      perPage.set(v.page, (perPage.get(v.page) ?? 0) + (m.letters?.size ?? 0) + (m.words?.size ?? 0));
    });
    const running = !this.zoom && Array.from(perPage.values()).some(n => n > MAX_NUMBERS);
    return { fixes: [], running, total: this.total, rows: this.rows, verses: this.verses, suras: this.suras, places, pages, zoom: this.zoom };
  }
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const ayahs = (q: Sura[], sura: number, from = 0, to = Infinity) => q[sura - 1].verses.filter(v => v.ayah >= from && v.ayah <= to);
// Bütün Kuran'daki sayımlar: yalnızca numaralı ayetler
const isCounted = (v: Verse) => v.ayah > 0;
const numbered = (q: Sura[]) => q.flatMap(s => s.verses.filter(isCounted));
const factor = (n: number) => `${n}${n > 0 && n % 19 === 0 ? ` (19×${n / 19})` : ''}`;

// Başlangıç harflerinin, verilen surelerdeki geçişi (numarasız Besmele dahil, blogdaki gibi)
const initials = (suras: number[], keys: string) => (q: Sura[]) => {
  const d = new Draft(q);
  const counts = d.letters(suras.flatMap(n => ayahs(q, n)), keys);
  if (keys.length > 1) Array.from(keys).forEach(k => d.row(LETTERS[k].name, counts.get(k) ?? 0));
  return d;
};

// Aynı harflerin birden çok surede, sure sure toplamı
const perSura = (groups: { label: string; suras: number[]; keys: string }[]) => (q: Sura[]) => {
  const d = new Draft(q);
  let before = 0;
  groups.forEach(g => {
    g.suras.forEach(n => {
      d.letters(ayahs(q, n), g.keys);
    });
    d.row(g.label, factor(d.total - before));
    before = d.total;
  });
  return d;
};
const hm = (suras: number[]) => perSura(suras.map(n => ({ label: `Sure ${n}`, suras: [n], keys: 'HM' })));

const allLetters = (pick: (q: Sura[]) => Verse[], zoom = true) => (q: Sura[]) => {
  const d = new Draft(q);
  d.letters(pick(q));
  d.zoom = zoom;
  return d;
};
const allWords = (sura: number, from: number, to: number) => (q: Sura[]) => {
  const d = new Draft(q);
  d.words(ayahs(q, sura, from, to));
  const separate = ayahs(q, sura, from, to).reduce((sum, v) => sum + splitWords(v.text, false).length, 0);
  if (separate !== d.total) d.row('“ما” ayrı sayılsaydı', separate);
  return d;
};

// Besmele'nin dört kelimesinin metindeki geçişi
const NAMES: Record<string, { label: string; match: (s: string) => boolean }> = {
  ism: { label: 'İsm', match: s => /^(ب|ال)?اسم$/.test(s) },
  allah: { label: 'Allah', match: s => /^[اء]?(و|ف|ب|ت|وت)?(الله|لله)$/.test(s) },
  rahman: { label: 'Rahman', match: s => /^(ال|بال|لل)رحمن$/.test(s) },
  rahim: { label: 'Rahim', match: s => /^(ال)?رحيم(ا)?$/.test(s) },
};
const name = (key: string) => (q: Sura[]) => {
  const d = new Draft(q);
  d.words(numbered(q), w => NAMES[key].match(skeleton(w)));
  return d;
};
let nameTotals: number[] | null = null;
const basmalaCounts = (q: Sura[]) => (nameTotals ??= Object.keys(NAMES).map(k => name(k)(q).total));
const basmalaWords = (q: Sura[]) => {
  const d = new Draft(q);
  d.words(ayahs(q, 1, 1, 1));
  return d;
};

// Verilen kelime dizisinin ayetteki yeri (yoksa -1)
const findPhrase = (v: Verse, words: RegExp[]) => {
  const tokens = v.text.split(' ').map(skeleton);
  return tokens.findIndex((_, i) => words.every((w, j) => w.test(tokens[i + j] ?? '')));
};

const SETS: [string, string, number[]][] = [
  ['Elif-Lam-Mim', 'الم', [2, 3, 29, 30, 31, 32]], ['Elif-Lam-Mim-Sad', 'المص', [7]], ['Elif-Lam-Ra', 'الر', [10, 11, 12, 14, 15]],
  ['Elif-Lam-Mim-Ra', 'المر', [13]], ['Kef-He-Ya-Ayn-Sad', 'كهيعص', [19]], ['Ta-He', 'طه', [20]], ['Ta-Sin-Mim', 'طسم', [26, 28]],
  ['Ta-Sin', 'طس', [27]], ['Ya-Sin', 'يس', [36]], ['Sad', 'ص', [38]], ['Ha-Mim', 'حم', [40, 41, 42, 43, 44, 45, 46]],
  ['Ayn-Sin-Kaf', 'عسق', [42]], ['Kaf', 'ق', [50]], ['Nun', 'نون', [68]],
];


// Lut'un halkından söz eden ayetler: “kavm” ya da “ihvan” kelimesi Lut adına bağlıdır
function lot(q: Sura[]) {
  const d = new Draft(q);
  const counts = [0, 0];
  const forms = [/^(و|ف|ل|ي)*قوم(ه)?$/, /^(و)?اخون$/];
  numbered(q).forEach(v => {
    const tokens = v.text.split(' ').map(skeleton);
    if (!tokens.some(t => /^(و)?لوط(ا)?$/.test(t))) return;
    forms.forEach((form, f) => {
      // Aynı ayette başka kavimler de geçebilir (22:43); Lut adına bitişik olan öncelikli
      const found = tokens.map((t, i) => (form.test(t) ? i : -1)).filter(i => i >= 0);
      if (!found.length) return;
      d.phrase(v, found.find(i => tokens[i + 1] === 'لوط') ?? found[0], 1);
      counts[f]++;
    });
  });
  d.row('Kavm (قوم)', counts[0]).row('İhvan (إخون)', counts[1]);
  d.total = counts[1];
  return d;
}

// Elif'li maddeler: hemze kuralı ve yeniden sayım submission.org'dan
const SUBMISSION = 'https://submission.org/';
const ALM_SOURCE = SUBMISSION + 'verify_updated_count_ALM_ALR.html';
const ALMS_SOURCE = SUBMISSION + 'verify_updated_count_ALMR_ALMS.html';
const ELIF_NOTE = 'Elif sayımına tek başına yazılan hemze (ء) ve kelime içinde uzatmanın üstünde duran hemze (ـٔ) de girer.';
const RECOUNT = ' Kalan fark, submission.org\'un 2002\'deki yeniden sayımında da vardır: orada da bu sure için aynı sayı çıkar.';
const CRITERIA = ' Submission.org bir kelimeyi üç ölçütle düzeltir: eski yazmada farklı yazılması, (kelime tekrar ediyorsa) başka ayetlerde de öyle yazılması ve düzeltmenin toplamı 19\'un katına getirmesi.';
const ALM_TOTAL = ' Altı Elif-Lam-Mim suresinin toplamı yine blogdaki gibi 19874\'tür (19×1046).';
const ALR_TOTAL = ' Beş Elif-Lam-Ra suresinin toplamı bu sayımda 9481 (19×499), blogda 9462\'dir (19×498).';
const elif = (id: number, set: string, sura: number, keys: string, expected: number, extra = '', more: Partial<Claim> = {}): Claim => ({
  id, text: `“${set}” harfleriyle başlayan Sure ${sura} içinde bu harflerin toplam geçişi ${expected}.`, expected, unit: 'harf',
  note: ELIF_NOTE + extra, source: ALM_SOURCE, count: initials([sura], keys), ...more,
});

const MA_NOTE = 'Blogdaki yazıma uyarak “ما” (ma) kelimesi, kendinden sonraki kelimeyle birlikte tek kelime sayılır. Bu metinde ise ayrı yazılır.';

export const CLAIMS: Claim[] = [
  { id: 1, text: "Kuran'ın açılış ifadesi olan “Besmele” (1:1) 19 harften oluşur.", expected: 19, unit: 'harf',
    note: 'Yazılı harfler sayılır; hareke, şedde ve “Rahman”daki küçük üst elif sayılmaz.', count: allLetters(q => ayahs(q, 1, 1, 1)) },
  { id: 2, text: 'Kuran 114 sureden oluşur.', expected: 114, unit: 'sure',
    count: q => { const d = new Draft(q); d.countSuras(q.map(s => s.number)); return d; } },
  { id: 3, text: "Kuran'ın ilk vahyi (96:1-5) 19 kelimeden oluşur.", expected: 19, unit: 'kelime', note: MA_NOTE, count: allWords(96, 1, 5) },
  { id: 4, text: "Kuran'ın ilk vahyi (96:1-5) 76 harften oluşur.", expected: 76, unit: 'harf', count: allLetters(q => ayahs(q, 96, 1, 5)) },
  { id: 5, text: 'Vahiy sırasına göre ilk sure (Sure 96) 19 ayetten oluşur.', expected: 19, unit: 'ayet',
    count: q => { const d = new Draft(q); d.countVerses(ayahs(q, 96, 1)); return d; } },
  { id: 6, text: "Vahiy sırasına göre ilk sure olan Sure 96, Kuran'ın sonundan 19. sıradadır.", expected: 19, unit: 'sure (sondan)',
    count: q => { const d = new Draft(q); d.countSuras(range(96, 114).reverse()); return d; } },
  { id: 7, text: 'Vahiy sırasına göre ilk sure olan Sure 96, 285 harften oluşur.', expected: 285, unit: 'harf',
    count: q => { const d = allLetters(x => ayahs(x, 96, 1), false)(q); const b = splitLetters(ayahs(q, 96, 0, 0)[0].text).flatMap(w => w.letters).length; return d.row('Besmele ile birlikte', factor(d.total + b)); } },
  { id: 8, text: 'Vahyedilen son sure (Sure 110) 19 kelimeden oluşur.', expected: 19, unit: 'kelime', count: allWords(110, 1, 3) },
  { id: 9, text: 'Vahyedilen son surenin ilk ayeti (110:1) 19 harften oluşur.', expected: 19, unit: 'harf', count: allLetters(q => ayahs(q, 110, 1, 1)) },
  { id: 10, text: 'İkinci vahiy (68:1-9) 38 kelimeden oluşur.', expected: 38, unit: 'kelime', note: MA_NOTE, count: allWords(68, 1, 9) },
  { id: 11, text: 'Üçüncü vahiy (73:1-10) 57 kelimeden oluşur.', expected: 57, unit: 'kelime', note: MA_NOTE, count: allWords(73, 1, 10) },
  { id: 12, text: 'Dördüncü vahiy (74:1-30), 19 sayısının kendisini getirir (74:30).', expected: 19, unit: '', info: true,
    note: '74:30: “Üzerinde on dokuz var.” Parlayan iki kelime “on dokuz” demektir. Bu madde bir sayım değil, ayette geçen sayıdır.',
    count: q => { const d = new Draft(q); const v = ayahs(q, 74, 30, 30)[0]; d.highlight(v, findPhrase(v, [/^تسعة$/, /^عشر$/]), 2); return d; } },
  { id: 13, text: "Vahiy sırasına göre 74:30'da geçen 19 sayısını, 19 harfli Besmele (1:1) takip eder.", expected: 19, unit: 'harf (1:1)',
    note: 'Vahiy sırası mushaf metninden sayılamaz; burada yalnızca 74:30 ve 1:1 gösterilir.',
    count: q => { const d = new Draft(q); d.letters(ayahs(q, 1, 1, 1)); const v = ayahs(q, 74, 30, 30)[0]; d.highlight(v, findPhrase(v, [/^تسعة$/, /^عشر$/]), 2); d.zoom = true; return d; } },
  { id: 14, text: "Besmele'nin ilk kelimesi “İsm”, Kuran'da 19 kez geçer.", expected: 19, unit: 'kelime', note: '“اسم”, “باسم” ve “الاسم” yazımları sayılır. Besmele\'deki bitişik “بسم” yazımı (madde 15) ile “اسمه” gibi ek almış ve çoğul biçimler sayılmaz.', count: name('ism') },
  { id: 15, text: "“Bsm” kelimesi kendine özgü yazılışıyla Kuran'da 3 kez geçer (1:1, 11:41, 27:30). Geçiş sayısı ile sure ve ayet numaralarının toplamı 114'tür.", expected: 114, unit: 'toplam',
    note: 'Numaralı ayetler sayılır; sure başlarındaki numarasız Besmeleler sayılmaz.',
    count: q => {
      const d = new Draft(q);
      const times = d.words(numbered(q), w => skeleton(w) === 'بسم');
      const found = Array.from(d.verses.keys()).map(k => k.split(':').map(Number));
      d.row('Geçiş sayısı', times);
      found.forEach(([s, a]) => d.row(`${s}:${a}`, `${s} + ${a} = ${s + a}`));
      d.total = times + found.reduce((sum, [s, a]) => sum + s + a, 0);
      return d;
    } },
  { id: 16, text: "Besmele'nin ikinci kelimesi “Allah”, Kuran'da 2698 kez geçer.", expected: 2698, unit: 'kelime', note: 'Sure başlarındaki numarasız Besmeleler ve “اللهم” (5 yerde) sayılmaz. 9:128-129 bu mushafta yer almaz.', count: name('allah') },
  { id: 17, text: "Besmele'nin üçüncü kelimesi “Rahman”, Kuran'da 57 kez geçer.", expected: 57, unit: 'kelime', note: 'Sure başlarındaki numarasız Besmeleler sayılmaz. 9:128-129 bu mushafta yer almaz.', count: name('rahman') },
  { id: 18, text: "Besmele'nin dördüncü kelimesi “Rahim”, Kuran'da 114 kez geçer.", expected: 114, unit: 'kelime', note: 'Sure başlarındaki numarasız Besmeleler sayılmaz. 9:128-129 bu mushafta yer almaz.', count: name('rahim') },
  { id: 19, text: "Besmele'deki kelimelerin geçiş sayılarının çarpım faktörlerinin toplamı (1 + 142 + 3 + 6) 152'dir.", expected: 152, unit: 'toplam',
    count: q => { const d = basmalaWords(q); const t = basmalaCounts(q); Object.values(NAMES).forEach((n, i) => d.row(n.label, `${t[i]} ÷ 19 = ${+(t[i] / 19).toFixed(2)}`)); d.total = +t.reduce((a, b) => a + b / 19, 0).toFixed(2); return d; } },
  { id: 20, text: "Besmele'deki kelimelerin geçiş sayıları (19, 2698, 57, 114), Tanrı'nın dört isminin ebced değerine karşılık gelir.", expected: 2888, unit: 'ebced toplamı',
    note: '“Yalnızca bu dört isim” ifadesi, isimlerin tam listesi mushaf metninde bulunmadığı için burada denetlenmez.',
    count: q => {
      const d = basmalaWords(q);
      const t = basmalaCounts(q);
      const names: [string, string][] = [['Vahid', 'واحد'], ['Zül Fadl El-Azim', 'ذوالفضل العظيم'], ['Mecid', 'مجيد'], ['Cami', 'جامع']];
      names.forEach(([label, ar], i) => d.row(`${label} ${ar}`, `ebced ${abjad(ar)}, geçiş ${t[i]}`));
      d.total = names.reduce((sum, [, ar]) => sum + abjad(ar), 0);
      return d;
    } },
  { id: 21, text: "Besmele Sure 9'da yoktur, ancak 27:30'da fazladan bir Besmele bulunur. Böylece Kuran'daki Besmele sayısı 114'tür.", expected: 114, unit: 'Besmele',
    count: q => {
      const d = new Draft(q);
      const words = [/^بسم$/, /^الله$/, /^الرحمن$/, /^الرحيم$/];
      q.forEach(s => s.verses.forEach(v => { const i = findPhrase(v, words); if (i >= 0) d.phrase(v, i, 4); }));
      return d.row('Sure 9 başında', ayahs(q, 9, 0, 0).length).row("27:30 içinde", findPhrase(ayahs(q, 27, 30, 30)[0], words) >= 0 ? 1 : 0);
    } },
  { id: 22, text: "Besmele'nin eksik olduğu Sure 9 ile fazladan bulunduğu Sure 27 arasında 19 sure vardır.", expected: 19, unit: 'sure',
    note: 'Sure 9 ve Sure 27 de sayıma dahildir.', count: q => { const d = new Draft(q); d.countSuras(range(9, 27)); return d; } },
  { id: 23, text: '“Kaf” harfiyle başlayan Sure 50 içinde 57 tane “Kaf” vardır.', expected: 57, unit: 'harf', count: initials([50], 'Q') },
  { id: 24, text: '“Kaf” harfiyle başlayan diğer tek sure olan Sure 42 içinde de 57 tane “Kaf” vardır.', expected: 57, unit: 'harf', count: initials([42], 'Q') },
  { id: 25, text: '“Kaf” harfinin bu iki suredeki toplam geçişi 114\'tür ve Kuran\'daki sure sayısına eşittir.', expected: 114, unit: 'harf',
    count: perSura([42, 50].map(n => ({ label: `Sure ${n}`, suras: [n], keys: 'Q' }))) },
  { id: 26, text: "Sure 50'nin ilk ayeti Kuran'ı “Mecid” (Şanlı) olarak tanımlar. “Mecid” kelimesinin ebced değeri 57'dir.", expected: 57, unit: 'ebced',
    count: q => { const d = new Draft(q); const v = ayahs(q, 50, 1, 1)[0]; d.highlight(v, findPhrase(v, [/^المجيد$/]), 1); Array.from('مجيد').forEach(ch => d.row(ch, abjad(ch))); d.total = abjad('مجيد'); return d; } },
  { id: 27, text: "Lut'un halkı Kuran'da her yerde “Kavm” olarak anılır; yalnızca Sure 50'de “İhvan” kelimesi kullanılır.", expected: 1, unit: 'yerde “İhvan”',
    note: "Lut adının bu iki kelimeden biriyle birlikte geçtiği ayetler işaretlenir.", count: lot },
  { id: 28, text: '“Nun” harfiyle başlayan Sure 68 içinde 133 tane “Nun” vardır.', expected: 133, unit: 'harf',
    note: '68:1\'deki Başlangıç Seti birçok mushafta “ن” olarak geçse de doğru yazımı “نون” olmalıdır. Burada “نون” yazılmıştır; iki Nun sayılır.',
    fixed: [68], source: SUBMISSION + 'Initial_Noon.html', count: initials([68], 'N') },
  { id: 29, text: '“Sad” harfi Sure 7, 19 ve 38 başında yer alır. Bu harfin üç suredeki toplam geçişi 152\'dir.', expected: 152, unit: 'harf',
    note: '7:69\'daki kelime birçok mushafta Sad ile “بصطة” yazılır ve üstüne küçük bir Sin konur. Submission.org\'a göre doğru yazımı Sin ile “بسطة” olmalıdır; burada da öyle yazılmıştır.',
    fixed: [7], source: ALMS_SOURCE,
    count: perSura([7, 19, 38].map(n => ({ label: `Sure ${n}`, suras: [n], keys: 'S' }))) },
  { id: 30, text: '“Ya-Sin” harfleriyle başlayan Sure 36 içinde bu iki harfin toplam geçişi 285\'tir.', expected: 285, unit: 'harf', note: '“Ya” sayımına ى ve ئ de girer.', count: initials([36], 'Ys') },
  { id: 31, text: "Sure 40'tan 46'ya kadar yedi sure “Ha-Mim” harfleriyle başlar. Bu iki harfin yedi suredeki toplam geçişi 2147'dir.", expected: 2147, unit: 'harf', count: hm(range(40, 46)) },
  { id: 32, text: "Yedi “Ha-Mim” suresi, Sure 42'nin başındaki “Ayn-Sin-Kaf” harfleriyle iki gruba ayrılır (1121 + 1026).", expected: 2147, unit: 'harf',
    count: perSura([{ label: '1. grup (40–42)', suras: [40, 41, 42], keys: 'HM' }, { label: '2. grup (43–46)', suras: [43, 44, 45, 46], keys: 'HM' }]) },
  { id: 33, text: "Sure 42 ile onu çevreleyen surelerde (Sure 41, 42 ve 43) “Ha” ve “Mim” harflerinin toplam geçişi 1045'tir.", expected: 1045, unit: 'harf', count: hm([41, 42, 43]) },
  { id: 34, text: "Kalan dört “Ha-Mim” suresinde (Sure 40, 44, 45 ve 46) “Ha” ve “Mim” harflerinin toplam geçişi 1102'dir.", expected: 1102, unit: 'harf', count: hm([40, 44, 45, 46]) },
  { id: 35, text: "Sure 42'nin başındaki “Ayn-Sin-Kaf” harflerinin bu suredeki toplam geçişi 209'dur.", expected: 209, unit: 'harf', count: initials([42], 'asQ') },
  { id: 36, text: "Sure 19 (Meryem), “Kef-He-Ya-Ayn-Sad” harfleriyle başlar. Bu beş harfin suredeki toplam geçişi 798'dir.", expected: 798, unit: 'harf',
    note: '“Ya” sayımına ى ve ئ, “He” sayımına ة de girer.', count: initials([19], 'khYaS') },
  { id: 37, text: "“He”, “Ta-He”, “Ta-Sin” ve “Ta-Sin-Mim” başlangıçları Sure 19, 20, 26, 27 ve 28'de iç içe geçer. Bu harflerin beş suredeki toplam geçişi 1767'dir.", expected: 1767, unit: 'harf',
    note: 'Her surede yalnızca yanında yazan harfler sayılır. “He” sayımına ة de girer.',
    count: perSura([
      { label: 'Sure 19 (He)', suras: [19], keys: 'h' }, { label: 'Sure 20 (Ta, He)', suras: [20], keys: 'Th' }, { label: 'Sure 26 (Ta, Sin, Mim)', suras: [26], keys: 'TsM' },
      { label: 'Sure 27 (Ta, Sin)', suras: [27], keys: 'Ts' }, { label: 'Sure 28 (Ta, Sin, Mim)', suras: [28], keys: 'TsM' }]) },
  elif(38, 'Elif-Lam-Mim', 2, 'ALM', 9899, RECOUNT + ALM_TOTAL),
  elif(39, 'Elif-Lam-Mim', 3, 'ALM', 5662, RECOUNT + ALM_TOTAL, { fixed: [3] }),
  elif(40, 'Elif-Lam-Mim', 29, 'ALM', 1672, RECOUNT + ALM_TOTAL),
  elif(41, 'Elif-Lam-Mim', 30, 'ALM', 1254, " 30:21'de 8 Lam vardır; kitapta 7 sayılmıştır." + RECOUNT + ALM_TOTAL),
  elif(42, 'Elif-Lam-Mim', 31, 'ALM', 817, RECOUNT + ALM_TOTAL),
  elif(43, 'Elif-Lam-Mim', 32, 'ALM', 570, RECOUNT + ALM_TOTAL),
  elif(44, 'Elif-Lam-Ra', 10, 'ALR', 2489, RECOUNT + ALR_TOTAL, { fixed: [10] }),
  elif(45, 'Elif-Lam-Ra', 11, 'ALR', 2489, " 11:70'te 9 Lam vardır; kitapta 8 sayılmıştır." + RECOUNT + ALR_TOTAL),
  elif(46, 'Elif-Lam-Ra', 12, 'ALR', 2375, RECOUNT + ALR_TOTAL),
  elif(47, 'Elif-Lam-Ra', 14, 'ALR', 1197, RECOUNT + ALR_TOTAL),
  elif(48, 'Elif-Lam-Ra', 15, 'ALR', 912),
  elif(49, 'Elif-Lam-Mim-Ra', 13, 'ALMR', 1482, CRITERIA, { fixed: [13], source: ALMS_SOURCE }),
  elif(50, 'Elif-Lam-Mim-Sad', 7, 'ALMS', 5320, RECOUNT + ' O toplam da 19\'un katıdır (19×279).' + CRITERIA, { fixed: [7], source: ALMS_SOURCE }),
  { id: 51, text: '14 farklı Arapça harf, Kuranî Başlangıçların 14 farklı setini oluşturur ve 29 surenin başında yer alır (14 + 14 + 29 = 57).', expected: 57, unit: 'toplam',
    count: q => {
      const d = new Draft(q);
      const letters = new Set<string>();
      const suras = new Set<number>();
      const sets = new Set<string>();
      const places = SETS.flatMap(([, ar, list]) => list.map(n => ({ ar, n, ayah: ar === 'عسق' ? 2 : 1 }))).sort((x, y) => x.n - y.n || x.ayah - y.ayah);
      places.forEach(({ ar, n, ayah }) => {
        const v = ayahs(q, n, ayah, ayah)[0];
        const first = skeleton(v.text.split(' ')[0]);
        if (first !== ar) return;
        d.phrase(v, 0, 1);
        sets.add(first);
        suras.add(n);
        Array.from(first === 'نون' ? 'ن' : first).forEach(ch => letters.add(ch));
      });
      d.row('Farklı harf', letters.size).row('Farklı set', sets.size).row('Başlangıçlı sure', suras.size);
      d.total = letters.size + sets.size + suras.size;
      return d;
    } },
  { id: 52, text: '“Bunlar bu kitabın mucizeleridir” ifadesi yalnızca başlangıçlarla birlikte geçer (10:1, 12:1, 13:1, 15:1, 26:2, 27:1, 28:2, 31:2).', expected: 8, unit: 'geçiş',
    note: 'Metinde “تلك ءايت الكتب” ve 27:1\'deki “تلك ءايت القرءان” ifadeleri bütün Kuran\'da aranır. Çeviri blogundur; “ءايت” kelimesi “ayetler” diye de çevrilir.',
    count: q => { const d = new Draft(q); numbered(q).forEach(v => { const i = findPhrase(v, [/^تلك$/, /^ءايت$/, /^(الكتب|القرءان)$/]); if (i >= 0) d.phrase(v, i, 3); }); return d; } },
];

const results = new Map<number, Result>();
export function countClaim(claim: Claim, quran: Sura[]): Result {
  let r = results.get(claim.id);
  if (!r) {
    r = claim.count(quran).finish();
    if (claim.fixed) {
      // Yalnızca bu sayımı değiştiren düzeltmeler: Sad sayımını 7. suredeki Elif düzeltmeleri etkilemez
      const isElif = claim.id >= 38;
      r.fixes = FIXES.filter(f => claim.fixed!.includes(f.sura) && (isElif || claim.id !== 29 || f.ayah === 69));
      r.unfixed = claim.count(withoutFixes(quran)).total;
    }
    results.set(claim.id, r);
  }
  return r;
}
