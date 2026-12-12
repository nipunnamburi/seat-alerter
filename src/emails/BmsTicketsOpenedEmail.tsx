import * as React from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";

export interface BmsTicketsOpenedEmailProps {
  theatreName: string;
  areaOrLocality?: string | null;
  movieTitle: string;
  showDateLabel: string;
  showTimes: string[];
  format?: string;
  bookingUrl: string;
}

export function BmsTicketsOpenedEmail({
  theatreName,
  areaOrLocality,
  movieTitle,
  showDateLabel,
  showTimes,
  format,
  bookingUrl,
}: BmsTicketsOpenedEmailProps) {
  const venueDisplay = areaOrLocality
    ? `${theatreName} (${areaOrLocality})`
    : theatreName;

  return (
    <Html>
      <Head />
      <Preview>
        [BookMyShow] Shows live for {movieTitle} at {theatreName} ({showDateLabel})
      </Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Section style={styles.card}>
            <Text style={styles.brand}>SEAT ALERTER • [BOOKMYSHOW] TRACKER</Text>
            <Section style={styles.badgeRed}>
              <Text style={styles.badgeRedText}>
                ● [BookMyShow] Bookings Live • Hyderabad
              </Text>
            </Section>

            <Heading style={styles.heading}>
              [BookMyShow] {movieTitle}
            </Heading>

            <Text style={styles.paragraph}>
              <strong style={{ color: "#fafafa" }}>{venueDisplay}</strong> has
              listed showtimes on BookMyShow for{" "}
              <strong style={{ color: "#fafafa" }}>{showDateLabel}</strong>
              {format ? ` (${format})` : ""}:
            </Text>

            <Section style={styles.showtimesWrap}>
              {showTimes.map((time, idx) => (
                <span key={`${time}-${idx}`} style={styles.showtimeBadge}>
                  {time}
                </span>
              ))}
            </Section>

            <Section style={styles.ctaWrap}>
              <Button href={bookingUrl} style={styles.buttonRed}>
                Book on BookMyShow →
              </Button>
            </Section>

            <Hr style={styles.divider} />

            <Text style={styles.footer}>
              Sent by Seat Alerter&apos;s isolated BookMyShow watcher. Duplicate
              notifications for this movie and show date are automatically
              suppressed.
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const styles: Record<string, React.CSSProperties> = {
  body: {
    backgroundColor: "#09090b",
    color: "#fafafa",
    fontFamily:
      'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    margin: 0,
    padding: "32px 16px",
  },
  container: {
    maxWidth: "540px",
    margin: "0 auto",
  },
  card: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: "16px",
    padding: "28px",
  },
  brand: {
    color: "#f84464",
    fontSize: "12px",
    fontWeight: 700,
    letterSpacing: "0.08em",
    margin: "0 0 16px",
  },
  badgeRed: {
    display: "inline-block",
    backgroundColor: "rgba(248, 68, 100, 0.14)",
    border: "1px solid rgba(248, 68, 100, 0.35)",
    borderRadius: "9999px",
    padding: "4px 10px",
    marginBottom: "14px",
  },
  badgeRedText: {
    color: "#fda4af",
    fontSize: "11px",
    fontWeight: 600,
    margin: 0,
  },
  heading: {
    color: "#fafafa",
    fontSize: "20px",
    fontWeight: 600,
    lineHeight: "1.3",
    margin: "0 0 10px",
  },
  paragraph: {
    color: "#a1a1aa",
    fontSize: "13px",
    lineHeight: "1.6",
    margin: "0 0 18px",
  },
  showtimesWrap: {
    marginBottom: "22px",
  },
  showtimeBadge: {
    display: "inline-block",
    backgroundColor: "rgba(34, 197, 94, 0.1)",
    border: "1px solid rgba(34, 197, 94, 0.3)",
    borderRadius: "8px",
    color: "#86efac",
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: "12px",
    fontWeight: 600,
    marginRight: "8px",
    marginBottom: "8px",
    padding: "6px 10px",
  },
  ctaWrap: {
    marginBottom: "20px",
  },
  buttonRed: {
    backgroundColor: "#f84464",
    borderRadius: "10px",
    color: "#ffffff",
    display: "inline-block",
    fontSize: "13px",
    fontWeight: 700,
    padding: "11px 18px",
    textDecoration: "none",
  },
  divider: {
    borderColor: "#27272a",
    margin: "18px 0",
  },
  footer: {
    color: "#71717a",
    fontSize: "11px",
    lineHeight: "1.5",
    margin: 0,
  },
};

export default BmsTicketsOpenedEmail;
