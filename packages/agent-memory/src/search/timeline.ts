import type { Prisma } from "@reintersect/database";
import type { MemoryKind, MemoryScope, MemorySubject } from "#schema/index";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleBy,
  PrismaService,
} from "@reintersect/database";
import { memberLocalDay } from "@reintersect/effect/utils";
import { Effect, Array as EffectArray, Option, pipe } from "effect";
import { scopeKey } from "#schema/index";
import { sameMemoryText } from "#store/contentHash";
import { counterpartPromisesOnlyFor } from "#store/counterpartTags";
import { callNotesOnlyFor } from "#store/rows";

const MEMORY_TIMELINE_DUE_WITHIN_DAYS = 3;

const MEMORY_TIMELINE_EXPIRING_WITHIN_DAYS = 7;

const MEMORY_TIMELINE_LIMIT = 6;

const MILLIS_PER_DAY = 86_400_000;

const ISO_DATE_LENGTH = 10;

const TIMELINE_SELECT = {
  id: true,
  text: true,
  kind: true,
  dueAt: true,
  validUntil: true,
} satisfies Prisma.AgentMemorySelect;

type TimelineRow = Prisma.AgentMemoryGetPayload<{ select: typeof TIMELINE_SELECT }>;

export interface UpcomingMemory {
  readonly id: string;
  readonly text: string;
  readonly kind: MemoryKind;
  readonly date: string;
}

const windowEnd = (start: Date, days: number) => new Date(start.getTime() + days * MILLIS_PER_DAY);

const entries = (rows: ReadonlyArray<TimelineRow>, dateOf: (row: TimelineRow) => Date | null) =>
  pipe(
    rows,
    EffectArray.dedupeWith(sameMemoryText),
    EffectArray.filterMap((row) =>
      Option.map(
        Option.fromNullable(dateOf(row)),
        (value): UpcomingMemory => ({
          id: row.id,
          text: row.text,
          kind: row.kind,
          date: value.toISOString().slice(0, ISO_DATE_LENGTH),
        }),
      ),
    ),
  );

export interface UpcomingMemoriesOptions {
  readonly now: Date;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
  readonly timeZone: string | undefined;
}

export const upcomingMemories = Effect.fn("agentMemory.timeline.upcoming")(function* ({
  now,
  scopes,
  subject,
  timeZone,
}: UpcomingMemoriesOptions) {
  const db = yield* PrismaService;

  if (scopes.length === 0) {
    return {
      due: EffectArray.empty<UpcomingMemory>(),
      expiring: EffectArray.empty<UpcomingMemory>(),
    };
  }

  const start = new Date(`${memberLocalDay({ now, timeZone })}T00:00:00.000Z`);
  const readable = {
    ...AGENT_MEMORY_CURRENT_WHERE,
    keptAt: null,
    scopeKey: { in: scopes.map(scopeKey) },
    AND: [
      agentMemoryAccessibleBy(subject),
      callNotesOnlyFor(subject.memberId),
      counterpartPromisesOnlyFor(subject.memberId),
    ],
  } satisfies Prisma.AgentMemoryWhereInput;

  const [due, expiring] = yield* Effect.all(
    [
      db.agentMemory.findMany({
        where: {
          ...readable,
          dueAt: { gte: start, lte: windowEnd(start, MEMORY_TIMELINE_DUE_WITHIN_DAYS) },
        },
        select: TIMELINE_SELECT,
        orderBy: [{ dueAt: "asc" }, { id: "asc" }],
        take: MEMORY_TIMELINE_LIMIT,
      }),
      db.agentMemory.findMany({
        where: {
          ...readable,
          salience: "core",
          validUntil: {
            gte: start,
            lte: windowEnd(start, MEMORY_TIMELINE_EXPIRING_WITHIN_DAYS),
          },
        },
        select: TIMELINE_SELECT,
        orderBy: [{ validUntil: "asc" }, { id: "asc" }],
        take: MEMORY_TIMELINE_LIMIT,
      }),
    ],
    { concurrency: "unbounded" },
  );

  return {
    due: entries(due, (row) => row.dueAt),
    expiring: entries(expiring, (row) => row.validUntil),
  };
});
