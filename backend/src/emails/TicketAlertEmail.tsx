import * as React from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";

export type AlertEmailPlatform = "district" | "bookmyshow";
export type AlertEmailCity = "Hyderabad" | "Bengaluru";

export interface TicketShowtimeItem {
  time: string;
  format?: string;
  seatsAvailable?: number;
  availableSeats?: number;
}

export interface PlatformEmailTheme {
  accentPrimary: string;
  accentButton: string;
  accentTextLight: string;
  softBg: string;
  borderTint: string;
  platformName: string;
  trackerLabel: string;
  ctaLabel: string;
}

export const PLATFORM_EMAIL_THEMES: Record<
  AlertEmailPlatform,
  PlatformEmailTheme
> = {
  district: {
    accentPrimary: "#8B5CF6",
    accentButton: "#6C3BFF",
    accentTextLight: "#C4B5FD",
    softBg: "rgba(139, 92, 246, 0.16)",
    borderTint: "rgba(139, 92, 246, 0.35)",
    platformName: "District",
    trackerLabel: "DISTRICT TRACKER",
    ctaLabel: "Book on District →",
  },
  bookmyshow: {
    accentPrimary: "#F43F5E",
    accentButton: "#DC2626",
    accentTextLight: "#FDA4AF",
    softBg: "rgba(244, 63, 94, 0.16)",
    borderTint: "rgba(244, 63, 94, 0.35)",
    platformName: "BookMyShow",
    trackerLabel: "BOOKMYSHOW TRACKER",
    ctaLabel: "Book on BookMyShow →",
  },
};

export interface TicketAlertEmailProps {
  platform: AlertEmailPlatform;
  city: AlertEmailCity | string;
  movieTitle: string;
  language?: string | null;
  venueName: string;
  dateLabel: string;
  bookingUrl: string;
  showtimes: TicketShowtimeItem[];
  manageUrl?: string | null;
}

export function normalizeAlertEmailCity(
  city?: string | null
): AlertEmailCity {
  const norm = (city || "").trim().toLowerCase();
  if (norm === "bengaluru" || norm === "bangalore" || norm === "blr") {
    return "Bengaluru";
  }
  return "Hyderabad";
}

export function formatLanguageLabel(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === "custom") return undefined;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Extracts a human-readable language from a `slug::language` movie ID if present.
 */
export function extractLanguageFromMovieId(
  movieId?: string | null
): string | undefined {
  if (!movieId) return undefined;
  const sep = movieId.indexOf("::");
  if (sep === -1) return undefined;
  const langRaw = movieId.slice(sep + 2).trim().toLowerCase();
  if (!langRaw || langRaw === "custom") return undefined;
  const map: Record<string, string> = {
    te: "Telugu",
    telugu: "Telugu",
    hi: "Hindi",
    hindi: "Hindi",
    en: "English",
    english: "English",
    ta: "Tamil",
    tamil: "Tamil",
    ml: "Malayalam",
    malayalam: "Malayalam",
    kn: "Kannada",
    kannada: "Kannada",
    ja: "Japanese",
    japanese: "Japanese",
    bn: "Bengali",
    bengali: "Bengali",
    mr: "Marathi",
    marathi: "Marathi",
  };
  return map[langRaw] ?? formatLanguageLabel(langRaw);
}

type TimeGroupKey = "Morning" | "Afternoon" | "Evening / Night";

interface ShowtimeGroup {
  label: TimeGroupKey;
  items: TicketShowtimeItem[];
}

function parseMinutesFromMidnight(rawTime: string): number {
  const cleaned = rawTime.trim().toUpperCase();
  const match = cleaned.match(/(\d{1,2}):(\d{2})(?:\s*(AM|PM))?/);
  if (!match) return 18 * 60; // default to Evening if unparseable

  let hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2], 10);
  const period = match[3];

  if (period === "AM") {
    if (hours === 12) hours = 0;
  } else if (period === "PM") {
    if (hours !== 12) hours += 12;
  }

  return hours * 60 + minutes;
}

