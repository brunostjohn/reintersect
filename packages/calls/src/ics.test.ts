import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { buildCallIcs, googleCalendarUrl } from "./ics";

const START_MS = Date.UTC(2026, 9, 1, 15, 30);

const options = {
  callId: "call_123",
  title: "Launch sync",
  description: "Talk through the launch plan",
  url: "https://app.reintersect.com/calls/call_123",
  startMs: START_MS,
  durationMinutes: 45,
  sequence: 0,
  organizer: { name: "Mara", email: "mara@example.com" },
  attendees: [{ name: "Devin", email: "devin@example.com" }, { email: "sam@example.com" }],
} as const;

const unfold = (ics: string) => ics.replace(/\r?\n[ \t]/g, "");

describe("buildCallIcs", () => {
  it.effect("builds a REQUEST invite with UID, METHOD and attendees", () =>
    Effect.gen(function* () {
      const ics = unfold(yield* buildCallIcs({ ...options, method: "REQUEST" }));

      expect(ics).toContain("METHOD:REQUEST");
      expect(ics).toContain("UID:call_123@reintersect.com");
      expect(ics).toContain("STATUS:CONFIRMED");
      expect(ics).toContain("DTSTART:20261001T153000Z");
      expect(ics).toContain(
        'ATTENDEE;RSVP=TRUE;ROLE="REQ-PARTICIPANT";PARTSTAT="NEEDS-ACTION";CN="Devin":mailto:devin@example.com',
      );
      expect(ics).toContain('CN="sam@example.com":mailto:sam@example.com');
      expect(ics).toContain('ORGANIZER;CN="Mara":MAILTO:mara@example.com');
    }),
  );

  it.effect("builds a CANCEL with a bumped sequence", () =>
    Effect.gen(function* () {
      const ics = unfold(yield* buildCallIcs({ ...options, method: "CANCEL", sequence: 2 }));

      expect(ics).toContain("METHOD:CANCEL");
      expect(ics).toContain("STATUS:CANCELLED");
      expect(ics).toContain("SEQUENCE:2");
      expect(ics).toContain("UID:call_123@reintersect.com");
      expect(ics).toContain("ATTENDEE;");
    }),
  );
});

describe("googleCalendarUrl", () => {
  it("encodes the event template", () => {
    const url = new URL(googleCalendarUrl({ ...options, title: "Launch & sync" }));

    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Launch & sync");
    expect(url.searchParams.get("dates")).toBe("20261001T153000Z/20261001T161500Z");
    expect(url.searchParams.get("location")).toBe(options.url);
    expect(url.search).toContain("text=Launch+%26+sync");
  });
});
