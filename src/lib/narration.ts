/*
 * Seslendirme metinleri. Her cümle sahnenin bir adımına bağlıdır: sayı, oynatmadaki adımın sırasıdır
 * (0 ilk adım, -1 son adım); intro ise sayım başlamadan, mushaf daha işaretsizken okunan sunuştur.
 * Cümle, adımı ekrana geldiği anda başlar; sıradaki adım cümle bitmeden gelmez.
 *
 * Sunuş blogdaki maddenin kendisidir (BLOG); ardından sayım başlar, toplam söylenir. Soru, çağrı ("sayalım", "bakalım") ve duygu katan söz yoktur.
 * Rakam, iki nokta ve parantez kullanılmaz:
 * "110:1" yüz on bir diye, cümle sonundaki "19." on dokuzuncu diye okunur. Ayet yeri "Sure yüz onun birinci ayeti" diye söylenir:
 * sure blogdaki gibi sayıyla anılır ("Sure 68"), sıra sayısı ("-inci") yalnızca ayetlerde kullanılır.
 */
import { listOf } from './claims';
import type { Claim, Result } from './claims';

type Script = Record<number, string> & { intro?: string };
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

// Her sunuş aynı dizilişle kurulur: yer, sayı, öge, "vardır". Sayı mushaftan hesaplanan toplamdır.
const FACTS: Record<number, [place: string, item: string]> = {
  1: [`${sura(1, 'in')} birinci ayetinde`, 'harf'],
  2: ["Kuran'da", 'sure'],
  3: [`İlk vahiy olan ${sura(96, 'in')} ilk beş ayetinde`, 'kelime'],
  4: [`İlk vahiy olan ${sura(96, 'in')} ilk beş ayetinde`, 'harf'],
  5: [`İlk vahyedilen sure olan ${sura(96, 'de')}`, 'ayet'],
  6: [`${sura(96, 'den')} Kuran'ın sonuna kadar`, 'sure'],
  7: [`İlk vahyedilen sure olan ${sura(96, 'de')}`, 'harf'],
  8: [`Son vahyedilen sure olan ${sura(110, 'de')}`, 'kelime'],
  9: [`Son vahyedilen sure olan ${sura(110, 'in')} birinci ayetinde`, 'harf'],
  10: [`İkinci vahiy olan ${sura(68, 'in')} ilk dokuz ayetinde`, 'kelime'],
  11: [`Üçüncü vahiy olan ${sura(73, 'in')} ilk on ayetinde`, 'kelime'],
  14: ["Kuran'da", 'İsim kelimesi'],
  16: ["Kuran'da", 'Allah kelimesi'],
  17: ["Kuran'da", 'Rahman kelimesi'],
  18: ["Kuran'da", 'Rahim kelimesi'],
  21: ["Kuran'da", 'Besmele'],
  22: [`Başında Besmele olmayan ${sura(9, 'den')}, içinde fazladan Besmele olan ${sura(27, 'e')} kadar`, 'sure'],
  23: [`${sura(50, 'de')}`, 'Kaf harfi'],
  24: [`${sura(42, 'de')}`, 'Kaf harfi'],
  25: [`${sura([42,50], 'de')}`, 'Kaf harfi'],
  28: [`${sura(68, 'de')}`, 'Nun harfi'],
  29: [`${sura([7,19,38], 'de')}`, 'Sad harfi'],
  30: [`${sura(36, 'de')}`, 'Ya ve Sin harfi'],
  31: [`${sura(40, 'den')} ${sura(46, 'e')} kadar`, 'Ha ve Mim harfi'],
  33: [`${sura([41,42,43], 'de')}`, 'Ha ve Mim harfi'],
  34: [`${sura([40,44,45,46], 'de')}`, 'Ha ve Mim harfi'],
  35: [`${sura(42, 'de')}`, 'Ayn, Sin ve Kaf harfi'],
  36: [`${sura(19, 'de')}`, 'Kef, He, Ya, Ayn ve Sad harfi'],
  37: [`${sura([19,20,26,27,28], 'de')}, kendi Başlangıç Setlerindeki harflerden`, 'He, Ta, Sin ve Mim harfi'],
};

