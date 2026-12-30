import React from 'react';
import { Hexagon, Info, Pause, Play, RotateCcw, SkipBack, SkipForward, Volume2, VolumeX, X } from 'lucide-react';

/*
 * Kitabın üstündeki oynatıcı: bütün oynatma ayarları tek yerdedir ve oynarken yer değiştirmez.
 * Dar yerde ikinci satıra iner; ekranın değil, kitap sütununun genişliğine bakar.
 */
interface PlayerBarProps {
  title: string; // "yer · sayılan şey"; oynatma boyunca değişmez
  place?: string; // o an sayılanın yeri
  badge?: React.ReactNode; // başlığın önünde, kitaptaki numara
  status?: string; // sayımı olmayan maddede sayıların yerine yazılır
  scene?: React.ReactNode; // sayımın altyazısı
  playLabel: string;
  playing: boolean;
  canPlay: boolean; // sayımı olmayan maddede oynatılacak bir şey yoktur
  children?: React.ReactNode; // ilerleme çubuğu
  onPlay: () => void;
  onPrev?: () => void; // önceki madde; ilk maddede verilmez
  onNext?: () => void; // sonraki madde; son maddede verilmez
  onRestart?: () => void; // başlamış oynatma yoksa verilmez
  speeds: number[];
  speed: number;
  onSpeed: (speed: number) => void;
  silent: boolean;
  onSilent: () => void;
  numbersShown: boolean; // kitaptaki altıgen numaralar
  onNumbers: () => void;
  infoOpen: boolean;
  onInfo?: () => void;
  autoNext: boolean; // madde bitince sıradakine geçilir
  onAutoNext: () => void;
  isDark: boolean;
  className: string;
}

