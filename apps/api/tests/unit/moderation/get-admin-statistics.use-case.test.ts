import { describe, expect, it, vi } from 'vitest';
import { GetAdminStatisticsUseCase } from '../../../src/modules/moderation/application/use-cases/get-admin-statistics.use-case.js';

describe('GetAdminStatisticsUseCase', () => {
  it.each([
    [new Date('0000-01-01'), new Date('2030-01-01')],
    [new Date(NaN), new Date('2030-01-02')],
    [new Date('2030-01-01'), new Date(NaN)],
    [new Date('2030-01-02'), new Date('2030-01-01')],
    [new Date('2030-01-01'), new Date('2030-01-01')]
  ])('rejects an invalid period before querying the database', async (from, to) => {
    const reader = { count: vi.fn() };
    const useCase = new GetAdminStatisticsUseCase(reader);
    expect(() => useCase.execute(from, to)).toThrow();
    expect(reader.count).not.toHaveBeenCalled();
  });
});
