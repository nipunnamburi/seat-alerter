import { getOttReleases } from "@/backend/lib/ott/cinebuds";
export async function GET() {
  try { return Response.json(await getOttReleases()); }
  catch (error) {
    return Response.json({error:error instanceof Error ? error.message : "Could not load OTT releases."}, {status:502});
  }
}
