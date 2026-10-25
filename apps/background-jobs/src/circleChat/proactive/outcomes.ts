import type { ProactiveFeedback, ProactiveOutcome } from "@reintersect/database/generatedClient";
import type { ProactiveLane } from "@reintersect/effect/schema";
import type { ProactivePostEntry } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { CircleAgentOriginSchema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, HashMap, HashSet, Option, Schema } from "effect";
import { isOverlapOpening, isUncountedNote } from "./budgets.ts";

export const PROACTIVE_OUTCOME_BATCH_SIZE = 200;

const PROACTIVE_OUTCOME_MIN_AGE = Duration.hours(1);

const PROACTIVE_OUTCOME_MAX_AGE = Duration.days(3);

const PROACTIVE_IGNORED_AFTER = Duration.hours(24);

const PROACTIVE_REPLY_WINDOW = Duration.hours(2);

const PROACTIVE_BURST_TAIL = Duration.minutes(2);

const NOTE_SELECT = {
  id: true,
  teamId: true,
  messageId: true,
  turnId: true,
  kind: true,
  postId: true,
  mentionedMemberIds: true,
  dismissedAt: true,
  feedback: true,
  createdAt: true,
  team: { select: { orgId: true } },
} satisfies Prisma.ProactiveMessageSelect;

const SignalRowSchema = Schema.Struct({
  id: Schema.String,
  ran: Schema.Boolean,
  answered: Schema.Boolean,
  spoke: Schema.Boolean,
  mentionedSpoke: Schema.Boolean,
  repliedSoon: Schema.Boolean,
});

type NoteSignals = Omit<typeof SignalRowSchema.Type, "id">;

const ClaimedRowsSchema = Schema.Array(Schema.Struct({ id: Schema.String }));

interface ScoringNote extends ProactivePostEntry {
  readonly id: string;
  readonly orgId: string;
  readonly turnId: Option.Option<string>;
  readonly dismissed: boolean;
  readonly feedback: Option.Option<ProactiveFeedback>;
}

interface OutcomeEvidence {
  readonly note: ScoringNote;
  readonly signals: NoteSignals;
  readonly nowMs: number;
}

const OUTCOME_RULES: ReadonlyArray<
  readonly [ProactiveOutcome, (evidence: OutcomeEvidence) => boolean]
> = [
  ["dismissed", ({ note }) => note.dismissed || Option.contains(note.feedback, "unhelpful")],
  [
    "acted",
    ({ note, signals }) =>
      Option.contains(note.feedback, "helpful") ||
      signals.ran ||
      signals.answered ||
      (isOverlapOpening(note) && signals.spoke),
  ],
  ["replied", ({ signals }) => signals.mentionedSpoke || signals.repliedSoon],
  ["ignored", ({ note, nowMs }) => nowMs - note.atMs >= Duration.toMillis(PROACTIVE_IGNORED_AFTER)],
];

const proactiveOutcome = (evidence: OutcomeEvidence) =>
  Option.map(
    Array.findFirst(OUTCOME_RULES, ([, holds]) => holds(evidence)),
    ([outcome]) => outcome,
  );

const intervalOf = (duration: Duration.Duration) => `${Duration.toMillis(duration)} milliseconds`;

const PERSON_MESSAGE = Prisma.sql`
  FROM "TeamMessageBoardPostComment" AS message
  JOIN "Actor" AS author ON author."id" = message."authorId" AND author."kind" = 'member'
    AND message."uploadStaged" = false
`;

