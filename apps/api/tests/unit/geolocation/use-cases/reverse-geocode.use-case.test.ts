import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReverseGeocodeUseCase } from '../../../../src/modules/geolocation/application/index.js';

describe('ReverseGeocodeUseCase', () => {
  const point = { latitude: 50.45, longitude: 30.52 };
  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces exact keys, separates neighbours and evicts after 30 seconds', async () => {
    vi.useFakeTimers();
    const provider = { providerName: 'test', reverseGeocode: vi.fn().mockResolvedValue(null) };
    const service = new ReverseGeocodeUseCase(provider);
    await Promise.all([service.execute(point), service.execute({ ...point })]);
    await service.execute(point);
    expect(provider.reverseGeocode).toHaveBeenCalledOnce();
    await service.execute({ ...point, longitude: 30.52001 });
    expect(provider.reverseGeocode).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(30_000);
    await service.execute(point);
    expect(provider.reverseGeocode).toHaveBeenCalledTimes(3);
  });

  it('rejects invalid points before calling the provider and retries transient errors', async () => {
    const provider = {
      providerName: 'test',
      reverseGeocode: vi.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValue(null)
    };
    const service = new ReverseGeocodeUseCase(provider);
    await expect(service.execute({ ...point, latitude: NaN })).rejects.toMatchObject({
      statusCode: 400
    });
    await expect(service.execute(point)).rejects.toThrow('busy');
    await expect(service.execute(point)).resolves.toBeNull();
    expect(provider.reverseGeocode).toHaveBeenCalledTimes(2);
  });
});
