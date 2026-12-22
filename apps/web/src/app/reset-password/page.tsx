'use client';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { Screen } from '@/modules/account/screen';
import { api, useAction } from '@/shared/api/member';
import { Button, Input } from '@/shared/ui/controls';
export default function ResetPassword() {
  const token = useSearchParams().get('token');
  const action = useAction();
  const [done, setDone] = useState(false);
  return (
    <Screen title="Відновити пароль" back="/login" backLabel="До входу">
      {done ? (
        <p role="status">
          {token ? 'Пароль оновлено.' : 'Перевірте електронну пошту.'}{' '}
          <Link className="text-link" href="/login">
            До входу
          </Link>
        </p>
      ) : (
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get('value');
            void action.run(async () => {
              await api(
                '/api/v1/auth/password-reset' + (token ? '' : '/request'),
                'POST',
                token ? { token, password: value } : { email: value },
                false
              );
              setDone(true);
            });
          }}
        >
          <label>
            {token ? 'Новий пароль' : 'Електронна пошта'}
            <Input
              type={token ? 'password' : 'email'}
              autoComplete={token ? 'new-password' : 'email'}
              name="value"
              minLength={token ? 8 : undefined}
              required
            />
          </label>
          <Button type="submit" disabled={action.pending}>
            Продовжити
          </Button>
          {action.error && <p role="alert">{action.error}</p>}
        </form>
      )}
    </Screen>
  );
}