// Ara cümlesi olan ya da kalıba sığmayan maddeler; -1 yazılmazsa sonuç "Toplam …" diye söylenir
const SCRIPTS: Record<number, Script> = {
  13: {
    0: `${sura(74, 'in')} otuzuncu ayetinde on dokuz sayısı vardır.`,
    1: 'Vahiy sırasında bu ayetten sonra on dokuz harfli Besmele vardır.',
  },
  15: {
    intro: "Kuran'da kendine özgü yazılışıyla üç Bism kelimesi vardır.",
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
    intro: "Besmele'de dört kelime vardır.",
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
    21: 'Toplam yüz elli iki.',
    [-1]: 'On dokuzun tam sekiz katı.',
  },
  20: {
    intro: "Besmele'deki dört kelimenin geçiş sayılarına eşit dört Tanrı ismi vardır.",
    0: 'Birinci kelime, İsim.',
    1: 'Geçiş sayısı, on dokuz.',
    2: 'Vahid isminin ebced değeri,',
    3: 'on dokuz.',
    5: 'İkinci kelime, Allah.',
    6: 'Geçiş sayısı, iki bin altı yüz doksan sekiz.',
    7: 'Zül Fadl El Azim isminin ebced değeri,',
    8: 'iki bin altı yüz doksan sekiz.',
    10: 'Üçüncü kelime, Rahman.',
    11: 'Geçiş sayısı, elli yedi.',
    12: 'Mecid isminin ebced değeri,',
    13: 'elli yedi.',
    15: 'Dördüncü kelime, Rahim.',
    16: 'Geçiş sayısı, yüz on dört.',
    17: 'Cami isminin ebced değeri,',
    18: 'yüz on dört.',
    20: 'Toplam iki bin sekiz yüz seksen sekiz.',
    [-1]: 'On dokuzun tam yüz elli iki katı.',
  },
  21: {
    8: `${sura(9, 'in')} başında Besmele yoktur.`,
    27: `${sura(27, 'in')} otuzuncu ayetinde fazladan bir Besmele vardır.`,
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
    9: 'Toplam elli yedi.',
    [-1]: 'On dokuzun tam üç katı.',
  },
  27: {
    intro: "Kuran'da Lut'un halkı için on iki Kavm kelimesi, bir İhvan kelimesi vardır.",
    [-1]: 'Toplam on iki Kavm, bir İhvan.',
  },
  32: {
    intro: `${sura(40, 'den')} ${sura(42, 'e')} kadar bin yüz yirmi bir, ${sura(43, 'den')} ${sura(46, 'e')} kadar bin yirmi altı Ha ve Mim harfi vardır.`,
  },
  // Her geçişte Başlangıç Seti (çift adım) ve ifade (tek adım) yanar
  52: {
    intro: "Bunlar bu kitabın mucizeleridir ifadesi Kuran'da sekiz yerde geçer.",
    ...Object.fromEntries(([[10, 1, 1], [12, 1, 1], [13, 1, 1], [15, 1, 1], [26, 1, 2], [27, 1, 1], [28, 1, 2], [31, 1, 2]] as const).flatMap(([number, set, at], i) => [
      [2 * i, `${sura(number, 'in')} ${ordinal(set)} ayetinde Başlangıç Seti vardır.`],
      [2 * i + 1, set === at ? 'İfade aynı ayette, Başlangıç Setinin hemen ardından gelir.' : 'İfade, Başlangıç Ayetinden hemen sonraki ayettedir.'],
    ])),
    [-1]: 'Toplam sekiz geçiş. İfadenin geçtiği sekiz yerin hepsi bir Başlangıç Setinin ardındadır.',
  },
  51: {
    intro: 'Kuranî Başlangıçlarda on dört farklı harf, on dört farklı Başlangıç Seti ve yirmi dokuz Başlangıçlı Sure vardır.',
    [-1]: 'Toplam elli yedi. On dokuzun tam üç katı.',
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
  13: 'Vahiy sırasına göre Sure yetmiş dördün otuzuncu ayetinde geçen on dokuz sayısını, on dokuz harfli Besmele takip eder.',
  14: "Besmele'nin ilk kelimesi İsim, Kuran'da on dokuz kez geçer.",
  15: "Bism kelimesi kendine özgü yazılışıyla Kuran'da üç kez geçer. Geçiş sayısı ile sure ve ayet numaralarının toplamı yüz on dörttür.",
  16: "Besmele'nin ikinci kelimesi Allah, Kuran'da iki bin altı yüz doksan sekiz kez geçer.",
  17: "Besmele'nin üçüncü kelimesi Rahman, Kuran'da elli yedi kez geçer.",
  18: "Besmele'nin dördüncü kelimesi Rahim, Kuran'da yüz on dört kez geçer.",
  19: "Besmele'deki kelimelerin geçiş sayılarının çarpım faktörlerinin toplamı yüz elli ikidir.",
  20: "Besmele'deki kelimelerin geçiş sayıları, Tanrı'nın dört isminin ebced değerine karşılık gelir.",
  21: "Besmele Sure dokuzda yoktur, ancak Sure yirmi yedinin otuzuncu ayetinde fazladan bir Besmele bulunur. Böylece Kuran'daki Besmele sayısı yüz on dörttür.",
  22: "Besmele'nin eksik olduğu Sure dokuz ile fazladan bulunduğu Sure yirmi yedi arasında on dokuz sure vardır.",
  23: 'Kaf harfiyle başlayan Sure elli içinde elli yedi tane Kaf vardır.',
  24: 'Kaf harfiyle başlayan diğer tek sure olan Sure kırk iki içinde de elli yedi tane Kaf vardır.',
  25: "Kaf harfinin bu iki suredeki toplam geçişi yüz on dörttür ve Kuran'daki sure sayısına eşittir.",
  26: "Sure ellinin ilk ayeti Kuran'ı Mecid, yani Şanlı olarak tanımlar. Mecid kelimesinin ebced değeri elli yedidir.",
  27: "Lut'un halkı Kuran'da her yerde Kavm olarak anılır; yalnızca Sure ellide İhvan kelimesi kullanılır.",
  28: 'Nun harfiyle başlayan Sure altmış sekiz içinde yüz otuz üç tane Nun vardır.',
  29: 'Sad harfi Sure yedi, on dokuz ve otuz sekizin başında yer alır. Bu harfin üç suredeki toplam geçişi yüz elli ikidir.',
  30: 'Ya Sin harfleriyle başlayan Sure otuz altı içinde bu iki harfin toplam geçişi iki yüz seksen beştir.',
  31: 'Sure kırktan kırk altıya kadar yedi sure Ha Mim harfleriyle başlar. Bu iki harfin yedi suredeki toplam geçişi iki bin yüz kırk yedidir.',
  32: 'Yedi Ha Mim suresi, Sure kırk ikinin başındaki Ayn Sin Kaf harfleriyle bin yüz yirmi bir ve bin yirmi altı olarak iki gruba ayrılır.',
  33: 'Sure kırk iki ile onu çevreleyen surelerde, yani Sure kırk bir, kırk iki ve kırk üçte, Ha ve Mim harflerinin toplam geçişi bin kırk beştir.',
  34: 'Kalan dört Ha Mim suresinde, yani Sure kırk, kırk dört, kırk beş ve kırk altıda, Ha ve Mim harflerinin toplam geçişi bin yüz ikidir.',
  35: 'Sure kırk ikinin başındaki Ayn Sin Kaf harflerinin bu suredeki toplam geçişi iki yüz dokuzdur.',
  36: 'Sure on dokuz, yani Meryem suresi, Kef He Ya Ayn Sad harfleriyle başlar. Bu beş harfin suredeki toplam geçişi yedi yüz doksan sekizdir.',
  37: 'He, Ta He, Ta Sin ve Ta Sin Mim başlangıçları Sure on dokuz, yirmi, yirmi altı, yirmi yedi ve yirmi sekizde iç içe geçer. Bu harflerin beş suredeki toplam geçişi bin yedi yüz altmış yedidir.',
  51: 'On dört farklı Arapça harf, Kuranî Başlangıçların on dört farklı setini oluşturur ve yirmi dokuz surenin başında yer alır.',
  52: 'Bunlar bu kitabın mucizeleridir ifadesi yalnızca başlangıçlarla birlikte geçer.',
};

const scriptOf = ({ id, unit, partial, expected }: Claim, { total, rows, table }: Result): Script => {
  const fact = FACTS[id];
  const closing = `Toplam ${inWords(total)} ${unit.split(' (')[0]}.${total % 19 || total === 19 ? '' : ` On dokuzun tam ${inWords(total / 19)} katı.`}`;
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
      `Mushafta toplam ${inWords(total)} harf sayılmıştır. ${nineteen(total)}`,
      `Reşad Halife'nin kitabında ${counts(table.resad)}, toplam ${inWords(claimed)} harf yazılmıştır. ${nineteen(claimed)}`,
      ...table.diffs.map((d, i) => `${i ? `${capital(ordinal(d.ayah))} ayette` : `${sura(number, 'in')} ${ordinal(d.ayah)} ayetinde`} Reşad Halife ${inWords(d.table)} ${d.label} yazmıştır, mushafta ${inWords(d.mushaf)} ${d.label} sayılmıştır.`),
      gaps.length
        ? `Mushafta, Reşad Halife'nin sayımına göre ${gaps.map(g => `${g.label} sayısı ${more(g.n)}`).join('. ')}.${total === claimed ? ' Toplam aynıdır.' : ` Toplam ${more(total - claimed).replace(' ', ' harf ')}.`} Çalışmalar sürmektedir.`
        : `${table.diffs.length ? 'Ayetlerdeki farklar birbirini dengeler. ' : ''}Mushaftaki toplam, Reşad Halife'nin toplamıyla aynıdır.`,
    ];
    return {
      intro: `${set.join(' ')} harfleriyle başlayan ${sura(number)} içinde bu harflerin toplam geçişi ${inWords(expected)}.`,
      ...Object.fromEntries(ending.map((text, i) => [i - ending.length, text])),
    };
  }
  return { ...(fact && { intro: `${fact[0]} ${inWords(total)} ${fact[1]} vardır.` }), [-1]: closing, ...SCRIPTS[id], ...(BLOG[id] && { intro: BLOG[id] }) };
};

// Cümlenin ses dosyasının adı (uzantısız)
export const recordingName = (text: string) => Array.from(text).reduce((h, ch) => (Math.imul(h, 31) + ch.codePointAt(0)!) >>> 0, 7).toString(36);

// Adım sırası -> cümle
export function narrationOf(claim: Claim, result: Result, steps: number): Map<number, string> {
  const lines = Object.entries(scriptOf(claim, result)).map(([k, text]) => [k === 'intro' ? INTRO : Number(k) < 0 ? steps + Number(k) : Number(k), text] as const);
  return new Map(lines.sort((a, b) => a[0] - b[0]));
}
