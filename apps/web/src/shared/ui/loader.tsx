'use client';
import { uk } from '@/shared/i18n/uk';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from 'react';

const delay = 200;
const minimumVisible = 160;
type BeginLoading = () => () => void;
const LoadingContext = createContext<BeginLoading>(() => () => {});

export function usePageLoading() {
  return useContext(LoadingContext);
}

export function LoadingProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState(0);
  const [visible, setVisible] = useState(false);
  const shownAt = useRef(0);
  const active = pending > 0;
  const begin = useCallback(() => {
    let finished = false;
    setPending((count) => count + 1);
    return () => {
      if (finished) return;
      finished = true;
      setPending((count) => Math.max(0, count - 1));
    };
  }, []);

  useEffect(() => {
    if (active === visible) return;
    const timer = window.setTimeout(
      () => {
        if (active) shownAt.current = performance.now();
        setVisible(active);
      },
      active ? delay : Math.max(0, minimumVisible - (performance.now() - shownAt.current))
    );
    return () => window.clearTimeout(timer);
  }, [active, visible]);

  return (
    <LoadingContext.Provider value={begin}>
      {children}
      {visible && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-50 flex justify-center"
        >
          <span className="inline-flex items-center gap-2 border border-rule bg-paper px-3 py-2 text-sm text-muted">
            <span aria-hidden="true" className="loader-mark" />
            {uk.accessibility.loading}
          </span>
        </div>
      )}
    </LoadingContext.Provider>
  );
}

/** Registers a loading state that is managed outside useResource/useAction. */
export function Loader() {
  const begin = usePageLoading();
  useEffect(() => begin(), [begin]);
  return null;
}
