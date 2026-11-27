export {
  ALL_KUKATPALLY_OPTION,
  ALL_KUKATPALLY_THEATRE_ID,
  KUKATPALLY_20KM_THEATRES,
  KUKATPALLY_COORDS,
  THEATRE_ZONES,
  THEATRES,
  formatTheatreSelectionSummary,
} from "@/data/hyderabad-theatres";

export function getNextSevenDays(): {
  iso: string;
  shortLabel: string;
  subLabel: string;
  fullLabel: string;
}[] {
  const result = [];
  const base = new Date();
  const weekdayFmt = new Intl.DateTimeFormat("en-US", { weekday: "short" });
  const monthDayFmt = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  });

  for (let i = 0; i < 7; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const iso = d.toISOString().split("T")[0];
    const monthDay = monthDayFmt.format(d);
    const shortLabel =
      i === 0 ? "Today" : i === 1 ? "Tomorrow" : weekdayFmt.format(d);
    const fullLabel =
      i === 0
        ? `Today, ${monthDay}`
        : i === 1
          ? `Tomorrow, ${monthDay}`
          : `${weekdayFmt.format(d)}, ${monthDay}`;

    result.push({
      iso,
      shortLabel,
      subLabel: monthDay,
      fullLabel,
    });
  }
  return result;
}
