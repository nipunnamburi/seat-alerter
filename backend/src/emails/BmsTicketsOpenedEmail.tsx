import * as React from "react";
import {
  TicketAlertEmail,
  type AlertEmailCity,
  type TicketShowtimeItem,
} from "@/backend/emails/TicketAlertEmail";

export interface BmsTicketsOpenedEmailProps {
  theatreName: string;
  areaOrLocality?: string | null;
  city?: AlertEmailCity | string;
  movieTitle: string;
  language?: string | null;
  showDateLabel: string;
  showTimes: string[];
  showtimes?: TicketShowtimeItem[];
  format?: string;
  bookingUrl: string;
  manageUrl?: string | null;
}

export function BmsTicketsOpenedEmail({
  theatreName,
  areaOrLocality,
  city = "Hyderabad",
  movieTitle,
  language,
  showDateLabel,
  showTimes,
  showtimes,
  format,
  bookingUrl,
  manageUrl,
}: BmsTicketsOpenedEmailProps) {
  const venueDisplay = areaOrLocality
    ? `${theatreName} (${areaOrLocality})`
    : theatreName;

  const normalizedShowtimes: TicketShowtimeItem[] =
    showtimes && showtimes.length > 0
      ? showtimes
      : showTimes.map((time) => ({
          time,
          format,
        }));

  return (
    <TicketAlertEmail
      platform="bookmyshow"
      city={city}
      movieTitle={movieTitle}
      language={language}
      venueName={venueDisplay}
      dateLabel={showDateLabel}
      bookingUrl={bookingUrl}
      showtimes={normalizedShowtimes}
      manageUrl={manageUrl}
    />
  );
}

export default BmsTicketsOpenedEmail;
