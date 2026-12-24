export type CityCode = "hyderabad" | "bengaluru";

export interface CityConfig {
  code: CityCode;
  label: string;
  shortLabel: string;
  districtCitySlug: string;
  bmsCitySlug: string;
  defaultCenter: { lat: number; lng: number };
}

export const DEFAULT_CITY: CityCode = "hyderabad";
export const CITY_STORAGE_KEY = "seat-alerter:city";

export const CITIES: Record<CityCode, CityConfig> = {
  hyderabad: {
    code: "hyderabad",
    label: "Hyderabad",
    shortLabel: "HYD",
    districtCitySlug: "hyderabad",
    bmsCitySlug: "hyderabad",
    defaultCenter: { lat: 17.4849, lng: 78.4138 },
  },
  bengaluru: {
    code: "bengaluru",
    label: "Bengaluru",
    shortLabel: "BLR",
    districtCitySlug: "bengaluru",
    bmsCitySlug: "bangalore",
    defaultCenter: { lat: 12.9716, lng: 77.5946 },
  },
};

export const CITY_LIST: CityConfig[] = [CITIES.hyderabad, CITIES.bengaluru];

export function isValidCityCode(value: unknown): value is CityCode {
  return value === "hyderabad" || value === "bengaluru";
}

export function parseCityCode(value: string | null | undefined): CityCode {
  const normalized = (value || "").trim().toLowerCase();
  if (normalized === "bengaluru" || normalized === "bangalore" || normalized === "blr") {
    return "bengaluru";
  }
  return DEFAULT_CITY;
}

export function getCityConfig(value: string | null | undefined): CityConfig {
  return CITIES[parseCityCode(value)];
}

/**
 * Great-circle Haversine distance in kilometers for optional nearest-first sorting.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
