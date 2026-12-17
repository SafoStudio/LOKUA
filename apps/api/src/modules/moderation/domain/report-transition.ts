import type { ReportStatus } from './index.js';

export function canTransitionReport(from: ReportStatus, to: ReportStatus, viaHide = false) {
  if (viaHide) return to === 'RESOLVED' && (from === 'NEW' || from === 'IN_PROGRESS');
  return from === 'NEW'
    ? to === 'IN_PROGRESS'
    : from === 'IN_PROGRESS' && (to === 'RESOLVED' || to === 'REJECTED');
}
