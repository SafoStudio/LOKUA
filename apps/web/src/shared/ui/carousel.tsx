'use client';
import { Children, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';

const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

function subscribeToMotion(onChange: () => void) {
  const motion = window.matchMedia(reducedMotionQuery);
  motion.addEventListener('change', onChange);
  return () => motion.removeEventListener('change', onChange);
}

export function Carousel({ children, label }: { children: ReactNode; label: string }) {
  const slides = Children.toArray(children);
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [rotation, setRotation] = useState<boolean | null>(null);
  const [hovered, setHovered] = useState(false);
  const reducedMotion = useSyncExternalStore(
    subscribeToMotion,
    () => window.matchMedia(reducedMotionQuery).matches,
    () => false
  );
  const rotating = rotation ?? !reducedMotion;
  const active = count ? index % count : 0;

  useEffect(() => {
    if (count < 2 || !rotating || hovered) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function sync() {
      clearTimeout(timer);
      if (!document.hidden) {
        timer = setTimeout(() => setIndex((current) => (current + 1) % count), 7000);
      }
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [count, index, rotating, hovered]);
  if (!count) return null;
  return (
    <section
      aria-label={label}
      aria-roledescription="карусель"
      onFocusCapture={(event) => {
        if (event.target.matches(':focus-visible')) setRotation(false);
      }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <div aria-live={rotating ? 'off' : 'polite'}>
        <div role="group" aria-roledescription="слайд" aria-label={`${active + 1} з ${count}`}>
          {slides[active]}
        </div>
      </div>
      {count > 1 && (
        <div className="flex flex-wrap justify-center" role="group" aria-label="Керування каруселлю">
          <button
            type="button"
            aria-label={rotating ? 'Призупинити автоматичне гортання' : 'Увімкнути автоматичне гортання'}
            title={rotating ? 'Призупинити автоматичне гортання' : 'Увімкнути автоматичне гортання'}
            className="grid size-11 cursor-pointer place-items-center text-accent"
            onClick={() => setRotation(!rotating)}
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="currentColor">
              <path d={rotating ? 'M4 3h3v10H4z M9 3h3v10H9z' : 'M5 3l8 5-8 5z'} />
            </svg>
          </button>
          {slides.map((_, i) => (
            <button
              type="button"
              key={i}
              aria-label={`Показати подію ${i + 1}`}
              aria-current={active === i ? 'true' : undefined}
              className="group grid size-11 cursor-pointer place-items-center focus-visible:outline-accent"
              onClick={() => {
                setRotation(false);
                setIndex(i);
              }}
            >
              <span
                className={`h-0.5 w-8 group-hover:bg-accent ${active === i ? 'bg-ink' : 'bg-control-rule'}`}
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
