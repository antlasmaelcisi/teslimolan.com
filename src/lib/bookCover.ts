/*
 * Kitabın kapanışı: madde değişirken açık sayfalar kapağın altında kalır. Sahne, açık sayfaların kopyasından bir kez
 * kurulur; her karede yalnızca dönüş, kayma ve saydamlık değişir. Mushaf sağdan açılır: ön kapak sağdan sola kapanır.
 * İki sayfada sağ yarı cilt çizgisinden döner, kapanan kitap ortaya kayar; tek sayfada kapak sağ kenardan iner.
 */
import { sharpCopy } from './pageCurl';

interface CoverOptions {
  host: HTMLElement; // açık kitapla aynı yerde ve boyda duran boş kap
  ground: HTMLElement; // kitabın zemine düşen gölgesi
  left: Element | null;
  right: Element | null; // yalnızca iki sayfada
  double: boolean;
  width: number; // kapağın dış ölçüleri
  height: number;
  pageWidth: number;
  pageHeight: number;
  board: number;
  stack: number;
}

const box = (className: string, style: Partial<CSSStyleDeclaration>) => {
  const el = document.createElement('div');
  el.className = className;
  Object.assign(el.style, { position: 'absolute', top: '0', height: '100%' }, style);
  return el;
};

const shade = () => box('', { left: '0', width: '100%', background: '#000', opacity: '0', borderRadius: 'inherit' });
// Sayfanın kopyası ve üstündeki karartma, bez kapağın kıl payı önünde ayrı durur (bkz. sharpCopy)
const nearShade = (borderRadius: string) => { const el = shade(); Object.assign(el.style, { borderRadius, transform: 'translateZ(0.2px)', backfaceVisibility: 'hidden', willChange: 'opacity' }); return el; };

// Kapanma oranını (0 açık, 1 kapalı) sahneye uygulayan işlevi döndürür
export function createCover({ host, ground, left, right, double, width, height, pageWidth, pageHeight, board, stack }: CoverOptions) {
  const half = double ? width / 2 : width;
  const scene = box('', { left: '0', width: '100%', transformStyle: 'preserve-3d' });

  // Kitabın bir yanı: açık kitabın kapağı ve kâğıt destesi (o yarısı görünecek biçimde kırpılır, böylece ciltte
  // yeni bir kenar belirmez) ve sayfanın kopyası
  const side = (page: Element | null, isRight: boolean) => {
    const el = box('', { left: '0', width: '100%', overflow: 'hidden', backfaceVisibility: 'hidden' });
    const cover = box('mushaf-cover', { left: isRight ? `${-half}px` : '0', width: `${width}px` });
    const edge = board + stack - Math.round(stack * 0.5);
    cover.append(box('mushaf-stack', { top: `${board}px`, height: 'auto', bottom: `${board}px`, left: `${edge}px`, right: `${edge}px` }));
    el.append(cover);
    const paper = box('', { transform: 'translateZ(0.1px)', transformStyle: 'preserve-3d', top: `${board}px`, left: isRight ? '0' : `${board + stack}px`, width: `${pageWidth}px`, height: `${pageHeight}px` });
    if (page) paper.append(sharpCopy(page));
    return [el, paper];
  };

  const rest = box('', { left: '0', width: `${half}px`, transformStyle: 'preserve-3d' });
  rest.append(...side(left, false));
  const restShade = nearShade(double ? '7px 0 0 7px' : '7px');
  rest.append(restShade);

  const swing = box('', { left: double ? `${half}px` : '0', width: `${half}px`, transformOrigin: double ? 'left center' : 'right center', transformStyle: 'preserve-3d', willChange: 'transform' });
  const front = box('mushaf-cover mushaf-front', { left: '0', width: '100%', backfaceVisibility: 'hidden', transform: double ? 'rotateY(180deg)' : '' });
  front.innerHTML = '<div class="mushaf-front-frame"><span lang="ar" dir="rtl">القرآن</span><i></i><b>KURAN</b></div>';
  const frontShade = shade();
  front.append(frontShade);
  const insideShade = nearShade('0 7px 7px 0');
  if (double) {
    const inside = box('', { left: '0', width: '100%', transformStyle: 'preserve-3d' });
    inside.append(...side(right, true), insideShade);
    swing.append(inside);
  }
  swing.append(front);
  scene.append(rest, swing);
  host.style.perspective = '2400px';
  host.style.perspectiveOrigin = double ? 'center' : 'right center'; // tek sayfada yan duran kapak kenardan taşmaz
  host.replaceChildren(scene);

  return (closed: number) => {
    // Gölge, kitabın zeminde kapladığı yer kadardır: kapak dikleştikçe daralır, kapanan kitapla ortaya kayar
    if (double) {
      ground.style.left = `${(half / 2) * closed}px`;
      ground.style.width = `${half * (1 + Math.max(0, Math.cos(Math.PI * closed)))}px`;
    }
    scene.style.transform = double ? `translateX(${(half / 2) * closed}px)` : '';
    // Dönen yarının altında kalsın diye geride durur; kitap açılırken öne gelir ki yazı duran sayfayla birebir otursun
    rest.style.transform = `translateZ(${-Math.min(1, closed * 20)}px)`;
    swing.style.transform = `rotateY(${double ? -180 * closed : 90 * (1 - closed)}deg)`;
    restShade.style.opacity = String(0.45 * closed);
    insideShade.style.opacity = String(Math.min(0.5, closed));
    frontShade.style.opacity = String(0.45 * (1 - closed));
  };
}
