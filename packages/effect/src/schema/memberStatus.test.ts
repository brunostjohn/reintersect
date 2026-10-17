import { describe, expect, it } from "@effect/vitest";
import { afterEach, vi } from "vitest";
import { splitZoneOffsetsLikeHermes } from "#testFixtures/hermesDateParts";
import {
  activeCustomStatus,
  activePresenceOverride,
  displayedStatus,
  dndSilencesAlert,
  IN_MEETING_STATUS_EMOJI,
  resolveMemberPresence,
  statusUntil,
} from "./memberStatus";

const at = (iso: string) => new Date(iso).getTime();

afterEach(() => {
  vi.restoreAllMocks();
});

describe("statusUntil", () => {
  it.each([
    ["30m", "2026-10-12T10:30:00.000Z"],
    ["1h", "2026-10-12T11:00:00.000Z"],
    ["4h", "2026-10-12T14:00:00.000Z"],
  ] as const)("adds a fixed %s to now", (duration, expected) => {
    expect(
      statusUntil({ duration, now: at("2026-10-12T10:00:00.000Z"), timeZone: "Europe/Dublin" }),
    ).toStrictEqual(new Date(expected));
  });

  it("never expires a forever status", () => {
    expect(
      statusUntil({ duration: "forever", now: at("2026-10-12T10:00:00.000Z"), timeZone: null }),
    ).toBeNull();
  });

  it.each([
    ["Europe/Dublin", "2026-10-12T10:00:00.000Z", "2026-10-12T22:59:59.999Z"],
    ["Pacific/Auckland", "2026-10-12T20:00:00.000Z", "2026-10-13T10:59:59.999Z"],
    ["America/Los_Angeles", "2026-10-12T03:00:00.000Z", "2026-10-12T06:59:59.999Z"],
    ["America/Los_Angeles", "2026-10-16T01:15:00.000Z", "2026-10-16T06:59:59.999Z"],
    ["Asia/Tokyo", "2026-10-15T20:00:00.000Z", "2026-10-16T14:59:59.999Z"],
    ["America/New_York", "2026-11-01T12:00:00.000Z", "2026-11-02T04:59:59.999Z"],
    ["America/New_York", "2026-03-08T05:00:00.000Z", "2026-03-09T03:59:59.999Z"],
  ])("ends today at the end of the local day in %s (now %s)", (timeZone, now, expected) => {
    expect(statusUntil({ duration: "today", now: at(now), timeZone })).toStrictEqual(
      new Date(expected),
    );
  });

  it.each([
    ["America/Los_Angeles", "today", "2026-10-16T01:15:00.000Z", "2026-10-16T06:59:59.999Z"],
    ["Asia/Tokyo", "today", "2026-10-15T20:00:00.000Z", "2026-10-16T14:59:59.999Z"],
    ["America/New_York", "today", "2026-03-08T05:00:00.000Z", "2026-03-09T03:59:59.999Z"],
    ["Pacific/Auckland", "week", "2026-10-18T12:00:00.000Z", "2026-10-25T10:59:59.999Z"],
  ] as const)(
    "%s: ends %s locally when the engine splits the offset out of the zone name (now %s)",
    (timeZone, duration, now, expected) => {
      splitZoneOffsetsLikeHermes();

      expect(statusUntil({ duration, now: at(now), timeZone })).toStrictEqual(new Date(expected));
    },
  );

  it("ends today at the still-future 23:59 when midnight falls back and repeats the hour", () => {
    expect(
      statusUntil({
        duration: "today",
        now: at("2026-04-05T03:28:00.000Z"),
        timeZone: "America/Santiago",
      }),
    ).toStrictEqual(new Date("2026-04-05T03:59:59.999Z"));
  });

  it.each([
    ["UTC", "2026-10-12T10:00:00.000Z", "2026-10-18T23:59:59.999Z"],
    ["Europe/Dublin", "2026-10-18T10:00:00.000Z", "2026-10-18T22:59:59.999Z"],
    ["Europe/Dublin", "2026-10-21T12:00:00.000Z", "2026-10-25T23:59:59.999Z"],
    ["Pacific/Auckland", "2026-10-18T12:00:00.000Z", "2026-10-25T10:59:59.999Z"],
  ])("ends this week at the end of the local Sunday in %s (now %s)", (timeZone, now, expected) => {
    expect(statusUntil({ duration: "week", now: at(now), timeZone })).toStrictEqual(
      new Date(expected),
    );
  });

  it.each([null, "Mars/Olympus_Mons"])("falls back to UTC for the %s time zone", (timeZone) => {
    expect(
      statusUntil({ duration: "today", now: at("2026-10-12T10:00:00.000Z"), timeZone }),
    ).toStrictEqual(new Date("2026-10-12T23:59:59.999Z"));
  });
});

