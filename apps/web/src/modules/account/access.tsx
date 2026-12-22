'use client';
import { Loader } from '@/shared/ui/loader';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Brand } from '@/shared/ui/brand';
import { eventReturnReference } from '@/modules/events/api/event-link';
import {
  startAuthentication,
  startRegistration,
  browserSupportsWebAuthn
} from '@simplewebauthn/browser';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON
} from '@simplewebauthn/browser';
import { api, useAction } from '@/shared/api/member';
import { endpoints } from '@/shared/api/backend/endpoints';
import { Input, Button, Checkbox } from '@/shared/ui/controls';
import { ConsentText } from './terms';
import { Screen } from './screen';
import { entry, safeReturn, useSession, type Member } from './session';
import { memberSessionSchema } from './session-schema';

const auth = endpoints.auth;
const storageKey = 'lokua.pending-action';
function remembered() {
  try {
    const item: unknown = JSON.parse(localStorage.getItem(storageKey) || 'null');
    return typeof item === 'object' && item !== null &&
      'until' in item && typeof item.until === 'number' && item.until > Date.now() &&
      'path' in item && typeof item.path === 'string' ? safeReturn(item.path) : '/account';
  } catch {
    return '/account';
  }
}
function remember(path: string) {
  localStorage.setItem(storageKey, JSON.stringify({ path, until: Date.now() + 30 * 60_000 }));
}
function destination(user: Member, path: string) {
  if (user.role === 'ADMIN' && ['/account', '/admin'].includes(path)) return '/admin';
  return user.onboardingCompleted ? path : entry('/onboarding', path === '/account' ? '/' : path);
}
async function resume(path: string) {
  const { user } = memberSessionSchema.parse(await api<unknown>(auth.authMe));
  localStorage.removeItem(storageKey);
  location.replace(destination(user, path));
}
const subscribeHydration = () => () => {};

