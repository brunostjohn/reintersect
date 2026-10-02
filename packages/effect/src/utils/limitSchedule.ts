import { Array, Cron, DateTime, Duration, Option } from "effect";
import { constVoid } from "effect/Function";
import { memberLocalDay } from "#utils/localDay";

export const SESSION_WINDOW = Duration.hours(5);

export const DEFAULT_RESET_MINUTE = 660;

export const DEFAULT_WARMUP_WEEKDAYS: ReadonlyArray<number> = [1, 2, 3, 4, 5];

const MINUTES_PER_HOUR = 60;

const MINUTES_PER_DAY = 1440;

const LAST_WEEKDAY = 6;

const SESSION_WINDOW_MILLIS = Duration.toMillis(SESSION_WINDOW);

const SESSION_WINDOW_MINUTES = Duration.toMinutes(SESSION_WINDOW);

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

const laterRepeatedInstant = (instant: Date, zone: DateTime.TimeZone) =>
  DateTime.unsafeMakeZoned(instant, { timeZone: zone }).pipe(
    DateTime.mutate(constVoid, { disambiguation: "later" }),
    DateTime.toDateUtc,
  );

export const nextWarmup = (options: NextWarmupOptions): Option.Option<WarmupOccurrence> =>
  DateTime.zoneMakeNamed(options.timeZone).pipe(
    Option.filter(() => isValidSchedule(options)),
    Option.map((zone) => {
      const cron = Cron.make({
        minutes: [options.resetMinute % MINUTES_PER_HOUR],
        hours: [Math.floor(options.resetMinute / MINUTES_PER_HOUR)],
        days: [],
        months: [],
        weekdays: options.weekdays,
        tz: zone,
      });

      const earliestReset = options.after.getTime() + SESSION_WINDOW_MILLIS;
      const scheduled = Cron.next(cron, earliestReset);
      const resetAt =
        scheduled.getTime() > earliestReset ? scheduled : laterRepeatedInstant(scheduled, zone);

      return {
        resetAt,
        sendAt: new Date(resetAt.getTime() - SESSION_WINDOW_MILLIS),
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
