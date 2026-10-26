import type { ActivitySnoozePreset } from "./activity";
import { Array, DateTime, Duration, Match, Option, Order, pipe } from "effect";
import { instantOfWallClock, wallClockOf } from "#utils/zonedWallClock";

export const AWAY_AFTER = Duration.hours(8);

export const ACTIVE_WRITE_THROTTLE = Duration.minutes(5);

export const HOME_VISIT_GAP = Duration.minutes(10);

export const SNOOZE_LATER_TODAY = Duration.hours(3);

export const HOME_FIRST_VISIT_LOOKBACK = Duration.hours(24);

export const HOME_FIRST_VISIT_ANCHOR = Duration.hours(1);

export const SNOOZE_MORNING_HOUR = 9;

export interface MemberActivityStateFields {
  readonly lastActiveAt: number;
  readonly awayStartedAt: number | null;
  readonly awayEndedAt: number | null;
  readonly homeLookedAt: number | null;
  readonly homeSinceAt: number | null;
  readonly homeVisitStartedAt?: number | null;
  readonly caughtUpAt: number | null;
}

export interface AwayWindow {
  readonly startedAt: number;
  readonly endedAt: number;
}

export const isAwayGap = (lastActiveAt: number, now: number) =>
  now - lastActiveAt >= Duration.toMillis(AWAY_AFTER);

export const freshMemberActivityState = (now: number): MemberActivityStateFields => ({
  lastActiveAt: now,
  awayStartedAt: null,
  awayEndedAt: null,
  homeLookedAt: null,
  homeSinceAt: null,
  homeVisitStartedAt: null,
  caughtUpAt: null,
});

export const touchMemberActive = (
  current: Option.Option<MemberActivityStateFields>,
  now: number,
): Option.Option<MemberActivityStateFields> =>
  Option.match(current, {
    onNone: () => Option.some(freshMemberActivityState(now)),
    onSome: (state) => {
      if (isAwayGap(state.lastActiveAt, now)) {
        return Option.some({
          ...state,
          lastActiveAt: now,
          awayStartedAt: state.lastActiveAt,
          awayEndedAt: now,
        });
      }

      return now - state.lastActiveAt < Duration.toMillis(ACTIVE_WRITE_THROTTLE)
        ? Option.none()
        : Option.some({ ...state, lastActiveAt: now });
    },
  });

const firstVisitAnchorAt = (now: number) =>
  now - (now % Duration.toMillis(HOME_FIRST_VISIT_ANCHOR));

const firstVisitSinceAt = (now: number) =>
  firstVisitAnchorAt(now) - Duration.toMillis(HOME_FIRST_VISIT_LOOKBACK);

export const lookAtHome = (
  current: MemberActivityStateFields,
  now: number,
): MemberActivityStateFields => {
  const visitStarts =
    current.homeLookedAt === null || now - current.homeLookedAt > Duration.toMillis(HOME_VISIT_GAP);

  return {
    ...current,
    homeLookedAt: now,
    homeSinceAt: visitStarts
      ? (current.homeVisitStartedAt ?? current.homeLookedAt ?? firstVisitSinceAt(now))
      : (current.homeSinceAt ?? current.homeLookedAt),
    homeVisitStartedAt: visitStarts ? now : (current.homeVisitStartedAt ?? now),
  };
};

export const markHomeCaughtUp = (
  current: MemberActivityStateFields,
  now: number,
): MemberActivityStateFields => ({
  ...current,
  caughtUpAt: now,
  homeSinceAt: now,
  homeVisitStartedAt: now,
});

export const homeSinceFor = (
  state: Pick<MemberActivityStateFields, "homeSinceAt"> | null,
  now: number,
) => state?.homeSinceAt ?? firstVisitSinceAt(now);

export interface HomeWindow {
  readonly since: number;
  readonly until: number;
}

export const homeWindowFor = (
  state: Pick<MemberActivityStateFields, "homeSinceAt" | "homeVisitStartedAt"> | null,
  now: number,
): HomeWindow => ({
  since: homeSinceFor(state, now),
  until: state?.homeVisitStartedAt ?? now,
});

export const homeOnArrival = (state: MemberActivityStateFields | null, now: number) => {
  const current = Option.fromNullable(state);

  return lookAtHome(
    pipe(
      touchMemberActive(current, now),
      Option.orElse(() => current),
      Option.getOrElse(() => freshMemberActivityState(now)),
    ),
    now,
  );
};

export const homeArrivalChangesAt = (state: MemberActivityStateFields | null, now: number) => {
  const current = Option.fromNullable(state);
  const visitTurnsAt = pipe(
    Option.flatMapNullable(current, ({ homeLookedAt }) => homeLookedAt),
    Option.match({
      onNone: () => firstVisitAnchorAt(now) + Duration.toMillis(HOME_FIRST_VISIT_ANCHOR),
      onSome: (lookedAt) => lookedAt + Duration.toMillis(HOME_VISIT_GAP) + 1,
    }),
  );
  const awayTurnsAt = Option.map(
    current,
    ({ lastActiveAt }) => lastActiveAt + Duration.toMillis(AWAY_AFTER),
  );

  return pipe(
    [visitTurnsAt, ...Option.toArray(awayTurnsAt)],
    Array.filter((at) => at > now),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray<number>),
    Option.map(Array.min(Order.number)),
  );
};

export const pendingAwayWindow = (state: MemberActivityStateFields) =>
  pipe(
    Option.all({
      startedAt: Option.fromNullable(state.awayStartedAt),
      endedAt: Option.fromNullable(state.awayEndedAt),
    }),
    Option.filter(({ endedAt }) => state.caughtUpAt === null || state.caughtUpAt < endedAt),
  );

interface SnoozeUntilOptions {
  readonly preset: ActivitySnoozePreset;
  readonly now: number;
  readonly timeZone: string | null;
}

const zonedNow = (now: number, timeZone: string | null) =>
  pipe(
    Option.fromNullable(timeZone),
    Option.flatMap((zone) => DateTime.makeZoned(now, { timeZone: zone })),
    Option.getOrElse(() => DateTime.unsafeMakeZoned(now, { timeZone: "UTC" })),
  );

const morningAfter = (zoned: DateTime.Zoned, days: number) =>
  instantOfWallClock(
    zoned,
    pipe(
      wallClockOf(zoned),
      DateTime.startOf("day"),
      DateTime.add({ days, hours: SNOOZE_MORNING_HOUR }),
    ),
  );

const daysUntilNextMonday = (weekDay: number) => (8 - weekDay) % 7 || 7;

export const snoozeUntil = ({ preset, now, timeZone }: SnoozeUntilOptions) =>
  Match.value(preset).pipe(
    Match.when("laterToday", () => Option.some(now + Duration.toMillis(SNOOZE_LATER_TODAY))),
    Match.when("tomorrow", () => Option.some(morningAfter(zonedNow(now, timeZone), 1))),
    Match.when("nextWeek", () => {
      const zoned = zonedNow(now, timeZone);

      return Option.some(
        morningAfter(zoned, daysUntilNextMonday(DateTime.getPart(zoned, "weekDay"))),
      );
    }),
    Match.when("untilReply", () => Option.none<number>()),
    Match.exhaustive,
  );
