import { describe, expect, it } from "@effect/vitest";
import { Duration, Option } from "effect";
import { afterEach, vi } from "vitest";
import { splitZoneOffsetsLikeHermes } from "#testFixtures/hermesDateParts";
import {
  AWAY_AFTER,
  freshMemberActivityState,
  HOME_FIRST_VISIT_LOOKBACK,
  HOME_VISIT_GAP,
  homeArrivalChangesAt,
  homeOnArrival,
  homeSinceFor,
  homeWindowFor,
  lookAtHome,
  type MemberActivityStateFields,
  markHomeCaughtUp,
  pendingAwayWindow,
  snoozeUntil,
  touchMemberActive,
} from "./activityHome";

const MONDAY_9AM_DUBLIN = Date.UTC(2026, 9, 12, 8, 0);

const LOCAL_MORNINGS = [
  {
    preset: "tomorrow",
    timeZone: "America/Los_Angeles",
    now: "2026-10-16T01:15:00.000Z",
    expected: "2026-10-16T16:00:00.000Z",
  },
  {
    preset: "nextWeek",
    timeZone: "America/Los_Angeles",
    now: "2026-10-16T01:15:00.000Z",
    expected: "2026-10-19T16:00:00.000Z",
  },
  {
    preset: "tomorrow",
    timeZone: "Asia/Tokyo",
    now: "2026-10-15T20:00:00.000Z",
    expected: "2026-10-17T00:00:00.000Z",
  },
  {
    preset: "nextWeek",
    timeZone: "Asia/Tokyo",
    now: "2026-10-15T20:00:00.000Z",
    expected: "2026-10-19T00:00:00.000Z",
  },
] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

const HOUR = Duration.toMillis(Duration.hours(1));

const MINUTE = Duration.toMillis(Duration.minutes(1));

const MONDAY_2PM = Date.UTC(2026, 9, 12, 14, 0);

const MID_AFTERNOON = MONDAY_2PM + 23 * MINUTE + 17_250;

const LOOKBACK = Duration.toMillis(HOME_FIRST_VISIT_LOOKBACK);

const GAP = Duration.toMillis(HOME_VISIT_GAP);

const optimisticLook = (state: MemberActivityStateFields | null, now: number) =>
  lookAtHome(state ?? freshMemberActivityState(now), now);

const serverLook = (state: MemberActivityStateFields | null, now: number) => {
  const touched = Option.getOrElse(
    touchMemberActive(Option.fromNullable(state), now),
    () => state ?? freshMemberActivityState(now),
  );

  return lookAtHome(touched, now);
};

const arrivalOf = (state: MemberActivityStateFields | null, now: number) => {
  const arrival = homeOnArrival(state, now);

  return {
    since: homeSinceFor(arrival, now),
    awayStartedAt: Option.getOrNull(
      Option.map(pendingAwayWindow(arrival), ({ startedAt }) => startedAt),
    ),
  };
};

const looked = (fields: Partial<MemberActivityStateFields>): MemberActivityStateFields => ({
  ...freshMemberActivityState(MID_AFTERNOON - 3 * HOUR),
  ...fields,
});

