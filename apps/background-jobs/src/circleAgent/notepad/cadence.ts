import type { RoutineCadence, RoutineDays, RoutineSlot } from "./types";
import {
  Array,
  Cron,
  DateTime,
  Either,
  Equivalence,
  Match,
  Option,
  Order,
  pipe,
  Schema,
} from "effect";

export const ROUTINE_WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

export const RoutineWeekdaySchema = Schema.Literal(...ROUTINE_WEEKDAYS);

export type RoutineWeekday = typeof RoutineWeekdaySchema.Type;

export const ONE_TIME_A_DAY_MESSAGE =
  "A routine runs at most once a day, so it takes one time like 09:00. Nothing was set up.";

export const UNREADABLE_ROUTINE_TIME_MESSAGE =
  "The time could not be read. Pass it in 24-hour HH:MM, like 09:00 or 17:30.";

export const UNKNOWN_TIME_ZONE_MESSAGE =
  "That time zone isn't a known IANA name. Pass one like Europe/London or America/New_York.";

export const ASK_FOR_TIME_ZONE_MESSAGE =
  "The person asking has no time zone set, so nothing was set up. Ask them which time zone the routine should use, then call CreateRoutine again with timeZone.";

const MINUTES_PER_HOUR = 60;

const HOURS_PER_DAY = 24;

const WORK_WEEK: ReadonlyArray<number> = [1, 2, 3, 4, 5];

const WEEKDAY_NAMES = [
  "Sundays",
  "Mondays",
  "Tuesdays",
  "Wednesdays",
  "Thursdays",
  "Fridays",
  "Saturdays",
] as const;

const ROUTINE_TIME = /^(\d{1,2}):(\d{2})$/;

const ANY_TIME = /\d{1,2}:\d{2}/g;

const sameDays = Array.getEquivalence(Equivalence.number);

const twoDigits = (value: number) => String(value).padStart(2, "0");

const sortedDays = (weekdays: ReadonlyArray<number>) =>
  Array.dedupe(Array.sort(weekdays, Order.number));

export const weekdayNumbers = (days: ReadonlyArray<RoutineWeekday>) =>
  sortedDays(Array.map(days, (day) => ROUTINE_WEEKDAYS.indexOf(day)));

export const routineMinuteOfDay = (value: string) => {
  const trimmed = value.trim();

  if (Array.length(trimmed.match(ANY_TIME) ?? []) > 1) return Either.left(ONE_TIME_A_DAY_MESSAGE);

  return pipe(
    Option.fromNullable(ROUTINE_TIME.exec(trimmed)),
    Option.map(([, hours, minutes]) => ({ hours: Number(hours), minutes: Number(minutes) })),
    Option.filter(({ hours, minutes }) => hours < HOURS_PER_DAY && minutes < MINUTES_PER_HOUR),
    Option.map(({ hours, minutes }) => hours * MINUTES_PER_HOUR + minutes),
    Either.fromOption(() => UNREADABLE_ROUTINE_TIME_MESSAGE),
  );
};

interface ResolveRoutineZoneOptions {
  readonly requested: string | undefined;
  readonly askerTimeZone: string | null;
}

export const resolveRoutineZone = ({ requested, askerTimeZone }: ResolveRoutineZoneOptions) =>
  Option.match(Option.fromNullable(requested), {
    onSome: (name) =>
      pipe(
        DateTime.zoneMakeNamed(name.trim()),
        Option.map((zone) => ({ zone, explicit: true })),
        Either.fromOption(() => UNKNOWN_TIME_ZONE_MESSAGE),
      ),
    onNone: () =>
      pipe(
        Option.fromNullable(askerTimeZone),
        Option.flatMap(DateTime.zoneMakeNamed),
        Option.map((zone) => ({ zone, explicit: false })),
        Either.fromOption(() => ASK_FOR_TIME_ZONE_MESSAGE),
      ),
  });

interface NextRunInZoneOptions {
  readonly slot: RoutineSlot;
  readonly zone: DateTime.TimeZone;
  readonly after: Date;
}

export const nextRunInZone = ({ slot, zone, after }: NextRunInZoneOptions) =>
  Cron.next(
    Cron.make({
      minutes: [slot.minuteOfDay % MINUTES_PER_HOUR],
      hours: [Math.floor(slot.minuteOfDay / MINUTES_PER_HOUR)],
      days: Option.toArray(Option.fromNullable(slot.monthDay)),
      months: [],
      weekdays: slot.monthDay === null ? slot.weekdays : [],
      tz: zone,
    }),
    after,
  );

interface NextRoutineRunAtOptions {
  readonly routine: RoutineCadence;
  readonly after: Date;
}

export const nextRoutineRunAt = ({ routine, after }: NextRoutineRunAtOptions) =>
  pipe(
    DateTime.zoneMakeNamed(routine.timeZone),
    Option.map((zone) => nextRunInZone({ slot: routine, zone, after })),
    Option.getOrNull,
  );

const weekdayCadence = (weekdays: ReadonlyArray<number>) => {
  const days = sortedDays(weekdays);

  if (Array.length(days) === Array.length(ROUTINE_WEEKDAYS)) return "daily" as const;
  if (sameDays(days, WORK_WEEK)) return "weekdays" as const;

  return "weekly" as const;
};

export const routineCadenceKind = ({ weekdays, monthDay }: RoutineDays) =>
  Option.match(Option.fromNullable(monthDay), {
    onSome: () => "monthly" as const,
    onNone: () => weekdayCadence(weekdays),
  });

const joinedList = (names: ReadonlyArray<string>) =>
  Option.match(Option.all([Array.init(names), Array.last(names)]), {
    onNone: () => "",
    onSome: ([rest, last]) =>
      Array.match(rest, {
        onEmpty: () => last,
        onNonEmpty: (leading) => `${leading.join(", ")} and ${last}`,
      }),
  });

const daysLabel = ({ weekdays, monthDay }: RoutineDays) =>
  Option.match(Option.fromNullable(monthDay), {
    onSome: (day) => `Day ${day} of every month`,
    onNone: () =>
      Match.value(weekdayCadence(weekdays)).pipe(
        Match.when("daily", () => "Every day"),
        Match.when("weekdays", () => "Every weekday"),
        Match.when("weekly", () =>
          joinedList(Array.filterMap(sortedDays(weekdays), (day) => Array.get(WEEKDAY_NAMES, day))),
        ),
        Match.exhaustive,
      ),
  });

export const routineTimeLabel = (minuteOfDay: number) =>
  `${twoDigits(Math.floor(minuteOfDay / MINUTES_PER_HOUR))}:${twoDigits(minuteOfDay % MINUTES_PER_HOUR)}`;

export const routineScheduleLabel = (slot: RoutineSlot) =>
  `${daysLabel(slot)} at ${routineTimeLabel(slot.minuteOfDay)}`;