const PlayerBar: React.FC<PlayerBarProps> = ({ title, place, badge, status, scene, playLabel, playing, canPlay, children, onPlay, onPrev, onNext, onRestart, speeds, speed, onSpeed, silent, onSilent, numbersShown, onNumbers, infoOpen, onInfo, autoNext, onAutoNext, isDark, className }) => {
  const muted = isDark ? 'text-gray-400' : 'text-gray-600';
  const strong = isDark ? 'text-white' : 'text-gray-900';
  const blue = isDark ? 'text-blue-400' : 'text-blue-600';
  const soundLabel = silent ? 'Sesi aç' : 'Sesi kapat';
  const numbersLabel = numbersShown ? 'Altıgen numaraları gizle' : 'Altıgen numaraları göster';
  return (
    <div role="group" aria-label="Oynatıcı" className={`@container ${className}`}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] @4xl:grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 px-3 pt-2">
        <button type="button" aria-label={playLabel} title={playLabel} onClick={onPlay} disabled={!canPlay} className="@4xl:row-span-2 flex items-center justify-center w-10 h-10 rounded-full bg-[#007aff] hover:bg-[#0062cc] text-white transition-all duration-300 active:scale-[0.98] disabled:opacity-30">
          {playing ? <Pause size={20} /> : <Play size={20} className="translate-x-px" />}
        </button>
        <p className={`min-w-0 flex items-center gap-1.5 text-sm leading-5 font-bold ${strong}`} title={title}>{badge}<span className="flex-1 line-clamp-2 @4xl:line-clamp-1">{title}</span>{place && (
          <span aria-live="polite" className="shrink-0 max-w-1/2 text-right tabular-nums">
            <span className="hidden @md:inline">{place}</span>
            <span className="@md:hidden">{place.replace(/^Sure (\d+), ayet (\d+)$/, '$1:$2')}</span>
          </span>
        )}</p>
        {/* Boyu sabittir (dar yerde iki, en küçük telefonlarda üç satır): altyazı uzayıp kısalırken alttaki kitap kaymaz */}
        <div className={`order-1 @4xl:order-none col-span-3 @4xl:col-start-2 @4xl:row-start-2 flex items-start h-31 @2xs:h-21 @4xl:h-10 pt-1 @4xl:pt-0 ${strong}`}>
          {scene ?? (status && <p className={`truncate text-xs leading-5 tabular-nums ${muted}`}>{status}</p>)}
        </div>
        {onInfo && (
          <button type="button" aria-label="Açıklama" title="Açıklama" aria-expanded={infoOpen} onClick={onInfo} className={`mushaf-pager @4xl:row-start-1 @4xl:col-start-3 ${infoOpen ? blue : muted}`}><Info size={18} /></button>
        )}
        <div className="order-2 @4xl:order-none col-span-3 @4xl:col-span-1 @4xl:row-start-1 @4xl:col-start-4 flex items-center @2xs:gap-1 @max-md:[&_.mushaf-pager]:px-1.5! @max-2xs:[&_.mushaf-pager]:px-1!">
          <button type="button" aria-label="Önceki madde" title="Önceki madde" onClick={onPrev} disabled={!onPrev} className={`mushaf-pager shrink-0 ${muted}`}><SkipBack size={18} /></button>
          <button type="button" aria-label="Sonraki madde" title="Sonraki madde" onClick={onNext} disabled={!onNext} className={`mushaf-pager shrink-0 ${muted}`}><SkipForward size={18} /></button>
          <button type="button" aria-label="Baştan başlat" title="Baştan başlat" onClick={onRestart} disabled={!onRestart} className={`mushaf-pager shrink-0 ${muted}`}><RotateCcw size={18} /></button>
          <button type="button" aria-label={soundLabel} title={soundLabel} onClick={onSilent} className={`mushaf-pager shrink-0 ${muted}`}>{silent ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
          <button type="button" aria-label={numbersLabel} title={numbersLabel} onClick={onNumbers} className={`mushaf-pager shrink-0 ${muted}`}>
            <span className="relative">
              <Hexagon size={18} />
              {!numbersShown && <X size={10} strokeWidth={3} className="absolute inset-1" />}
            </span>
          </button>
          <div role="group" aria-label="Sayım hızı" className={`shrink-0 flex p-0.5 rounded-lg ${isDark ? 'bg-white/10' : 'bg-black/5'}`}>
            {speeds.map(s => (
              <button key={s} type="button" aria-label={`Sayım hızı: ${s} kat`} title={`Sayım hızı: ${s} kat`} aria-pressed={s === speed} onClick={() => onSpeed(s)} className={`w-7 @md:w-8 h-7 rounded-md text-xs font-bold tabular-nums transition-colors duration-200 ${s === speed ? (isDark ? 'bg-[#2c2c2e] text-white' : 'bg-white text-gray-900 shadow-sm') : muted}`}>{s}×</button>
            ))}
          </div>
          <button type="button" role="switch" aria-checked={autoNext} aria-label="Otomatik geçiş" title={autoNext ? 'Otomatik geçiş açık: madde bitince sıradakine geçilir' : 'Otomatik geçiş kapalı: madde bitince durulur'} onClick={onAutoNext} className={`shrink-0 ml-auto flex items-center gap-2 h-control px-1 rounded-lg text-xs font-medium whitespace-nowrap ${muted}`}>
            <span className="hidden @md:inline">Otomatik</span>
            <span className={`flex items-center w-9 h-5 p-0.5 rounded-full transition-colors duration-200 ${autoNext ? 'bg-[#007aff]' : isDark ? 'bg-white/20' : 'bg-gray-400'}`}>
              <span className={`flex items-center justify-center w-4 h-4 rounded-full bg-white transition-transform duration-200 ${autoNext ? 'translate-x-4 text-[#007aff]' : 'text-gray-600'}`}>
                {autoNext ? <Play size={9} strokeWidth={3} className="translate-x-[0.5px]" /> : <Pause size={9} strokeWidth={3} />}
              </span>
            </span>
          </button>
        </div>
      </div>
      <div className="h-7 px-3 pb-1">{children}</div>
    </div>
  );
};

export default PlayerBar;
