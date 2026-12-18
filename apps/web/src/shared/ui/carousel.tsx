'use client';
import { Children, useEffect, useState, type ReactNode } from 'react';

export function Carousel({ children, label }: { children: ReactNode; label: string }) {
  const slides = Children.toArray(children);
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const active = count ? index % count : 0;

  useEffect(() => {
    if (count < 2 || keyboardFocus) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer: ReturnType<typeof setTimeout> | undefined;
    function sync() {
      clearTimeout(timer);
      if (!document.hidden && !motion.matches) {
        timer = setTimeout(() => setIndex((current) => (current + 1) % count), 7000);
      }
    }
    sync();
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearTimeout(timer);
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [count, index, keyboardFocus]);
  if (!count) return null;
  return (
    <section
      aria-label={label}
      aria-roledescription="карусель"
      onFocusCapture={(event) => setKeyboardFocus(event.target.matches(':focus-visible'))}
      onPointerDownCapture={() => setKeyboardFocus(false)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocus(false);
      }}
    >
      <div aria-live={keyboardFocus ? 'polite' : 'off'}>{slides[active]}</div>
      {count > 1 && (
        <div className="flex justify-center" role="group" aria-label="Вибір події">
          {slides.map((slide, i) => (
            <button
              type="button"
              key={i}
              aria-label={`Показати подію ${i + 1}`}
              aria-current={active === i ? 'true' : undefined}
              className="group grid size-11 cursor-pointer place-items-center focus-visible:outline-accent"
              onClick={() => {
                setIndex(i);
              }}
            >
              <span
                className={`h-0.5 w-8 group-hover:bg-accent ${active === i ? 'bg-ink' : 'bg-rule'}`}
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
