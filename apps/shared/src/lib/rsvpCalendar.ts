import { Duration } from "effect";

const GOOGLE_CALENDAR_URL = "https://calendar.google.com/calendar/render";

const DEFAULT_CALL_LENGTH = Duration.hours(1);

const MILLISECONDS = /\.\d{3}/u;

const DATE_SEPARATORS = /[-:]/gu;

const calendarStamp = (at: number) =>
  new Date(at).toISOString().replace(MILLISECONDS, "").replace(DATE_SEPARATORS, "");

export interface GoogleCalendarOptions {
  readonly title: string;
  readonly startsAt: number;
  readonly endsAt: number | null;
  readonly details: string;
}

export const googleCalendarUrl = ({ title, startsAt, endsAt, details }: GoogleCalendarOptions) => {
  const url = new URL(GOOGLE_CALENDAR_URL);
  const end = endsAt ?? startsAt + Duration.toMillis(DEFAULT_CALL_LENGTH);

  url.searchParams.set("action", "TEMPLATE");
  url.searchParams.set("text", title);
  url.searchParams.set("dates", `${calendarStamp(startsAt)}/${calendarStamp(end)}`);
  url.searchParams.set("details", details);

  return url.href;
};
