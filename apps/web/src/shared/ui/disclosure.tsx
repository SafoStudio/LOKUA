'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';

type CollapsibleProps = {
  open: boolean;
  children: ReactNode;
  id?: string;
  unmountOnClose?: boolean;
};

export function Collapsible({ open, children, id, unmountOnClose = false }: CollapsibleProps) {
  const [mounted, setMounted] = useState(open);
  if (unmountOnClose && open && !mounted) setMounted(true);

  useEffect(() => {
    if (open || !unmountOnClose || !mounted) return;
    // The transition end normally releases lazy content; this also handles reduced motion.
    const timeout = window.setTimeout(
      () => setMounted(false),
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350
    );
    return () => window.clearTimeout(timeout);
  }, [open, unmountOnClose, mounted]);

  return (
    <div
      id={id}
      className="collapse-panel"
      data-open={open}
      inert={!open}
      aria-hidden={!open}
      onTransitionEnd={(event) => {
        if (
          event.target === event.currentTarget &&
          event.propertyName === 'grid-template-rows' &&
          !open &&
          unmountOnClose
        ) {
          setMounted(false);
        }
      }}
    >
      <div className="collapse-content">{(!unmountOnClose || mounted) && children}</div>
    </div>
  );
}

export function Disclosure({
  title,
  children,
  className = '',
  triggerClassName = '',
  lazy = false
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  triggerClassName?: string;
  lazy?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    <div className={className}>
      <button
        type="button"
        className={`disclosure-trigger ${triggerClassName}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="min-w-0">{title}</span>
      </button>
      <Collapsible id={id} open={open} unmountOnClose={lazy}>
        {children}
      </Collapsible>
    </div>
  );
}

export function Reveal({ children }: { children: ReactNode }) {
  return (
    <div className="reveal-panel">
      <div className="collapse-content">{children}</div>
    </div>
  );
}
