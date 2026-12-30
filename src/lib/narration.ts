/*
 * Seslendirme metinleri. Her cümle sahnenin bir adımına bağlıdır: sayı, oynatmadaki adımın sırasıdır
 * (0 ilk adım, -1 son adım); intro ise sayım başlamadan, mushaf daha işaretsizken okunan sunuştur.
 * Yeri sayıma göre değişen adımların cümlesi, sahnedeki adıyla (Beat.cue) cues'ta durur.
 * Cümle, adımı ekrana geldiği anda başlar; sıradaki adım cümle bitmeden gelmez.
 *
 * Sunuş blogdaki maddenin kendisidir (BLOG); ardından sayım başlar, sonuç blogdaki tablonun başlığıyla söylenir (RESULTS). Soru, çağrı ("sayalım", "bakalım") ve duygu katan söz yoktur.
 * Rakam, iki nokta ve parantez kullanılmaz:
 * "110:1" yüz on bir diye, cümle sonundaki "19." on dokuzuncu diye okunur. Ayet yeri "Sure yüz onun birinci ayeti" diye söylenir:
 * sure blogdaki gibi sayıyla anılır ("Sure 68"), sıra sayısı ("-inci") yalnızca ayetlerde kullanılır.
 */
import { listOf } from './claims';
import type { Beat, Claim, Result } from './claims';

type Script = Record<number, string> & { intro?: string; cues?: Record<string, string> };
export const INTRO = -1; // sunuşun narrationOf sonucundaki sırası

const ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
// 2698 -> "iki bin altı yüz doksan sekiz"
export const inWords = (n: number): string => {
  if (n >= 1000) return [n < 2000 ? '' : inWords(Math.floor(n / 1000)), 'bin', inWords(n % 1000)].filter(Boolean).join(' ');
  const hundreds = Math.floor(n / 100);
  return [hundreds > 1 ? ONES[hundreds] : '', hundreds ? 'yüz' : '', TENS[Math.floor(n / 10) % 10], ONES[n % 10]].filter(Boolean).join(' ');
};

const ORDINALS: Record<string, string> = {
  bir: 'birinci', iki: 'ikinci', üç: 'üçüncü', dört: 'dördüncü', beş: 'beşinci', altı: 'altıncı', yedi: 'yedinci', sekiz: 'sekizinci', dokuz: 'dokuzuncu',
  on: 'onuncu', yirmi: 'yirminci', otuz: 'otuzuncu', kırk: 'kırkıncı', elli: 'ellinci', altmış: 'altmışıncı', yetmiş: 'yetmişinci', seksen: 'sekseninci', doksan: 'doksanıncı', yüz: 'yüzüncü',
};
// 29 -> "yirmi dokuzuncu"
const ordinal = (n: number) => {
  const words = inWords(n).split(' ');
  return [...words.slice(0, -1), ORDINALS[words[words.length - 1]]].join(' ');
};
const capital = (text: string) => text[0].toLocaleUpperCase('tr') + text.slice(1);

// Sayının okunuşuna hâl eki: "altmış sekiz" + in -> "altmış sekizin", "dört" + e -> "dörde"
type Case = '' | 'in' | 'de' | 'den' | 'e';
const withCase = (text: string, c: Case) => {
  if (!c) return text;
  const vowel = text.match(/[aeıioöuü](?=[^aeıioöuü]*$)/)?.[0] ?? 'e';
  const front = 'eiöü'.includes(vowel);
  const four = front ? ('öü'.includes(vowel) ? 'ü' : 'i') : 'ou'.includes(vowel) ? 'u' : 'ı';
  const open = /[aeıioöuü]$/.test(text);
  const hard = /[fstkçşhp]$/.test(text);
  const base = c === 'in' || c === 'e' ? text.replace(/dört$/, 'dörd') : text;
  if (c === 'in') return `${base}${open ? 'n' : ''}${four}n`;
  if (c === 'e') return `${base}${open ? 'y' : ''}${front ? 'e' : 'a'}`;
  return `${base}${hard ? 't' : 'd'}${front ? 'e' : 'a'}${c === 'den' ? 'n' : ''}`;
};
// Sure 68 -> "Sure altmış sekiz"; birden çok sure: "Sure kırk iki ve elli"; ek sonuncuya gelir
const sura = (numbers: number | number[], c: Case = '') => {
  const words = ([] as number[]).concat(numbers).map(inWords);
  const last = withCase(words.pop()!, c);
  return `Sure ${words.length ? `${words.join(', ')} ve ${last}` : last}`;
};

