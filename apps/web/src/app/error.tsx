'use client';

import { Screen } from '@/modules/account/screen';
import { Button } from '@/shared/ui/controls';
import { useEffect } from 'react';
import { reportBrowserDiagnostic } from '@/shared/api/browser-diagnostics';
import { uk } from '@/shared/i18n/uk';

export default function ErrorPage({ reset }: { reset: () => void }) {
  useEffect(() => reportBrowserDiagnostic({ kind: 'runtime' }), []);
  return (
    <Screen title={uk.error.pageTitle}>
      <p role="alert">{uk.error.page}</p>
      <Button className="mt-4" onClick={reset}>{uk.action.retry}</Button>
    </Screen>
  );
}
