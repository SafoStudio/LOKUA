import { describe, expect, it } from 'vitest';
import { canTransitionReport } from '../../../src/modules/moderation/domain/report-transition.js';
import { targetDigest } from '../../../src/modules/moderation/application/use-cases/reports.use-case.js';

describe('Report lifecycle', () => {
  const statuses = ['NEW', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'] as const;
  it.each(statuses)('checks every transition from %s', (from) => {
    const allowed = {
      NEW: ['IN_PROGRESS'],
      IN_PROGRESS: ['RESOLVED', 'REJECTED'],
      RESOLVED: [],
      REJECTED: []
    };
    expect(statuses.filter((to) => canTransitionReport(from, to))).toEqual(allowed[from]);
    expect(statuses.filter((to) => canTransitionReport(from, to, true))).toEqual(
      from === 'NEW' || from === 'IN_PROGRESS' ? ['RESOLVED'] : []
    );
  });
  it('distinguishes text changes from moderation actions', () => {
    const digest = targetDigest({ title: 'A', description: 'B', isHiddenByAdmin: false });
    expect(targetDigest({ description: 'B', title: 'A', isHiddenByAdmin: true })).toBe(digest);
    expect(targetDigest({ title: 'A', description: 'Edited' })).not.toBe(digest);
  });
});
