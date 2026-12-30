/*
 * "KURAN: MUCİZENİN GÖRSEL SUNUMU" yazısındaki maddelerin metinden sayımı.
 * expected: blogdaki sayı. Sayfada görünen sayı ise her zaman mushaf metninden hesaplanır;
 * ikisi farklıysa sonuç blogdakine uydurulmaz, fark olduğu gibi gösterilir.
 */
import { RESAD } from '../data/resad';
import { FIXES, Fix, isLooseHamza, lettersOnly, splitLetters, splitWords, verseKey, withoutFixes } from './quran';
import { pageAt } from './layout';
import type { Sura, Verse } from './quran';

// n: sıra numarası; unit: birden çok kelimelik birimin numarasız parçalarının ait olduğu sıra;
// value: altıgende sıra numarası yerine yazan değer (ebced, geçiş sayısı)
// size: birimin kaç kelimeden oluştuğu (numarayı taşıyan ilk kelimede)
export interface Mark { n?: number; tone?: number; unit?: number; value?: number; size?: number }

// Blogdaki dörtlü renk örüntüsü: mavi, kırmızı, sarı, yeşil; sıra numarasıyla ilerler (1 mavi, 2 kırmızı … 5 yine mavi).
// Harf sayımında hiç kesilmez; bir vahyin kelimeleri sayılırken (3, 8, 10, 11) her ayet maviden başlar
export const toneOf = (n: number) => (n - 1) % 4;
// Birden çok belirli harfi (ya da kelimeyi) sayan maddelerde ise her harfin kendi rengi vardır: Ha mavi, Mim kırmızı;
// sıra aynıdır, beşinci harf mordur. units: sayılan her birimin rengi
export interface Legend { labels: string[]; units: number[] }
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
  fixes: Fix[]; // bu sayımı etkileyen yazım düzeltmeleri
  unfixed?: number; // düzeltmeler olmasaydı çıkacak sayı
  per?: number; // sayılan bir birimin kaç işaretli yerden oluştuğu (52: Başlangıç Seti ve ifade)
  units: (Verse | Sura)[]; // sayılan her birimin yeri, sayım sırasıyla
  legend?: Legend; // harflerin sabit rengi varsa
  tones?: number[]; // birimlerin rengi, sıra numarasından farklıysa (harf rengi ya da her ayette baştan başlayan döngü)
  table?: Table; // mushaftaki sayım Reşad'ın ayet ayet tablosuyla karşılaştırılıyorsa
}
// Reşad'ın tablosunun mushaftaki sayımla ayet ayet karşılaştırması
export interface Diff { sura: number; ayah: number; label: string; tone: number; table: number; mushaf: number }
export interface Table {
  resad: number[]; // Reşad'ın tablosundaki harf toplamları
  diffs: Diff[]; // farklı çıkan her ayet ve harf
}
// Oynatırken gösterilen altyazı. Üst satırda o anki işlem (terms = result, işareti op ya da +), alt satırda
// biriken toplamlar (totals = grand) durur, sonuç 19'un katıyla biter (times: "= 19 × 6"); tally yan yana ilerleyen sayaçlardır; "from" rakamın sayfada geldiği yerdir.
export interface Term { id: string; value: number | string; label?: string; times?: string; tone?: number; from?: { part: 'sura' | 'ayah' | 'word'; verse: string; n?: number } | { part: 'source'; key: string } }
// Mushafta yazmayan bilginin (ebced) altyazının üstündeki ayrı paneli; rakamlar buradan da uçar.
// key, Term.from'daki key ile eşleşir; total harflerin toplamıdır.
export interface Source { title: string; cells: { key: string; char: string; value: number; lit: boolean }[]; total?: number }
// focus: sayfada yalnızca bu ayetin bu harfi renkli kalır; place: o an sayılanın yeri (seri sayımda ayetten bulunur, bkz. placeOf)
export interface Scene { place?: string; terms?: Term[]; op?: string; result?: Term; totals?: Term[]; grand?: Term; tally?: { label: string; value: number | string; tone?: number }[]; source?: Source; focus?: { verse: string; tone: number } }

// Oynatmanın bir adımı: "to" numarasına kadar olan birimler, önceki adımdan "ms" sonra sayılır
export interface Beat {
  to: number;
  page: number;
  ms: number;
  label: string;
  scene?: Scene;
  hold?: number; // sayfa çevrilmeden önce en az bu kadar beklenir
  turn?: number; // seri sayım: sayı sayfayı beklemez, kitap bu sürede (ms) çevirerek yetişir
  lights?: number; // sayıma katılmayan vurgu (12, 13, 22, 32) bu adımda, bu renkte ve sayım sesiyle yanar; o ana kadar işaretsizdir
  cue?: string; // seslendirmenin bu adımda okuyacağı cümlenin adı (narration.ts)
}

// Sayıları Reşad'ın tablosundan gösterilen madde
export interface PartialCount { sura: number; set: string[] }
export const listOf = (names: string[]) => names.join(', ').replace(/, ([^,]*)$/, ' ve $1');
export interface Claim {
  id: number;
  text: string;
  expected: number;
  unit: string;
  finding?: string; // delil bir sayı değil ilişkiyse, sonuçta sayının yerine yazılan cümle
  note?: string;
  fixed?: number[]; // yazım düzeltmeleri bu sayımı etkileyen sureler
  info?: boolean; // sayım değil, metinde gösterilen bir bilgi
  partial?: PartialCount; // mushaftaki sayımı Reşad'ın tablosuyla her ayette aynı çıkmayan madde
  count: (q: Sura[]) => Draft;
  gap?: boolean; // Sure 9'un başında Besmele'nin bulunmadığı yer boş çerçeveyle gösterilir
  story?: (r: Result, q: Sura[]) => Beat[]; // sayımı kendi sahnesiyle anlatan maddeler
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
  legend?: Legend;
  table?: Table;
  private spots: { verse: Verse; page: number }[] = []; // işaretlerin yeri
  private next = 1;
  private units: (Verse | Sura)[] = [];
  private per?: number;
  private origin = 0; // renk döngüsünün başladığı yer
  private verseTones?: number[];

  constructor(private quran: Sura[]) {}

  private at(v: Verse) {
    let m = this.verses.get(verseKey(v));
    if (!m) {
      m = {};
      this.verses.set(verseKey(v), m);
    }
    return m;
  }

  // Maddede sayılan harf ya da kelimeler; birden çoksa her biri baştan sona aynı renkte kalır
  colorBy(labels: string[]) {
    if (labels.length > 1) this.legend = { labels, units: [] };
    return this;
  }

  // Sıradaki birimin rengi
  private tone(label?: string) {
    if (!this.legend || !label) {
      const tone = toneOf(this.next - this.origin);
      this.verseTones?.push(tone);
      return tone;
    }
    const tone = this.legend.labels.indexOf(label);
    this.legend.units.push(tone);
    return tone;
  }

  // İşaretin sayfasını not eder; ayet iki sayfaya bölünmüşse kelimenin durduğu sayfa geçerlidir
  private spot(v: Verse, token: number, size = 1): Verse {
    const page = pageAt(v, token);
    this.spots.push({ verse: v, page });
    return page === v.page ? v : { ...v, page };
  }

  // Verilen ayetlerde istenen harfleri (verilmezse bütün harfleri) sayar
  letters(verses: Verse[], keys?: string) {
    const counts = new Map<string, number>();
    verses.forEach(v => {
      let i = 0;
      splitLetters(v.text).forEach((word, w) => word.letters.forEach(letter => {
        const index = i++;
        const char = isLooseHamza(letter) ? 'ء' : letter[0];
        if (!keys && isLooseHamza(letter)) return;
        const key = keys && Array.from(keys).find(k => LETTERS[k].chars.includes(char));
        if (keys && !key) return;
        const m = this.at(v);
        (m.letters ??= new Map()).set(index, { tone: this.tone(key && LETTERS[key].name), n: this.next++ });
        m.running = this.next - 1;
        this.units.push(this.spot(v, w));
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
      }));
    });
    this.total = this.next - 1;
    return counts;
  }

