/*
 * Kitabın kapanışı: madde değişirken açık sayfalar kapağın altında kalır. Sahne, açık sayfaların kopyasından bir kez
 * kurulur; her karede yalnızca dönüş, kayma ve saydamlık değişir. Mushaf sağdan açılır: ön kapak sağdan sola kapanır.
 * İki sayfada sağ yarı cilt çizgisinden döner, kapanan kitap ortaya kayar; tek sayfada kapak sağ kenardan iner.
 */
interface CoverOptions {
  host: HTMLElement; // açık kitapla aynı yerde ve boyda duran boş kap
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

// Kapanma oranını (0 açık, 1 kapalı) sahneye uygulayan işlevi döndürür
export function createCover({ host, left, right, double, width, height, pageWidth, pageHeight, board, stack }: CoverOptions) {
  const half = double ? width / 2 : width;
  const scene = box('', { left: '0', width: '100%', transformStyle: 'preserve-3d' });

  // Kitabın bir yanı: bez kapak, kâğıt destesi ve sayfanın kopyası. Cilt tarafında köşe yuvarlanmaz
  const side = (page: Element | null, isRight: boolean) => {
    const el = box('mushaf-cover', { left: '0', width: '100%' });
    if (double) {
      el.style.borderRadius = isRight ? '0 7px 7px 0' : '7px 0 0 7px';
      el.style.backgroundSize = '160px 160px, 200% 100%';
      el.style.backgroundPosition = isRight ? `${-half}px 0, 100% 0` : '0 0, 0 0';
    }
    const edge = board + stack - Math.round(stack * 0.5);
    el.append(box('mushaf-stack', { top: `${board}px`, height: 'auto', bottom: `${board}px`, left: isRight ? '0' : `${edge}px`, right: double && !isRight ? '0' : `${edge}px` }));
    const paper = box('', { top: `${board}px`, left: isRight ? '0' : `${board + stack}px`, width: `${pageWidth}px`, height: `${pageHeight}px` });
    if (page) paper.append(page.cloneNode(true));
    el.append(paper);
    return el;
  };

  const rest = box('', { left: '0', width: `${half}px`, transform: 'translateZ(-1px)' });
  rest.append(side(left, false));
  const restShade = shade();
  rest.append(restShade);

  const swing = box('', { left: double ? `${half}px` : '0', width: `${half}px`, transformOrigin: double ? 'left center' : 'right center', transformStyle: 'preserve-3d', willChange: 'transform' });
  const front = box('mushaf-cover mushaf-front', { left: '0', width: '100%', backfaceVisibility: 'hidden', transform: double ? 'rotateY(180deg)' : '' });
  front.innerHTML = '<div class="mushaf-front-frame"><span lang="ar" dir="rtl">القرآن</span><i></i><b>KURAN</b></div>';
  const frontShade = shade();
  front.append(frontShade);
  const insideShade = shade();
  if (double) {
    const inside = box('', { left: '0', width: '100%', backfaceVisibility: 'hidden' });
    inside.append(side(right, true), insideShade);
    swing.append(inside);
  }
  swing.append(front);
  scene.append(rest, swing);
  host.style.perspective = '2400px';
  host.style.perspectiveOrigin = double ? 'center' : 'right center'; // tek sayfada yan duran kapak kenardan taşmaz
  host.replaceChildren(scene);

  return (closed: number) => {
    scene.style.transform = double ? `translateX(${(half / 2) * closed}px)` : '';
    swing.style.transform = `rotateY(${double ? -180 * closed : 90 * (1 - closed)}deg)`;
    restShade.style.opacity = String(0.45 * closed);
    insideShade.style.opacity = String(Math.min(0.5, closed));
    frontShade.style.opacity = String(0.45 * (1 - closed));
  };
}