describe("touchMemberActive", () => {
  it("creates the watermark on first activity", () => {
    expect(touchMemberActive(Option.none(), MONDAY_9AM_DUBLIN)).toStrictEqual(
      Option.some(freshMemberActivityState(MONDAY_9AM_DUBLIN)),
    );
  });

  it("skips the write inside the throttle window", () => {
    const state = freshMemberActivityState(MONDAY_9AM_DUBLIN);

    expect(touchMemberActive(Option.some(state), MONDAY_9AM_DUBLIN + MINUTE)).toStrictEqual(
      Option.none(),
    );
  });

  it("moves the watermark once the throttle window has passed", () => {
    const state = freshMemberActivityState(MONDAY_9AM_DUBLIN);
    const next = touchMemberActive(Option.some(state), MONDAY_9AM_DUBLIN + 6 * MINUTE);

    expect(next).toStrictEqual(
      Option.some({ ...state, lastActiveAt: MONDAY_9AM_DUBLIN + 6 * MINUTE }),
    );
  });

  it("records the away window after eight hours without activity", () => {
    const state = freshMemberActivityState(MONDAY_9AM_DUBLIN);
    const back = MONDAY_9AM_DUBLIN + 8 * HOUR;
    const next = Option.getOrThrow(touchMemberActive(Option.some(state), back));

    expect(next).toMatchObject({
      lastActiveAt: back,
      awayStartedAt: MONDAY_9AM_DUBLIN,
      awayEndedAt: back,
    });
    expect(pendingAwayWindow(next)).toStrictEqual(
      Option.some({ startedAt: MONDAY_9AM_DUBLIN, endedAt: back }),
    );
  });

  it("does not open an away window for a seven hour gap", () => {
    const state = freshMemberActivityState(MONDAY_9AM_DUBLIN);
    const next = Option.getOrThrow(
      touchMemberActive(Option.some(state), MONDAY_9AM_DUBLIN + 7 * HOUR),
    );

    expect(pendingAwayWindow(next)).toStrictEqual(Option.none());
  });
});

describe("home watermarks", () => {
  it("looks back a day on a member's first visit instead of starting from now", () => {
    expect(
      lookAtHome(freshMemberActivityState(MONDAY_9AM_DUBLIN), MONDAY_9AM_DUBLIN),
    ).toMatchObject({
      homeLookedAt: MONDAY_9AM_DUBLIN,
      homeSinceAt: MONDAY_9AM_DUBLIN - Duration.toMillis(HOME_FIRST_VISIT_LOOKBACK),
    });
  });

  it("starts a visit with the previous look as the since watermark", () => {
    const first = lookAtHome(freshMemberActivityState(MONDAY_9AM_DUBLIN), MONDAY_9AM_DUBLIN);
    const later = MONDAY_9AM_DUBLIN + Duration.toMillis(HOME_VISIT_GAP) + MINUTE;

    expect(lookAtHome(first, later)).toMatchObject({
      homeLookedAt: later,
      homeSinceAt: MONDAY_9AM_DUBLIN,
    });
  });

  it("captures the visit's window once and starts the next visit where it stopped", () => {
    const first = lookAtHome(freshMemberActivityState(MONDAY_9AM_DUBLIN), MONDAY_9AM_DUBLIN);
    const visitAt = MONDAY_9AM_DUBLIN + 2 * HOUR;
    const visit = lookAtHome(first, visitAt);
    const ping = lookAtHome(visit, visitAt + 4 * MINUTE);
    const nextVisit = lookAtHome(
      ping,
      visitAt + 4 * MINUTE + Duration.toMillis(HOME_VISIT_GAP) + 1,
    );

    expect(homeWindowFor(visit, visitAt)).toEqual({ since: MONDAY_9AM_DUBLIN, until: visitAt });
    expect(homeWindowFor(ping, visitAt + 4 * MINUTE)).toEqual({
      since: MONDAY_9AM_DUBLIN,
      until: visitAt,
    });
    expect(homeWindowFor(nextVisit, visitAt + HOUR)).toEqual({
      since: visitAt,
      until: visitAt + 4 * MINUTE + Duration.toMillis(HOME_VISIT_GAP) + 1,
    });
  });

  it("empties the window when the member catches up", () => {
    const visit = lookAtHome(freshMemberActivityState(MONDAY_9AM_DUBLIN), MONDAY_9AM_DUBLIN);
    const caughtUp = markHomeCaughtUp(visit, MONDAY_9AM_DUBLIN + MINUTE);

    expect(homeWindowFor(caughtUp, MONDAY_9AM_DUBLIN + MINUTE)).toEqual({
      since: MONDAY_9AM_DUBLIN + MINUTE,
      until: MONDAY_9AM_DUBLIN + MINUTE,
    });
  });

  it("keeps the since watermark steady within one visit", () => {
    const first = lookAtHome(freshMemberActivityState(MONDAY_9AM_DUBLIN), MONDAY_9AM_DUBLIN);
    const visit = lookAtHome(first, MONDAY_9AM_DUBLIN + 2 * HOUR);

    expect(lookAtHome(visit, MONDAY_9AM_DUBLIN + 2 * HOUR + MINUTE).homeSinceAt).toBe(
      visit.homeSinceAt,
    );
  });

  it("looks back a day before the first look at Home", () => {
    const lookback = Duration.toMillis(HOME_FIRST_VISIT_LOOKBACK);

    expect(homeSinceFor(null, MONDAY_9AM_DUBLIN)).toBe(MONDAY_9AM_DUBLIN - lookback);
    expect(homeSinceFor(freshMemberActivityState(MONDAY_9AM_DUBLIN), MONDAY_9AM_DUBLIN)).toBe(
      MONDAY_9AM_DUBLIN - lookback,
    );
  });

  it("uses the since watermark once Home has been looked at", () => {
    const first = lookAtHome(freshMemberActivityState(MONDAY_9AM_DUBLIN), MONDAY_9AM_DUBLIN);

    expect(homeSinceFor(first, MONDAY_9AM_DUBLIN + HOUR)).toBe(first.homeSinceAt);
  });

  it("hides the away brief once caught up", () => {
    const away = {
      ...freshMemberActivityState(MONDAY_9AM_DUBLIN),
      awayStartedAt: MONDAY_9AM_DUBLIN - 10 * HOUR,
      awayEndedAt: MONDAY_9AM_DUBLIN,
    };

    expect(Option.isSome(pendingAwayWindow(away))).toBe(true);
    expect(pendingAwayWindow(markHomeCaughtUp(away, MONDAY_9AM_DUBLIN + MINUTE))).toStrictEqual(
      Option.none(),
    );
  });
});

