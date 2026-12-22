'use client';

import { Screen } from '@/modules/account/screen';
import { Button } from '@/shared/ui/controls';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <Screen title="Не вдалося завантажити сторінку">
      <p role="alert">Сталася помилка. Спробуйте завантажити сторінку ще раз.</p>
      <Button className="mt-4" onClick={reset}>Спробувати ще раз</Button>
    </Screen>
  );
}
