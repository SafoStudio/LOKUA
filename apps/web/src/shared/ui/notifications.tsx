'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

type Notice = { kind: 'error' | 'success'; message: string };
const NotificationsContext = createContext<((notice: Notice | null) => void) | null>(null);

export function useNotifications() {
  const notify = useContext(NotificationsContext);
  if (!notify) throw new Error('NotificationProvider is required');
  return notify;
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notice, notify] = useState<Notice | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => notify(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <NotificationsContext.Provider value={notify}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-[100] flex justify-end">
        {notice && (
          <div className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border border-rule bg-paper p-3 text-ink shadow-lg">
            <span
              aria-hidden="true"
              className={`mt-1 grid size-6 shrink-0 place-items-center rounded-full text-sm font-bold ${notice.kind === 'error' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}
            >
              {notice.kind === 'error' ? '!' : '✓'}
            </span>
            <p role={notice.kind === 'error' ? 'alert' : 'status'} className="grow py-1 text-sm">
              {notice.message}
            </p>
            <button
              type="button"
              aria-label="Закрити сповіщення"
              className="size-8 shrink-0 rounded text-xl text-muted hover:bg-ink/5"
              onClick={() => notify(null)}
            >
              ×
            </button>
          </div>
        )}
      </div>
    </NotificationsContext.Provider>
  );
}