// 9899 -> "dokuz bin sekiz yüz doksan dokuzdur"
const isWords = (n: number) => {
  const text = inWords(n);
  const vowel = text.match(/[aeıioöuü](?=[^aeıioöuü]*$)/)![0];
  const four = { a: 'ı', ı: 'ı', o: 'u', u: 'u', e: 'i', i: 'i', ö: 'ü', ü: 'ü' }[vowel];
  return `${text}${/[fstkçşhp]$/.test(text) ? 't' : 'd'}${four}r`;
};

// Sayımın sonunda sonucun adı ve sayı söylenir: "Harf sayısı, on dokuz." Ad, blogdaki tabloda sonucun durduğu sütunun
// başlığıdır (başlık yoksa sonuç satırının adı). "Toplam" yalnızca birkaç sayımın toplandığı yerde söylenir.
const RESULTS: Record<string, number[]> = {
  'Harf sayısı': [1, 4, 7, 9],
  'Sure sayısı': [2, 22],
  'Kelime sayısı': [3, 8, 10, 11],
  'Ayet sayısı': [5],
  'Sondan sıra': [6],
  'Ortak sayı': [13],
  "Kuran'daki geçiş sayısı": [14, 16, 17, 18],
  'Besmele sayısı': [21],
  'Kaf sayısı': [23, 24],
  'Toplam Kaf sayısı': [25],
  'Nun sayısı': [28],
  'Toplam Sad sayısı': [29],
  'Toplam geçiş sayısı': [30, 31, 32, 33, 34, 35, 36, 37],
};
const nameOfResult = (id: number) => Object.keys(RESULTS).find(name => RESULTS[name].includes(id)) ?? 'Toplam';

