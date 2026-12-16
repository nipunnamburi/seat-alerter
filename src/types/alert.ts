export type BookingAvailability =
  | "Upcoming"
  | "Limited Shows"
  | "Bookings Open";

export type RawMovieBookingStatus =
  | "COMING_SOON"
  | "BOOKINGS_OPEN"
  | "LIMITED_SHOWS";

export type MovieDataSource =
  | "DISTRICT_LIVE"
  | "BMS_LIVE"
  | "APIFY_DISTRICT"
  | "TMDB_INDIA_FALLBACK"
  | "REDIS_CACHE"
  | "POSTGRES_CACHE"
  | "NONE";

export type AlertStatus =
  | "Monitoring"
  | "Tickets Opened — Closed"
  | "Cancelled";

export type PlatformId = "district" | "bookmyshow";

export type TheatreLocality =
  | "ALL"
  | "SIGNATURE"
  | "PVR"
  | "INOX"
  | "CINEPOLIS"
  | "MIRAJ"
  | "MYTHRI"
  | "ASIAN_SVC"
  | "MOVIETIME_ROONGTA"
  | "SINGLE_SCREEN";

export type TheatreVenueType = "ANY" | "MULTIPLEX" | "SINGLE_SCREEN";

export interface MovieOption {
  id: string;
  districtSlug: string;
  districtUrl: string;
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
  activeAlertCount: number;
  isCustom?: boolean;
}

export interface TheatreOption {
  id: string;
  name: string;
  area: string;
  locality: TheatreLocality;
  localityLabel: string;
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
  districtUrl?: string;
  createdAt: string;
  triggeredAt?: string | null;
  simulatedShowtimes?: string[];
}