export function Access({ mode }: { mode: 'login' | 'register' | 'callback' }) {
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const params = useSearchParams();
  const next = params.has('next') ? safeReturn(params.get('next')) : hydrated ? remembered() : '/account';
  const hash = new URLSearchParams(hydrated ? location.hash.slice(1) : '');
  const [emailInput, setEmail] = useState<string | null>(null);
  const email = emailInput ?? (mode === 'register' ? hash.get('email') || '' : '');
  const token = mode === 'register' ? hash.get('verificationToken') || '' : '';
  const supported = !hydrated || browserSupportsWebAuthn();
  const [passwordRequested, setPasswordMode] = useState(false);
  const passwordMode = passwordRequested || !supported;
  const [accepted, accept] = useState(false);
  const [sent, setSent] = useState(false);

  const session = useSession();
  const action = useAction();
  const signingUp = mode === 'register';
  useEffect(() => {
    if (!hydrated || !session.user || (signingUp && !session.user.emailVerified)) return;
    localStorage.removeItem(storageKey);
    location.replace(destination(session.user, next));
  }, [hydrated, next, session.user, signingUp]);
  const context = /^\/events\/new(?:[?#]|$)/.test(next)
    ? 'Створити свою подію'
    : next.startsWith('/events/')
      ? 'Приєднатися до події'
      : 'Мої події';
  const eventId = eventReturnReference(next);
  const [eventName, setEventName] = useState('');
  useEffect(() => {
    let active = true;
    if (hydrated && eventId)
      void api<{ data: { title: string } }>('/api/v1/events/' + eventId, 'GET', undefined, false)
        .then((r) => {
          if (active) setEventName(r.data.title);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [eventId, hydrated]);
  async function passkey() {
    remember(next);
    if (signingUp) {
      const { options } = await api<{ options: PublicKeyCredentialCreationOptionsJSON }>(
        auth.authPasskeySignupOptions,
        'POST',
        { email, verificationToken: token },
        false
      );
      const response = await startRegistration({ optionsJSON: options });
      await api(
        auth.authPasskeySignupVerify,
        'POST',
        {
          challenge: options.challenge,
          response,
          verificationToken: token,
          termsAccepted: accepted
        },
        false
      );
    } else {
      const { options } = await api<{ options: PublicKeyCredentialRequestOptionsJSON }>(
        auth.authPasskeyLoginOptions,
        'POST',
        undefined,
        false
      );
      const response = await startAuthentication({ optionsJSON: options });
      await api(
        auth.authPasskeyLoginVerify,
        'POST',
        { challenge: options.challenge, response },
        false
      );
    }
    await resume(next);
  }
  if (mode === 'callback')
    return (
      <Screen title="Повертаємося до ваших планів">
        {session.loading ? (
          <Loader />
        ) : (
          <Link href={entry('/login', next)} className="text-link">
            Продовжити вхід
          </Link>
        )}
      </Screen>
    );
  return (
    <Screen
      title={signingUp ? 'Створити акаунт' : 'Вхід до LOKUA'}
      back={eventId ? next : '/'}
      backLabel={eventId ? 'До події' : 'Афіша подій'}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-y border-rule py-4">
        <Brand />
        <div className="min-w-0">
          <p className="text-sm text-muted">Після входу</p>
          <strong>
            {context}
            {eventName ? ' · ' + eventName : ''}
          </strong>
        </div>
      </div>
      <div className="form-stack">
        {signingUp && !token ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action.run(async () => {
                remember(next);
                await api(
                  auth.authRegistrationEmail,
                  'POST',
                  {
                    email,
                    next: next === '/events/new' || eventId ? next : '/account'
                  },
                  false
                );
                setSent(true);
              });
            }}
            className="form-stack"
          >
            <label>
              Електронна пошта
              <Input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setSent(false);
                }}
              />
            </label>
            <button className="primary-action" disabled={action.pending}>
              {sent ? 'Надіслати лист повторно' : 'Продовжити через пошту'}
            </button>
            <p role="status" className="text-muted">
              {sent
                ? 'Перевірте пошту й відкрийте посилання у листі.'
                : 'Підтвердьте пошту, потім створіть ключ доступу для входу з пристрою.'}
            </p>
          </form>
        ) : (
          <>
            {signingUp && (
              <>
                <p>{email}</p>
                <label className="flex items-start gap-2">
                  <Checkbox checked={accepted} onChange={(e) => accept(e.target.checked)} />
                  <span>
                    <ConsentText />
                  </span>
                </label>
              </>
            )}
            {supported && (
              <>
                <button
                  type="button"
                  className="primary-action"
                  disabled={action.pending || (signingUp && !accepted)}
                  onClick={() => action.run(passkey)}
                >
                  {signingUp ? 'Створити ключ доступу' : 'Увійти з ключем доступу'}
                </button>
                <p className="text-sm text-muted">
                  Підтвердьте дію так само, як розблоковуєте пристрій.
                </p>
              </>
            )}
            {passwordMode ? (
              <form
                className="form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  void action.run(async () => {
                    await api(
                      signingUp ? auth.authRegister : auth.authLogin,
                      'POST',
                      {
                        email,
                        password: form.get('password'),
                        ...(signingUp ? { verificationToken: token, termsAccepted: accepted } : {})
                      },
                      false
                    );
                    await resume(next);
                  });
                }}
              >
                {!signingUp && (
                  <label>
                    Електронна пошта
                    <Input
                      type="email"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                )}
                <label>
                  Пароль
                  <Input
                    type="password"
                    name="password"
                    required
                    minLength={signingUp ? 8 : 1}
                    maxLength={72}
                    autoComplete={signingUp ? 'new-password' : 'current-password'}
                  />
                </label>
                <Button type="submit" disabled={action.pending || (signingUp && !accepted)}>
                  {signingUp ? 'Створити акаунт із паролем' : 'Увійти з паролем'}
                </Button>
                {!signingUp && (
                  <Link className="text-link" href="/reset-password">
                    Забули пароль?
                  </Link>
                )}
              </form>
            ) : (
              <Button onClick={() => setPasswordMode(true)}>Скористатися паролем</Button>
            )}
          </>
        )}
        {!token && (
          <>
            {signingUp && (
              <label className="flex items-start gap-2">
                <Checkbox checked={accepted} onChange={(e) => accept(e.target.checked)} />
                <span>
                  <ConsentText />
                </span>
              </label>
            )}
            <Button
              disabled={action.pending || (signingUp && !accepted)}
              onClick={() => {
                remember(next);
                location.assign(auth.authGoogle + (signingUp ? '?termsAccepted=true' : ''));
              }}
            >
              Продовжити з Google
            </Button>
          </>
        )}
        {action.error && <p role="alert">{action.error}</p>}
        <p className="border-t border-rule pt-4">
          {signingUp ? 'Уже маєте акаунт?' : 'Вперше тут?'}{' '}
          <Link className="text-link" href={entry(signingUp ? '/login' : '/register', next)}>
            {signingUp ? 'Увійти' : 'Створити акаунт'}
          </Link>
        </p>
      </div>
    </Screen>
  );
}
