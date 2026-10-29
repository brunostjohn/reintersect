import type { StoryPhaseMove, StoryStatusRow, StoryWhereStands } from "#stories/write/applyTypes";
import type { StoryOp } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import type { StoryWaitingPeople } from "#stories/write/waitingPeople";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { STORY_PHASE_RANK, StoryPhaseSchema } from "@reintersect/effect/schema";
import { Array, Data, DateTime, Effect, Equivalence, Option, Schema } from "effect";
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
  };
  Hold: { readonly reason: "personHolds" | "unsupported" };
}>;

export const StoryStatusDecision = Data.taggedEnum<StoryStatusDecision>();

export const STORY_WHERE_STANDS_MAX_SOURCES = 8;

const LockedStatusSchema = Schema.Array(
  Schema.Struct({
    phase: StoryPhaseSchema,
    phaseSource: Schema.Literal("machine", "person"),
    phaseChangedAt: Schema.DateFromSelf,
    waitingOnMemberIds: Schema.Array(Schema.String),
    waitingOnPersonIds: Schema.Array(Schema.String),
    waitingOnProbablePersonIds: Schema.Array(Schema.String),
    waitingOnLabel: Schema.NullOr(Schema.String),
  }),
);

const sameIds = Array.getEquivalence(Equivalence.string);

export interface DecideStatusOptions {
  readonly ctx: StoryPassContext;
  readonly index: number;
  readonly op: SetStatus;
  readonly row: StoryStatusRow;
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

  const waiting = op.phase === "waiting";
  const waitingOnMemberIds = waiting ? Array.dedupe(op.waitingOn) : [];
  const people = waiting ? outside : NO_WAITING_PEOPLE;
  const moved =
    row.phase !== op.phase ||
    !sameIds(row.waitingOnMemberIds, waitingOnMemberIds) ||
    !sameIds(row.waitingOnPersonIds, people.personIds);

  return StoryStatusDecision.Apply({
    row,
    next: {
      phase: op.phase,
      phaseSource: "machine",
      phaseChangedAt: row.phase === op.phase ? row.phaseChangedAt : DateTime.toDateUtc(ctx.now),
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
  });
};

export const lockStoryStatus = Effect.fn("stories.write.lockStatus")(function* (storyId: string) {
  const db = yield* PrismaService;

  const locked = yield* db.$queryRaw(Prisma.sql`
    SELECT
      "phase",
      "phaseSource",
      "phaseChangedAt",
      COALESCE("waitingOnMemberIds", ARRAY[]::text[]) AS "waitingOnMemberIds",
      COALESCE("waitingOnPersonIds", ARRAY[]::text[]) AS "waitingOnPersonIds",
      COALESCE("waitingOnProbablePersonIds", ARRAY[]::text[]) AS "waitingOnProbablePersonIds",
      "waitingOnLabel"
    FROM "Story"
    WHERE "id" = ${storyId}
    FOR UPDATE
  `);
  const rows = yield* Schema.decodeUnknown(LockedStatusSchema)(locked).pipe(Effect.orDie);

  return Array.head(rows);
});

export interface WriteStatusOptions {
  readonly ctx: StoryPassContext;
  readonly op: SetStatus;
  readonly decision: Extract<StoryStatusDecision, { readonly _tag: "Apply" }>;
}

export const writeStatus = Effect.fn("stories.write.status")(function* ({
  ctx,
  op,
  decision: { row, next, whereStands },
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
        why: op.why,
        evidence: [...citationRefs(ctx, storyOpCites(op))],
        at: next.phaseChangedAt,
      },
    }),
  );

  return move;
});
