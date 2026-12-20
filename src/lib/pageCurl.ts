/*
 * Dönen yaprak. Tek parçadır: ön ve arka yüzü sayfanın birer kopyasıdır (dilimli yaprakta 20 kopya vardı).
 * Bükülme hissini ışık verir: yaprak kalkarken cilt tarafına gölge, ortasına kâğıt parlaklığı düşer,
 * yüzü bize dönük olmaktan çıktıkça kararır. Her karede yalnızca dönüş ve saydamlık değişir;
 * bunları ekran kartı çizer, sayfa yeniden dizilmez.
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

const box = (style: Partial<CSSStyleDeclaration>, className = '') => {
  const el = document.createElement('div');
  el.className = className;
  Object.assign(el.style, { position: 'absolute', top: '0', left: '0', width: '100%', height: '100%' }, style);
  return el;
};

export function createCurl({ host, front, back, width, height, hinge, maxAngle }: CurlOptions): Curl {
  const onLeft = hinge === 'left';
  const leaf = box({
    left: onLeft ? '0' : '', right: onLeft ? '' : '0', width: `${width}px`, height: `${height}px`,
    transformOrigin: `${hinge} center`, transformStyle: 'preserve-3d', willChange: 'transform',
  });

  // Yüzün cilt tarafı: arka yüz ters döndüğü için kendi içinde öbür yandadır
  const face = (page: Element | null, isBack: boolean) => {
    const hingeSide = onLeft !== isBack ? 'left' : 'right';
    const away = hingeSide === 'left' ? 'right' : 'left';
    const el = box({ overflow: 'hidden', transform: isBack ? 'rotateY(180deg)' : '', backfaceVisibility: 'hidden' }, isBack ? 'mushaf-leaf-back' : 'mushaf-leaf-front');
    el.style.setProperty('-webkit-backface-visibility', 'hidden');
    const sheet = box({});
    if (page) sheet.appendChild(page.cloneNode(true));
    else sheet.className = 'mushaf-paper';
    // Cilde yakın gölge: kâğıt ciltten kalkarken kıvrımın içi kararır
    const fold = box({ opacity: '0', willChange: 'opacity', background: `linear-gradient(to ${away}, rgba(0,0,0,0.38), rgba(0,0,0,0.12) 18%, transparent 45%)` });
    // Kıvrımın sırtındaki parlaklık
    const sheen = box({ opacity: '0', willChange: 'opacity', background: `linear-gradient(to ${away}, transparent 35%, rgba(255,255,255,0.28) 62%, rgba(255,255,255,0.08) 80%, transparent 96%)` });
    // Yüz bizden döndükçe genel kararma
    const dim = box({ opacity: '0', willChange: 'opacity', background: '#000' });
    el.append(sheet, fold, sheen, dim);
    leaf.append(el);
    return { fold, sheen, dim };
  };
  const faces = [face(front, false), face(back, true)];
  host.appendChild(leaf);

  return {
    paint(progress) {
      const angle = maxAngle * progress;
      leaf.style.transform = `rotateY(${(onLeft ? -1 : 1) * angle}deg)`;
      const lift = Math.sin((angle * Math.PI) / 180); // 0 düz, 1 dik
      faces.forEach(({ fold, sheen, dim }, i) => {
        // Görünen yüzün bize dönüklüğü: ön yüz 0–90°, arka yüz 90–180° arasında görünür
        const facing = i === 0 ? Math.cos((angle * Math.PI) / 180) : -Math.cos((angle * Math.PI) / 180);
        fold.style.opacity = String(lift);
        sheen.style.opacity = String(lift * Math.max(0, facing));
        dim.style.opacity = String(Math.min(0.35, (1 - Math.max(0, facing)) * 0.35));
      });
      const x = Math.cos((angle * Math.PI) / 180) * width;
      return { near: Math.max(0, x), far: Math.max(0, -x) };
    },
  };
}
