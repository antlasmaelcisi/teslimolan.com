/*
 * Sayım sesi: sayılan her birimde çok kısa, kısık bir "tık". Ses dosyası yoktur, tarayıcı üretir.
 * Her rengin bir notası vardır (mavi, kırmızı, sarı, yeşil, mor).
 */
const NOTES = [1047, 1175, 1319, 1568, 1760]; // do, re, mi, sol, la
const VOLUME = 0.035;
const LENGTH = 0.045; // saniye
const MIN_GAP = 0.055; // hızlı sayımda tıklar birbirine karışmasın

let context: AudioContext | undefined;
let last = -1;

// every: seri sayımda iki tık arası (saniye); geç kalan ekranın tıkları atlanmaz, bu aralıkla sıraya girer
export function tick(tone: number, every?: number) {
  if (typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
  const gap = Math.max(MIN_GAP, (every ?? 0) * 0.9);
  let now = context.currentTime;
  if (last >= 0 && now - last < gap) {
    if (!every || last + gap - now > 0.6) return;
    now = last + gap;
  }
  last = now;
  const note = context.createOscillator();
  const gain = context.createGain();
  note.frequency.value = NOTES[tone];
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(VOLUME, now + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + LENGTH);
  note.connect(gain).connect(context.destination);
  note.start(now);
  note.stop(now + LENGTH);
}
