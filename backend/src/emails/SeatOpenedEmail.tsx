import * as React from "react";
import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Hr,
  Html,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";
import { CITY_META, PLATFORM_THEMES } from "@/shared/seat-watch/types";
import type { City, Platform, SeatCluster } from "@/shared/seat-watch/types";

export interface SeatOpenedEmailProps {
  movieTitle: string;
  language?: string | null;
  venueName: string;
  screen?: string | null;
  showDate: string; // formatted or YYYY-MM-DD
  showTimeIst: string;
  city: City;
  platform: Platform;
  clusters: SeatCluster[];
  seatLayoutUrl: string;
  manageUrl: string;
  isSimulation?: boolean;
}

export function buildSeatOpenedSubject(params: {
  exactSeats: string;
  movieTitle: string;
  venueName: string;
  timeIST: string;
}): string {
  return `Seat Opened: ${params.exactSeats} — ${params.movieTitle} (${params.venueName}, ${params.timeIST})`;
}

export function SeatOpenedEmail({
  movieTitle,
  language,
  venueName,
  screen,
  showDate,
  showTimeIst,
  city,
  platform,
  clusters,
  seatLayoutUrl,
  manageUrl,
  isSimulation = false,
}: SeatOpenedEmailProps) {
  const theme = PLATFORM_THEMES[platform];
  const cityInfo = CITY_META[city];

  const hasNewRow = clusters.some((c) => c.reason === "NEWLY_UNBLOCKED_ROW");
  const hasHoldRelease = clusters.some((c) => c.reason === "HOLD_RELEASED");
  const seatSummary = clusters.map((c) => c.label).join(", ");

  return (
    <Html>
      <Head />
      <Preview>
        {seatSummary} just opened for {movieTitle} at {venueName} ({showTimeIst})
      </Preview>
      <Body style={styles.body}>
        <Container style={styles.outer}>
          {/* Top Brand Bar */}
          <Section style={styles.brandRow}>
            <Row>
              <Column>
                <Text style={styles.brandWordmark}>
                  seat<span style={{ color: theme.accent }}>-watch</span>
                </Text>
              </Column>
              <Column align="right">
                <span
                  style={{
                    ...styles.cityPill,
                    color: "#FAFAFA",
                    borderColor: "#3F3F46",
                    backgroundColor: "#18181B",
                  }}
                >
                  {cityInfo.upper}
                </span>
              </Column>
            </Row>
          </Section>

          {/* Main Card */}
          <Section
            style={{
              ...styles.card,
              borderColor: theme.border,
            }}
          >
            {/* Platform + Trigger Badges */}
            <Section style={styles.badgeBar}>
              <span
                style={{
                  ...styles.badge,
                  backgroundColor: theme.soft,
                  borderColor: theme.border,
                  color: theme.accent,
                }}
              >
                {theme.shortLabel}
              </span>
              {hasNewRow && (
                <span
                  style={{
                    ...styles.badge,
                    backgroundColor: "rgba(16, 185, 129, 0.14)",
                    borderColor: "rgba(16, 185, 129, 0.35)",
                    color: "#34D399",
                  }}
                >
                  Newly Opened Row
                </span>
              )}
              {hasHoldRelease && (
                <span
                  style={{
                    ...styles.badge,
                    backgroundColor: "rgba(245, 158, 11, 0.14)",
                    borderColor: "rgba(245, 158, 11, 0.35)",
                    color: "#FBBF24",
                  }}
                >
                  Hold Released (~10m Drop)
                </span>
              )}
              {isSimulation && (
                <span
                  style={{
                    ...styles.badge,
                    backgroundColor: "rgba(161, 161, 170, 0.12)",
                    borderColor: "rgba(161, 161, 170, 0.3)",
                    color: "#D4D4D8",
                  }}
                >
                  TEST SIMULATION
                </span>
              )}
            </Section>

            {/* Movie Heading */}
            <Text style={styles.movieTitle}>{movieTitle}</Text>
            {language && <Text style={styles.language}>{language}</Text>}

            {/* Show Metadata Grid */}
            <Section style={styles.metaBox}>
              <Row style={styles.metaRow}>
                <Column style={styles.metaCol}>
                  <Text style={styles.metaLabel}>THEATRE</Text>
                  <Text style={styles.metaValue}>{venueName}</Text>
                </Column>
                <Column style={styles.metaCol}>
                  <Text style={styles.metaLabel}>SCREEN / AUDI</Text>
                  <Text style={styles.metaValue}>{screen || "Any Screen"}</Text>
                </Column>
              </Row>
              <Row style={{ ...styles.metaRow, marginTop: "12px" }}>
                <Column style={styles.metaCol}>
                  <Text style={styles.metaLabel}>DATE</Text>
                  <Text style={styles.metaValueMono}>{showDate}</Text>
                </Column>
                <Column style={styles.metaCol}>
                  <Text style={styles.metaLabel}>SHOWTIME (IST)</Text>
                  <Text style={styles.metaValueMono}>{showTimeIst}</Text>
                </Column>
              </Row>
            </Section>

            {/* Exact Matched Seat Clusters */}
            <Text style={styles.sectionLabel}>MATCHED SEAT CLUSTERS</Text>
            <Section style={styles.clusterList}>
              {clusters.map((cluster, idx) => (
                <Section
                  key={`${cluster.label}-${idx}`}
                  style={{
                    ...styles.clusterCard,
                    borderColor:
                      cluster.reason === "HOLD_RELEASED"
                        ? "rgba(245, 158, 11, 0.3)"
                        : "rgba(16, 185, 129, 0.3)",
                  }}
                >
                  <Row>
                    <Column>
                      <Text style={styles.clusterLabel}>{cluster.label}</Text>
                      <Text style={styles.clusterSub}>
                        Row {cluster.row} · {cluster.seatIds.join(", ")} ·{" "}
                        {cluster.reason === "HOLD_RELEASED"
                          ? "Hold Released (~10m Drop)"
                          : "Newly Opened Row"}
                      </Text>
                    </Column>
                    <Column align="right" style={{ verticalAlign: "middle" }}>
                      <span
                        style={{
                          ...styles.countPill,
                          backgroundColor: theme.soft,
                          borderColor: theme.border,
                          color: theme.accent,
                        }}
                      >
                        {cluster.count} {cluster.count === 1 ? "seat" : "seats"}
                      </span>
                    </Column>
                  </Row>
                </Section>
              ))}
            </Section>

            {/* CTA */}
            <Section style={{ marginTop: "20px" }}>
              <Button
                href={seatLayoutUrl}
                style={{
                  ...styles.ctaButton,
                  backgroundColor: theme.button,
                }}
              >
                Open Seat Layout →
              </Button>
              <Text style={styles.manualNote}>
                Opens the exact show page with date and seat hints. Complete
                selection and payment manually on {theme.label}.
              </Text>
            </Section>
          </Section>

          <Hr style={styles.hr} />

          {/* Footer */}
          <Section style={styles.footer}>
            <Text style={styles.footerText}>
              You received this alert from{" "}
              <strong style={{ color: "#E4E4E7" }}>seat-watch</strong> because
              you are tracking this show in {cityInfo.label}.{" "}
              <Link href={manageUrl} style={{ color: theme.accent }}>
                Manage watchlist →
              </Link>
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const styles: Record<string, React.CSSProperties> = {
  body: {
    backgroundColor: "#09090B",
    margin: "0",
    padding: "24px 12px",
    fontFamily:
      'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    color: "#FAFAFA",
  },
  outer: {
    maxWidth: "600px",
    margin: "0 auto",
  },
  brandRow: {
    marginBottom: "14px",
  },
  brandWordmark: {
    margin: "0",
    fontSize: "16px",
    fontWeight: 700,
    letterSpacing: "-0.02em",
    color: "#FAFAFA",
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
  cityPill: {
    display: "inline-block",
    fontSize: "10px",
    fontWeight: 700,
    letterSpacing: "0.08em",
    padding: "4px 9px",
    borderRadius: "999px",
    border: "1px solid #27272A",
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
  card: {
    backgroundColor: "#111114",
    border: "1px solid #27272A",
    borderRadius: "14px",
    padding: "24px",
  },
  badgeBar: {
    marginBottom: "14px",
  },
  badge: {
    display: "inline-block",
    fontSize: "11px",
    fontWeight: 600,
    padding: "4px 10px",
    borderRadius: "999px",
    border: "1px solid transparent",
    marginRight: "6px",
    marginBottom: "6px",
  },
  movieTitle: {
    margin: "0",
    fontSize: "24px",
    fontWeight: 700,
    lineHeight: "1.2",
    letterSpacing: "-0.02em",
    color: "#FAFAFA",
  },
  language: {
    margin: "4px 0 0 0",
    fontSize: "13px",
    color: "#A1A1AA",
  },
  metaBox: {
    backgroundColor: "#121215",
    border: "1px solid #27272A",
    borderRadius: "10px",
    padding: "14px 16px",
    marginTop: "18px",
  },
  metaRow: {
    width: "100%",
  },
  metaCol: {
    width: "50%",
    verticalAlign: "top",
    paddingRight: "8px",
  },
  metaLabel: {
    margin: "0 0 3px 0",
    fontSize: "10px",
    fontWeight: 600,
    letterSpacing: "0.08em",
    color: "#71717A",
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
  metaValue: {
    margin: "0",
    fontSize: "14px",
    fontWeight: 600,
    color: "#F4F4F5",
  },
  metaValueMono: {
    margin: "0",
    fontSize: "13px",
    fontWeight: 600,
    color: "#F4F4F5",
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
  sectionLabel: {
    margin: "20px 0 8px 0",
    fontSize: "10px",
    fontWeight: 600,
    letterSpacing: "0.09em",
    color: "#71717A",
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
  clusterList: {
    margin: "0",
  },
  clusterCard: {
    backgroundColor: "#0D0D10",
    border: "1px solid #27272A",
    borderRadius: "10px",
    padding: "12px 14px",
    marginBottom: "8px",
  },
  clusterLabel: {
    margin: "0",
    fontSize: "18px",
    fontWeight: 700,
    color: "#FAFAFA",
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
  clusterSub: {
    margin: "3px 0 0 0",
    fontSize: "12px",
    color: "#A1A1AA",
  },
  countPill: {
    display: "inline-block",
    fontSize: "11px",
    fontWeight: 700,
    padding: "4px 10px",
    borderRadius: "999px",
    border: "1px solid transparent",
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
    whiteSpace: "nowrap",
  },
  ctaButton: {
    display: "block",
    width: "100%",
    boxSizing: "border-box",
    textAlign: "center",
    padding: "14px 20px",
    borderRadius: "10px",
    color: "#FFFFFF",
    fontSize: "14px",
    fontWeight: 700,
    textDecoration: "none",
  },
  manualNote: {
    margin: "10px 0 0 0",
    fontSize: "11px",
    lineHeight: "1.45",
    color: "#71717A",
    textAlign: "center",
  },
  hr: {
    borderColor: "#27272A",
    margin: "20px 0 14px 0",
  },
  footer: {
    padding: "0 4px",
  },
  footerText: {
    margin: "0",
    fontSize: "12px",
    lineHeight: "1.5",
    color: "#71717A",
    textAlign: "center",
  },
};

export default SeatOpenedEmail;