// Ara cümlesi olan ya da kalıba sığmayan maddeler; -1 yazılmazsa sonuç RESULTS'taki adıyla söylenir
const SCRIPTS: Record<number, Script> = {
  12: { [-1]: `${sura(74, 'in')} otuzuncu ayetinde on dokuz sayısı vardır.` },
  13: {
    0: `${sura(74, 'in')} otuzuncu ayetinde on dokuz sayısı vardır.`,
    1: 'Vahiy sırasında bu ayetten sonra on dokuz harfli Besmele vardır.',
  },
  15: {
    0: 'Birinci geçiş.',
    1: `${sura(1)},`,
    2: 'birinci ayet.',
    3: 'Bir artı bir, iki.',
    5: 'İkinci geçiş.',
    6: `${sura(11)},`,
    7: 'kırk birinci ayet.',
    8: 'On bir artı kırk bir, elli iki.',
    10: 'Üçüncü geçiş.',
    11: `${sura(27)},`,
    12: 'otuzuncu ayet.',
    13: 'Yirmi yedi artı otuz, elli yedi.',
    15: 'Geçiş sayısı, üç.',
    16: 'Toplam yüz on dört.',
    [-1]: 'On dokuzun tam altı katı.',
  },
  19: {
    0: 'Birinci kelime, İsim.',
    1: 'Geçiş sayısı, on dokuz.',
    2: 'Bölü on dokuz.',
    3: 'Bir.',
    5: 'İkinci kelime, Allah.',
    6: 'Geçiş sayısı, iki bin altı yüz doksan sekiz.',
    7: 'Bölü on dokuz.',
    8: 'Yüz kırk iki.',
    10: 'Üçüncü kelime, Rahman.',
    11: 'Geçiş sayısı, elli yedi.',
    12: 'Bölü on dokuz.',
    13: 'Üç.',
    15: 'Dördüncü kelime, Rahim.',
    16: 'Geçiş sayısı, yüz on dört.',
    17: 'Bölü on dokuz.',
    18: 'Altı.',
    21: 'Çarpanların toplamı, yüz elli iki.',
    [-1]: 'On dokuzun tam sekiz katı.',
  },
  20: {
    0: 'Birinci kelime, İsim.',
    1: 'Geçiş sayısı, on dokuz.',
    2: 'Vahid isminin ebced değeri,',
    3: 'on dokuz.',
    5: 'İkinci kelime, Allah.',
    6: 'Geçiş sayısı, iki bin altı yüz doksan sekiz.',
    7: 'Zül Fadl El Azim isminin ebced değeri,',
    8: 'iki bin altı yüz doksan sekiz.',
    9: 'On dokuzun tam yüz kırk iki katı.',
    10: 'Üçüncü kelime, Rahman.',
    11: 'Geçiş sayısı, elli yedi.',
    12: 'Mecid isminin ebced değeri,',
    13: 'elli yedi.',
    14: 'On dokuzun tam üç katı.',
    15: 'Dördüncü kelime, Rahim.',
    16: 'Geçiş sayısı, yüz on dört.',
    17: 'Cami isminin ebced değeri,',
    18: 'yüz on dört.',
    19: 'On dokuzun tam altı katı.',
    [-1]: 'Kelimelerin geçiş sayıları, bu dört ismin ebced değerine karşılık gelir.',
  },
  21: {
    8: `${sura(9, 'in')} başında Besmele yoktur.`,
    27: `${sura(27, 'in')} otuzuncu ayetinde fazladan bir Besmele vardır.`,
  },
  24: { cues: { equal: `${sura(50, 'de')} de elli yedi tane Kaf vardır.` } },
  25: {
    cues: {
      group: `${sura(42, 'de')} elli yedi tane Kaf vardır.`,
      groups: `${sura(50, 'de')} elli yedi tane Kaf vardır.`,
      equal: "Bu, Kuran'daki sure sayısına eşittir.",
    },
  },
  26: {
    0: `${sura(50, 'in')} birinci ayetinde Mecid kelimesi vardır.`,
    1: 'Mim,',
    2: 'kırk.',
    3: 'Cim,',
    4: 'üç.',
    5: 'Ya,',
    6: 'on.',
    7: 'Dal,',
    8: 'dört.',
    9: 'Ebced değeri, elli yedi.',
    [-2]: 'On dokuzun tam üç katı.',
    cues: { equal: 'Bu, Kaf ile başlayan iki suredeki Kaf sayısıyla aynıdır.' },
  },
  27: {
    [-2]: 'On yerde Kavm, bir yerde İhvan. İhvan kelimesi yalnızca Sure ellide kullanılır.',
    [-1]: 'Sure ellideki Kaf sayısı, elli yedi. On dokuzun tam üç katı.',
    cues: { ihvan: `${sura(50, 'in')} on üçüncü ayetinde Lut'un halkı için Kavm değil, İhvan kelimesi kullanılır.` },
  },
  32: {
    cues: {
      split: `${sura(42, 'in')} başında, Ha Mim harflerinden sonra Ayn Sin Kaf harfleri gelir. Yedi Ha Mim suresi bu harflerle iki gruba ayrılır.`,
      group: `Birinci grup, ${sura(42)} ile biter. Ha ve Mim harflerinin bu gruptaki geçiş sayısı, bin yüz yirmi bir. On dokuzun tam elli dokuz katı.`,
      groups: 'Ha ve Mim harflerinin ikinci gruptaki geçiş sayısı, bin yirmi altı. On dokuzun tam elli dört katı.',
    },
  },
  // Her geçişte Başlangıç Seti (çift adım) ve ifade (tek adım) yanar
  52: {
    ...Object.fromEntries(([[10, 1, 1], [12, 1, 1], [13, 1, 1], [15, 1, 1], [26, 1, 2], [27, 1, 1], [28, 1, 2], [31, 1, 2]] as const).flatMap(([number, set, at], i) => [
      [2 * i, `${sura(number, 'in')} ${ordinal(set)} ayetinde Başlangıç Seti vardır.`],
      [2 * i + 1, set === at ? 'İfade aynı ayette, Başlangıç Setinin hemen ardından gelir.' : 'İfade, Başlangıç Ayetinden hemen sonraki ayettedir.'],
    ])),
    [-1]: 'İfade sekiz yerde geçer. Sekizi de bir Başlangıç Setinin ardındadır.',
  },
  51: {
    [-1]: 'Bu üç sayının toplamı, elli yedi. On dokuzun tam üç katı.',
  },
};

