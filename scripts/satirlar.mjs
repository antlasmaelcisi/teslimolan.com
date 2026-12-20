// Mushaf satırlarını hesaplar ve src/data/mushaf.txt'ye yazar. Kullanımı: README-satirlar.md
import fs from 'fs';

const FILE = 'src/data/mushaf.txt';
const LINE = 2000; // satır genişliği: LINE_EM (20) × 100px
const AYAH = 153; // ayet madalyonu ve kenar boşlukları
const { space, widths } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const hasLetter = token => /\p{Lo}/u.test(token);

// Kelime aralarını en dengeli açan bölünme; durak işareti satır başına gelmez
function breakLines(verses) {
  const items = verses.flatMap(text => text.split(' ').map((token, i, all) => {
    const ends = i === all.length - 1;
    if (widths[token] === undefined) throw new Error(`Genişliği ölçülmemiş kelime: ${token}`);
    return { width: widths[token] + (ends ? space + AYAH : 0), gaps: ends ? 1 : 0, glued: i > 0 && !hasLetter(token) };
  }));
  const n = items.length;
  const cost = new Array(n + 1).fill(Infinity);
  const from = new Array(n + 1).fill(0);
  cost[0] = 0;
  for (let i = 0; i < n; i++) {
    if (cost[i] === Infinity) continue;
    let width = 0;
    let gaps = 0;
    for (let j = i; j < n; j++) {
      width += items[j].width + (j > i ? space : 0);
      gaps += items[j].gaps + (j > i ? 1 : 0);
      if (width > LINE * 0.992) break;
      if (items[j + 1]?.glued) continue;
      const extra = gaps ? (LINE - width) / gaps / space : 9;
      const short = Math.max(0, (0.3 * LINE - width) / LINE) * 10;
      const total = cost[i] + (j === n - 1 ? short ** 2 : extra * extra * (1 + extra));
      if (total < cost[j + 1]) { cost[j + 1] = total; from[j + 1] = i; }
    }
  }
  const sizes = [];
  for (let j = n; j > 0; j = from[j]) sizes.unshift(j - from[j]);
  const last = items.slice(-sizes[sizes.length - 1]).reduce((sum, item) => sum + item.width + space, -space);
  return sizes.map(size => size.toString(36)).join('') + (last > LINE * 0.85 ? '' : '.');
}

const suras = fs.readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n').trimEnd().split(/\n(?=#)/);
fs.writeFileSync(FILE, suras.map((block, s) => {
  const [head, ...rows] = block.split('\n');
  const verses = rows.map(row => row.split('|')).filter(([ayah]) => ayah !== '0' && !(s === 0 && ayah === '1')).map(row => row[2]);
  return [[...head.split('|').slice(0, 3), breakLines(verses)].join('|'), ...rows].join('\n');
}).join('\n') + '\n');
