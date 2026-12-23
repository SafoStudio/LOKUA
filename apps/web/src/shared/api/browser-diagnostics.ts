import { endpoints } from './backend/endpoints';

type Diagnostic = {
  kind: 'runtime' | 'unhandled-rejection' | 'api-failure' | 'network-failure';
  requestId?: string;
  status?: number;
};

let windowStarted = 0;
let reports = 0;

export function reportBrowserDiagnostic(diagnostic: Diagnostic) {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - windowStarted >= 60_000) {
    windowStarted = now;
    reports = 0;
  }
  if (reports >= 10) return;
  reports++;
  void fetch(endpoints.diagnostics.browser, {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(diagnostic),
    keepalive: true
  }).catch(() => undefined);
}