// Sunuş, blogdaki maddenin kendisidir; yalnızca sesli okunacak biçime getirilmiştir:
// sayılar yazıyla, ayet yeri "yani Sure doksan altının ilk beş ayeti" diye, tırnak ve parantez yok.
// 38–50. maddelerin sunuşu blogdaki kalıptan üretilir (scriptOf).
const BLOG: Record<number, string> = {
  1: "Kuran'ın açılış ifadesi olan Besmele, yani Sure birin birinci ayeti, on dokuz harften oluşur.",
  2: 'Kuran yüz on dört sureden oluşur.',
  3: "Kuran'ın ilk vahyi, yani Sure doksan altının ilk beş ayeti, on dokuz kelimeden oluşur.",
  4: "Kuran'ın ilk vahyi, yani Sure doksan altının ilk beş ayeti, yetmiş altı harften oluşur.",
  5: 'Vahiy sırasına göre ilk sure, yani Sure doksan altı, on dokuz ayetten oluşur.',
  6: "Vahiy sırasına göre ilk sure olan Sure doksan altı, Kuran'ın sonundan on dokuzuncu sıradadır.",
  7: 'Vahiy sırasına göre ilk sure olan Sure doksan altı, iki yüz seksen beş harften oluşur.',
  8: 'Vahyedilen son sure, yani Sure yüz on, on dokuz kelimeden oluşur.',
  9: 'Vahyedilen son surenin ilk ayeti, yani Sure yüz onun birinci ayeti, on dokuz harften oluşur.',
  10: 'İkinci vahiy, yani Sure altmış sekizin ilk dokuz ayeti, otuz sekiz kelimeden oluşur.',
  11: 'Üçüncü vahiy, yani Sure yetmiş üçün ilk on ayeti, elli yedi kelimeden oluşur.',
  12: 'Dördüncü vahiy, yani Sure yetmiş dördün ilk otuz ayeti, on dokuz sayısının kendisini getirir.',
  13: "Vahiy sırasına göre Sure yetmiş dördün otuzuncu ayetinde geçen on dokuz sayısını, beşinci vahiy olan Sure birin on dokuz harfli Besmele'si takip eder.",
  14: "Besmele'nin ilk kelimesi İsim, Kuran'da on dokuz kez geçer.",
  15: "Bism kelimesi kendine özgü yazılışıyla Kuran'da üç kez geçer. Geçiş sayısı ile sure ve ayet numaralarının toplamı yüz on dörttür.",
  16: "Besmele'nin ikinci kelimesi Allah, Kuran'da iki bin altı yüz doksan sekiz kez geçer.",
  17: "Besmele'nin üçüncü kelimesi Rahman, Kuran'da elli yedi kez geçer.",
  18: "Besmele'nin dördüncü kelimesi Rahim, Kuran'da yüz on dört kez geçer.",
  19: "Besmele'deki kelimelerin geçiş sayıları on dokuzun bir, yüz kırk iki, üç ve altı katıdır. Bu çarpanların toplamı yüz elli ikidir.",
  20: "Besmele'deki kelimelerin geçiş sayıları, Tanrı'nın dört isminin ebced değerine karşılık gelir.",
  21: "Besmele Sure dokuzun başında yoktur; bu yüzden yüz on dört surenin yalnızca yüz on üçü Besmele ile başlar. Sure yirmi yedinin otuzuncu ayetindeki fazladan Besmele bu eksiği tamamlar ve sayı yüz on dört olur.",
  22: "Besmele'nin eksik olduğu Sure dokuzdan fazladan bulunduğu Sure yirmi yediye kadar, ikisi de dahil, on dokuz sure vardır.",
  23: 'Kaf harfiyle başlayan Sure ellide elli yedi tane Kaf vardır.',
  24: 'Kaf harfiyle başlayan diğer tek sure olan Sure kırk ikide de elli yedi tane Kaf vardır.',
  25: "Kaf harfinin bu iki suredeki toplam geçişi yüz on dörttür ve Kuran'daki sure sayısına eşittir.",
  26: "Sure ellinin ilk ayeti Kuran'ı Mecid, yani Şanlı olarak tanımlar. Mecid kelimesinin ebced değeri elli yedidir ve bu, Kaf ile başlayan iki suredeki Kaf sayısıyla aynıdır.",
  27: "Lut'un halkı Kuran'da her yerde Kavm olarak anılır; yalnızca Sure ellide İhvan kelimesi kullanılır. Kavm denseydi Sure ellideki Kaf sayısı elli yedi değil elli sekiz olur, on dokuzun katı olmazdı.",
  28: 'Nun harfiyle başlayan Sure altmış sekizde yüz otuz üç tane Nun vardır.',
  29: 'Sad harfi Sure yedi, on dokuz ve otuz sekizin başında yer alır. Bu harfin üç suredeki toplam geçişi yüz elli ikidir.',
  30: 'Ya Sin harfleriyle başlayan Sure otuz altıda bu iki harfin toplam geçişi iki yüz seksen beştir.',
  31: 'Sure kırktan kırk altıya kadar yedi sure Ha Mim harfleriyle başlar. Bu iki harfin yedi suredeki toplam geçişi iki bin yüz kırk yedidir.',
  32: 'Yedi Ha Mim suresi, Sure kırk ikinin başındaki Ayn Sin Kaf harfleriyle iki gruba ayrılır. Her grubun toplamı da on dokuzun katıdır: bin yüz yirmi bir ve bin yirmi altı.',
  33: 'Sure kırk iki ile onu çevreleyen surelerde, yani Sure kırk bir, kırk iki ve kırk üçte, Ha ve Mim harflerinin toplam geçişi bin kırk beştir.',
  34: 'Kalan dört Ha Mim suresinde, yani Sure kırk, kırk dört, kırk beş ve kırk altıda, Ha ve Mim harflerinin toplam geçişi bin yüz ikidir.',
  35: 'Sure kırk ikinin başındaki Ayn Sin Kaf harflerinin bu suredeki toplam geçişi iki yüz dokuzdur.',
  36: 'Sure on dokuz, Kef He Ya Ayn Sad harfleriyle başlar. Bu beş harfin suredeki toplam geçişi yedi yüz doksan sekizdir.',
  37: 'He, Ta He, Ta Sin ve Ta Sin Mim başlangıçları Sure on dokuz, yirmi, yirmi altı, yirmi yedi ve yirmi sekizde iç içe geçmiş bir yapı oluşturur. Her surede yalnızca kendi başlangıcındaki bu harfler sayılır; beş surenin toplamı bin yedi yüz altmış yedidir.',
  51: 'On dört farklı Arapça harf, Kuranî Başlangıçların on dört farklı setini oluşturur ve yirmi dokuz surenin başında yer alır. Bu üç sayının toplamı elli yedidir.',
  52: 'Kuran, Kuranî Başlangıçları kitabın mucizesi olarak tanımlar. Bunlar bu kitabın mucizeleridir ifadesi yalnızca başlangıçlarla birlikte geçer.',
};

