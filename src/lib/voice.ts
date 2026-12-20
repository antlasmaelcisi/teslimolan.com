import { recordingName } from './narration';

/*
 * Seslendirme: her cümlenin ses dosyasını çalar.
 * Dosyalar public/seslendirme klasöründedir (mp3), adları cümleden türetilir: cümle değişirse eski kayıt çalınmaz.
 * Önce eleven alt klasöründeki insan sesi aranır; yoksa bilgisayar sesi çalar, o da yoksa okuma süresi kadar beklenir.
 * Kaynak kayıtlar proje kökündeki seslendirme-deneme klasöründedir (git dışı); oradan küçük mp3'e çevrilip buraya konur.
 */
// Hız ve ses ayarı, okunan cümleyi baştan başlatmadan uygulanır
let current: HTMLAudioElement | undefined;
let settings = { rate: 1, muted: false };
const applySettings = () => { if (current) { current.playbackRate = settings.rate; current.muted = settings.muted; } };
export const tuneVoice = (rate: number, muted: boolean) => { settings = { rate, muted }; applySettings(); };

// Cümleyi çalar, bitince onEnd çağırır; dönen işlev çalmayı keser. Kayıt yoksa okuma süresi kadar bekler.
export function speak(text: string, onEnd: () => void) {
  let timer = 0;
  const readSilently = () => { timer = window.setTimeout(onEnd, (800 + text.length * 70) / settings.rate); };
  const name = recordingName(text);
  const sources = [`/seslendirme/eleven/${name}.mp3`, `/seslendirme/${name}.mp3`];
  let audio: HTMLAudioElement | undefined;
  let stopped = false;
  const play = (i: number) => {
    if (stopped) return;
    if (i === sources.length) { readSilently(); return; }
    audio = new Audio(sources[i]);
    current = audio;
    applySettings();
    audio.onended = onEnd;
    audio.play().catch(() => play(i + 1));
  };
  play(0);
  return () => {
    stopped = true;
    clearTimeout(timer);
    if (audio) { audio.onended = null; audio.pause(); }
  };
}
