'use client';

import { useLayoutEffect, useRef } from 'react';

export function FittedHeading({
  as: Heading = 'h1',
  text,
  className = ''
}: {
  as?: 'h1' | 'h2' | 'h3';
  text: string;
  className?: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const heading = ref.current;
    if (!heading) return;

    const words = text.split(/\s+/u).filter(Boolean);
    const sample = document.createElement('span');
    sample.style.cssText =
      'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;display:inline-block;width:max-content;max-width:none;white-space:nowrap;overflow-wrap:normal';
    let measuredWidth = 0;
    let disposed = false;

    function longestWordWidth() {
      let longest = 0;
      for (const word of words) {
        sample.textContent = word;
        longest = Math.max(longest, sample.getBoundingClientRect().width);
      }
      return longest;
    }

    function fit() {
      if (disposed || !heading || !heading.clientWidth) return;
      heading.style.fontSize = '';
      heading.style.overflowWrap = '';
      measuredWidth = heading.clientWidth;
      const available = Math.max(1, measuredWidth - 2);
      const baseSize = Number.parseFloat(getComputedStyle(heading).fontSize);

      heading.appendChild(sample);
      let longest = longestWordWidth();
      if (longest > available) {
        // Reduce the entire heading uniformly, preserving a readable minimum.
        heading.style.fontSize = `${Math.max(16, Math.floor(((baseSize * available) / longest) * 100) / 100)}px`;
        longest = longestWordWidth();
      }
      sample.remove();
      if (longest <= measuredWidth) heading.style.overflowWrap = 'normal';
    }

    fit();
    const observer = new ResizeObserver(() => {
      if (heading.clientWidth !== measuredWidth) fit();
    });
    observer.observe(heading);
    window.addEventListener('resize', fit);
    void document.fonts.ready.then(fit);

    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener('resize', fit);
      sample.remove();
    };
  }, [text, className, Heading]);

  return (
    <Heading ref={ref} className={className}>
      {text}
    </Heading>
  );
}
