'use client';
import { Screen } from '@/modules/account/screen';
import { api, useAction, ApiError } from '@/shared/api/member';
import { Button } from '@/shared/ui/controls';
export default function Page() {
  const action = useAction();
  return (
    <Screen title="Відновлення акаунта">
      <div className="form-stack">
        <p>
          Відкрийте посилання з листа про видалення акаунта, щоб відновити його протягом 30 днів.
          Після відновлення увійдіть знову.
        </p>
        <Button
          disabled={action.pending}
          onClick={() =>
            action.run(async () => {
              const token = new URLSearchParams(location.hash.slice(1)).get('token');
              if (!token) throw new ApiError(400, 'Потрібне посилання з вашого листа.');
              await api('/api/v1/auth/account/restore', 'POST', { token }, false);
              location.replace('/login');
            })
          }
        >
          Відновити акаунт
        </Button>
        {action.error && <p role="alert">{action.error}</p>}
      </div>
    </Screen>
  );
}
