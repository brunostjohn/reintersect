import { memberLocalDay } from "@reintersect/effect/utils";
import { Array, Config, DateTime, Duration, Effect, Option, pipe } from "effect";

export const AGENT_INITIATIONS_WEEKENDS_ENABLED = Config.boolean(
  "AGENT_INITIATIONS_WEEKENDS_ENABLED",
).pipe(Config.withDefault(false), Effect.orDie);

export const COMMITMENT_DUE_WINDOW = Duration.hours(36);

export const CORE_FACT_EXPIRY_WINDOW = Duration.days(7);

export const INITIATION_MORNING_HOUR = 8;

export const PENDING_INITIATION_LOOKBACK = Duration.hours(24);

const INITIATION_FALLBACK_TIME_ZONE = "America/Los_Angeles";

const ONE_DAY_MILLIS = Duration.toMillis(Duration.days(1));

const SATURDAY = 6;

const SUNDAY = 0;

const UTC_TIME_ZONE = "UTC";

const dayStart = (dayLocal: string) => new Date(`${dayLocal}T00:00:00.000Z`);

export const isWeekend = (dayLocal: string) => {
  const weekday = dayStart(dayLocal).getUTCDay();

  return weekday === SATURDAY || weekday === SUNDAY;
};

export interface MemberDayOptions {
  readonly now: Date;
  readonly timeZone: string | null;
}

export const memberDay = ({ now, timeZone }: MemberDayOptions) =>
  memberLocalDay({ now, timeZone: timeZone ?? undefined });

export const memberDayStart = ({ now, timeZone }: MemberDayOptions) =>
  pipe(
    DateTime.makeZoned(now, { timeZone: timeZone ?? UTC_TIME_ZONE }),
    Option.orElse(() => DateTime.makeZoned(now, { timeZone: UTC_TIME_ZONE })),
    Option.map((zoned) => new Date(DateTime.toEpochMillis(DateTime.startOf(zoned, "day")))),
    Option.getOrElse(() => now),
  );

export const initiationTimeZone = (timeZone: string | null) =>
  pipe(
    Option.fromNullable(timeZone),
    Option.filter((zone) => Option.isSome(DateTime.zoneMakeNamed(zone))),
    Option.getOrElse(() => INITIATION_FALLBACK_TIME_ZONE),
  );

export const memberLocalHour = ({ now, timeZone }: MemberDayOptions) =>
  pipe(
    DateTime.makeZoned(now, { timeZone: initiationTimeZone(timeZone) }),
    Option.map((zoned) => DateTime.getPart(zoned, "hours")),
    Option.getOrElse(() => now.getUTCHours()),
  );

export interface MorningMember {
  readonly timeZone: string | null;
}

export interface MembersDueForMorningOptions<Member extends MorningMember> {
  readonly members: ReadonlyArray<Member>;
  readonly now: Date;
}

export const membersDueForMorning = <Member extends MorningMember>({
  members,
  now,
}: MembersDueForMorningOptions<Member>) =>
  Array.filter(
    members,
    ({ timeZone }) => memberLocalHour({ now, timeZone }) === INITIATION_MORNING_HOUR,
  );

const WORKING_DAY_SEARCH = 3;

const dayAfter = (dayLocal: string, days: number) =>
  memberDay({
    now: new Date(dayStart(dayLocal).getTime() + days * ONE_DAY_MILLIS),
    timeZone: null,
  });

export const nextMorningDay = ({ now, timeZone }: MemberDayOptions) => {
  const timeZoneOrFallback = initiationTimeZone(timeZone);
  const dayLocal = memberDay({ now, timeZone: timeZoneOrFallback });

  if (memberLocalHour({ now, timeZone: timeZoneOrFallback }) < INITIATION_MORNING_HOUR) {
    return dayLocal;
  }

  return dayAfter(dayLocal, 1);
};

export interface NextOpenMorningDayOptions extends MemberDayOptions {
  readonly weekendsEnabled: boolean;
}

export const nextOpenMorningDay = ({
  now,
  timeZone,
  weekendsEnabled,
}: NextOpenMorningDayOptions) => {
  const morning = nextMorningDay({ now, timeZone });

  if (weekendsEnabled) return morning;

  return pipe(
    Array.makeBy(WORKING_DAY_SEARCH, (days) => dayAfter(morning, days)),
    Array.findFirst((dayLocal) => !isWeekend(dayLocal)),
    Option.getOrElse(() => morning),
  );
};