describe("homeOnArrival", () => {
  it("anchors a first visit's lookback to the top of the hour", () => {
    const since = MONDAY_2PM - LOOKBACK;

    expect(lookAtHome(freshMemberActivityState(MID_AFTERNOON), MID_AFTERNOON).homeSinceAt).toBe(
      since,
    );
    expect(homeSinceFor(null, MID_AFTERNOON)).toBe(since);
    expect(arrivalOf(null, MID_AFTERNOON).since).toBe(since);
    expect(arrivalOf(null, MONDAY_2PM + 59 * MINUTE).since).toBe(since);
    expect(arrivalOf(null, MONDAY_2PM + HOUR).since).toBe(since + HOUR);
  });

  it.each([
    { case: "a first visit ever", state: null, since: MONDAY_2PM - LOOKBACK },
    {
      case: "a first visit with a heartbeat row",
      state: freshMemberActivityState(MID_AFTERNOON - 2 * MINUTE),
      since: MONDAY_2PM - LOOKBACK,
    },
    {
      case: "a return after the visit gap",
      state: looked({
        homeLookedAt: MID_AFTERNOON - 2 * HOUR,
        homeSinceAt: MID_AFTERNOON - 5 * HOUR,
      }),
      since: MID_AFTERNOON - 2 * HOUR,
    },
    {
      case: "a return within the visit gap",
      state: looked({
        homeLookedAt: MID_AFTERNOON - 5 * MINUTE,
        homeSinceAt: MID_AFTERNOON - 3 * HOUR,
      }),
      since: MID_AFTERNOON - 3 * HOUR,
    },
    {
      case: "a return just past the visit gap",
      state: looked({
        homeLookedAt: MID_AFTERNOON - GAP - 1,
        homeSinceAt: MID_AFTERNOON - 3 * HOUR,
      }),
      since: MID_AFTERNOON - GAP - 1,
    },
  ])("renders the window $case settles on before the look lands", ({ state, since }) => {
    const arrival = arrivalOf(state, MID_AFTERNOON);

    expect(arrival.since).toBe(since);
    expect(arrivalOf(optimisticLook(state, MID_AFTERNOON + 40), MID_AFTERNOON)).toStrictEqual(
      arrival,
    );
    expect(arrivalOf(serverLook(state, MID_AFTERNOON + 350), MID_AFTERNOON + 400)).toStrictEqual(
      arrival,
    );
    expect(
      arrivalOf(
        serverLook(optimisticLook(state, MID_AFTERNOON + 40), MID_AFTERNOON + 350),
        MID_AFTERNOON + 400,
      ),
    ).toStrictEqual(arrival);
  });

  it("holds the window through the four minute pings of one visit", () => {
    const state = looked({ homeLookedAt: MID_AFTERNOON - 2 * HOUR, homeSinceAt: null });
    const arrival = arrivalOf(state, MID_AFTERNOON);
    const pinged = [0, 4, 8, 12, 16].reduce<MemberActivityStateFields>(
      (current, minutes) => serverLook(current, MID_AFTERNOON + minutes * MINUTE),
      state,
    );

    expect(arrival.since).toBe(MID_AFTERNOON - 2 * HOUR);
    expect(arrivalOf(pinged, MID_AFTERNOON + 19 * MINUTE)).toStrictEqual(arrival);
  });

  it("moves to the next window once the visit gap passes without a ping", () => {
    const visit = serverLook(looked({ homeLookedAt: MID_AFTERNOON - 2 * HOUR }), MID_AFTERNOON);

    expect(arrivalOf(visit, MID_AFTERNOON + GAP).since).toBe(MID_AFTERNOON - 2 * HOUR);
    expect(arrivalOf(visit, MID_AFTERNOON + GAP + 1).since).toBe(MID_AFTERNOON);
  });

  it("follows Mark as caught up to the new window and keeps it through later pings", () => {
    const visit = serverLook(looked({ homeLookedAt: MID_AFTERNOON - 2 * HOUR }), MID_AFTERNOON);
    const caughtUp = markHomeCaughtUp(visit, MID_AFTERNOON + MINUTE);

    expect(arrivalOf(caughtUp, MID_AFTERNOON + MINUTE).since).toBe(MID_AFTERNOON + MINUTE);
    expect(
      arrivalOf(serverLook(caughtUp, MID_AFTERNOON + 4 * MINUTE), MID_AFTERNOON + 5 * MINUTE).since,
    ).toBe(MID_AFTERNOON + MINUTE);
  });

  it("projects the away window the look will record, replacing an older one", () => {
    const lastActiveAt = MID_AFTERNOON - 9 * HOUR;
    const state = looked({
      lastActiveAt,
      awayStartedAt: lastActiveAt - 30 * HOUR,
      awayEndedAt: lastActiveAt - 12 * HOUR,
      homeLookedAt: lastActiveAt,
      homeSinceAt: lastActiveAt - 13 * HOUR,
    });
    const arrival = arrivalOf(state, MID_AFTERNOON);
    const recorded = serverLook(state, MID_AFTERNOON + 350);

    expect(arrival).toStrictEqual({ since: lastActiveAt, awayStartedAt: lastActiveAt });
    expect(pendingAwayWindow(recorded)).toStrictEqual(
      Option.some({ startedAt: lastActiveAt, endedAt: MID_AFTERNOON + 350 }),
    );
    expect(arrivalOf(recorded, MID_AFTERNOON + 400)).toStrictEqual(arrival);
    expect(arrivalOf(optimisticLook(state, MID_AFTERNOON + 40), MID_AFTERNOON)).toStrictEqual(
      arrival,
    );
  });

  it("keeps an away window a heartbeat already recorded", () => {
    const window = { startedAt: MID_AFTERNOON - 12 * HOUR, endedAt: MID_AFTERNOON - MINUTE };
    const state = looked({
      lastActiveAt: window.endedAt,
      awayStartedAt: window.startedAt,
      awayEndedAt: window.endedAt,
      homeLookedAt: window.startedAt,
    });

    expect(pendingAwayWindow(homeOnArrival(state, MID_AFTERNOON))).toStrictEqual(
      Option.some(window),
    );
  });
});

