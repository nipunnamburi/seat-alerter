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

export interface ShowtimeBadge {
  time: string;
  format?: string;
  availableSeats?: number;
}

export interface TicketsOpenedEmailProps {
  movieTitle: string;
  theatreName: string;
  targetDateLabel: string;
  showtimes: ShowtimeBadge[];
  districtUrl: string;
}

export function TicketsOpenedEmail({
  movieTitle,
  theatreName,
  targetDateLabel,
  showtimes,
  districtUrl,
}: TicketsOpenedEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>
        Tickets just opened on District for {movieTitle} at {theatreName} (
        {targetDateLabel})!
      </Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Section style={styles.card}>
            <Text style={styles.brand}>SEAT ALERTER • DISTRICT TRACKER</Text>
            <Section style={styles.badgeGreen}>
              <Text style={styles.badgeGreenText}>
                ● Bookings Live on District • Hyderabad
              </Text>
            </Section>

            <Heading style={styles.heading}>
              Tickets Just Opened: {movieTitle}
            </Heading>

            <Text style={styles.paragraph}>
              <strong style={{ color: "#fafafa" }}>{theatreName}</strong> just
              added shows on District for{" "}
              <strong style={{ color: "#fafafa" }}>{targetDateLabel}</strong>:
            </Text>

            <Section style={styles.showtimesWrap}>
              {showtimes.map((s, idx) => (
                <span key={`${s.time}-${idx}`} style={styles.showtimeBadge}>
                  {s.time}
                  {s.format ? ` • ${s.format}` : ""}
                  {typeof s.availableSeats === "number"
                    ? ` (${s.availableSeats} seats)`
                    : ""}
                </span>
              ))}
            </Section>

            <Section style={styles.ctaWrap}>
              <Button href={districtUrl} style={styles.buttonGreen}>
                Book on District →
              </Button>
            </Section>

            <Hr style={styles.divider} />

            <Text style={styles.footer}>
              This alert has been automatically closed because tickets are now
              live on District. You won&apos;t receive duplicate emails for this
              alert.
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
    color: "#fb7185",
    fontSize: "12px",
    fontWeight: 700,
    letterSpacing: "0.08em",
    margin: "0 0 16px",
  },
  badgeGreen: {
    display: "inline-block",
    backgroundColor: "rgba(34, 197, 94, 0.14)",
    border: "1px solid rgba(34, 197, 94, 0.35)",
    borderRadius: "9999px",
    padding: "4px 10px",
    marginBottom: "14px",
  },
  badgeGreenText: {
    color: "#4ade80",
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
  buttonGreen: {
    backgroundColor: "#22c55e",
    borderRadius: "10px",
    color: "#09090b",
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

export default TicketsOpenedEmail;
