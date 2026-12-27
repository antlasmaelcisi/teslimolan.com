import { useEffect, useRef } from 'react';
import { WAVE } from './AnimatedLogo';

const LETTERS = Array.from('teslimolan.com');
const STAGGER = 45; // ms between two letters
const RUN = 450; // ms for one letter to go through the wave

// The site name beside the logo. It darkens with the logo; once the logo is green again (lit goes false),
// the letters turn one by one, each running the logo's blue → red → yellow → green wave on its way back.
// With wave off (the hover ended before the logo's animation did) all letters turn green at once, together with the logo.
export default function SiteName({ isDark, lit, wave, className = '' }: { isDark: boolean; lit: boolean; wave: boolean; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const wasLit = useRef(lit);
  const rest = isDark ? '#ffffff' : '#1F7144';
  const hover = isDark ? '#1a73e8' : '#000000';

  useEffect(() => {
    const back = wasLit.current && !lit;
    wasLit.current = lit;
    if (!back || !wave || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const runs = [...ref.current!.querySelectorAll('span')].map((letter, i) =>
      letter.animate({ color: [hover, ...WAVE, rest] }, { duration: RUN, delay: i * STAGGER, fill: 'backwards' }));
    return () => runs.forEach(run => run.cancel());
  }, [lit, isDark]);

  return (
    <h1 aria-label="teslimolan.com" className={className}>
      <span ref={ref} aria-hidden="true">
        {LETTERS.map((letter, i) => <span key={i} className={lit ? 'transition-colors duration-300' : ''} style={{ color: lit ? hover : rest }}>{letter}</span>)}
      </span>
    </h1>
  );
}
