'use client';

import { useEffect } from 'react';
import { reportBrowserDiagnostic } from '../api/browser-diagnostics';

export function BrowserDiagnostics() {
  useEffect(() => {
    const onError = () => reportBrowserDiagnostic({ kind: 'runtime' });
    const onRejection = () => reportBrowserDiagnostic({ kind: 'unhandled-rejection' });
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);
  return null;
}
