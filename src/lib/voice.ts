import { recordingName } from './narration';

/*
 * Seslendirme denemesi: her cümlenin ses dosyasını çalar.
 * Yalnızca geliştirme sunucusunda açıktır (import.meta.env.DEV); yayındaki siteye girmez.
 * Dosyalar proje kökündeki seslendirme-deneme klasöründedir (git dışı), adları cümleden türetilir:
 * cümle değişirse eski kayıt çalınmaz. Gerçek kayıtlar gelince yalnızca bu klasör değişecektir.
 * Önce eleven alt klasöründeki insan sesi denemesi (mp3) aranır; yoksa bilgisayar sesi (wav) çalar.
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
  const sources = [`/seslendirme-deneme/eleven/${name}.mp3`, `/seslendirme-deneme/${name}.wav`];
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