describe("homeArrivalChangesAt", () => {
  const projectionAt = (state: MemberActivityStateFields | null, now: number) => {
    const arrival = arrivalOf(state, now);

    return { ...arrival, away: arrival.awayStartedAt !== null };
  };

  it.each([
    { case: "a first visit", state: null, changesAt: MONDAY_2PM + HOUR },
    {
      case: "a visit in progress",
      state: looked({
        homeLookedAt: MID_AFTERNOON - 3 * MINUTE,
        homeSinceAt: MID_AFTERNOON - 2 * HOUR,
      }),
      changesAt: MID_AFTERNOON - 3 * MINUTE + GAP + 1,
    },
    {
      case: "a member about to be away",
      state: looked({
        lastActiveAt: MID_AFTERNOON - Duration.toMillis(AWAY_AFTER) + MINUTE,
        homeLookedAt: MID_AFTERNOON - 9 * HOUR,
      }),
      changesAt: MID_AFTERNOON + MINUTE,
    },
  ])("names the next moment the window changes for $case", ({ state, changesAt }) => {
    expect(homeArrivalChangesAt(state, MID_AFTERNOON)).toStrictEqual(Option.some(changesAt));
    expect(projectionAt(state, changesAt - 1)).toStrictEqual(projectionAt(state, MID_AFTERNOON));
    expect(projectionAt(state, changesAt)).not.toStrictEqual(projectionAt(state, MID_AFTERNOON));
  });

  it("has nothing left to wait for once the visit and away turns have passed", () => {
    const state = looked({
      lastActiveAt: MID_AFTERNOON - 9 * HOUR,
      homeLookedAt: MID_AFTERNOON - 9 * HOUR,
    });

    expect(homeArrivalChangesAt(state, MID_AFTERNOON)).toStrictEqual(Option.none());
  });
});

