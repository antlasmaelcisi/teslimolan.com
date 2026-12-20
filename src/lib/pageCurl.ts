/*
 * Kıvrılarak dönen yaprak. Sayfanın hazır görüntüsü dikey dilimlere kopyalanır; her dilim bir öncekinin
 * ucuna bağlıdır. Dış kenar önden gider, cilt tarafı arkadan gelir; böylece kâğıt bükülür.
 */
interface CurlOptions {
  host: HTMLElement; // sıfır noktası cilt çizgisi olan boş kap
  front: Element;
  back: Element | null; // tek sayfada arka yüz boş kâğıttır
  width: number;
  height: number;
  hinge: 'left' | 'right';
  maxAngle: number;
}

export interface Curl {
  // İlerleme 0–1. Yaprağın ciltten başlayarak kalktığı ve ineceği yana ne kadar uzandığını (px) döndürür
  paint: (progress: number) => { near: number; far: number };
}

const LEAD = 0.55; // dış kenar cilt tarafından ne kadar önde gider
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

const box = (style: Partial<CSSStyleDeclaration>, className = '') => {
  const el = document.createElement('div');
  el.className = className;
  Object.assign(el.style, { position: 'absolute', top: '0' }, style);
  return el;
};

export function createCurl({ host, front, back, width, height, hinge, maxAngle }: CurlOptions): Curl {
  const count = Math.min(10, Math.max(8, Math.round(width / 40)));
  // Tam piksele oturan dilimler arasında çizgi görünmez
  const cuts = Array.from({ length: count + 1 }, (_, i) => Math.round((i * width) / count));
  const onLeft = hinge === 'left';
  const strips: HTMLElement[] = [];
  const shades: { el: HTMLElement; edge: number }[] = []; // edge: gölgenin koyu olduğu dilim sınırı
  const sizes: number[] = [];

  let parent = host;
  for (let i = 0; i < count; i++) {
    const size = cuts[i + 1] - cuts[i];
    const strip = box({
      [onLeft ? 'left' : 'right']: i === 0 ? '0' : '100%',
      width: `${size}px`, height: `${height}px`,
      transformOrigin: `${hinge} center`, transformStyle: 'preserve-3d', willChange: 'transform',
    });
    const face = (page: Element | null, isBack: boolean) => {
      const overlap = i < count - 1 ? 1 : 0; // dışa doğru 1px bindirme, ek yerlerini kapatır
      const startsAtLeft = onLeft !== isBack; // bu yüzde cilt solda mı?
      const el = box({
        [startsAtLeft ? 'left' : 'right']: '0',
        width: `${size + overlap}px`, height: '100%', overflow: 'hidden',
        transformOrigin: `${size / 2 + (startsAtLeft ? 0 : overlap)}px center`,
        transform: isBack ? 'rotateY(180deg)' : '',
        backfaceVisibility: 'hidden',
      });
      el.style.setProperty('-webkit-backface-visibility', 'hidden');
      const sheet = box({ [startsAtLeft ? 'left' : 'right']: `${-cuts[i]}px`, width: `${width}px`, height: '100%' });
      if (page) sheet.appendChild(page.cloneNode(true));
      else sheet.className = 'mushaf-paper';
      el.append(sheet);
      // Karşılıklı iki gölge, dilimin iki ucundaki tonu birbirine yumuşakça bağlar
      [i, i + 1].forEach(edge => {
        const toLeft = (edge === i) === startsAtLeft;
        const shade = box({
          left: '0', width: '100%', height: '100%', opacity: '0', willChange: 'opacity',
          background: `linear-gradient(to ${toLeft ? 'left' : 'right'}, transparent, #000)`,
        });
        el.append(shade);
        shades.push({ el: shade, edge });
      });
      return el;
    };
    strip.append(face(front, false), face(back, true));
    parent.appendChild(strip);
    strips.push(strip);
    sizes.push(size);
    parent = strip;
  }

  return {
    paint(progress) {
      let previous = 0;
      let x = 0;
      let near = 0;
      let far = 0;
      const angleAt = (along: number) => maxAngle * smooth(progress * (1 + LEAD) - LEAD * (1 - along));
      strips.forEach((strip, i) => {
        const angle = angleAt((i + 0.5) / count);
        strip.style.transform = `rotateY(${(onLeft ? -1 : 1) * (angle - previous)}deg)`;
        previous = angle;
        const rad = (angle * Math.PI) / 180;
        x += Math.cos(rad) * sizes[i];
        near = Math.max(near, x);
        far = Math.max(far, -x);
      });
      shades.forEach(({ el, edge }) => {
        el.style.opacity = String(Math.sin((angleAt(edge / count) * Math.PI) / 180) * 0.3);
      });
      return { near, far };
    },
  };
}
