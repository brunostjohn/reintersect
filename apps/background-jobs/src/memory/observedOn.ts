import { PrismaService } from "@reintersect/database";
import { memberLocalDay } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe } from "effect";

const MINUTE_MS = 60_000;
const SECOND_MS = 1000;

const wallClock = (date: Date, timeZone: string) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value] as const),
  );

const twoDigits = (value: number) => String(value).padStart(2, "0");

export const observedOnFor = (date: Date, timeZone: string | undefined) => {
  if (timeZone === undefined) return date.toISOString();

  try {
    const wall = wallClock(date, timeZone);
    const local = Date.UTC(
      Number(wall.year),
      Number(wall.month) - 1,
      Number(wall.day),
      Number(wall.hour),
      Number(wall.minute),
      Number(wall.second),
    );
    const utc = Math.floor(date.getTime() / SECOND_MS) * SECOND_MS;
    const offsetMinutes = Math.round((local - utc) / MINUTE_MS);
    const sign = offsetMinutes < 0 ? "-" : "+";
    const magnitude = Math.abs(offsetMinutes);

    return `${wall.year}-${wall.month}-${wall.day}T${wall.hour}:${wall.minute}:${wall.second}${sign}${twoDigits(Math.floor(magnitude / 60))}:${twoDigits(magnitude % 60)}`;
  } catch {
    return date.toISOString();
  }
};

export const localDateFor = (date: Date, timeZone: string | undefined) =>
  memberLocalDay({ now: date, timeZone });

export interface MemberTimeZonesOptions {
  readonly memberIds: ReadonlyArray<string | null>;
  readonly organizationId: string;
}

export const memberTimeZones = Effect.fn("memory.memberTimeZones")(function* ({
  memberIds,
  organizationId,
}: MemberTimeZonesOptions) {
  const db = yield* PrismaService;

  const ids = pipe(memberIds, Array.filterMap(Option.fromNullable), Array.dedupe);

  if (ids.length === 0) return HashMap.empty<string, string>();

  const rows = yield* db.member.findMany({
    where: { organizationId, id: { in: [...ids] } },
    select: { id: true, timeZone: true },
  });

  return HashMap.fromIterable(
    Array.filterMap(rows, ({ id, timeZone }) =>
      Option.map(Option.fromNullable(timeZone), (zone) => [id, zone] as const),
    ),
  );
});

export const timeZoneLookup =
  (zones: HashMap.HashMap<string, string>, fallback: string | undefined) =>
  (memberId: string | null) =>
    pipe(
      Option.fromNullable(memberId),
      Option.flatMap((id) => HashMap.get(zones, id)),
      Option.getOrElse(() => fallback),
    );
