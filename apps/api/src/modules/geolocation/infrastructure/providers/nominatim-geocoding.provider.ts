import type {
  GeocodingProvider,
  GeocodingResult,
  ReverseGeocodingProvider,
  GeocodeOptions
} from '../../index.js';

import type { Coordinates } from '../../../../common/index.js';
import { GeocodingBusyError } from '../../domain/errors.js';
import { AppError, logger } from '../../../../common/index.js';
import { GeocodingProviderError, isValidCoordinates } from '../../domain/index.js';

import { z } from 'zod';

const nominatimItem = z.object({
  place_id: z.union([
    z.number().int().positive(),
    z
      .string()
      .max(255)
      .regex(/^[1-9]\d*$/)
  ]),
  lat: z.string().trim().min(1).transform(Number),
  lon: z.string().trim().min(1).transform(Number),
  display_name: z.string().trim().min(1).max(2048),
  address: z.object({
    suburb: z.string().optional(),
    city_district: z.string().optional(),
    city: z.string().optional(),
    town: z.string().optional(),
    village: z.string().optional(),
    country_code: z.string().regex(/^[a-z]{2}$/i)
  })
});

export interface NominatimGeocodingProviderOptions {
  baseUrl?: string;
  userAgent?: string;
  timeoutMs?: number;
  minIntervalMs?: number;
  acquireSlot?: () => Promise<boolean>;
}

export class NominatimGeocodingProvider implements GeocodingProvider, ReverseGeocodingProvider {
  public readonly providerName = 'nominatim';

  get cacheNamespace(): string {
    if (!this.baseUrl) throw new AppError('Geocoding provider is not configured', 503);
    return this.baseUrl;
  }

  private readonly baseUrl?: string;
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly minIntervalMs: number;
  private readonly acquireSlot?: () => Promise<boolean>;
  private nextRequestAt = 0;

  constructor(options?: NominatimGeocodingProviderOptions) {
    this.baseUrl = options?.baseUrl?.replace(/\/+$/, '');
    this.userAgent = options?.userAgent ?? 'LOKUA-App/1.0 (contact: info@lokua.app)';
    this.timeoutMs = options?.timeoutMs ?? 5000;
    this.minIntervalMs = options?.minIntervalMs ?? 1000;
    this.acquireSlot = options?.acquireSlot;
  }

  async geocode(address: string, options?: GeocodeOptions): Promise<GeocodingResult | null> {
    const url = this.endpoint('search');
    url.searchParams.set('q', options?.city ? `${address}, ${options.city}` : address);
    if (options?.countryCode)
      url.searchParams.set('countrycodes', options.countryCode.toLowerCase());
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('limit', '1');

    const items = await this.fetchJson(url);
    if (!Array.isArray(items)) throw this.invalidResponse();
    if (items.length === 0) return null;
    return this.mapNominatimItem(items[0]);
  }

  async reverseGeocode(coordinates: Coordinates): Promise<GeocodingResult | null> {
    const url = this.endpoint('reverse');
    url.searchParams.set('lat', coordinates.latitude.toString());
    url.searchParams.set('lon', coordinates.longitude.toString());
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('addressdetails', '1');

    const item = await this.fetchJson(url, true);
    if (item === undefined) return null;
    return this.mapNominatimItem(item);
  }

  private async fetchJson(url: URL, allowNotFound = false): Promise<unknown> {
    const retryAfter = Math.max(1, Math.ceil(this.minIntervalMs / 1000));
    if (!(await this.reserveRequest())) {
      logger.debug(
        { operation: url.pathname.endsWith('/reverse') ? 'reverse' : 'search' },
        'Geocoding slot busy'
      );
      throw new GeocodingBusyError(retryAfter);
    }
    const started = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(url.toString(), {
        headers: {
          'User-Agent': this.userAgent,
          Accept: 'application/json'
        },
        signal: controller.signal,
        redirect: 'error'
      });

      logger.info(
        { status: response.status, elapsedMs: Date.now() - started },
        'Geocoding provider response'
      );
      if (!response.ok) {
        await response.body?.cancel();
        if (allowNotFound && response.status === 404) return undefined;
        if (response.status === 429 || response.status === 503) {
          const seconds = Number(response.headers.get('retry-after'));
          throw new GeocodingBusyError(
            Number.isSafeInteger(seconds) && seconds > 0 ? seconds : retryAfter
          );
        }
        throw new GeocodingProviderError(this.providerName, `HTTP ${response.status}`);
      }

      return await this.readJson(response);
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (controller.signal.aborted) throw new AppError('Geocoding provider timed out', 504);
      throw new GeocodingProviderError(this.providerName, 'Request failed');
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async readJson(response: Response): Promise<unknown> {
    const maxBytes = 64 * 1024;
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (
      !response.body ||
      type !== 'application/json' ||
      Number(response.headers.get('content-length')) > maxBytes
    ) {
      await response.body?.cancel();
      throw this.invalidResponse();
    }
    const reader = response.body.getReader();
    const buffer = new Uint8Array(maxBytes);
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (size + value.byteLength > maxBytes) {
          await reader.cancel();
          throw this.invalidResponse();
        }
        buffer.set(value, size);
        size += value.byteLength;
      }
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)));
    } finally {
      reader.releaseLock();
    }
  }

  private mapNominatimItem(input: unknown): GeocodingResult {
    const parsed = nominatimItem.safeParse(input);
    if (!parsed.success) throw this.invalidResponse();
    const { lat, lon, address, display_name, place_id } = parsed.data;
    const coordinates = { latitude: lat, longitude: lon };
    if (!isValidCoordinates(coordinates)) throw this.invalidResponse();

    return {
      formattedAddress: display_name,
      city: (address.city ?? address.town ?? address.village ?? '').slice(0, 100),
      district: (address.city_district ?? address.suburb)?.slice(0, 100) ?? null,
      countryCode: address.country_code.toUpperCase(),
      coordinates,
      provider: this.providerName,
      providerPlaceId: String(place_id)
    };
  }

  private invalidResponse() {
    return new GeocodingProviderError(this.providerName, 'Invalid response');
  }

  private endpoint(path: 'search' | 'reverse'): URL {
    if (!this.baseUrl) throw new AppError('Geocoding provider is not configured', 503);
    return new URL(`${this.baseUrl}/${path}`);
  }

  private async reserveRequest(): Promise<boolean> {
    if (this.acquireSlot) return this.acquireSlot();
    const now = Date.now();
    if (now < this.nextRequestAt) return false;
    this.nextRequestAt = now + this.minIntervalMs;
    return true;
  }
}
