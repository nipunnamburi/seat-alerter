export interface OttRelease {
  id: string;
  title: string;
  language: string;
  platforms: string[];
  releaseDate: string | null;
  dateCertainty: "reported" | "expected" | "unannounced";
  posterUrl: string | null;
  sourceUrl: string;
}
export interface OttFeed {
  releases: OttRelease[];
  fetchedAt: string;
  source: { name: string; url: string };
}
