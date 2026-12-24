import type { LayoutSeat, ParsedUrlMetadata, SeatLayout } from './types';
import { parseSeatWatchUrl, normalizeCity, normalizeShowTimeIst } from './parser';
import { sourcePlatform } from './source-url';

export interface BookingObservation {
  sourceUrl: string;
  capturedAt: string;
  headings: string[];
  movieTitle?: string;
  language?: string;
  showDate?: string;
  showTimeIst?: string;
  venueName?: string;
  screen?: string;
  seats: { aria: string; text: string; state: string; id: string }[];
}

/** Self-contained: shared by the bookmarklet and local browser worker.
 * District selectors/aria structure observed on the real seat page on 2026-12-22.
 * Never infer availability from a missing CSS class or a numeric status code.
 */
export function readBookingDocument(): BookingObservation {
  return {
    sourceUrl: location.href,
    capturedAt: new Date().toISOString(),
    headings: Array.from(document.querySelectorAll('h1,h2,h3')).map(e => e.textContent?.trim() || ''),
    movieTitle: (document.querySelector('h1')?.textContent || '').trim() || undefined,
    language: undefined, showDate: undefined, showTimeIst: undefined, venueName: undefined, screen: undefined,
    seats: Array.from(document.querySelectorAll('[aria-label*="seat,"],[data-seat-id][data-state]')).map(e => ({
      aria: e.getAttribute('aria-label') || '',
      text: e.querySelector('label')?.textContent?.trim() || '',
      state: e.getAttribute('data-state') || '',
      id: e.getAttribute('data-seat-id') || '',
    })),
  };
}

export function explicitSeatState(value: string): LayoutSeat['state'] | null {
  const s = value.trim().toLowerCase();
  if (/^(unavailable|blocked)(\s|$)/.test(s)) return 'blocked';
  if (/^(available|open)(\s|$)/.test(s)) return 'available';
  if (/^(booked|sold|occupied)(\s|$)/.test(s)) return 'booked';
  if (/^(held|hold|locked)(\s|$)/.test(s)) return 'held';
  return null;
}

export function parseBookingObservation(observation: BookingObservation): { metadata: ParsedUrlMetadata; layout: SeatLayout } {
  const platform = sourcePlatform(observation.sourceUrl);
  if (!platform) throw new Error('Capture must come from District or BookMyShow.');
  const metadata = parseSeatWatchUrl(observation.sourceUrl);
  if (observation.movieTitle) metadata.movieTitle=observation.movieTitle;
  if (observation.language) metadata.language=observation.language;
  if (observation.showDate) metadata.showDate=observation.showDate;
  if (observation.showTimeIst) metadata.showTimeIst=observation.showTimeIst;
  if (observation.venueName) metadata.venueName=observation.venueName;
  if (observation.screen) metadata.screen=observation.screen;
  const seats: LayoutSeat[] = [];
  const seen = new Set<string>();
  for (const node of observation.seats) {
    const match = node.aria.match(/^(.*?)\s+seat,\s*class (.+?),\s*row ([A-Z]{1,3}),\s*column (\d{1,3})/i);
    let seat: LayoutSeat | undefined;
    if (platform === 'district' && match) {
      const state = explicitSeatState(match[1]);
      if (!state) continue;
      const section = match[2].trim().toUpperCase();
      const row = match[3].toUpperCase();
      const column = Number(match[4]);
      // Column is a stable physical position, NOT necessarily the printed seat number.
      seat = { id: `${section.replace(/[^A-Z0-9]+/g, '_')}::${row}${column}`, section, row, column,
        label: /^\d{1,3}$/.test(node.text) ? `${row}${Number(node.text)}` : null, state };
    } else if (/^[A-Z]{1,3}\d{1,3}$/.test(node.id)) {
      const state = explicitSeatState(node.state);
      if (!state) continue;
      const [, row, number] = node.id.match(/^([A-Z]+)(\d+)$/)!;
      seat = { id: node.id, section: 'Seats', row, column: Number(number), label: node.id, state };
    }
    if (seat) {
      if (seen.has(seat.id)) throw new Error('Duplicate seat positions: capture cannot safely identify this layout.');
      seen.add(seat.id); seats.push(seat);
    }
  }
  if (!seats.length) throw new Error('No supported seat layout found. Open the actual seating plan; this page may require verification or a new platform adapter.');
  if (platform === 'district') {
    const detail = observation.headings.find(h => /\bat\s+.+/i.test(h) && /\d{1,2}:\d{2}\s*[AP]M/i.test(h));
    if (detail) {
      metadata.venueName = detail.split(/\s+at\s+/i).slice(1).join(' at ').trim();
      metadata.city = normalizeCity(metadata.venueName);
      metadata.showTimeIst = normalizeShowTimeIst(detail.split(/\s+at\s+/i)[0]);
      const title = observation.movieTitle || observation.headings[0];
      if (title && !/seat layout|district/i.test(title)) metadata.movieTitle = title;
      if(observation.language)metadata.language=observation.language;
      if(observation.screen)metadata.screen=observation.screen;
    }
  }
  return { metadata, layout: { sourceUrl: observation.sourceUrl, capturedAt: observation.capturedAt, seats, provenance: 'rendered-page' } };
}
