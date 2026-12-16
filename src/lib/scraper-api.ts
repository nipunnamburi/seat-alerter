export function isScraperApiPaused(): boolean {
  const flag =
    process.env.PAUSE_SCRAPER_API?.trim().toLowerCase() ||
    process.env.SCRAPER_API_PAUSED?.trim().toLowerCase();
  return flag === "true" || flag === "1";
}

export function isScraperApiUrl(url: string | undefined): boolean {
  if (!url) return false;
  return url.toLowerCase().includes("scraperapi.com");
}
