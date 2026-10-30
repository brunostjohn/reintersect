import type { StoryPhaseMove, StoryStatusRow, StoryWhereStands } from "#stories/write/applyTypes";
import type { StoryOp } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import type { StoryWaitingPeople } from "#stories/write/waitingPeople";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { STORY_PHASE_RANK, StoryPhaseSchema } from "@reintersect/effect/schema";
import { Array, Data, DateTime, Effect, Equivalence, Match, Option, Schema } from "effect";
import { isImportedHistoryStory } from "#stories/provenance";
import { STORY_OPEN_PHASES } from "#stories/quiet/contract";
import { isQuietActivity, quietSince } from "#stories/quiet/decide";
import { citationRefs } from "#stories/write/nodes";
import { storyOpCites } from "#stories/write/ops";
import { factProblems } from "#stories/write/validate/facts";
import { priorityProblems } from "#stories/write/validate/priority";
import { NO_WAITING_PEOPLE } from "#stories/write/waitingPeople";

type SetStatus = Extract<StoryOp, { readonly kind: "SetStatus" }>;

export type StoryStatusDecision = Data.TaggedEnum<{
  Apply: {
    readonly row: StoryStatusRow;
    readonly next: StoryStatusRow;
    readonly whereStands: StoryWhereStands;
    readonly history: boolean;
  };
  Hold: { readonly reason: "personHolds" | "unsupported" };
}>;

export const StoryStatusDecision = Data.taggedEnum<StoryStatusDecision>();

export const STORY_WHERE_STANDS_MAX_SOURCES = 8;

export interface LockedStoryStatus extends StoryStatusRow {
  readonly activityAt: Date;
  readonly importedHistory: boolean;
}

const LockedStatusSchema = Schema.Array(
  Schema.Struct({
    phase: StoryPhaseSchema,
    phaseSource: Schema.Literal("machine", "person"),
    phaseChangedAt: Schema.DateFromSelf,
    waitingOnMemberIds: Schema.Array(Schema.String),
    waitingOnPersonIds: Schema.Array(Schema.String),
    waitingOnProbablePersonIds: Schema.Array(Schema.String),
    waitingOnLabel: Schema.NullOr(Schema.String),
    activityAt: Schema.DateFromSelf,
  }),
);

const sameIds = Array.getEquivalence(Equivalence.string);

const latestCitedAt = (ctx: StoryPassContext, op: SetStatus) =>
  DateTime.toDateUtc(
    Array.match(
      Array.filterMap(storyOpCites(op), (key) =>
        Option.map(Option.fromNullable(ctx.evidence.get(key)), ({ at }) => at),
      ),
      {
        onEmpty: () => ctx.now,
        onNonEmpty: (ats) => DateTime.min(Array.max(ats, DateTime.Order), ctx.now),
      },
    ),
  );

const laterOf = (left: Date, right: Date) => new Date(Math.max(left.getTime(), right.getTime()));

interface MovedAtOptions {
  readonly row: LockedStoryStatus;
  readonly citedAt: Date;
  readonly quiet: boolean;
  readonly now: DateTime.Utc;
}

const movedAt = ({ row, citedAt, quiet, now }: MovedAtOptions) =>
  Match.value({ history: row.importedHistory, quiet }).pipe(
    Match.when({ history: false }, () => DateTime.toDateUtc(now)),
    Match.when({ quiet: true }, () =>
      quietSince({
        phaseChangedAt: row.phaseChangedAt,
        activityAt: laterOf(row.activityAt, citedAt),
        nowMs: DateTime.toEpochMillis(now),
      }),
    ),
    Match.orElse(() => laterOf(row.phaseChangedAt, citedAt)),
  );

export interface DecideStatusOptions {
  readonly ctx: StoryPassContext;
  readonly index: number;
  readonly op: SetStatus;
  readonly row: LockedStoryStatus;
  readonly outside: StoryWaitingPeople;
}