function groupShowtimes(showtimes: TicketShowtimeItem[]): ShowtimeGroup[] {
  const buckets: Record<TimeGroupKey, TicketShowtimeItem[]> = {
    Morning: [],
    Afternoon: [],
    "Evening / Night": [],
  };

  for (const show of showtimes) {
    const mins = parseMinutesFromMidnight(show.time);
    if (mins < 12 * 60) {
      buckets.Morning.push(show);
    } else if (mins < 17 * 60) {
      buckets.Afternoon.push(show);
    } else {
      buckets["Evening / Night"].push(show);
    }
  }

  const ordered: TimeGroupKey[] = ["Morning", "Afternoon", "Evening / Night"];
  return ordered
    .filter((label) => buckets[label].length > 0)
    .map((label) => ({ label, items: buckets[label] }));
}

function chunkIntoPairs<T>(items: T[]): [T, T | null][] {
  const pairs: [T, T | null][] = [];
  for (let i = 0; i < items.length; i += 2) {
    pairs.push([items[i], items[i + 1] ?? null]);
  }
  return pairs;
}

function formatVenueWithCity(venueName: string, cityLabel: AlertEmailCity): string {
  const cleanVenue = venueName.trim();
  const lower = cleanVenue.toLowerCase();
  if (
    lower.includes("hyderabad") ||
    lower.includes("bengaluru") ||
    lower.includes("bangalore")
  ) {
    return cleanVenue;
  }
  return `${cleanVenue}, ${cityLabel}`;
}

