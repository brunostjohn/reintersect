import { Array, DateTime, Duration, Option, Order } from "effect";
import { memberLocalDay } from "#utils/localDay";
import { zoneOffsetAt } from "#utils/zonedWallClock";

export const SESSION_WINDOW = Duration.hours(5);

export const DEFAULT_RESET_MINUTE = 660;

export const DEFAULT_WARMUP_WEEKDAYS: ReadonlyArray<number> = [1, 2, 3, 4, 5];

const MINUTES_PER_DAY = 1440;

const LAST_WEEKDAY = 6;

const SESSION_WINDOW_MILLIS = Duration.toMillis(SESSION_WINDOW);

const SESSION_WINDOW_MINUTES = Duration.toMinutes(SESSION_WINDOW);

const DAY_MILLIS = Duration.toMillis(Duration.days(1));

const MINUTE_MILLIS = Duration.toMillis(Duration.minutes(1));

const SEARCH_DAYS = Array.range(0, 7);

const CODEX_PROVIDER = "OpenAICodex";

export interface NextWarmupOptions {
  readonly resetMinute: number;
  readonly weekdays: ReadonlyArray<number>;
  readonly timeZone: string;
  readonly after: Date;
}

export interface WarmupOccurrence {
  readonly resetAt: Date;
  readonly sendAt: Date;
  readonly dayLocal: string;
}

export interface SessionWindowEvidence {
  readonly provider: string;
  readonly usageObservedAt: Date | null;
  readonly sessionUsedPercent: number | null;
  readonly sessionResetsAt: Date | null;
  readonly weeklyUsedPercent: number | null;
  readonly weeklyResetsAt: Date | null;
}

const isWeekday = (weekday: number) =>
  Number.isInteger(weekday) && weekday >= 0 && weekday <= LAST_WEEKDAY;

const isValidSchedule = ({ resetMinute, weekdays }: NextWarmupOptions) =>
  Number.isInteger(resetMinute) &&
  resetMinute >= 0 &&
  resetMinute < MINUTES_PER_DAY &&
  Array.isNonEmptyReadonlyArray(weekdays) &&
  Array.every(weekdays, isWeekday);

const wallClockAt = (zone: DateTime.TimeZone, instant: number) =>
  instant + zoneOffsetAt(zone, instant);

const instantsOfWallClock = (zone: DateTime.TimeZone, wall: number) => {
  const beforeShift = wall - zoneOffsetAt(zone, wall - DAY_MILLIS);
  const afterShift = wall - zoneOffsetAt(zone, wall + DAY_MILLIS);
  const valid = Array.filter(
    Array.sort(Array.dedupe([beforeShift, afterShift]), Order.number),
    (instant) => wallClockAt(zone, instant) === wall,
  );

  return Array.isNonEmptyReadonlyArray(valid) ? valid : [beforeShift];
};

interface NextResetOptions {
  readonly zone: DateTime.TimeZone;
  readonly earliestReset: number;
  readonly resetMinute: number;
  readonly weekdays: ReadonlyArray<number>;
}

const nextResetAt = ({ zone, earliestReset, resetMinute, weekdays }: NextResetOptions) => {
  const wallStart = wallClockAt(zone, earliestReset);
  const firstDay = DateTime.startOf(DateTime.unsafeMake(wallStart), "day");

  return Array.findFirst(SEARCH_DAYS, (dayOffset) => {
    const day = DateTime.add(firstDay, { days: dayOffset });
    const wall = DateTime.toEpochMillis(day) + resetMinute * MINUTE_MILLIS;
    if (wall <= wallStart || !weekdays.includes(DateTime.getPartUtc(day, "weekDay"))) {
      return Option.none();
    }

    return Array.findFirst(instantsOfWallClock(zone, wall), (instant) => instant > earliestReset);
  });
};

export const nextWarmup = (options: NextWarmupOptions): Option.Option<WarmupOccurrence> =>
  DateTime.zoneMakeNamed(options.timeZone).pipe(
    Option.filter(() => isValidSchedule(options)),
    Option.flatMap((zone) =>
      nextResetAt({
        zone,
        earliestReset: options.after.getTime() + SESSION_WINDOW_MILLIS,
        resetMinute: options.resetMinute,
        weekdays: options.weekdays,
      }),
    ),
    Option.map((resetMillis) => {
      const resetAt = new Date(resetMillis);

      return {
        resetAt,
        sendAt: new Date(resetMillis - SESSION_WINDOW_MILLIS),
        dayLocal: memberLocalDay({ now: resetAt, timeZone: options.timeZone }),
      };
    }),
  );

export const sendMinuteOfDay = (resetMinute: number) => ({
  minute: (resetMinute - SESSION_WINDOW_MINUTES + MINUTES_PER_DAY) % MINUTES_PER_DAY,
  dayBefore: resetMinute < SESSION_WINDOW_MINUTES,
});

export const hasNoSessionWindow = (evidence: SessionWindowEvidence) =>
  evidence.provider === CODEX_PROVIDER &&
  evidence.usageObservedAt !== null &&
  (evidence.weeklyUsedPercent !== null || evidence.weeklyResetsAt !== null) &&
  evidence.sessionUsedPercent === null &&
  evidence.sessionResetsAt === null;