const scriptOf = ({ id, partial, expected }: Claim, { total, rows, table }: Result): Script => {
  const closing = `${nameOfResult(id)}, ${inWords(total)}.${total % 19 || total === 19 ? '' : ` On dokuzun tam ${inWords(total / 19)} katı.`}`;
  if (partial && table) {
    const { sura: number, set } = partial;
    const claimed = table.resad.reduce((a, b) => a + b, 0);
    const counts = (values: number[]) => values.map((n, i) => `${inWords(n)} ${rows[i].label}`).join(', ');
    const nineteen = (n: number) => (n % 19 ? 'Bu sayı on dokuzun katı değildir.' : n === 19 ? '' : `On dokuzun tam ${inWords(n / 19)} katı.`);
    const more = (n: number) => `${inWords(Math.abs(n))} ${n > 0 ? 'fazladır' : 'eksiktir'}`;
    const gaps = rows.map((row, i) => ({ label: row.label, n: Number(row.value) - table.resad[i] })).filter(g => g.n);
    // Sondan başa doğru: withDiffs'in sayımdan sonraki adımlarıyla aynı sırada
    const ending = [
      `${capital(counts(rows.map(row => Number(row.value))))}.`,
      `Mushaftaki toplam geçiş sayısı, ${inWords(total)}. ${nineteen(total)}`,
      `Reşad Halife'nin kitabında ${counts(table.resad)} yazılmıştır. Toplam geçiş sayısı, ${inWords(claimed)}. ${nineteen(claimed)}`,
      ...table.diffs.map((d, i) => `${i ? `${capital(ordinal(d.ayah))} ayette` : `${sura(number, 'in')} ${ordinal(d.ayah)} ayetinde`} Reşad Halife ${inWords(d.table)} ${d.label} yazmıştır, mushafta ${inWords(d.mushaf)} ${d.label} sayılmıştır.`),
      gaps.length
        ? `Mushafta, Reşad Halife'nin sayımına göre ${gaps.map(g => `${g.label} sayısı ${more(g.n)}`).join('. ')}.${total === claimed ? ' Toplam geçiş sayısı aynıdır.' : ` Toplam geçiş sayısı ${more(total - claimed)}.`} Çalışmalar sürmektedir.`
        : `${table.diffs.length ? 'Ayetlerdeki farklar birbirini dengeler. ' : ''}Mushaftaki toplam geçiş sayısı, Reşad Halife'nin kitabındakiyle aynıdır.`,
    ];
    return {
      intro: `${set.join(' ')} harfleriyle başlayan ${sura(number, 'de')} bu harflerin toplam geçişi${id === 45 ? `, ${sura(10, 'de')}ki ile aynıdır: ${inWords(expected)}` : ` ${isWords(expected)}`}.`,
      ...Object.fromEntries(ending.map((text, i) => [i - ending.length, text])),
    };
  }
  return { [SCRIPTS[id]?.cues?.equal ? -2 : -1]: closing, ...SCRIPTS[id], ...(BLOG[id] && { intro: BLOG[id] }) };
};

// Cümlenin ses dosyasının adı (uzantısız)
export const recordingName = (text: string) => Array.from(text).reduce((h, ch) => (Math.imul(h, 31) + ch.codePointAt(0)!) >>> 0, 7).toString(36);

// Adım sırası -> cümle
export function narrationOf(claim: Claim, result: Result, steps: Beat[]): Map<number, string> {
  const { cues, intro, ...script } = scriptOf(claim, result);
  const lines = Object.entries(script as Record<string, string>).map(([k, text]) => [Number(k) < 0 ? steps.length + Number(k) : Number(k), text] as const);
  if (intro) lines.push([INTRO, intro]);
  steps.forEach(({ cue }, i) => { if (cue && cues?.[cue]) lines.push([i, cues[cue]]); });
  return new Map(lines.sort((a, b) => a[0] - b[0]));
}