  // Mushafta sayılan harfleri Reşad'ın tablosuyla ayet ayet karşılaştırır; sayım ve toplam mushafınkidir
  compare(verses: Verse[], rows: number[][]) {
    const { labels } = this.legend!;
    const table: Table = { resad: labels.map(() => 0), diffs: [] };
    const mushaf = labels.map(() => 0);
    verses.forEach((v, at) => {
      const found = labels.map(() => 0);
      this.at(v).letters?.forEach(mark => found[mark.tone!]++);
      rows[at].forEach((n, tone) => {
        table.resad[tone] += n;
        mushaf[tone] += found[tone];
        if (n !== found[tone]) table.diffs.push({ sura: v.sura, ayah: v.ayah, label: labels[tone], tone, table: n, mushaf: found[tone] });
      });
    });
    labels.forEach((label, tone) => this.row(label, mushaf[tone]));
    this.table = table;
  }

  // Kelime sayımı; bitişik sayılan kelimeler ve durak işaretleri tek numara alır
  words(verses: Verse[], accept?: (word: string) => boolean) {
    let found = 0;
    verses.forEach(v => {
      let token = 0;
      if (!accept) {
        this.origin = this.next - 1; // yeni ayet maviden başlar
        this.verseTones ??= [];
      }
      splitWords(v.text, !accept).forEach(word => {
        const size = word.split(' ').length;
        if (!accept || accept(word)) {
          const m = this.at(v);
          const tone = this.tone();
          m.words ??= new Map();
          for (let i = 0; i < size; i++) m.words.set(token + i, { n: i === 0 ? this.next : undefined, unit: this.next, tone, size });
          this.units.push(this.spot(v, token, size));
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
  phrase(v: Verse, from: number, size: number, label?: string) {
    const m = this.at(v);
    const tone = this.tone(label);
    m.words ??= new Map();
    for (let i = 0; i < size; i++) m.words.set(from + i, { n: i === 0 ? this.next : undefined, unit: this.next, tone, size });
    this.units.push(this.spot(v, from, size));
    this.total = this.next++;
  }

  // Bir kelimenin, baştaki skip harften sonraki harflerini tek tek işaretler; altıgenlerde değerleri yazar
  spell(v: Verse, token: number, skip: number, values: number[]) {
    const m = this.at(v);
    m.letters ??= new Map();
    let index = 0;
    splitLetters(v.text).forEach((word, w) => word.letters.forEach((_, i) => {
      if (w === token && i >= skip) {
        m.letters!.set(index, { n: this.next, tone: toneOf(this.next++), value: values[i - skip] });
        this.units.push(this.spot(v, w));
      }
      index++;
    }));
  }

  // İşaretli kelimelerin altıgenlerinde sıra numarası yerine verilen değerler yazar
  show(v: Verse, values: number[]) {
    this.at(v).words?.forEach(mark => { if (mark.n) mark.value = values[mark.n - 1]; });
  }

  // Madde 52: önce Başlangıç Seti yanar, sonra hemen ardından gelen ifade; altıgende ifadenin sırası yazar
  follows(set: Verse, v: Verse, from: number, size: number, value: number) {
    this.per = 2;
    (this.at(set).words ??= new Map()).set(0, { unit: this.next++, tone: 1 });
    this.units.push(this.spot(set, 0));
    const m = this.at(v);
    m.words ??= new Map();
    for (let i = 0; i < size; i++) m.words.set(from + i, i ? { unit: this.next, tone: 0 } : { n: this.next, unit: this.next, tone: 0, value, size });
    this.units.push(this.spot(v, from, size));
    this.total = value;
    this.next++;
  }

  // Sayıma katmadan vurgular; oynatırken Beat.lights adımında yanar. Renk döngüsü sayılan birimlerindir,
  // burada ifade bütün olarak tek renktir (12, 13, 22 mavi; 32'de Ayn-Sin-Kaf sarı)
  highlight(v: Verse, from: number, size: number, tone = 0) {
    const m = this.at(v);
    m.words ??= new Map();
    for (let i = 0; i < size; i++) m.words.set(from + i, { tone });
    this.spot(v, from, size);
  }

  countVerses(verses: Verse[]) {
    verses.forEach(v => { this.at(v).verse = { n: this.next, tone: toneOf(this.next++) }; this.units.push(this.spot(v, v.text.split(' ').length - 1)); });
    this.total = this.next - 1;
  }

  countSuras(numbers: number[]) {
    numbers.forEach(n => { this.suras.set(n, this.next++); this.units.push(this.quran[n - 1]); });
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
    const byVerse = this.verses.size <= 120;
    this.spots.forEach(({ verse: v, page }) => add(byVerse ? (v.ayah ? `${v.sura}:${v.ayah}` : `Sure ${v.sura} Besmelesi`) : `Sure ${v.sura}`, page));
    return { fixes: [], units: this.units, legend: this.legend, tones: this.legend?.units ?? this.verseTones, table: this.table, total: this.total, per: this.per, rows: this.rows, verses: this.verses, suras: this.suras, places, pages };
  }
}

// Yalnızca seçilen harfin (ya da kelimenin) işaretleri. Sıra numarası (n) genel kalır, sayım onunla ilerler;
// altıgende ise harfin kendi içindeki sırası (value) yazar: 1'den kendi toplamına kadar
export const onlyTone = (r: Result, tone: number) => {
  let own = 0;
  const orders = r.legend!.units.map(t => (t === tone ? ++own : own));
  const keep = (marks?: Map<number, Mark>) => {
    const kept = Array.from(marks ?? []).filter(([, m]) => m.tone === tone && (m.n ?? m.unit) !== undefined);
    return kept.length ? new Map(kept.map(([at, m]) => [at, m.n ? { ...m, value: orders[m.n - 1] } : m])) : undefined;
  };
  const verses = new Map<string, VerseMarks>();
  r.verses.forEach((m, key) => {
    const letters = keep(m.letters);
    const words = keep(m.words);
    if (letters || words) verses.set(key, { letters, words });
  });
  const pages = new Set(r.units.filter((_, i) => r.legend!.units[i] === tone).map(u => u.page));
  return { verses, pages: r.pages.filter(p => pages.has(p)) };
};

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const ayahs = (q: Sura[], sura: number, from = 0, to = Infinity) => q[sura - 1].verses.filter(v => v.ayah >= from && v.ayah <= to);
// Bütün Kuran'daki sayımlar: yalnızca numaralı ayetler
const isCounted = (v: Verse) => v.ayah > 0;
const numbered = (q: Sura[]) => q.flatMap(s => s.verses.filter(isCounted));
const factor = (n: number) => `${n}${n > 0 && n % 19 === 0 ? ` (19×${n / 19})` : ''}`;

// Başlangıç harflerinin, verilen surelerdeki geçişi (numarasız Besmele dahil, blogdaki gibi)
const namesOf = (keys: string) => Array.from(new Set(keys)).map(k => LETTERS[k].name);
const initials = (suras: number[], keys: string) => (q: Sura[]) => {
  const d = new Draft(q).colorBy(namesOf(keys));
  const counts = d.letters(suras.flatMap(n => ayahs(q, n)), keys);
  if (keys.length > 1) Array.from(keys).forEach(k => d.row(LETTERS[k].name, counts.get(k) ?? 0));
  return d;
};

// Aynı harflerin birden çok surede, sure sure toplamı
// after: her ayetten sonra çağrılır (32: Ayn-Sin-Kaf'ın yanması)
const perSura = (groups: { label: string; suras: number[]; keys: string }[], after?: (d: Draft, q: Sura[], sura: number, ayah: number) => void) => (q: Sura[]) => {
  const d = new Draft(q).colorBy(namesOf(groups.map(g => g.keys).join('')));
  let before = 0;
  groups.forEach(g => {
    g.suras.forEach(n => {
      ayahs(q, n).forEach(v => { d.letters([v], g.keys); after?.(d, q, n, v.ayah); });
    });
    d.row(g.label, factor(d.total - before));
    before = d.total;
  });
  return d;
};
const hm = (suras: number[]) => perSura(suras.map(n => ({ label: `Sure ${n}`, suras: [n], keys: 'HM' })));

const allLetters = (pick: (q: Sura[]) => Verse[]) => (q: Sura[]) => {
  const d = new Draft(q);
  d.letters(pick(q));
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
const factorOf = (n: number) => +(n / 19).toFixed(2);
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


// Lut'un halkından söz eden ayetler, Reşad Halife'nin kitabında işaretlendiği gibi (s. 89-90)
const LOT = ['7:80', '11:70', '11:74', '11:89', '22:43', '26:160', '27:54', '29:28', '38:13', '50:13', '54:33'];
function lot(q: Sura[]) {
  const kinds = ['Kavm', 'İhvan'];
  const d = new Draft(q).colorBy(kinds);
  const counts = [0, 0];
  const forms = [/^(و|ف|ل|ي)*قوم(ه)?$/, /^(و)?اخون$/];
  numbered(q).filter(v => LOT.includes(`${v.sura}:${v.ayah}`)).forEach(v => {
    const tokens = v.text.split(' ').map(skeleton);
    forms.forEach((form, f) => {
      // Aynı ayette başka kavimler de geçebilir (22:43); Lut adına bitişik olan öncelikli
      const found = tokens.map((t, i) => (form.test(t) ? i : -1)).filter(i => i >= 0);
      if (!found.length) return;
      d.phrase(v, found.find(i => tokens[i + 1] === 'لوط') ?? found[0], 1, kinds[f]);
      counts[f]++;
    });
  });
  d.row('Kavm (قوم)', counts[0]).row('İhvan (إخون)', counts[1]);
  d.total = counts[1];
  return d;
}

const elifText = (set: string, sura: number, expected: number) => `“${set}” harfleriyle başlayan Sure ${sura} içinde bu harflerin toplam geçişi ${expected}.`;
// Reşad'ın ayet ayet tablosu olan maddeler: harfler mushafta sayılır; ardından Reşad'ın sayısı, farklı çıkan her ayet ve aradaki fark gösterilir
const partial = (id: number, sura: number, keys: string, expected: number): Claim => {
  const set = namesOf(keys);
  return {
    id, text: elifText(set.join('-'), sura, expected), expected, unit: 'harf', partial: { sura, set },
    fixed: FIXES.some(f => f.sura === sura) ? [sura] : undefined,
    note: "Harfler mushafta sayılır ve Reşad Halife'nin kitabındaki ayet ayet tabloyla karşılaştırılır. Çalışmalar sürmektedir.",
    count: q => {
      const d = new Draft(q).colorBy(set);
      const verses = ayahs(q, sura);
      d.letters(verses, keys);
      d.compare(verses, RESAD[sura].split(' ').map(row => row.split(',').map(Number)));
      return d;
    },
    story: (r, q) => withDiffs(r, q),
  };
};

const MA_NOTE = 'Blogdaki yazıma uyarak “ما” (ma) kelimesi, kendinden sonraki kelimeyle birlikte tek kelime sayılır. Bu metinde ise ayrı yazılır.';

const isSura = (u: Verse | Sura): u is Sura => 'verses' in u;
const labelOf = (u: Verse | Sura, quran: Sura[]) => {
  const sura = isSura(u) ? u : quran[u.sura - 1];
  return `Sure ${sura.number}: ${sura.latin}${isSura(u) || !u.ayah ? '' : ` ${u.ayah}`}`;
};

// Seri sayımın bir yerinde durup anlatılan an; sayı ilerlemez
const pause = (beat: Beat, cue: string, scene: Partial<Scene>, label = beat.label): Beat => ({ ...beat, cue, hold: 3000, label, scene: { ...beat.scene!, ...scene } });
// Sayının başka bir sayımla aynı olduğunu gösteren son sahne: "57 = 57"
const equal = (last: Beat, terms: Term[]): Beat => ({
  ...last, ms: 1800, turn: undefined, cue: 'equal',
  scene: { terms: terms.slice(0, -1), op: terms.every(t => t.value === terms[0].value) ? '=' : '≠', result: terms[terms.length - 1] },
});
const kafs = (q: Sura[], sura: number) => initials([sura], 'Q')(q).total;

// Madde 24: Sure 42'deki sayım bitince Sure 50'dekiyle yan yana gelir
const sameKafs = (r: Result, q: Sura[]): Beat[] => {
  const beats = countBeats(r, q, 'harf');
  const last = beats[beats.length - 1];
  return [...beats, closing(r, last, 'harf'), equal(last, [
    { id: 'grand', value: r.total, label: 'Sure 42' }, { id: 'letters', value: kafs(q, 50), label: 'Sure 50' }])];
};

// Surelerin grup grup sayıldığı maddeler (25, 32): grup bitince toplamı söylenir ve sonuna kadar altyazıda durur.
// lastSura: ilk grubun son suresi
const byGroup = (r: Result, q: Sura[], unit: string, lastSura: number): Beat[] => {
  const beats = countBeats(r, q, unit);
  const units = r.units as Verse[];
  const at = units.findIndex(v => v.sura > lastSura);
  const first: Term = { id: 'row0', value: parseInt(r.rows[0].value, 10), label: r.rows[0].label };
  const last = beats[beats.length - 1];
  const [rows, sum] = sumRows(r, last);
  return [
    ...beats.slice(0, at),
    pause(beats[at - 1], 'group', { totals: [first] }),
    ...beats.slice(at).map(b => ({ ...b, scene: { ...b.scene!, totals: [first] } })),
    { ...rows, cue: 'groups' }, sum,
  ];
};
const kafsAndSuras = (r: Result, q: Sura[]): Beat[] => {
  const beats = byGroup(r, q, 'harf', 42);
  return [...beats, equal(beats[beats.length - 1], [
    { id: 'grand', value: r.total, label: 'Kaf' }, { id: 'suras', value: q.length, label: "Kuran'daki sure" }])];
};
// Madde 32: Sure 42'nin Ha-Mim'inden sonra gelen Ayn-Sin-Kaf'ta durulur; yedi sureyi iki gruba o ayırır
const splitByAynSinKaf = (r: Result, q: Sura[]): Beat[] => {
  const beats = byGroup(r, q, 'harf', 42);
  const at = (r.units as Verse[]).findIndex(v => v.sura === 42 && v.ayah > 1);
  const v = ayahs(q, 42, 2, 2)[0];
  return [...beats.slice(0, at), pause({ ...beats[at - 1], page: v.page, lights: 2 }, 'split', { tally: [...beats[at - 1].scene!.tally!, { label: 'Ayn-Sin-Kaf', value: skeleton(v.text), tone: 2 }] }, labelOf(v, q)), ...beats.slice(at)];
};
// Madde 27: sayım, Kavm yerine İhvan denen tek ayette durur; sonda bunun etkilediği sayı, Sure 50'deki Kaf görünür
const onlyIkhwan = (r: Result, q: Sura[]): Beat[] => {
  const beats = countBeats(r, q);
  const at = r.legend!.units.indexOf(1);
  beats[at] = pause(beats[at], 'ihvan', {});
  const last = closing(r, beats[beats.length - 1]);
  const kaf = kafs(q, 50);
  return [...beats, last, { ...last, ms: 1800, scene: { totals: [], grand: { id: 'letters', value: kaf, label: 'Sure 50 · Kaf', times: nineteen(kaf) } } }];
};

// 74:30'daki "on dokuz" sayım gibi yanar (12, 13)
const lightNineteen = (q: Sura[]): Beat => {
  const v = ayahs(q, 74, 30, 30)[0];
  return { to: 0, page: v.page, ms: 0, hold: 3000, lights: 0, label: labelOf(v, q), scene: {} };
};

// Madde 13: önce 74:30'daki sayı yanar, aynı sayfada Besmele'nin onu takip ettiği söylenir; sonra Besmele'nin 19 harfi sayılır
const nineteenThenBasmala = (r: Result, q: Sura[]): Beat[] => {
  const first: Beat = { ...lightNineteen(q), scene: { place: 'Sure 74, ayet 30' } };
  const letters = countBeats(r, q).map((beat, i) => ({ ...beat, ms: i ? beat.ms : 1500, scene: { tally: [{ label: 'harf', value: beat.to }] } }));
  const last = letters[letters.length - 1];
  return [
    first,
    { ...first, ms: 600, lights: undefined },
    ...letters,
    closing(r, last, 'harf'),
  ];
};

// Sonucun ardından gelen "= 19 × 6"
export const nineteen = (n: number) => (n % 19 ? undefined : `19 × ${n / 19}`);

// Madde 15: her geçişin sure ve ayet numarası toplanır, sonunda geçiş sayısı eklenir
const addNumbers = (r: Result, q: Sura[]): Beat[] => {
  const beats: Beat[] = [];
  const totals: Term[] = [];
  const verses = r.units as Verse[];
  const add = (v: Verse, to: number, ms: number, scene: Scene) => beats.push({ to, page: v.page, ms, label: labelOf(v, q), scene: { terms: [], totals: [...totals], ...scene } });
  verses.forEach((v, i) => {
    const n = i + 1;
    const place = `Sure ${v.sura}, ayet ${v.ayah}`;
    const sura: Term = { id: `sura${n}`, value: v.sura, label: 'sure', from: { part: 'sura', verse: verseKey(v) } };
    const ayah: Term = { id: `ayah${n}`, value: v.ayah, label: 'ayet', from: { part: 'ayah', verse: verseKey(v) } };
    const sum: Term = { id: `sum${n}`, value: v.sura + v.ayah, label: `${v.sura}:${v.ayah}` };
    add(v, n, 500, { place });
    add(v, n, 1100, { place, terms: [sura] });
    add(v, n, 1100, { place, terms: [sura, ayah] });
    add(v, n, 1200, { place, terms: [sura, ayah], result: sum });
    totals.push(sum);
    add(v, n, 1400, { place });
  });
  const end = verses[verses.length - 1];
  const n = verses.length;
  const grand: Term = { id: 'grand', value: r.total, label: 'toplam' };
  const total: Term = { ...grand, times: nineteen(r.total) };
  totals.push({ id: 'times', value: n, label: 'geçiş', from: { part: 'word', verse: verseKey(end), n } });
  add(end, n, 1400, {});
  add(end, n, 1600, { grand });
  add(end, n, 1800, { terms: undefined, totals: [], grand: total });
  return beats;
};

// Madde 19: Besmele'nin her kelimesinin geçiş sayısı 19'a bölünür, kalan çarpanlar toplanır
const addFactors = (r: Result, q: Sura[]): Beat[] => {
  const beats: Beat[] = [];
  const totals: Term[] = [];
  const v = r.units[0] as Verse;
  const add = (to: number, ms: number, scene: Scene) => beats.push({ to, page: v.page, ms, label: labelOf(v, q), scene: { terms: [], op: '÷', totals: [...totals], ...scene } });
  const counts = basmalaCounts(q);
  Object.values(NAMES).forEach(({ label }, i) => {
    const n = i + 1;
    const place = label;
    const times: Term = { id: `times${n}`, value: counts[i], label: 'geçiş', from: { part: 'word', verse: verseKey(v), n } };
    const by: Term = { id: `by${n}`, value: 19 };
    const quotient: Term = { id: `quotient${n}`, value: factorOf(counts[i]), label };
    add(n, 800, { place });
    add(n, 900, { place, terms: [times] });
    add(n, 1200, { place, terms: [times, by] });
    add(n, 900, { place, terms: [times, by], result: quotient });
    totals.push(quotient);
    add(n, 1400, { place });
  });
  const n = counts.length;
  const grand: Term = { id: 'grand', value: r.total, label: 'toplam' };
  const total: Term = { ...grand, times: nineteen(r.total) };
  add(n, 1400, {});
  add(n, 1200, { grand });
  add(n, 1800, { terms: undefined, totals: [], grand: total });
  return beats;
};

// Madde 26: kelimenin harfleri altyazıya iner, orada ebced değerlerine dönüşür ve toplanır
const MAJID = [['م', 'Mim'], ['ج', 'Cim'], ['ي', 'Ya'], ['د', 'Dal']];
const spellMajid = (r: Result, q: Sura[]): Beat[] => {
  const beats: Beat[] = [];
  const totals: Term[] = [];
  const v = r.units[0] as Verse;
  const add = (to: number, ms: number, scene: Scene) => beats.push({ to, page: v.page, ms, label: labelOf(v, q), scene: { totals: [...totals], ...scene } });
  add(0, 0, {});
  const table = (n: number): Source => ({
    title: 'Ebced tablosu: harflerin ebced değeri',
    cells: Object.entries(ABJAD).map(([char, value]) => ({ key: char, char, value, lit: MAJID.slice(0, n).some(([c]) => c === char) })),
  });
  MAJID.forEach(([char, label], i) => {
    const n = i + 1;
    totals.push({ id: `letter${n}`, value: char, label, from: { part: 'word', verse: verseKey(v), n } });
    add(n, i ? 1200 : 2800, { place: label, source: table(i) });
    totals[i] = { id: `value${n}`, value: ABJAD[char], label, from: { part: 'source', key: char } };
    add(n, 1100, { place: label, source: table(n) });
  });
  const n = MAJID.length;
  const grand: Term = { id: 'grand', value: r.total, label: 'toplam' };
  const total: Term = { ...grand, times: nineteen(r.total) };
  add(n, 1400, { source: table(n), grand });
  add(n, 2000, { totals: [], grand: total });
  beats.push(equal(beats[beats.length - 1], [
    { id: 'abjad', value: r.total, label: 'ebced' }, ...[50, 42].map(sura => ({ id: `letters${sura}`, value: kafs(q, sura), label: `Sure ${sura} · Kaf` }))]));
  return beats;
};

// Madde 20: kelimenin geçiş sayısı sayfadan, ismin ebced değeri panelden gelir; ikisi eşleşir
const DIVINE_NAMES: [string, string][] = [['Vahid', 'واحد'], ['Zül Fadl El-Azim', 'ذوالفضل العظيم'], ['Mecid', 'مجيد'], ['Cami', 'جامع']];
const matchNames = (r: Result, q: Sura[]): Beat[] => {
  const beats: Beat[] = [];
  const totals: Term[] = [];
  const v = r.units[0] as Verse;
  const add = (to: number, ms: number, scene: Scene) => beats.push({ to, page: v.page, ms, label: labelOf(v, q), scene: { terms: [], totals: [...totals], ...scene } });
  const counts = basmalaCounts(q);
  Object.values(NAMES).forEach(({ label }, i) => {
    const n = i + 1;
    const [name, arabic] = DIVINE_NAMES[i];
    const value = abjad(arabic);
    const source: Source = { title: `Tanrı'nın ismi: ${name}`, cells: Array.from(lettersOnly(arabic).replace(/ /g, '')).map((char, c) => ({ key: String(c), char, value: ABJAD[char], lit: true })), total: value };
    const times: Term = { id: `times${n}`, value: counts[i], label: 'geçiş', from: { part: 'word', verse: verseKey(v), n } };
    const sum: Term = { id: `abjad${n}`, value, label: 'ebced', from: { part: 'source', key: 'total' } };
    add(n, 800, { place: label });
    add(n, 900, { place: label, terms: [times] });
    add(n, 1500, { place: name, terms: [times], source });
    add(n, 1500, { place: name, terms: [times], result: sum, op: counts[i] === value ? '=' : '≠', source });
    totals.push({ id: sum.id, value, label: name });
    add(n, 1800, { place: name });
  });
  const n = counts.length;
  const grand: Term = { id: 'grand', value: r.total, label: 'toplam' };
  const total: Term = { ...grand, times: nineteen(r.total) };
  add(n, 1400, { grand });
  add(n, 1800, { terms: undefined, totals: [], grand: total });
  return beats;
};

// 27:30'da, Süleyman'ın mektubunda geçen fazladan Besmele
const BASMALA = [/^بسم$/, /^الله$/, /^الرحمن$/, /^الرحيم$/];
const extraBasmala = (q: Sura[]) => ayahs(q, 27, 30, 30)[0];


// Madde 52: ifadenin her geçişinde önce Başlangıç Seti, sonra hemen ardındaki ifade yanar; her ifade toplama bir ekler
export const SET_NAMES: Record<string, string> = { الر: 'Elif-Lam-Ra', المر: 'Elif-Lam-Mim-Ra', الم: 'Elif-Lam-Mim', طسم: 'Ta-Sin-Mim', طس: 'Ta-Sin' };
const afterInitials = (r: Result, q: Sura[]): Beat[] => {
  const units = r.units as Verse[];
  const beats: Beat[] = [];
  const totals: Term[] = [];
  for (let i = 0; i + 1 < units.length; i += 2) {
    const [set, v] = [units[i], units[i + 1]];
    const arabic = skeleton(set.text.split(' ')[0]);
    const tally = [{ label: 'Başlangıç Seti', value: `${SET_NAMES[arabic] ?? ''} (${arabic})`, tone: 1 }];
    beats.push({ to: i + 1, page: set.page, ms: 1200, label: labelOf(set, q), scene: { place: `Sure ${set.sura}, ayet ${set.ayah}`, tally, totals: [...totals] } });
    totals.push({ id: `p${i}`, value: 1, label: verseKey(v), tone: 0, from: { part: 'word', verse: verseKey(v), n: i + 2 } });
    beats.push({ to: i + 2, page: v.page, ms: 1600, label: labelOf(v, q), scene: { place: `Sure ${v.sura}, ayet ${v.ayah}`, tally, totals: [...totals] } });
  }
  const last = beats[beats.length - 1];
  beats.push({ ...last, ms: 1400, scene: { totals: [...totals], grand: { id: 'grand', value: r.total, label: 'toplam' } } });
  return beats;
};

// Madde 21: sure ve Besmele sayaçları yan yana ilerler; Sure 9'da Besmele geride kalır, 27:30'da yetişir
const missingAndExtra = (r: Result, q: Sura[]): Beat[] => {
  const beats: Beat[] = [];
  const add = (v: Verse, to: number, place: string, hold?: number, suras = v.sura) =>
    beats.push({ to, page: v.page, ms: COUNT_MS, turn: COUNT_MS, hold, label: labelOf(v, q), scene: { place, tally: [{ label: 'sure', value: suras }, { label: 'Besmele', value: to }] } });
  const verses = r.units as Verse[];
  const extra = verses.findIndex(v => v.ayah > 1);
  verses.forEach((v, i) => {
    if (v.sura === 10) add(ayahs(q, 9, 1, 1)[0], i, 'Sure 9', 4000);
    if (i === extra) add(v, i + 1, 'Sure 27, ayet 30', 4000);
    else add(v, i + 1, `Sure ${v.sura}`);
  });
  beats.push({ ...beats[beats.length - 1], ms: 600, turn: undefined, scene: { tally: [{ label: 'sure', value: q.length }], totals: [], grand: { id: 'grand', value: verses.length, label: 'Besmele', times: nineteen(verses.length) } } });
  return beats;
};

// Madde 22: eksik Besmele'den (Sure 9) fazladan Besmele'ye (27:30) kadar sureler sayılır
const fromMissingToExtra = (r: Result, q: Sura[]): Beat[] => {
  const suras = r.units as Sura[];
  const tally = (value: number) => [{ label: 'sure', value }];
  const beats: Beat[] = suras.map((s, i) => ({
    to: i + 1, page: s.page, ms: COUNT_MS, turn: COUNT_MS, label: labelOf(s, q),
    scene: { tally: tally(i + 1) },
  }));
  const v = extraBasmala(q);
  const extra: Beat = { to: suras.length, page: v.page, ms: 1500, label: labelOf(v, q), lights: 0, scene: { place: 'Sure 27, ayet 30', tally: tally(suras.length) } };
  beats.push(extra, { ...extra, lights: undefined, scene: { totals: [], grand: { id: 'grand', value: suras.length, label: 'sure', times: nineteen(suras.length) } } });
  return beats;
};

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
    count: q => { const d = allLetters(x => ayahs(x, 96, 1))(q); const b = splitLetters(ayahs(q, 96, 0, 0)[0].text).flatMap(w => w.letters).length; return d.row('Besmele ile birlikte', factor(d.total + b)); } },
  { id: 8, text: 'Vahyedilen son sure (Sure 110) 19 kelimeden oluşur.', expected: 19, unit: 'kelime', count: allWords(110, 1, 3) },
  { id: 9, text: 'Vahyedilen son surenin ilk ayeti (110:1) 19 harften oluşur.', expected: 19, unit: 'harf', count: allLetters(q => ayahs(q, 110, 1, 1)) },
  { id: 10, text: 'İkinci vahiy (68:1-9) 38 kelimeden oluşur.', expected: 38, unit: 'kelime', note: MA_NOTE, count: allWords(68, 1, 9) },
  { id: 11, text: 'Üçüncü vahiy (73:1-10) 57 kelimeden oluşur.', expected: 57, unit: 'kelime', note: MA_NOTE, count: allWords(73, 1, 10) },
  { id: 12, text: 'Dördüncü vahiy (74:1-30), 19 sayısının kendisini getirir (74:30).', expected: 19, unit: '', info: true, story: (_, q) => [lightNineteen(q)],
    note: '74:30: “Üzerinde on dokuz var.” Parlayan iki kelime “on dokuz” demektir. Bu madde bir sayım değil, ayette geçen sayıdır.',
    count: q => { const d = new Draft(q); const v = ayahs(q, 74, 30, 30)[0]; d.highlight(v, findPhrase(v, [/^تسعة$/, /^عشر$/]), 2); return d; } },
  { id: 13, finding: '“On dokuz” kelimesini içeren ayetten sonra inen vahiy, 19 harfli Besmele\'dir.', text: "Vahiy sırasına göre 74:30'da geçen 19 sayısını, beşinci vahiy olan Sure 1'in 19 harfli Besmele'si (1:1) takip eder.", expected: 19, unit: 'harf (1:1)',
    story: nineteenThenBasmala,
    note: 'Vahiy sırası mushaf metninden sayılamaz; burada yalnızca 74:30 ve 1:1 gösterilir.',
    count: q => { const d = new Draft(q); const v = ayahs(q, 74, 30, 30)[0]; d.highlight(v, findPhrase(v, [/^تسعة$/, /^عشر$/]), 2); d.letters(ayahs(q, 1, 1, 1)); return d; } },
  { id: 14, text: "Besmele'nin ilk kelimesi “İsm”, Kuran'da 19 kez geçer.", expected: 19, unit: 'geçiş', note: '“اسم”, “باسم” ve “الاسم” yazımları sayılır. Besmele\'deki bitişik “بسم” yazımı (madde 15) ile “اسمه” gibi ek almış ve çoğul biçimler sayılmaz.', count: name('ism') },
  { id: 15, text: "“Bsm” kelimesi kendine özgü yazılışıyla Kuran'da 3 kez geçer (1:1, 11:41, 27:30). Geçiş sayısı ile sure ve ayet numaralarının toplamı 114'tür.", expected: 114, unit: 'toplam', story: addNumbers,
    note: 'Besmele\'deki harfler, “Bsm”nin “B”si dışında, Kuranî Başlangıçlardaki harflerdir. Bu yüzden 14. maddede “İsm” kelimesi sayılır. Burada numaralı ayetler sayılır; sure başlarındaki numarasız Besmeleler sayılmaz.',
    count: q => {
      const d = new Draft(q);
      const times = d.words(numbered(q), w => skeleton(w) === 'بسم');
      const found = Array.from(d.verses.keys()).map(k => k.split(':').map(Number));
      d.row('Geçiş sayısı', times);
      found.forEach(([s, a]) => d.row(`${s}:${a}`, `${s} + ${a} = ${s + a}`));
      d.total = times + found.reduce((sum, [s, a]) => sum + s + a, 0);
      return d;
    } },
  { id: 16, text: "Besmele'nin ikinci kelimesi “Allah”, Kuran'da 2698 kez geçer.", expected: 2698, unit: 'geçiş', note: 'Sure başlarındaki numarasız Besmeleler ve “اللهم” (5 yerde) sayılmaz. 9:128-129 bu mushafta yer almaz.', count: name('allah') },
  { id: 17, text: "Besmele'nin üçüncü kelimesi “Rahman”, Kuran'da 57 kez geçer.", expected: 57, unit: 'geçiş', note: 'Sure başlarındaki numarasız Besmeleler sayılmaz. 9:128-129 bu mushafta yer almaz.', count: name('rahman') },
  { id: 18, text: "Besmele'nin dördüncü kelimesi “Rahim”, Kuran'da 114 kez geçer.", expected: 114, unit: 'geçiş', note: 'Sure başlarındaki numarasız Besmeleler sayılmaz. 9:128-129 bu mushafta yer almaz.', count: name('rahim') },
  { id: 19, text: "Besmele'deki kelimelerin geçiş sayıları 19'un 1, 142, 3 ve 6 katıdır. Bu çarpanların toplamı 152'dir.", expected: 152, unit: 'toplam', story: addFactors,
    count: q => { const d = basmalaWords(q); const t = basmalaCounts(q); d.show(ayahs(q, 1, 1, 1)[0], t); Object.values(NAMES).forEach((n, i) => d.row(n.label, `${t[i]} ÷ 19 = ${factorOf(t[i])}`)); d.total = +t.reduce((a, b) => a + b / 19, 0).toFixed(2); return d; } },
  { id: 20, finding: 'Besmele\'deki dört kelimenin geçiş sayıları, Tanrı\'nın dört isminin ebced değerlerine denktir.', text: "Besmele'deki kelimelerin geçiş sayıları (19, 2698, 57, 114), Tanrı'nın dört isminin ebced değerine karşılık gelir.", expected: 2888, unit: 'ebced toplamı', story: matchNames,
    note: '“Yalnızca bu dört isim” ifadesi, isimlerin tam listesi mushaf metninde bulunmadığı için burada denetlenmez.\nEditörün notu: Bu dört sayının toplamı 2888\'dir (19×152). Buradaki 152, 19. maddedeki çarpanların toplamıdır (1 + 142 + 3 + 6). O toplam da 19\'un katı olduğu için (19×8) 2888, 19\'a iki kez bölünür: 19×19×8. İkinci bölünme matematiksel bir zorunluluk değildir: Dört sayının her biri 19\'un katı olsa da çarpanlarının toplamı 19\'a bölünmeyebilirdi.',
    count: q => {
      const d = basmalaWords(q);
      const t = basmalaCounts(q);
      d.show(ayahs(q, 1, 1, 1)[0], t);
      DIVINE_NAMES.forEach(([label, ar], i) => d.row(`${label} ${ar}`, `ebced ${abjad(ar)}, geçiş ${t[i]}`));
      d.total = DIVINE_NAMES.reduce((sum, [, ar]) => sum + abjad(ar), 0);
      return d;
    } },
  { id: 21, text: "Besmele Sure 9'un başında yoktur; bu yüzden 114 surenin yalnızca 113'ü Besmele ile başlar. 27:30'daki fazladan Besmele bu eksiği tamamlar ve sayı 114 olur.", expected: 114, unit: 'Besmele', gap: true, story: missingAndExtra,
    count: q => {
      const d = new Draft(q);
      q.forEach(s => s.verses.forEach(v => { const i = findPhrase(v, BASMALA); if (i >= 0) d.phrase(v, i, 4); }));
      return d.row('Sure 9 başında', ayahs(q, 9, 0, 0).length).row("27:30 içinde", findPhrase(extraBasmala(q), BASMALA) >= 0 ? 1 : 0);
    } },
  { id: 22, text: "Besmele'nin eksik olduğu Sure 9'dan fazladan bulunduğu Sure 27'ye kadar, ikisi de dahil, 19 sure vardır.", expected: 19, unit: 'sure', gap: true, story: fromMissingToExtra,
    note: 'Sure 9 ve Sure 27 de sayıma dahildir.',
    count: q => { const d = new Draft(q); d.countSuras(range(9, 27)); const v = extraBasmala(q); d.highlight(v, findPhrase(v, BASMALA), 4); return d; } },
  { id: 23, text: '“Kaf” harfiyle başlayan Sure 50 içinde 57 tane “Kaf” vardır.', expected: 57, unit: 'harf', count: initials([50], 'Q') },
  { id: 24, finding: 'Sure 42\'deki Kaf sayısı, Sure 50\'deki Kaf sayısıyla aynıdır.', text: '“Kaf” harfiyle başlayan diğer tek sure olan Sure 42 içinde de 57 tane “Kaf” vardır.', expected: 57, unit: 'harf', story: sameKafs, count: initials([42], 'Q') },
  { id: 25, finding: 'İki suredeki toplam Kaf sayısı, Kuran\'daki sure sayısına eşittir.', text: '“Kaf” harfinin bu iki suredeki toplam geçişi 114\'tür ve Kuran\'daki sure sayısına eşittir.', expected: 114, unit: 'harf', story: kafsAndSuras,
    count: perSura([42, 50].map(n => ({ label: `Sure ${n}`, suras: [n], keys: 'Q' }))) },
  { id: 26, finding: '“Mecid” kelimesinin ebced değeri, Kaf ile başlayan iki surenin her birindeki Kaf sayısıyla aynıdır.', text: "Sure 50'nin ilk ayeti Kuran'ı “Mecid” (Şanlı) olarak tanımlar. “Mecid” kelimesinin ebced değeri 57'dir ve bu, “Kaf” ile başlayan iki suredeki “Kaf” sayısıyla aynıdır.", expected: 57, unit: 'ebced', story: spellMajid, note: 'Kelimenin başındaki “ال” (El-) takısı hesaba katılmaz.',
    count: q => { const d = new Draft(q); const v = ayahs(q, 50, 1, 1)[0]; const values = MAJID.map(([char]) => ABJAD[char]); d.spell(v, findPhrase(v, [/^المجيد$/]), 2, values); MAJID.forEach(([char, label], i) => d.row(`${label} ${char}`, values[i])); d.total = values.reduce((a, b) => a + b, 0); return d; } },
  { id: 27, finding: 'Lut\'un halkı yalnızca Sure 50\'de “Kavm” yerine “İhvan” diye anılır.', text: "Lut'un halkı Kuran'da her yerde “Kavm” olarak anılır; yalnızca Sure 50'de “İhvan” kelimesi kullanılır. “Kavm” denseydi Sure 50'deki “Kaf” sayısı 57 değil 58 olur, 19'un katı olmazdı.", expected: 1, unit: 'yerde “İhvan”',
    note: "Reşad Halife'nin kitabında gösterilen ayetler işaretlenir. Benzer bir örnek: “Mim” ile başlayan Sure 3'te (3:96) “Mekke” yerine “Bekke” kelimesi kullanılır. “Mekke” denseydi Sure 3'teki toplam 5662 değil 5663 olur, 19'un katı olmazdı.", story: onlyIkhwan, count: lot },
  { id: 28, text: '“Nun” harfiyle başlayan Sure 68 içinde 133 tane “Nun” vardır.', expected: 133, unit: 'harf',
    note: '68:1\'deki Başlangıç Seti birçok mushafta “ن” olarak geçer. Reşad Halife\'nin kitabında “نون” yazılıdır; burada da öyle yazılmıştır ve iki Nun sayılır.',
    fixed: [68], count: initials([68], 'N') },
  { id: 29, text: '“Sad” harfi Sure 7, 19 ve 38 başında yer alır. Bu harfin üç suredeki toplam geçişi 152\'dir.', expected: 152, unit: 'harf',
    note: '7:69\'daki kelime birçok mushafta Sad ile “بصطة” yazılır ve üstüne küçük bir Sin konur. Reşad Halife\'nin kitabında Sin ile “بسطة” yazılıdır; burada da öyle yazılmıştır.',
    fixed: [7],
    count: perSura([7, 19, 38].map(n => ({ label: `Sure ${n}`, suras: [n], keys: 'S' }))) },
  { id: 30, text: '“Ya-Sin” harfleriyle başlayan Sure 36 içinde bu iki harfin toplam geçişi 285\'tir.', expected: 285, unit: 'harf', note: '“Ya” sayımına ى ve ئ de girer.', count: initials([36], 'Ys') },
  { id: 31, text: "Sure 40'tan 46'ya kadar yedi sure “Ha-Mim” harfleriyle başlar. Bu iki harfin yedi suredeki toplam geçişi 2147'dir.", expected: 2147, unit: 'harf', count: hm(range(40, 46)) },
  { id: 32, finding: 'Yedi “Ha-Mim” suresini “Ayn-Sin-Kaf” harfleri iki gruba ayırır.', text: "Yedi “Ha-Mim” suresi, Sure 42'nin başındaki “Ayn-Sin-Kaf” harfleriyle iki gruba ayrılır. Her grubun toplamı da 19'un katıdır: 1121 (19×59) ve 1026 (19×54).", expected: 2147, unit: 'harf', story: splitByAynSinKaf,
    count: perSura([{ label: '1. grup (40–42)', suras: [40, 41, 42], keys: 'HM' }, { label: '2. grup (43–46)', suras: [43, 44, 45, 46], keys: 'HM' }], (d, q, sura, ayah) => { if (sura === 42 && ayah === 1) d.highlight(ayahs(q, 42, 2, 2)[0], 0, 1, 2); }) },
  { id: 33, text: "Sure 42 ile onu çevreleyen surelerde (Sure 41, 42 ve 43) “Ha” ve “Mim” harflerinin toplam geçişi 1045'tir.", expected: 1045, unit: 'harf', count: hm([41, 42, 43]) },
  { id: 34, text: "Kalan dört “Ha-Mim” suresinde (Sure 40, 44, 45 ve 46) “Ha” ve “Mim” harflerinin toplam geçişi 1102'dir.", expected: 1102, unit: 'harf', count: hm([40, 44, 45, 46]) },
  { id: 35, text: "Sure 42'nin başındaki “Ayn-Sin-Kaf” harflerinin bu suredeki toplam geçişi 209'dur.", expected: 209, unit: 'harf', count: initials([42], 'asQ') },
  { id: 36, text: "Sure 19, “Kef-He-Ya-Ayn-Sad” harfleriyle başlar. Bu beş harfin suredeki toplam geçişi 798'dir.", expected: 798, unit: 'harf',
    note: '“Ya” sayımına ى ve ئ, “He” sayımına ة de girer.', count: initials([19], 'khYaS') },
  { id: 37, text: "“He”, “Ta-He”, “Ta-Sin” ve “Ta-Sin-Mim” başlangıçları Sure 19, 20, 26, 27 ve 28'de iç içe geçer. Her surede yalnızca kendi başlangıcındaki bu harfler sayılır; beş surenin toplamı 1767'dir.", expected: 1767, unit: 'harf',
    note: 'Her surede yalnızca yanında yazan harfler sayılır. “He” sayımına ة de girer.',
    count: perSura([
      { label: 'Sure 19 (He)', suras: [19], keys: 'h' }, { label: 'Sure 20 (Ta, He)', suras: [20], keys: 'Th' }, { label: 'Sure 26 (Ta, Sin, Mim)', suras: [26], keys: 'TsM' },
      { label: 'Sure 27 (Ta, Sin)', suras: [27], keys: 'Ts' }, { label: 'Sure 28 (Ta, Sin, Mim)', suras: [28], keys: 'TsM' }]) },
  partial(38, 2, 'ALM', 9899),
  partial(39, 3, 'ALM', 5662),
  partial(40, 29, 'ALM', 1672),
  partial(41, 30, 'ALM', 1254),
  partial(42, 31, 'ALM', 817),
  partial(43, 32, 'ALM', 570),
  partial(44, 10, 'ALR', 2489),
  { ...partial(45, 11, 'ALR', 2489), text: "“Elif-Lam-Ra” harfleriyle başlayan Sure 11'de bu harflerin toplam geçişi, Sure 10'daki ile aynıdır: 2489." },
  partial(46, 12, 'ALR', 2375),
  partial(47, 14, 'ALR', 1197),
  partial(48, 15, 'ALR', 912),
  partial(49, 13, 'ALMR', 1482),
  partial(50, 7, 'ALMS', 5320),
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
      d.row('Başlangıçlardaki Harf', letters.size).row('Başlangıç Seti', sets.size).row('Başlangıçlı Sure', suras.size);
      d.total = letters.size + sets.size + suras.size;
      return d;
    } },
  { id: 52, finding: 'Bu ifade yalnızca Kuranî Başlangıçlarla birlikte geçer.', text: 'Kuran, Kuranî Başlangıçları kitabın mucizesi olarak tanımlar. “Bunlar bu kitabın mucizeleridir” ifadesi yalnızca başlangıçlarla birlikte geçer (10:1, 12:1, 13:1, 15:1, 26:2, 27:1, 28:2, 31:2).', expected: 8, unit: 'geçiş',
    note: 'Metinde “تلك ءايت الكتب” ve 27:1\'deki “تلك ءايت القرءان” ifadeleri bütün Kuran\'da aranır. Çeviri blogundur; “ءايت” kelimesi “ayetler” diye de çevrilir.',
    story: (r, q) => afterInitials(r, q),
    count: q => {
      const d = new Draft(q);
      let k = 0;
      numbered(q).forEach(v => { const i = findPhrase(v, [/^تلك$/, /^ءايت$/, /^(الكتب|القرءان)$/]); if (i >= 0) d.follows(ayahs(q, v.sura, 1, 1)[0], v, i, 3, ++k); });
      return d;
    } },
];

// Oynatıcı yazısının standardı, bütün maddelerde aynıdır:
// 1. Üst satır "yer · sayılan şey"dir ve baştan sona değişmez (TITLES).
// 2. Alt satırda yalnızca sayılar vardır; sonuç "toplam = 19 × kaç" diye biter.
// 3. Sağda o an sayılanın yeri durur (placeOf); sayım yokken boştur.
// Açıklama ve seslendirme cümleleri oynatıcıya yazılmaz.
const TITLES: Record<number, string> = {
  1: '1:1 · harf', 2: "Kuran · sure", 3: '96:1-5 · kelime', 4: '96:1-5 · harf', 5: 'Sure 96 · ayet',
  6: 'Sure 96 → 114 · sure', 7: 'Sure 96 · harf', 8: 'Sure 110 · kelime', 9: '110:1 · harf', 10: '68:1-9 · kelime', 11: '73:1-10 · kelime',
  12: '74:30 · on dokuz sayısı', 13: '74:30 → 1:1 · harf', 14: 'Kuran · “İsm”', 15: 'Kuran · “Bsm”', 16: 'Kuran · “Allah”', 17: 'Kuran · “Rahman”', 18: 'Kuran · “Rahim”',
  19: 'Besmele · çarpanlar', 20: 'Besmele · ebced değeri', 21: 'Kuran · sure ve Besmele', 22: 'Sure 9 → 27 · sure', 23: 'Sure 50 · Kaf', 24: 'Sure 42 · Kaf',
  25: 'Sure 42, 50 · Kaf', 26: '50:1 · “Mecid”', 27: "Kuran · Lut'un halkı", 28: 'Sure 68 · Nun', 29: 'Sure 7, 19, 38 · Sad', 30: 'Sure 36 · Ya, Sin',
  31: 'Sure 40-46 · Ha, Mim', 32: 'Sure 40-46 · Ha, Mim', 33: 'Sure 41-43 · Ha, Mim', 34: 'Sure 40, 44-46 · Ha, Mim', 35: 'Sure 42 · Ayn, Sin, Kaf',
  36: 'Sure 19 · Kef, He, Ya, Ayn, Sad', 37: 'Sure 19-20, 26-28 · He, Ta, Sin, Mim', 51: 'Kuran · Kuranî Başlangıçlar',
  52: 'Kuran · “Bunlar bu kitabın mucizeleridir”', };
export const titleOf = ({ id, partial }: Claim) => (partial ? `Sure ${partial.sura} · ${partial.set.join(', ')}` : TITLES[id]);

// Sayılanın yeri. Üst satırda yazan sure yinelenmez: tek surelik sayımda "Ayet 98", ötekilerde "Sure 40, ayet 7";
// numarasız Besmele "Besmele"dir. Tek ayetlik sayımda yer zaten üst satırdadır
export const placeOf = (claim: Claim, { units }: Result, { scene, turn, to }: Beat) => {
  if (scene?.place !== undefined) return scene.place;
  const u = units[to - 1];
  const title = titleOf(claim);
  if (!turn || !u || /^\d+:\d+ · /.test(title)) return '';
  if (isSura(u)) return `Sure ${u.number}`;
  if (/^(Sure \d+|\d+:\d+-\d+) · /.test(title)) return u.ayah ? `Ayet ${u.ayah}` : 'Besmele';
  return `Sure ${u.sura}, ${u.ayah ? `ayet ${u.ayah}` : 'Besmele'}`;
};

export const beatsOf = (claim: Claim, result: Result, quran: Sura[]) => {
  if (claim.story) return claim.story(result, quran);
  const unit = claim.unit.split(' (')[0];
  const beats = countBeats(result, quran, result.units.length === result.total ? unit : 'yer');
  const last = beats[beats.length - 1];
  const sums = sumRows(result, last);
  return last && !sums.length ? [...beats, closing(result, last, unit)] : [...beats, ...sums];
};

// Satırları toplamı vermeyen ya da tek sayılık maddelerin son sahnesi: toplam, son sayılan yerden uçar
const closing = ({ rows, total, units, legend }: Result, last: Beat, unit?: string): Beat => ({
  ...last, ms: 1200, turn: undefined,
  scene: rows.length > 1
    ? { tally: rows.map(row => ({ label: row.label, value: row.value, tone: toneOfLabel(legend, row.label) })) }
    : { totals: [], grand: { id: 'grand', value: total, label: unit, times: nineteen(total), from: { part: 'word', verse: '', n: units.length } } },
});

// Blogun tablolarında her sayı türünün rengi vardır; altyazıdaki sayılar aynı renkleri alır (renkler index.css'te)
export type Kind = 'sure' | 'ayet' | 'harf' | 'kelime' | 'adet' | 'ayetadedi' | 'ebced' | 'kat';
const OPERANDS: Record<string, Kind> = { sura: 'sure', ayah: 'ayet', times: 'kelime', by: 'kat', abjad: 'ebced', value: 'ebced', letters: 'harf', suras: 'adet' };
// Sayının ne olduğu; bir işlemin ara sonucunda yoktur, o sayımın rengindedir
export const kindOfTerm = (term: Term): Kind | undefined => OPERANDS[term.id.replace(/\d+$/, '')];
const ROWS: Record<string, Kind> = { 'Başlangıç Seti': 'kelime', 'Başlangıçlardaki Harf': 'harf' };
// Kendi rengi olmayan sayacın ya da toplamın neyi saydığı. Farklı şeyleri toplayan (15, 19, 51) ve sondan sıra veren (6)
// maddelerin sonucu tablolarda da renksizdir. Mor yalnızca Kuran'ın 114 suresinin tamamınındır; daha az sure siyah kalır
export const kindOfTotal = (claim: Claim, label?: string): Kind | undefined => {
  if (label && ROWS[label]) return ROWS[label];
  const { unit } = claim;
  if (unit.startsWith('harf')) return 'harf';
  if (unit === 'Besmele' && label === 'sure') return 'adet';
  if (unit === 'sure') return claim.expected === 114 ? 'adet' : undefined;
  if (unit === 'ayet') return 'ayetadedi';
  if (unit.startsWith('ebced')) return 'ebced';
  return ['kelime', 'geçiş', 'Besmele'].includes(unit) || unit.startsWith('yerde') ? 'kelime' : undefined;
};

// Satır bir harfe aitse rengi: "Ha" ya da "Kavm (قوم)"
export const toneOfLabel = (legend: Legend | undefined, label: string) => {
  const tone = legend?.labels.indexOf(label.split(' (')[0]) ?? -1;
  return tone < 0 ? undefined : tone;
};

// Toplamı satırlardan oluşan maddeler (Sure 42: 57, Sure 50: 57) sayımın sonunda altyazıda toplanır
const sumRows = ({ rows, total, legend }: Result, last: Beat | undefined): Beat[] => {
  const totals: Term[] = rows.map((row, i) => ({ id: `row${i}`, value: parseInt(row.value, 10), label: row.label.replace(/^(Sure \d+) \(.*/, '$1'), tone: toneOfLabel(legend, row.label) }));
  if (!last || rows.length < 2 || totals.reduce((sum, t) => sum + Number(t.value), 0) !== total) return [];
  const add = (ms: number, scene: Scene): Beat => ({ ...last, ms, turn: undefined, scene: { totals, ...scene } });
  return [add(900, {}), add(1800, { grand: { id: 'grand', value: total, label: 'toplam', times: nineteen(total) } })];
};

// İşaretli farkı: "+5", "−1", "0"
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

// Mushaftaki sayımdan sonra Reşad'ın sayısı, farklı çıkan her ayet ve harf harf fark gösterilir
const withDiffs = (r: Result, q: Sura[]): Beat[] => {
  const counted = countBeats(r, q, 'harf');
  const last = counted[counted.length - 1];
  const labels = r.legend!.labels;
  const { diffs, resad } = r.table!;
  const claimed = resad.reduce((a, b) => a + b, 0);
  const gaps = r.rows.map((row, i) => Number(row.value) - resad[i]);
  const add = (scene: Scene, label = last.label, page = last.page): Beat => ({ ...last, ms: 1800, hold: 2200, turn: undefined, label, page, scene });
  return [
    ...counted,
    ...sumRows(r, last),
    add({ place: "Reşad Halife'nin kitabı", totals: resad.map((value, i) => ({ id: `resad${i}`, value, label: labels[i], tone: i })), grand: { id: 'resad', value: claimed, label: 'toplam', times: nineteen(claimed) } }),
    ...diffs.map(({ sura, ayah, label, tone, table, mushaf }) => {
      const verse = q[sura - 1].verses.find(v => v.ayah === ayah)!;
      const key = verseKey(verse);
      // Ayet iki sayfaya bölünmüşse harfin daha çok geçtiği sayfa açılır
      const pages = r.units.filter((u, i) => !isSura(u) && verseKey(u) === key && r.legend!.units[i] === tone).map(u => u.page).sort((a, b) => a - b);
      return add({
        place: `Ayet ${ayah} · ${label}`,
        focus: { verse: key, tone },
        tally: [{ label: 'Reşad Halife', value: table, tone }, { label: 'Mushaf', value: mushaf }],
      }, labelOf(verse, q), pages[Math.floor(pages.length / 2)]);
    }),
    add({ place: 'Fark', tally: [...gaps.map((value, i) => ({ label: labels[i], value: signed(value), tone: i })), { label: 'Toplam', value: signed(r.total - claimed) }] }),
  ];
};

// Her sayım birimi (harf, kelime, ayet, sure) 551 ms (19×29) sürer; sayfa da 551 ms'de çevrilir.
// Sıradaki birim başka sayfadaysa sayfa çevrilir ve numara, sayfa açıldığı anda belirir.
export const COUNT_MS = 551;

function countBeats({ units, legend }: Result, quran: Sura[], unit?: string): Beat[] {
  if (units.length < 2) return [];
  const beats: Beat[] = [];
  // Harflerin kendi rengi varsa altyazıda her birinin sayacı kendi renginde ilerler
  const counts = legend?.labels.map(() => 0);
  let counted = 0;
  const tallyTo = (to: number): Scene | undefined => {
    if (!legend || !counts) return unit ? { tally: [{ label: unit, value: to }] } : undefined;
    while (counted < to) counts[legend.units[counted++]]++;
    return { tally: legend.labels.map((label, tone) => ({ label, value: counts[tone], tone })) };
  };
  units.forEach((u, i) => beats.push({ to: i + 1, page: u.page, ms: COUNT_MS, turn: COUNT_MS, label: labelOf(u, quran), scene: tallyTo(i + 1) }));
  return beats;
}

const results = new Map<number, Result>();
export function countClaim(claim: Claim, quran: Sura[]): Result {
  let r = results.get(claim.id);
  if (!r) {
    r = claim.count(quran).finish();
    if (claim.fixed) {
      // Yalnızca bu sayımı değiştiren düzeltmeler: Sad sayımını 7. suredeki Elif düzeltmeleri etkilemez
      const isElif = claim.id >= 38;
      r.fixes = FIXES.filter(f => claim.fixed!.includes(f.sura) && (isElif || f.sura !== 7 || f.ayah === 69));
      const bare = claim.count(withoutFixes(quran));
      r.unfixed = bare.total;
    }
    results.set(claim.id, r);
  }
  return r;
}
