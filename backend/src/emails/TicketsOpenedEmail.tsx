import * as React from "react";
import {
  TicketAlertEmail,
  type AlertEmailCity,
  type TicketShowtimeItem,
} from "@/backend/emails/TicketAlertEmail";

export interface ShowtimeBadge extends TicketShowtimeItem {
  time: string;
  format?: string;
  availableSeats?: number;
  seatsAvailable?: number;
}

export interface TicketsOpenedEmailProps {
  movieTitle: string;
  language?: string | null;
  city?: AlertEmailCity | string;
  theatreName: string;
  targetDateLabel: string;
  showtimes: ShowtimeBadge[];
  districtUrl: string;
  manageUrl?: string | null;
}

export function TicketsOpenedEmail({
  movieTitle,
  language,
  city = "Hyderabad",
  theatreName,
  targetDateLabel,
  showtimes,
  districtUrl,
  manageUrl,
}: TicketsOpenedEmailProps) {
  return (
    <TicketAlertEmail
      platform="district"
      city={city}
      movieTitle={movieTitle}
      language={language}
      venueName={theatreName}
      dateLabel={targetDateLabel}
      bookingUrl={districtUrl}
      showtimes={showtimes}
      manageUrl={manageUrl}
    />
  );
}

export default TicketsOpenedEmail;
