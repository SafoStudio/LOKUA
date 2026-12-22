'use client';
import { Loader } from '@/shared/ui/loader';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError, message, sessionExpired } from '@/shared/api/member';
import { useState } from 'react';

export type Member = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  onboardingCompleted: boolean;
  role: 'USER' | 'MODERATOR' | 'ADMIN';
  canOrganize: boolean;
  canOrganizeAdult: boolean;
};
const Context = createContext<{ user: Member | null; loading: boolean; error: string }>({
  user: null,
  loading: true,
  error: ''
});
export const useSession = () => useContext(Context);
export function Session({ children }: { children: ReactNode }) {
  const [blocked, setBlocked] = useState(false);
  const [state, set] = useState<{ user: Member | null; loading: boolean; error: string }>({
    user: null,
    loading: true,
    error: ''
  });
  useEffect(() => {
    let active = true;
    function signedOut() {
      if (active) set({ user: null, loading: false, error: '' });
    }
    window.addEventListener(sessionExpired, signedOut);
    api<{ user: Member }>('/api/v1/auth/me', 'GET', undefined, true, AbortSignal.timeout(20_000))
      .then(({ user }) => {
        if (active) set({ user, loading: false, error: '' });
      })
      .catch((e) => {
        if (
          active &&
          e instanceof ApiError &&
          e.status === 403 &&
          e.message === 'Account is blocked'
        )
          setBlocked(true);
        if (active)
          set({
            user: null,
            loading: false,
            error: e instanceof ApiError && e.status === 401 ? '' : message(e)
          });
      });
    return () => {
      active = false;
      window.removeEventListener(sessionExpired, signedOut);
    };
  }, []);
  if (blocked)
    return (
      <main className="page-shell py-10">
        <h1 className="editorial-title mb-4 text-4xl">Акаунт заблоковано</h1>
        <p>Доступ до функцій LOKUA обмежено.</p>
        <button
          className="action-link mt-4"
          onClick={async () => {
            await api('/api/v1/auth/logout', 'POST', undefined, false);
            location.replace('/');
          }}
        >
          Вийти
        </button>
      </main>
    );
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
export function safeReturn(value: string | null) {
  if (value === '/') return '/';
  if (value === '/account/notifications') return value;
  if (
    value &&
    /^\/(?:events\/new\?(?:draft|edit)=|account\/applications\?event=)[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(
      value
    )
  )
    return value;
  return value &&
    /^(?:\/account(?:\/profile)?|\/admin|\/events\/(?:new|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})(?:#participation)?)$/i.test(
      value
    )
    ? value
    : '/account';
}
export function entry(path: string, next: string) {
  return path + '?next=' + encodeURIComponent(safeReturn(next));
}
export function Gate({
  children,
  next,
  setup = false
}: {
  children: ReactNode;
  next: string;
  setup?: boolean;
}) {
  const { user, loading, error } = useSession();
  const router = useRouter();
  const redirect = !user
    ? entry('/login', next)
    : !setup && !user.onboardingCompleted
      ? entry('/onboarding', next)
      : null;
  useEffect(() => {
    if (!loading && !error && redirect) router.replace(redirect);
  }, [loading, error, redirect, router]);
  if (error)
    return (
      <p role="alert">
        {error}{' '}
        <button className="text-link" onClick={() => location.reload()}>
          Повторити
        </button>
      </p>
    );
  if (loading || redirect) return <Loader />;
  return children;
}
export function CreateLink({ empty = false }: { empty?: boolean }) {
  const { user, loading, error } = useSession();
  if (
    loading ||
    error ||
    (user && (user.role !== 'USER' || (user.onboardingCompleted && !user.canOrganize)))
  )
    return null;
  return (
    <Link className="action-link" href={user ? '/events/new' : entry('/login', '/events/new')}>
      ＋ {empty ? 'Створи першу подію' : 'Створити подію'}
    </Link>
  );
}