describe("activePresenceOverride", () => {
  const now = at("2026-10-12T10:00:00.000Z");

  it("keeps an override without an end", () => {
    expect(activePresenceOverride({ override: "dnd", until: null, now })).toBe("dnd");
  });

  it("keeps an override until its end", () => {
    expect(activePresenceOverride({ override: "idle", until: now + 1, now })).toBe("idle");
    expect(
      activePresenceOverride({
        override: "invisible",
        until: new Date(now + 60_000),
        now: new Date(now),
      }),
    ).toBe("invisible");
  });

  it("drops an override at or after its end", () => {
    expect(activePresenceOverride({ override: "dnd", until: now, now })).toBeNull();
    expect(activePresenceOverride({ override: "dnd", until: now - 1, now })).toBeNull();
  });

  it("has nothing to keep without an override", () => {
    expect(activePresenceOverride({ override: null, until: now + 1, now })).toBeNull();
  });
});

describe("activeCustomStatus", () => {
  const now = at("2026-10-12T10:00:00.000Z");

  it("returns a live status with its end in epoch milliseconds", () => {
    expect(
      activeCustomStatus({
        emoji: "🌴",
        text: "On holiday",
        until: new Date(now + 60_000),
        now,
      }),
    ).toStrictEqual({ emoji: "🌴", text: "On holiday", until: now + 60_000 });
  });

  it("keeps an emoji-only status without an end", () => {
    expect(
      activeCustomStatus({ emoji: "custom:emoji-1", text: null, until: null, now }),
    ).toStrictEqual({ emoji: "custom:emoji-1", text: null, until: null });
  });

  it("drops an expired status and a status without an emoji", () => {
    expect(activeCustomStatus({ emoji: "🌴", text: "Gone", until: now, now })).toBeNull();
    expect(activeCustomStatus({ emoji: null, text: "Orphan", until: null, now })).toBeNull();
  });
});

describe("displayedStatus", () => {
  const customStatus = { emoji: "🌴", text: "On holiday", until: null };

  it("shows the meeting status over the member's own status while they are in a call", () => {
    expect(
      displayedStatus({ customStatus, inCallSince: new Date("2026-10-12T10:00:00.000Z") }),
    ).toStrictEqual({
      kind: "inMeeting",
      emoji: IN_MEETING_STATUS_EMOJI,
      since: at("2026-10-12T10:00:00.000Z"),
    });
  });

  it("shows the member's own status outside a call", () => {
    expect(displayedStatus({ customStatus, inCallSince: null })).toStrictEqual({
      kind: "custom",
      ...customStatus,
    });
  });

  it("shows nothing without a call or a status", () => {
    expect(displayedStatus({ customStatus: null, inCallSince: null })).toBeNull();
  });
});

describe("resolveMemberPresence", () => {
  const now = at("2026-10-12T10:00:00.000Z");
  const base = { connected: true, autoIdle: false, override: null, until: null, now } as const;

  it.each([
    [{}, "online"],
    [{ autoIdle: true }, "idle"],
    [{ connected: false }, "offline"],
    [{ override: "idle" }, "idle"],
    [{ override: "dnd", autoIdle: true }, "dnd"],
    [{ override: "dnd", connected: false }, "offline"],
    [{ override: "invisible" }, "offline"],
    [{ override: "invisible", until: now - 1 }, "online"],
    [{ override: "dnd", until: now - 1, autoIdle: true }, "idle"],
  ] as const)("resolves %o to %s", (overrides, expected) => {
    expect(resolveMemberPresence({ ...base, ...overrides })).toBe(expected);
  });
});

describe("dndSilencesAlert", () => {
  const now = at("2026-10-12T10:00:00.000Z");
  const dnd = { override: "dnd", until: null, now } as const;

  it("silences ordinary alerts during do not disturb", () => {
    expect(dndSilencesAlert({ ...dnd, dndCallsRing: true, callRing: false })).toBe(true);
  });

  it("lets call rings through unless the member turned them off", () => {
    expect(dndSilencesAlert({ ...dnd, dndCallsRing: true, callRing: true })).toBe(false);
    expect(dndSilencesAlert({ ...dnd, dndCallsRing: false, callRing: true })).toBe(true);
  });

  it("silences nothing outside do not disturb", () => {
    expect(dndSilencesAlert({ ...dnd, until: now - 1, dndCallsRing: false, callRing: true })).toBe(
      false,
    );
    expect(
      dndSilencesAlert({
        override: "idle",
        until: null,
        now,
        dndCallsRing: false,
        callRing: false,
      }),
    ).toBe(false);
  });
});
