import type { StoryUnitFeedCursor, StoryUnitKind } from "#stories/units/types";
import type { SweepWindowOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { storyEmbeddingModel } from "#stories/config";
import { StoryScheduling } from "#stories/scheduling";
import { embedUnits } from "#stories/themes/embed";
import { agentChatUnits } from "#stories/units/agentChat";
import { callUnits } from "#stories/units/call";
import { codingSessionUnits } from "#stories/units/codingSession";
import { conversationUnits } from "#stories/units/conversation";
import { dmWindowUnits } from "#stories/units/dm";
import { feedCursor } from "#stories/units/draft";
import { storyUnitTextHash } from "#stories/units/text";
import { STORY_UNIT_KINDS, StoryUnitFeedCursorSchema } from "#stories/units/types";
import { horizonCursor, saveSweepCursor } from "./cursors.ts";
import { dmPairOfRoom } from "./pairs.ts";
import { STORY_REPAIR_CURSOR_FEED } from "./types.ts";

export const STORY_SWEEP_REPAIR_LIMIT = 100;

const EMPTY_TEXT_HASH = storyUnitTextHash("");

const RepairRowsSchema = Schema.Array(
  Schema.Struct({
    sourceKey: Schema.String,
    kind: Schema.Literal(...STORY_UNIT_KINDS),
    sourceId: Schema.String,
    roomKey: Schema.String,
    textHash: Schema.String,
    missing: Schema.Boolean,
    startedAt: Schema.DateFromSelf,
    lastActivityAt: Schema.DateFromSelf,
  }),
);

const repairAfter = (cursor: Option.Option<StoryUnitFeedCursor>) =>
  Option.match(cursor, {
    onNone: () => Prisma.empty,
    onSome: ({ at, id }) => Prisma.sql`
      AND (
        unit."lastActivityAt" < to_timestamp(${at}::double precision / 1000.0) AT TIME ZONE 'UTC'
        OR (
          unit."lastActivityAt" = to_timestamp(${at}::double precision / 1000.0) AT TIME ZONE 'UTC'
          AND unit."sourceKey" > ${id}
        )
      )
    `,
  });

const loadRepairCursor = Effect.fn("stories.sweep.repair.cursor")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const stored = yield* db.storyUnitCursor.findUnique({
    where: { organizationId_feed: { organizationId, feed: STORY_REPAIR_CURSOR_FEED } },
    select: { cursor: true },
  });

  return Option.flatMap(Option.fromNullable(stored), ({ cursor }) =>
    Schema.decodeUnknownOption(StoryUnitFeedCursorSchema)(cursor),
  );
});

export const repairUnitEmbeddings = Effect.fn("stories.sweep.repair")(function* ({
  organizationId,
  horizonMs,
}: SweepWindowOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  const model = yield* storyEmbeddingModel;
  const after = yield* loadRepairCursor(organizationId);
  const rows = yield* db
    .$queryRaw(Prisma.sql`
      SELECT
        unit."sourceKey", unit."kind"::text AS "kind", unit."sourceId", unit."roomKey",
        unit."textHash", cardinality(unit."embedding") = 0 AS "missing", unit."startedAt",
        unit."lastActivityAt"
      FROM "StoryUnit" AS unit
      WHERE unit."organizationId" = ${organizationId}
        AND unit."eligible"
        AND unit."textHash" IS NOT NULL
        AND unit."textHash" <> ${EMPTY_TEXT_HASH}
        AND (cardinality(unit."embedding") = 0 OR unit."embeddingModel" IS DISTINCT FROM ${model})
        ${repairAfter(after)}
      ORDER BY unit."lastActivityAt" DESC, unit."sourceKey" ASC
      LIMIT ${STORY_SWEEP_REPAIR_LIMIT}
    `)
    .pipe(Effect.flatMap((raw) => Schema.decodeUnknown(RepairRowsSchema)(raw).pipe(Effect.orDie)));
  const advanceCursor = Option.match(
    Option.filter(Array.last(rows), () => rows.length === STORY_SWEEP_REPAIR_LIMIT),
    {
      onNone: () =>
        db.storyUnitCursor
          .deleteMany({ where: { organizationId, feed: STORY_REPAIR_CURSOR_FEED } })
          .pipe(
            Effect.when(() => Option.isSome(after)),
            Effect.asVoid,
          ),
      onSome: ({ lastActivityAt, sourceKey }) =>
        saveSweepCursor({
          organizationId,
          feed: STORY_REPAIR_CURSOR_FEED,
          cursor: { at: lastActivityAt.getTime(), id: sourceKey },
        }),
    },
  );

  if (!Array.isNonEmptyReadonlyArray(rows)) {
    yield* advanceCursor;

    return 0;
  }

  const idsOf = (kind: StoryUnitKind) =>
    Array.filterMap(rows, (row) => Option.liftPredicate(row.sourceId, () => row.kind === kind));
  const stored = HashMap.fromIterable(Array.map(rows, (row) => [row.sourceKey, row] as const));

  const reloaded = yield* Effect.all([
    conversationUnits({ organizationId, ids: idsOf("conversation") }),
    callUnits({ organizationId, ids: idsOf("call") }),
    agentChatUnits({ organizationId, ids: idsOf("agentChat") }),
    codingSessionUnits({ organizationId, ids: idsOf("codingSession") }),
    dmWindowUnits({
      organizationId,
      pairs: Array.filterMap(rows, ({ kind, roomKey, startedAt, sourceId }) =>
        Option.map(
          Option.flatMap(
            Option.liftPredicate(roomKey, () => kind === "dmWindow"),
            dmPairOfRoom,
          ),
          (pair) => ({ ...pair, from: feedCursor(startedAt, sourceId) }),
        ),
      ),
      through: horizonCursor(horizonMs),
    }).pipe(Effect.map(({ units }) => units)),
  ]);
  const texts = Array.filter(Array.flatten(reloaded), ({ draft, text }) =>
    Option.exists(
      HashMap.get(stored, draft.sourceKey),
      ({ textHash }) => textHash === draft.textHash && text !== "",
    ),
  );

  const embedded = yield* embedUnits({
    units: Array.map(rows, ({ sourceKey }) => ({
      sourceKey,
      eligible: true,
      needsEmbedding: true,
    })),
    texts,
  }).pipe(
    Effect.as(true),
    Effect.catchTag("EmbeddingError", () =>
      Effect.logWarning("Couldn't repair story unit embeddings; the next sweep retries", {
        organizationId,
        units: texts.length,
      }).pipe(Effect.as(false)),
    ),
  );

  yield* scheduling
    .assignUnits({
      organizationId,
      units: Array.filterMap(texts, ({ draft }) =>
        Option.map(
          Option.filter(HashMap.get(stored, draft.sourceKey), ({ missing }) => missing),
          () => ({ unitKey: draft.sourceKey, roomKey: draft.roomKey }),
        ),
      ),
    })
    .pipe(Effect.when(() => embedded));
  yield* advanceCursor;

  return embedded ? texts.length : 0;
});
