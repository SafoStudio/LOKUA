import type { GeocodingResult } from '../../application/ports/geocoding.provider.js';

export interface GeocodeView {
  formattedAddress: string;
  city: string;
  district: string | null;
  countryCode: string;
  coordinates: { latitude: number; longitude: number };
  provider: string;
  providerPlaceId: string | null;
  rawPayload: null;
}

export function toGeocodeView(result: GeocodingResult): GeocodeView {
  return {
    formattedAddress: result.formattedAddress,
    city: result.city,
    district: result.district,
    countryCode: result.countryCode,
    coordinates: result.coordinates,
    provider: result.provider,
    providerPlaceId: result.providerPlaceId ?? null,
    rawPayload: null
  };
}
