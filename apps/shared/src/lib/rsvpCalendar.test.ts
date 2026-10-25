import { describe, expect, it } from "vitest";
import { googleCalendarUrl } from "./rsvpCalendar";

const STARTS_AT = Date.UTC(2026, 8, 30, 15, 0);

const DETAILS =
  "Change your answer or join the meeting here: https://shared.reintersect.com/rsvp/inv";

const paramsOf = (href: string) => {
  const url = new URL(href);

  return { base: `${url.origin}${url.pathname}`, params: Object.fromEntries(url.searchParams) };
};

describe("googleCalendarUrl", () => {
  it("prefills Google Calendar with the call's title, UTC times and the invite link", () => {
    const href = googleCalendarUrl({
      title: "Importer launch plan & next steps",
      startsAt: STARTS_AT,
      endsAt: Date.UTC(2026, 8, 30, 15, 45),
      details: DETAILS,
    });

    expect(paramsOf(href)).toEqual({
      base: "https://calendar.google.com/calendar/render",
      params: {
        action: "TEMPLATE",
        text: "Importer launch plan & next steps",
        dates: "20260930T150000Z/20260930T154500Z",
        details: DETAILS,
      },
    });
  });

  it("books an hour when the call has no end time", () => {
    const href = googleCalendarUrl({
      title: "Sync",
      startsAt: STARTS_AT,
      endsAt: null,
      details: DETAILS,
    });

    expect(new URL(href).searchParams.get("dates")).toBe("20260930T150000Z/20260930T160000Z");
  });
});
