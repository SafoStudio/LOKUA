'use client';
import { Loader } from '@/shared/ui/loader';
import { useSession } from '@/modules/account/session';
import { Screen } from '@/modules/account/screen';
import { api, useAction, ApiError } from '@/shared/api/member';
import { Button } from '@/shared/ui/controls';
export default function Page() {
  const { user, loading } = useSession();
  const action = useAction();
  return (
    <Screen title="Підтвердити нову пошту" back="/account/profile" backLabel="До профілю">
      {loading ? (
        <Loader label="Перевіряємо вхід…" />
      ) : user ? (
        <Button
          disabled={action.pending}
          onClick={() =>
            action.run(async () => {
              const token = new URLSearchParams(location.hash.slice(1)).get('token');
              if (!token) throw new ApiError(400, 'Відкрийте посилання з листа.');
              await api('/api/v1/auth/change-email/confirm', 'POST', { token });
              location.replace('/account/profile');
            })
          }
        >
          Підтвердити зміну
        </Button>
      ) : (
        <p>
          Увійдіть у свій акаунт і повторно відкрийте посилання з листа.{' '}
          <a className="text-link" href="/login" target="_blank" rel="noreferrer">
            Увійти
          </a>
        </p>
      )}
      {action.error && <p role="alert">{action.error}</p>}
    </Screen>
  );
}
