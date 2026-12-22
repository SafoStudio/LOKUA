'use client';
import { useState } from 'react';
import {
  startAuthentication,
  type PublicKeyCredentialRequestOptionsJSON
} from '@simplewebauthn/browser';
import { api, useAction } from '@/shared/api/member';
import { useSession } from './session';
import { Input, Button } from '@/shared/ui/controls';
import { Disclosure } from '@/shared/ui/disclosure';
import { Select } from '@/shared/ui/select';
import { endpoints } from '@/shared/api/backend/endpoints';
export function Credentials() {
  const { user } = useSession();
  const change = useAction();
  const password = useAction();
  const [method, setMethod] = useState('passkey');
  const [notice, setNotice] = useState('');
  return (
    <section className="section-rule form-stack">
      <h2 className="editorial-title text-3xl">Дані для входу</h2>
      <Disclosure triggerClassName="py-2" title={<>Змінити пошту · {user?.email}</>}>
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            setNotice('');
            void change.run(async () => {
              let proof;
              if (method === 'passkey') {
                const { options } = await api<{ options: PublicKeyCredentialRequestOptionsJSON }>(
                  endpoints.auth.authPasskeyLoginOptions,
                  'POST'
                );
                proof = {
                  method,
                  challenge: options.challenge,
                  response: await startAuthentication({ optionsJSON: options })
                };
              } else proof = { method, password: f.get('password') };
              await api(
                endpoints.accountSettings.authChangeEmail,
                'POST',
                { email: f.get('email'), proof },
                false
              );
              form.reset();
              setNotice('Перевірте нову пошту й відкрийте лист для підтвердження зміни.');
            });
          }}
        >
          <label>
            Нова електронна пошта
            <Input name="email" type="email" required />
          </label>
          <label className="grid">
            Підтвердьте свою особу
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option key="passkey" value="passkey">
                Ключ доступу
              </option>
              <option key="password" value="password">
                Чинний пароль
              </option>
            </Select>
          </label>
          {method === 'password' && (
            <label>
              Чинний пароль
              <Input name="password" type="password" autoComplete="current-password" required />
            </label>
          )}
          <Button type="submit" disabled={change.pending}>
            Надіслати підтвердження
          </Button>
          {change.error && <p role="alert">{change.error}</p>}
        </form>
      </Disclosure>
      <Disclosure triggerClassName="py-2" title="Змінити пароль">
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            setNotice('');
            void password.run(async () => {
              await api(endpoints.auth.authChangePassword, 'POST', Object.fromEntries(f), false);
              form.reset();
              location.replace('/login?next=%2Faccount%2Fprofile');
            });
          }}
        >
          <label>
            Чинний пароль
            <Input
              type="password"
              autoComplete="current-password"
              name="currentPassword"
              required
            />
          </label>
          <label>
            Новий пароль
            <Input
              type="password"
              autoComplete="new-password"
              name="newPassword"
              minLength={8}
              maxLength={72}
              required
            />
          </label>
          <Button type="submit" disabled={password.pending}>
            Змінити пароль
          </Button>
          {password.error && <p role="alert">{password.error}</p>}
        </form>
      </Disclosure>
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