describe("snoozeUntil", () => {
  it.each([
    { preset: "laterToday" as const, expected: MONDAY_9AM_DUBLIN + 3 * HOUR },
    { preset: "tomorrow" as const, expected: Date.UTC(2026, 9, 13, 8, 0) },
    { preset: "nextWeek" as const, expected: Date.UTC(2026, 9, 19, 8, 0) },
  ])("$preset wakes at the member's morning", ({ preset, expected }) => {
    expect(
      snoozeUntil({ preset, now: MONDAY_9AM_DUBLIN, timeZone: "Europe/Dublin" }),
    ).toStrictEqual(Option.some(expected));
  });

  it("has no time for until reply", () => {
    expect(
      snoozeUntil({ preset: "untilReply", now: MONDAY_9AM_DUBLIN, timeZone: null }),
    ).toStrictEqual(Option.none());
  });

  it.each(LOCAL_MORNINGS)(
    "$preset wakes at 9:00 in $timeZone (now $now)",
    ({ preset, timeZone, now, expected }) => {
      expect(snoozeUntil({ preset, now: Date.parse(now), timeZone })).toStrictEqual(
        Option.some(Date.parse(expected)),
      );
    },
  );

  it.each(LOCAL_MORNINGS)(
    "$preset wakes at 9:00 in $timeZone when the engine splits the offset out of the zone name",
    ({ preset, timeZone, now, expected }) => {
      splitZoneOffsetsLikeHermes();

      expect(snoozeUntil({ preset, now: Date.parse(now), timeZone })).toStrictEqual(
        Option.some(Date.parse(expected)),
      );
    },
  );

  it("wakes at 9:00 after midnight springs forward", () => {
    expect(
      snoozeUntil({
        preset: "tomorrow",
        now: Date.parse("2026-09-06T04:23:00.000Z"),
        timeZone: "America/Santiago",
      }),
    ).toStrictEqual(Option.some(Date.parse("2026-09-07T12:00:00.000Z")));
  });
});
