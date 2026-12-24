import { NextResponse } from 'next/server';
import { loadTheatreDirectory, loadHyderabadTheatreGuide } from '@/backend/lib/seat-watch/directory';
export const dynamic = 'force-dynamic';
export async function GET() {
 const [district, bookmyshow, guide] = await Promise.all([loadTheatreDirectory('district'), loadTheatreDirectory('bookmyshow'), loadHyderabadTheatreGuide()]);
 return NextResponse.json({ directories: [district, bookmyshow], guide: { url: 'https://www.hyderabadtheatres.com/theaters/', theatres: guide, note: guide.length ? 'Independent city directory; open a platform listing for current showtimes.' : 'Open the guide directory directly.' } });
}