const loadSignals = Effect.fn("circleChat.proactive.outcomes.signals")(function* (
  ids: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, NoteSignals>();

  const rows = yield* db
    .$queryRaw(Prisma.sql`
      SELECT
        note."id",
        EXISTS (
          SELECT 1 FROM "MemberAgentConversation" AS run
          WHERE run."initiatedFromPostId" = note."postId"
            AND run."purpose" = 'execute'
            AND run."createdAt" > note."createdAt"
        ) AS "ran",
        EXISTS (
          SELECT 1 ${PERSON_MESSAGE}
          WHERE message."replyToMessageId" = note."messageId"
        ) AS "answered",
        EXISTS (
          SELECT 1 ${PERSON_MESSAGE}
          WHERE message."postId" = note."postId" AND message."createdAt" > note."createdAt"
        ) AS "spoke",
        EXISTS (
          SELECT 1 ${PERSON_MESSAGE}
          WHERE message."postId" = note."postId"
            AND message."createdAt" > note."createdAt"
            AND author."memberId" = ANY(note."mentionedMemberIds")
        ) AS "mentionedSpoke",
        EXISTS (
          SELECT 1 ${PERSON_MESSAGE}
          WHERE message."postId" = note."postId"
            AND message."createdAt" > note."createdAt"
            AND message."createdAt" <= note."createdAt" + ${intervalOf(PROACTIVE_REPLY_WINDOW)}::interval
            AND (
              message."authorId" IS DISTINCT FROM anchor."authorId"
              OR message."createdAt" > note."createdAt" + ${intervalOf(PROACTIVE_BURST_TAIL)}::interval
            )
        ) AS "repliedSoon"
      FROM "ProactiveMessage" AS note
      LEFT JOIN "TeamMessageBoardPostComment" AS anchor ON anchor."id" = note."anchorMessageId"
      WHERE note."id" = ANY(${ids}::text[])
    `)
    .pipe(
      Effect.flatMap((result) =>
        Schema.decodeUnknown(Schema.Array(SignalRowSchema))(result).pipe(Effect.orDie),
      ),
    );

  return HashMap.fromIterable(Array.map(rows, ({ id, ...signals }) => [id, signals] as const));
});

const loadTurnLanes = Effect.fn("circleChat.proactive.outcomes.lanes")(function* (
  notes: ReadonlyArray<ScoringNote>,
) {
  const db = yield* PrismaService;

  const turnIds = Array.dedupe(Array.getSomes(Array.map(notes, ({ turnId }) => turnId)));

  if (!Array.isNonEmptyReadonlyArray(turnIds)) return HashMap.empty<string, ProactiveLane>();

  const turns = yield* db.circleAgentTurn.findMany({
    where: { id: { in: turnIds } },
    select: { id: true, origin: true },
  });

  return HashMap.fromIterable(
    Array.filterMap(turns, ({ id, origin }) =>
      Option.flatMap(Schema.decodeUnknownOption(CircleAgentOriginSchema)(origin), (decoded) =>
        decoded._tag === "Proactive" ? Option.some([id, decoded.lane] as const) : Option.none(),
      ),
    ),
  );
});

interface LaneOptions {
  readonly note: ScoringNote;
  readonly lanes: HashMap.HashMap<string, ProactiveLane>;
}

const laneOf = ({ note, lanes }: LaneOptions) =>
  note.kind === "overlap"
    ? ("overlap" as const)
    : Option.getOrElse(
        Option.flatMap(note.turnId, (id) => HashMap.get(lanes, id)),
        () => "sweep" as const,
      );

interface Score {
  readonly note: ScoringNote;
  readonly outcome: Option.Option<ProactiveOutcome>;
}

interface WriteScoresOptions {
  readonly scores: ReadonlyArray<Score>;
  readonly nowMs: number;
}

const writeScores = Effect.fn("circleChat.proactive.outcomes.write")(function* ({
  scores,
  nowMs,
}: WriteScoresOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(scores)) return HashSet.empty<string>();

  const scoredAt = new Date(nowMs).toISOString();
  const entries = Array.map(scores, ({ note, outcome }) => ({
    id: note.id,
    outcome: Option.getOrNull(outcome),
    eventId: createId(),
  }));

  const claimed = yield* db
    .$queryRaw(Prisma.sql`
      WITH scored AS (
        UPDATE "ProactiveMessage" AS note
        SET "outcome" = score."outcome"::"ProactiveOutcome", "scoredAt" = ${scoredAt}::timestamp(3)
        FROM jsonb_to_recordset(${JSON.stringify(entries)}::jsonb)
          AS score("id" text, "outcome" text, "eventId" text)
        WHERE note."id" = score."id" AND note."scoredAt" IS NULL
        RETURNING note."id", note."teamId", note."messageId", note."kind", note."postId",
          note."outcome", score."eventId"
      ), logged AS (
        INSERT INTO "ProactiveFeedbackEvent" (
          "id", "teamId", "proactiveMessageId", "proactiveId", "messageId", "kind", "postId",
          "memberId", "feedback", "signal", "dismissed", "createdAt"
        )
        SELECT
          scored."eventId", scored."teamId", scored."id", scored."id", scored."messageId",
          scored."kind", scored."postId", NULL, NULL, scored."outcome"::text::"ProactiveSignal",
          scored."outcome" = 'dismissed', ${scoredAt}::timestamp(3)
        FROM scored
        WHERE scored."outcome" IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM "ProactiveFeedbackEvent" AS event
            WHERE event."proactiveMessageId" = scored."id"
              AND event."memberId" IS NULL
              AND event."signal" IS NOT NULL
          )
      )
      SELECT scored."id" FROM scored
    `)
    .pipe(
      Effect.flatMap((result) =>
        Schema.decodeUnknown(ClaimedRowsSchema)(result).pipe(Effect.orDie),
      ),
    );

  return HashSet.fromIterable(Array.map(claimed, ({ id }) => id));
});

