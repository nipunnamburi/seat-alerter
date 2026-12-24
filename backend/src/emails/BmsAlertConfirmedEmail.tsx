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

export interface BmsAlertConfirmedEmailProps {
  movieTitle: string;
  theatreName: string;
  targetDateLabel: string;
  email: string;
  manageUrl: string;
}

export function BmsAlertConfirmedEmail({
  movieTitle,
  theatreName,
  targetDateLabel,
  email,
  manageUrl,
}: BmsAlertConfirmedEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>
        [BookMyShow] Alert active for {movieTitle} at {theatreName} (
        {targetDateLabel})
      </Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Section style={styles.card}>
            <Text style={styles.brand}>SEAT ALERTER • [BOOKMYSHOW] TRACKER</Text>
            <Section style={styles.badgeRed}>
              <Text style={styles.badgeRedText}>
                ● [BookMyShow] Alert Confirmed &amp; Monitoring
              </Text>
            </Section>

            <Heading style={styles.heading}>
              We&apos;re watching BookMyShow screens for you.
            </Heading>

            <Text style={styles.paragraph}>
              You&apos;ll receive an instant email the moment BookMyShow lists
              showtimes for your selection:
            </Text>

            <Section style={styles.detailsBox}>
              <Text style={styles.detailRow}>
                <span style={styles.detailLabel}>Movie: </span>
                <strong style={styles.detailValue}>{movieTitle}</strong>
              </Text>
              <Text style={styles.detailRow}>
                <span style={styles.detailLabel}>Theatre: </span>
                <strong style={styles.detailValue}>{theatreName}</strong>
              </Text>
              <Text style={styles.detailRow}>
                <span style={styles.detailLabel}>Target Date: </span>
                <strong style={styles.detailValueMono}>
                  {targetDateLabel}
                </strong>
              </Text>
              <Text style={styles.detailRowLast}>
                <span style={styles.detailLabel}>Alert Email: </span>
                <strong style={styles.detailValue}>{email}</strong>
              </Text>
            </Section>

            <Section style={styles.ctaWrap}>
              <Button href={manageUrl} style={styles.buttonRed}>
                Manage / Close BookMyShow Alert
              </Button>
            </Section>

            <Hr style={styles.divider} />

            <Text style={styles.footer}>
              You can also visit Seat Alerter anytime, switch to BookMyShow, and
              click &ldquo;Manage / Close Alerts&rdquo; using {email}.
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
  detailsBox: {
    backgroundColor: "#09090b",
    border: "1px solid #27272a",
    borderRadius: "12px",
    padding: "16px",
    marginBottom: "20px",
  },
  detailRow: {
    color: "#e4e4e7",
    fontSize: "13px",
    margin: "0 0 8px",
  },
  detailRowLast: {
    color: "#e4e4e7",
    fontSize: "13px",
    margin: 0,
  },
  detailLabel: {
    color: "#71717a",
  },
  detailValue: {
    color: "#fafafa",
  },
  detailValueMono: {
    color: "#fafafa",
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace",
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
    fontWeight: 600,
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

export default BmsAlertConfirmedEmail;
