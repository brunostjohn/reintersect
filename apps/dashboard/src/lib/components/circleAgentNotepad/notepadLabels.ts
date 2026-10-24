import { m } from "@reintersect/copy/messages";
import { Array, Equivalence, Match, Option, Order, pipe } from "effect";
import { minuteLabel, weekdayLabel } from "$lib/components/ui/settings/parts/agents/limitSchedule";

interface RoutineSlot {
  readonly weekdays: ReadonlyArray<number>;
  readonly monthDay: number | null;
  readonly minuteOfDay: number;
}

interface RoutineScheduleOptions {
  readonly routine: RoutineSlot & { readonly timeZone: string };
  readonly viewerTimeZone: string;
}

interface NextRunOptions {
  readonly nextRunAt: number | null;
  readonly timeZone: string;
}

interface DateLabelOptions {
  readonly at: number;
  readonly now: number;
}

const LOCALE = "en-US";

const DAYS_IN_WEEK = 7;

const WORK_WEEK: ReadonlyArray<number> = [1, 2, 3, 4, 5];

const MINUTE_MS = 60_000;

const HOUR_MS = 60 * MINUTE_MS;

const DAY_MS = 24 * HOUR_MS;

const WEEK_MS = 7 * DAY_MS;

const DAY_LIST = new Intl.ListFormat(LOCALE, { style: "long", type: "conjunction" });

const SHORT_DATE = new Intl.DateTimeFormat(LOCALE, { month: "short", day: "numeric" });

const DATED_YEAR = new Intl.DateTimeFormat(LOCALE, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const RELATIVE = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });

const NEXT_RUN_FIELDS = { weekday: "short", month: "short", day: "numeric" } as const;

const sameDays = Array.getEquivalence(Equivalence.number);

const sortedDays = (weekdays: ReadonlyArray<number>) =>
  Array.dedupe(Array.sort(weekdays, Order.number));

const zoneFormat = Option.liftThrowable(
  (timeZone: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(LOCALE, { ...options, timeZone }),
);

export const weekdayCadence = (weekdays: ReadonlyArray<number>) => {
  const days = sortedDays(weekdays);

  if (days.length === DAYS_IN_WEEK) return "daily" as const;
  if (sameDays(days, WORK_WEEK)) return "weekdays" as const;

  return "weekly" as const;
};

const dayList = (weekdays: ReadonlyArray<number>) =>
  DAY_LIST.format(Array.map(sortedDays(weekdays), (day) => weekdayLabel(day, "long")));

export const routineCadenceLabel = ({ weekdays, monthDay, minuteOfDay }: RoutineSlot) => {
  const time = minuteLabel(minuteOfDay);

  return Option.match(Option.fromNullable(monthDay), {
    onSome: (day) => m.circle_agent_notepad_routine_monthly({ day, time }),
    onNone: () =>
      Match.value(weekdayCadence(weekdays)).pipe(
        Match.when("daily", () => m.circle_agent_notepad_routine_daily({ time })),
        Match.when("weekdays", () => m.circle_agent_notepad_routine_weekdays({ time })),
        Match.when("weekly", () =>
          m.circle_agent_notepad_routine_weekly({ days: dayList(weekdays), time }),
        ),
        Match.exhaustive,
      ),
  });
};

export const timeZoneLabel = (timeZone: string) =>
  pipe(
    zoneFormat(timeZone, { timeZoneName: "longGeneric" }),
    Option.flatMap((format) =>
      Array.findFirst(format.formatToParts(0), (part) => part.type === "timeZoneName"),
    ),
    Option.map(({ value }) => value),
    Option.getOrElse(() => timeZone),
  );

export const routineScheduleLabel = ({ routine, viewerTimeZone }: RoutineScheduleOptions) => {
  const cadence = routineCadenceLabel(routine);

  if (routine.timeZone === viewerTimeZone) return cadence;

  return m.circle_agent_notepad_routine_in_zone({
    cadence,
    timeZone: timeZoneLabel(routine.timeZone),
  });
};

export const routineNextRunLabel = ({ nextRunAt, timeZone }: NextRunOptions) =>
  pipe(
    Option.fromNullable(nextRunAt),
    Option.map((at) => {
      const format = pipe(
        zoneFormat(timeZone, NEXT_RUN_FIELDS),
        Option.getOrElse(() => new Intl.DateTimeFormat(LOCALE, NEXT_RUN_FIELDS)),
      );

      return m.circle_agent_notepad_routine_next({ date: format.format(at) });
    }),
  );

export const shortDateLabel = ({ at, now }: DateLabelOptions) =>
  new Date(at).getFullYear() === new Date(now).getFullYear()
    ? SHORT_DATE.format(at)
    : DATED_YEAR.format(at);

export const pastTimeLabel = ({ at, now }: DateLabelOptions) => {
  const elapsed = Math.max(0, now - at);

  if (elapsed < HOUR_MS) {
    return RELATIVE.format(-Math.max(1, Math.round(elapsed / MINUTE_MS)), "minute");
  }
  if (elapsed < DAY_MS) return RELATIVE.format(-Math.round(elapsed / HOUR_MS), "hour");
  if (elapsed < WEEK_MS) return RELATIVE.format(-Math.round(elapsed / DAY_MS), "day");

  return shortDateLabel({ at, now });
};
