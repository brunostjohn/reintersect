import type { CircleCallRoster } from "./callTypes";
import { describe, expect, it } from "@effect/vitest";
import { Either, HashSet, Option } from "effect";
import {
  checkGuestEmails,
  formatLocalTime,
  planStagedCall,
  resolveInvitees,
  resolveStart,
  stagedCallSummary,
  usableTimeZone,
  writtenEmails,
} from "./callStaging";

const NOW = Date.parse("2026-09-29T09:30:00.000Z");

const DUBLIN = "Europe/Dublin";

const ROSTER: ReadonlyArray<CircleCallRoster> = [
  { memberId: "member-ines", name: "Ines Okafor", firstName: "Ines" },
  { memberId: "member-dara", name: "Dara Quinn", firstName: "Dara" },
  { memberId: "member-sam-lee", name: "Sam Lee", firstName: "Sam" },
  { memberId: "member-sam-ortiz", name: "Sam Ortiz", firstName: "Sam" },
  { memberId: "member-zoe", name: "Zoë Brandt", firstName: "Zoë" },
];

describe("resolveStart", () => {
  it("reads the local wall time in the member's time zone", () => {
    expect(resolveStart({ startsAt: "2026-09-30T15:00", timeZone: DUBLIN, nowMs: NOW })).toEqual(
      Either.right(Date.parse("2026-09-30T14:00:00.000Z")),
    );
  });

  it("refuses a time that has already passed", () => {
    const result = resolveStart({ startsAt: "2026-09-29T09:00", timeZone: DUBLIN, nowMs: NOW });

    expect(Either.getLeft(result).pipe(Option.getOrThrow)).toContain("has already passed");
  });

  it.each(["2026-02-30T10:00", "tomorrow 3pm", "2026-09-30 15:00", "2026-09-30T15:00:00"])(
    "refuses %s, which is not a real local date and time",
    (startsAt) => {
      const result = resolveStart({ startsAt, timeZone: DUBLIN, nowMs: NOW });

      expect(Either.getLeft(result).pipe(Option.getOrThrow)).toContain("YYYY-MM-DDTHH:MM");
    },
  );

  it("refuses a date more than a year ahead", () => {
    const result = resolveStart({ startsAt: "2027-12-01T10:00", timeZone: DUBLIN, nowMs: NOW });

    expect(Either.getLeft(result).pipe(Option.getOrThrow)).toContain("more than a year away");
  });
});

describe("usableTimeZone and formatLocalTime", () => {
  it("keeps a real zone and falls back to UTC otherwise", () => {
    expect(usableTimeZone(Option.some(DUBLIN))).toBe(DUBLIN);
    expect(usableTimeZone(Option.some("Mars/Olympus"))).toBe("UTC");
    expect(usableTimeZone(Option.none())).toBe("UTC");
  });

  it("names the weekday, the time and the zone", () => {
    expect(formatLocalTime({ at: Date.parse("2026-09-30T14:00:00.000Z"), timeZone: DUBLIN })).toBe(
      "Wednesday, 30 September 2026 at 15:00 (Europe/Dublin)",
    );
  });
});

describe("guest emails", () => {
  const written = writtenEmails([
    "@Reintersect invite Lena.Brandt@Northwind-Freight.example and me",
    "cc ops@harbor.example",
  ]);

  it("collects every address written out in full, lowercased", () => {
    expect(HashSet.toValues(written).sort()).toEqual([
      "lena.brandt@northwind-freight.example",
      "ops@harbor.example",
    ]);
  });

  it("accepts written addresses and refuses any that nobody wrote", () => {
    expect(
      checkGuestEmails({ requested: [" LENA.brandt@northwind-freight.example "], written }),
    ).toEqual(Either.right(["lena.brandt@northwind-freight.example"]));
    expect(
      Either.getLeft(
        checkGuestEmails({ requested: ["lena@northwind-freight.example"], written }),
      ).pipe(Option.getOrThrow),
    ).toContain("Nobody wrote lena@northwind-freight.example");
  });
});

describe("resolveInvitees", () => {
  const names = (requested: ReadonlyArray<string>) =>
    Either.map(
      resolveInvitees({ requested, roster: ROSTER, requesterId: "member-ines" }),
      (found) => found.map(({ name }) => name),
    );

  it("resolves ids, full names, unique first names and accents", () => {
    expect(names(["member-dara", "@Zoe Brandt", "dara"])).toEqual(
      Either.right(["Dara Quinn", "Zoë Brandt"]),
    );
  });

  it("leaves out the member who asked, who organizes the call", () => {
    expect(names(["Ines Okafor", "Dara"])).toEqual(Either.right(["Dara Quinn"]));
  });

  it("refuses an ambiguous or unknown name and says who it could be", () => {
    const problem = Either.getLeft(names(["Sam", "Lena"])).pipe(Option.getOrThrow);

    expect(problem).toContain('"Sam" could be Sam Lee or Sam Ortiz.');
    expect(problem).toContain('Nobody in this circle is called "Lena".');
  });
});

describe("planStagedCall", () => {
  it("resolves the time, the members and the guests together", () => {
    const plan = planStagedCall({
      startsAt: "2026-10-01T16:30",
      members: ["Dara"],
      guestEmails: ["ops@harbor.example"],
      timeZone: DUBLIN,
      nowMs: NOW,
      written: writtenEmails(["ops@harbor.example"]),
      roster: ROSTER,
      requesterId: "member-ines",
    });

    expect(
      Either.map(plan, (staged) =>
        stagedCallSummary({
          plan: staged,
          durationMinutes: 30,
          title: null,
          timeZone: DUBLIN,
          replaced: false,
        }),
      ),
    ).toEqual(
      Either.right(
        expect.objectContaining({
          staged: true,
          startsAt: "Thursday, 1 October 2026 at 16:30 (Europe/Dublin)",
          invited: ["Dara Quinn", "ops@harbor.example"],
        }),
      ),
    );
  });
});
