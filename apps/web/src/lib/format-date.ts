import { DEFAULT_SITE_TIME_ZONE } from "@app/shared";

// DR-03: times are stored in UTC and shown in the site time zone. The one formatting helper.
const formatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: DEFAULT_SITE_TIME_ZONE,
});

export function formatDateTime(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  return formatter
    .format(date)
    .replace(" at ", ", ")
    .replace(/,\s*(\d{2}:\d{2})$/, ", $1");
}

// Nepal has no daylight saving, so its fixed +05:45 offset is safe for day boundaries.
const OFFSET = "+05:45";
export function startOfDayIso(day: string): string {
  return new Date(`${day}T00:00:00${OFFSET}`).toISOString();
}
export function endOfDayIso(day: string): string {
  return new Date(`${day}T23:59:59.999${OFFSET}`).toISOString();
}
