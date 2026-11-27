export type BookingAvailability =
  | "Not Open Yet"
  | "Limited Shows"
  | "Bookings Open";

export type RawMovieBookingStatus =
  | "COMING_SOON"
  | "BOOKINGS_OPEN"
  | "LIMITED_SHOWS";

export type MovieDataSource =
  | "BMS_LIVE"
  | "DISTRICT_LIVE"
  | "TMDB_INDIA_FALLBACK"
  | "REDIS_CACHE"
  | "POSTGRES_CACHE"
  | "NONE";

export type AlertStatus =
  | "Monitoring"
  | "Tickets Opened — Closed"
  | "Cancelled";

export type TheatreZone = "ALL" | "Z1" | "Z2" | "Z3" | "Z4";

export type TheatreVenueType = "ANY" | "MULTIPLEX" | "SINGLE_SCREEN";

export interface MovieOption {
  id: string;
  externalCode: string;
  title: string;
  language: string;
  bookingStatus: BookingAvailability;
  rawBookingStatus?: RawMovieBookingStatus;
  releaseLabel: string;
  posterGradient: string;
  posterUrl?: string | null;
  releaseDate?: string | null;
  firstSeenAt: string;
  lastUpdatedAt: string;
  isNew: boolean;
  relativeDiscoveredTime: string;
  activeAlertCount: number;
  isCustom?: boolean;
}

export interface TheatreOption {
  id: string;
  name: string;
  area: string;
  distanceKm: number;
  zone: TheatreZone;
  zoneLabel: string;
  venueType: TheatreVenueType;
  formatTags: string[];
  keywords: string[];
}

export interface TicketAlert {
  id: string;
  movieId: string;
  movieTitle: string;
  theatreIds: string[];
  theatreNames: string[];
  theatreName: string;
  dateISO: string;
  dateLabel: string;
  email: string;
  status: AlertStatus;
  manageToken?: string;
  createdAt: string;
  triggeredAt?: string | null;
  simulatedShowtimes?: string[];
}