export const decideStatus = ({ ctx, index, op, row, outside }: DecideStatusOptions) => {
  const at = [{ index, op }];
  const fresh = {
    ...ctx,
    status: {
      phase: row.phase,
      phaseSource: row.phaseSource,
      phaseChangedAt: DateTime.unsafeFromDate(row.phaseChangedAt),
    },
  };

  if (Array.isNonEmptyReadonlyArray(priorityProblems(fresh, at))) {
    return StoryStatusDecision.Hold({ reason: "personHolds" });
  }
  if (Array.isNonEmptyReadonlyArray(factProblems(fresh, at))) {
    return StoryStatusDecision.Hold({ reason: "unsupported" });
  }

  const citedAt = latestCitedAt(ctx, op);
  const quiet =
    row.importedHistory &&
    Array.contains(STORY_OPEN_PHASES, op.phase) &&
    isQuietActivity(laterOf(row.activityAt, citedAt), DateTime.toEpochMillis(ctx.now));
  const phase = quiet ? "quiet" : op.phase;
  const waiting = phase === "waiting";
  const waitingOnMemberIds = waiting ? Array.dedupe(op.waitingOn) : [];
  const people = waiting ? outside : NO_WAITING_PEOPLE;
  const moved =
    row.phase !== phase ||
    !sameIds(row.waitingOnMemberIds, waitingOnMemberIds) ||
    !sameIds(row.waitingOnPersonIds, people.personIds);

  return StoryStatusDecision.Apply({
    row,
    next: {
      phase,
      phaseSource: "machine",
      phaseChangedAt:
        row.phase === phase ? row.phaseChangedAt : movedAt({ row, citedAt, quiet, now: ctx.now }),
      waitingOnMemberIds,
      waitingOnPersonIds: people.personIds,
      waitingOnProbablePersonIds: people.probablePersonIds,
      waitingOnLabel: moved ? null : row.waitingOnLabel,
    },
    whereStands: Option.match(Option.fromNullable(op.whereStands), {
      onNone: () => ({ text: null, sources: [] }),
      onSome: ({ text, cite }) => ({
        text,
        sources: Array.take(citationRefs(ctx, cite), STORY_WHERE_STANDS_MAX_SOURCES),
      }),
    }),
    history: row.importedHistory,
  });
};

export const lockStoryStatus = Effect.fn("stories.write.lockStatus")(function* (storyId: string) {
  const db = yield* PrismaService;

  const locked = yield* db.$queryRaw(Prisma.sql`
    SELECT
      story."phase",
      story."phaseSource",
      story."phaseChangedAt",
      COALESCE(story."waitingOnMemberIds", ARRAY[]::text[]) AS "waitingOnMemberIds",
      COALESCE(story."waitingOnPersonIds", ARRAY[]::text[]) AS "waitingOnPersonIds",
      COALESCE(story."waitingOnProbablePersonIds", ARRAY[]::text[]) AS "waitingOnProbablePersonIds",
      story."waitingOnLabel",
      GREATEST(
        story."lastActivityAt",
        (
          SELECT max(held."lastActivityAt")
          FROM "StorySource" held
          WHERE held."storyId" = story."id" AND held."state" = 'active'
        )
      ) AS "activityAt"
    FROM "Story" story
    WHERE story."id" = ${storyId}
    FOR UPDATE OF story
  `);
  const rows = yield* Schema.decodeUnknown(LockedStatusSchema)(locked).pipe(Effect.orDie);

  return yield* Effect.transposeMapOption(Array.head(rows), (row) =>
    Effect.map(
      isImportedHistoryStory(storyId),
      (importedHistory): LockedStoryStatus => ({ ...row, importedHistory }),
    ),
  );
});

export interface WriteStatusOptions {
  readonly ctx: StoryPassContext;
  readonly op: SetStatus;
  readonly decision: Extract<StoryStatusDecision, { readonly _tag: "Apply" }>;
}

export const writeStatus = Effect.fn("stories.write.status")(function* ({
  ctx,
  op,
  decision: { row, next, whereStands, history },
}: WriteStatusOptions) {
  const db = yield* PrismaService;

  yield* db.story.update({
    where: { id: ctx.storyId },
    data: {
      phase: next.phase,
      phaseRank: STORY_PHASE_RANK[next.phase],
      phaseSource: next.phaseSource,
      phaseChangedAt: next.phaseChangedAt,
      waitingOnMemberIds: [...next.waitingOnMemberIds],
      waitingOnPersonIds: [...next.waitingOnPersonIds],
      waitingOnProbablePersonIds: [...next.waitingOnProbablePersonIds],
      waitingOnLabel: next.waitingOnLabel,
      whereStands: whereStands.text,
      whereStandsSources: [...whereStands.sources],
    },
  });

  const move = Option.liftPredicate(
    { from: row.phase, to: next.phase } satisfies StoryPhaseMove,
    ({ from, to }) => from !== to,
  );

  yield* Effect.transposeMapOption(move, ({ from, to }) =>
    db.storyPhaseChange.create({
      data: {
        storyId: ctx.storyId,
        phase: to,
        fromPhase: from,
        source: "machine",
        memberId: null,
        why: to === op.phase ? op.why : null,
        evidence: [...citationRefs(ctx, storyOpCites(op))],
        at: next.phaseChangedAt,
      },
    }),
  );

  return Option.filter(move, () => !history);
});