interface BatchOptions {
  readonly cursor: Option.Option<string>;
  readonly nowMs: number;
}

const scoreBatch = Effect.fn("circleChat.proactive.outcomes.batch")(function* ({
  cursor,
  nowMs,
}: BatchOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const rows = yield* db.proactiveMessage.findMany({
    where: {
      id: Option.getOrUndefined(Option.map(cursor, (gt) => ({ gt }))),
      scoredAt: null,
      createdAt: {
        gte: new Date(nowMs - Duration.toMillis(PROACTIVE_OUTCOME_MAX_AGE)),
        lte: new Date(nowMs - Duration.toMillis(PROACTIVE_OUTCOME_MIN_AGE)),
      },
    },
    orderBy: { id: "asc" },
    take: PROACTIVE_OUTCOME_BATCH_SIZE,
    select: NOTE_SELECT,
  });
  const notes = Array.map(rows, (row) => ({
    id: row.id,
    orgId: row.team.orgId,
    teamId: row.teamId,
    postId: Option.fromNullable(row.postId),
    messageId: row.messageId,
    kind: row.kind,
    mentionedMemberIds: row.mentionedMemberIds,
    atMs: row.createdAt.getTime(),
    turnId: Option.fromNullable(row.turnId),
    dismissed: row.dismissedAt !== null,
    feedback: Option.fromNullable(row.feedback),
  }));
  const [pointers, spoken] = Array.partition(notes, (note) => !isUncountedNote(note));

  const signals = yield* loadSignals(Array.map(spoken, ({ id }) => id));
  const lanes = yield* loadTurnLanes(spoken);
  const outcomes = Array.filterMap(spoken, (note) =>
    Option.flatMap(HashMap.get(signals, note.id), (noteSignals) =>
      Option.map(proactiveOutcome({ note, signals: noteSignals, nowMs }), (outcome) => ({
        note,
        outcome,
      })),
    ),
  );

  const claimed = yield* writeScores({
    scores: [
      ...Array.map(pointers, (note) => ({ note, outcome: Option.none<ProactiveOutcome>() })),
      ...Array.map(outcomes, ({ note, outcome }) => ({ note, outcome: Option.some(outcome) })),
    ],
    nowMs,
  });

  yield* Effect.forEach(
    Array.filter(outcomes, ({ note }) => HashSet.has(claimed, note.id)),
    ({ note, outcome }) =>
      analytics
        .forAgent({ orgId: note.orgId, circleId: note.teamId })
        .capture("circle_chat_proactive_scored", {
          proactive_id: note.id,
          proactive_case: note.kind,
          lane: laneOf({ note, lanes }),
          outcome,
          mention_count: note.mentionedMemberIds.length,
          $insert_id: `proactive-scored-${note.id}`,
        }),
    { discard: true },
  );
  yield* Effect.annotateCurrentSpan({
    "circle_chat.proactive.outcomes.read": rows.length,
    "circle_chat.proactive.outcomes.claimed": HashSet.size(claimed),
  });

  return {
    cursor: Option.map(Array.last(rows), ({ id }) => id),
    done: rows.length < PROACTIVE_OUTCOME_BATCH_SIZE,
    scored: HashSet.size(claimed),
  };
});

export const scoreProactiveOutcomes = Effect.gen(function* () {
  const nowMs = yield* Clock.currentTimeMillis;

  const result = yield* Effect.iterate(
    { cursor: Option.none<string>(), done: false, scored: 0 },
    {
      while: ({ done }) => !done,
      body: ({ cursor, scored }) =>
        Effect.map(scoreBatch({ cursor, nowMs }), (batch) => ({
          ...batch,
          scored: scored + batch.scored,
        })),
    },
  );

  yield* Effect.annotateCurrentSpan({ "circle_chat.proactive.outcomes.scored": result.scored });

  return result.scored;
}).pipe(Effect.withSpan("circleChat.proactive.outcomes"));