export function TicketAlertEmail({
  platform,
  city,
  movieTitle,
  language,
  venueName,
  dateLabel,
  bookingUrl,
  showtimes,
  manageUrl,
}: TicketAlertEmailProps) {
  const theme = PLATFORM_EMAIL_THEMES[platform];
  const cityLabel = normalizeAlertEmailCity(city);
  const cityUpper = cityLabel.toUpperCase();
  const displayLanguage = formatLanguageLabel(language);
  const headlineMovie = displayLanguage
    ? `${movieTitle} (${displayLanguage})`
    : movieTitle;
  const venueWithCity = formatVenueWithCity(venueName, cityLabel);
  const groups = groupShowtimes(showtimes);

  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="dark" />
        <meta name="supported-color-schemes" content="dark" />
        <style>{`
          @media only screen and (max-width: 480px) {
            .sa-outer-pad {
              padding: 12px 6px !important;
            }
            .sa-card {
              padding: 20px 16px !important;
            }
            .sa-showtime-col {
              display: block !important;
              width: 100% !important;
              padding-left: 0 !important;
              padding-right: 0 !important;
              padding-bottom: 8px !important;
              box-sizing: border-box !important;
            }
            .sa-showtime-spacer {
              display: none !important;
            }
            .sa-eyebrow-right {
              display: block !important;
              text-align: left !important;
              padding-top: 8px !important;
            }
          }
        `}</style>
      </Head>
      <Preview>
        Tickets live on {theme.platformName} ({cityLabel}): {headlineMovie} at{" "}
        {venueWithCity} • {dateLabel}
      </Preview>
      <Body className="sa-outer-pad" style={styles.body}>
        <Container style={styles.container}>
          <Section
            className="sa-card"
            style={{
              ...styles.card,
              border: `1px solid ${theme.borderTint}`,
            }}
          >
            {/* 1. Top Eyebrow Row */}
            <table
              role="presentation"
              cellPadding="0"
              cellSpacing="0"
              width="100%"
              style={styles.eyebrowTable}
            >
              <tbody>
                <tr>
                  <td
                    valign="middle"
                    align="left"
                    style={styles.eyebrowLeftCell}
                  >
                    <span
                      style={{
                        ...styles.cityPill,
                        backgroundColor: theme.softBg,
                        border: `1px solid ${theme.borderTint}`,
                        color: theme.accentTextLight,
                      }}
                    >
                      {cityUpper}
                    </span>
                  </td>
                  <td
                    valign="middle"
                    align="right"
                    className="sa-eyebrow-right"
                    style={styles.eyebrowRightCell}
                  >
                    <span style={styles.trackerText}>
                      SEAT ALERTER • {theme.trackerLabel}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* 2. Status Badge */}
            <Section style={styles.statusWrap}>
              <span
                style={{
                  ...styles.statusBadge,
                  backgroundColor: theme.softBg,
                  border: `1px solid ${theme.borderTint}`,
                  color: theme.accentTextLight,
                }}
              >
                <span
                  style={{
                    color: theme.accentPrimary,
                    fontSize: "10px",
                    marginRight: "6px",
                  }}
                >
                  ●
                </span>
                Bookings Live on {theme.platformName} • {cityLabel}
              </span>
            </Section>

            {/* 3. Headline & Venue Row */}
            <Heading style={styles.heading}>
              Tickets Just Opened: {headlineMovie}
            </Heading>

            <Section style={styles.venueBox}>
              <Text style={styles.venueText}>
                <strong style={{ color: "#FAFAFA", fontWeight: 600 }}>
                  {venueWithCity}
                </strong>
                <span style={{ color: "#71717A" }}>{"  •  "}</span>
                <span style={styles.venueDate}>{dateLabel}</span>
              </Text>
            </Section>

            {/* 4. Showtime Grid (Morning / Afternoon / Evening / Night) */}
            {groups.length > 0 && (
              <Section style={styles.showtimesSection}>
                {groups.map((group) => {
                  const rows = chunkIntoPairs(group.items);
                  return (
                    <Section key={group.label} style={styles.groupBlock}>
                      <Text style={styles.groupTitle}>{group.label}</Text>
                      <table
                        role="presentation"
                        cellPadding="0"
                        cellSpacing="0"
                        width="100%"
                        style={styles.gridTable}
                      >
                        <tbody>
                          {rows.map(([left, right], rowIdx) => (
                            <tr key={`${group.label}-row-${rowIdx}`}>
                              <td
                                valign="top"
                                width="50%"
                                className="sa-showtime-col"
                                style={{
                                  paddingRight: "5px",
                                  paddingBottom:
                                    rowIdx < rows.length - 1 ? "10px" : "0",
                                }}
                              >
                                <ShowtimeChip item={left} theme={theme} />
                              </td>
                              {right ? (
                                <td
                                  valign="top"
                                  width="50%"
                                  className="sa-showtime-col"
                                  style={{
                                    paddingLeft: "5px",
                                    paddingBottom:
                                      rowIdx < rows.length - 1 ? "10px" : "0",
                                  }}
                                >
                                  <ShowtimeChip item={right} theme={theme} />
                                </td>
                              ) : (
                                <td
                                  width="50%"
                                  className="sa-showtime-spacer"
                                  style={{ paddingLeft: "5px" }}
                                >
                                  &nbsp;
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </Section>
                  );
                })}
              </Section>
            )}

            {/* 5. Primary CTA Button */}
            <Section style={styles.ctaWrap}>
              <Button
                href={bookingUrl}
                style={{
                  ...styles.ctaButton,
                  backgroundColor: theme.accentButton,
                }}
              >
                {theme.ctaLabel}
              </Button>
            </Section>

            <Hr style={styles.divider} />

            {/* 6. Footer */}
            <Text style={styles.footer}>
              Sent by Seat Alerter • Tracking {movieTitle} in {cityLabel}
              {manageUrl ? (
                <>
                  {"  •  "}
                  <Link href={manageUrl} style={styles.footerLink}>
                    Manage / Unsubscribe
                  </Link>
                </>
              ) : null}
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

function ShowtimeChip({
  item,
  theme,
}: {
  item: TicketShowtimeItem;
  theme: PlatformEmailTheme;
}) {
  const seats =
    typeof item.seatsAvailable === "number"
      ? item.seatsAvailable
      : typeof item.availableSeats === "number"
        ? item.availableSeats
        : undefined;

  return (
    <table
      role="presentation"
      cellPadding="0"
      cellSpacing="0"
      width="100%"
      style={styles.chipTable}
    >
      <tbody>
        <tr>
          <td style={styles.chipCell}>
            <div style={styles.chipTopRow}>
              <span style={styles.chipTime}>{item.time}</span>
              {typeof seats === "number" && (
                <span
                  style={{
                    ...styles.chipSeats,
                    color: seats > 0 ? "#34D399" : "#A1A1AA",
                  }}
                >
                  {seats} seats
                </span>
              )}
            </div>
            {item.format && (
              <div style={styles.chipFormatWrap}>
                <span
                  style={{
                    ...styles.chipFormatBadge,
                    backgroundColor: theme.softBg,
                    border: `1px solid ${theme.borderTint}`,
                    color: theme.accentTextLight,
                  }}
                >
                  {item.format}
                </span>
              </div>
            )}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

const styles: Record<string, React.CSSProperties> = {
  body: {
    backgroundColor: "#09090B",
    color: "#FAFAFA",
    fontFamily:
      'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    margin: 0,
    padding: "20px 10px",
    width: "100%",
  },
  container: {
    maxWidth: "600px",
    width: "100%",
    margin: "0 auto",
  },
  card: {
    backgroundColor: "#111114",
    borderRadius: "16px",
    padding: "26px 24px",
  },
  eyebrowTable: {
    borderCollapse: "collapse",
    marginBottom: "18px",
  },
  eyebrowLeftCell: {
    padding: 0,
    width: "1%",
    whiteSpace: "nowrap",
  },
  eyebrowRightCell: {
    padding: 0,
    paddingLeft: "12px",
  },
  cityPill: {
    display: "inline-block",
    borderRadius: "9999px",
    fontSize: "10px",
    fontWeight: 700,
    letterSpacing: "0.08em",
    lineHeight: "1.2",
    padding: "4px 10px",
    textTransform: "uppercase",
    whiteSpace: "nowrap",
  },
  trackerText: {
    color: "#A1A1AA",
    fontSize: "11px",
    fontWeight: 600,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
  },
  statusWrap: {
    marginBottom: "14px",
  },
  statusBadge: {
    display: "inline-block",
    borderRadius: "9999px",
    fontSize: "12px",
    fontWeight: 600,
    lineHeight: "1.3",
    padding: "5px 12px",
  },
  heading: {
    color: "#FAFAFA",
    fontSize: "23px",
    fontWeight: 700,
    letterSpacing: "-0.02em",
    lineHeight: "1.28",
    margin: "0 0 14px",
  },
  venueBox: {
    backgroundColor: "#18181B",
    border: "1px solid #27272A",
    borderRadius: "10px",
    padding: "12px 14px",
    marginBottom: "22px",
  },
  venueText: {
    color: "#E4E4E7",
    fontSize: "13px",
    lineHeight: "1.5",
    margin: 0,
  },
  venueDate: {
    color: "#D4D4D8",
    fontFamily:
      'JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: "12px",
    fontWeight: 500,
  },
  showtimesSection: {
    marginBottom: "22px",
  },
  groupBlock: {
    marginBottom: "16px",
  },
  groupTitle: {
    color: "#A1A1AA",
    fontSize: "11px",
    fontWeight: 700,
    letterSpacing: "0.08em",
    margin: "0 0 8px",
    textTransform: "uppercase",
  },
  gridTable: {
    borderCollapse: "collapse",
    tableLayout: "fixed",
    width: "100%",
  },
  chipTable: {
    backgroundColor: "#18181B",
    border: "1px solid #27272A",
    borderRadius: "10px",
    borderCollapse: "separate",
    width: "100%",
  },
  chipCell: {
    padding: "11px 12px",
  },
  chipTopRow: {
    display: "block",
    lineHeight: "1.3",
  },
  chipTime: {
    color: "#FAFAFA",
    fontFamily:
      'JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: "14px",
    fontWeight: 700,
    marginRight: "8px",
  },
  chipSeats: {
    fontSize: "11px",
    fontWeight: 600,
    whiteSpace: "nowrap",
  },
  chipFormatWrap: {
    marginTop: "6px",
  },
  chipFormatBadge: {
    display: "inline-block",
    borderRadius: "6px",
    fontSize: "10px",
    fontWeight: 600,
    letterSpacing: "0.03em",
    lineHeight: "1.2",
    padding: "3px 7px",
    textTransform: "uppercase",
  },
  ctaWrap: {
    marginBottom: "20px",
  },
  ctaButton: {
    borderRadius: "10px",
    boxSizing: "border-box",
    color: "#FFFFFF",
    display: "block",
    fontSize: "14px",
    fontWeight: 700,
    lineHeight: "1.2",
    padding: "14px 20px",
    textAlign: "center",
    textDecoration: "none",
    width: "100%",
  },
  divider: {
    borderColor: "#27272A",
    margin: "18px 0 14px",
  },
  footer: {
    color: "#71717A",
    fontSize: "11px",
    lineHeight: "1.5",
    margin: 0,
    textAlign: "center",
  },
  footerLink: {
    color: "#A1A1AA",
    textDecoration: "underline",
  },
};

export default TicketAlertEmail;
