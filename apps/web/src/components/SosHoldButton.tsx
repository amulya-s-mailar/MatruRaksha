import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';

const HOLD_MS = 3000;

/** Press-and-hold (3 s) to prevent accidental activation. Works with touch, mouse and keyboard (hold Enter/Space). */
export function SosHoldButton({ onActivate, disabled }: { onActivate: () => void; disabled?: boolean }) {
  const { t } = useT();
  const [progress, setProgress] = useState(0);
  const [released, setReleased] = useState(false);
  const start = useRef<number | null>(null);
  const raf = useRef<number | null>(null);
  const fired = useRef(false);

  const stop = useCallback((early: boolean) => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    if (early && start.current !== null && !fired.current) setReleased(true);
    start.current = null;
    if (!fired.current) setProgress(0);
  }, []);

  const tick = useCallback(() => {
    if (start.current === null) return;
    const p = Math.min(1, (performance.now() - start.current) / HOLD_MS);
    setProgress(p);
    if (p >= 1) {
      fired.current = true;
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      onActivate();
      stop(false);
      return;
    }
    raf.current = requestAnimationFrame(tick);
  }, [onActivate, stop]);

  const begin = () => {
    if (disabled || start.current !== null || fired.current) return;
    setReleased(false);
    start.current = performance.now();
    if (navigator.vibrate) navigator.vibrate(40);
    raf.current = requestAnimationFrame(tick);
  };

  useEffect(() => () => stop(false), [stop]);

  const R = 118;
  const C = 2 * Math.PI * R;
  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        aria-label={t('sos.hold')}
        disabled={disabled}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); begin(); }}
        onPointerUp={() => stop(true)}
        onPointerCancel={() => stop(true)}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); begin(); } }}
        onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') stop(true); }}
        onContextMenu={(e) => e.preventDefault()}
        className="sos-pulse relative flex size-64 touch-none select-none items-center justify-center rounded-full bg-red-600 text-white shadow-2xl active:bg-red-700 disabled:opacity-50"
      >
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 256 256" aria-hidden>
          <circle cx="128" cy="128" r={R} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="10" />
          <circle cx="128" cy="128" r={R} fill="none" stroke="white" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - progress)} />
        </svg>
        <span className="relative text-center">
          <span className="block text-6xl font-black tracking-wider">SOS</span>
          <span className="mt-1 block text-base font-semibold">{progress > 0 ? `${t('sos.holding')} ${Math.ceil((1 - progress) * 3)}` : t('sos.hold')}</span>
        </span>
      </button>
      <p className="mt-3 min-h-6 text-center font-medium text-red-700" aria-live="polite">{released ? t('sos.release') : ''}</p>
    </div>
  );
}
