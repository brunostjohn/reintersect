import type { CardRefreshResult } from "#circleChat/cards/types";
import type { CircleScope } from "#circleChat/types";
import { QUIET_AFTER } from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Duration, Effect, Option, Schema } from "effect";
import { advanceImportedPostMemoryCursor } from "#chatImport/memoryCursor";
import { applyCardChanges } from "#circleChat/cards/apply";
import { runLineRetry } from "#circleChat/cards/lineRetry";
import { loadCardState } from "#circleChat/cards/load";
import { statusCauseOf } from "#circleChat/cards/provenance";
import { runCardRefresh } from "#circleChat/cards/refresh";
import { machinePhaseChange, statusChangeFor } from "#circleChat/cards/status";
import { UNPRICED_CALL_USD } from "#circleChat/constants";
import { SETTLED_WAKE_MARGIN } from "#circleChat/jobs/windows";
import { CircleChatScheduling } from "#circleChat/scheduling";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { CircleChatNotificationScheduling } from "#notifications/circleChat/scheduling";

const SILENT_NOTIFICATIONS = CircleChatNotificationScheduling.of({
  statusChanged: () => Effect.void,
  flushLoopDigest: () => Effect.void,
});

const SILENT_CIRCLE_EVENTS = CircleChatScheduling.of({
  statusEvent: () => Effect.void,
  callTopics: () => Effect.void,
  agentTurn: () => Effect.void,
  appMessageFiled: () => Effect.void,
  appConversationUpdated: () => Effect.void,
  appConversationAgreed: () => Effect.void,
});

const TaskCosts = Schema.Array(Schema.Struct({ costUsd: Schema.Number }));

const loadRefreshCost = Effect.fn("chatImport.structure.loadRefreshCost")(function* (
  requestKeys: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT COALESCE(sum(
      COALESCE("costUsd"::float8, CASE WHEN "model" IS NOT NULL AND "output" IS NOT NULL THEN ${UNPRICED_CALL_USD}::float8 ELSE 0::float8 END)
    ), 0)::float8 AS "costUsd"
    FROM "CardTaskLog"
    WHERE "requestKey" = ANY(${[...requestKeys]}::text[])
  `);
  const costs = yield* Schema.decodeUnknown(TaskCosts)(rows).pipe(Effect.orDie);

  return Option.getOrElse(
    Option.map(Array.head(costs), ({ costUsd }) => costUsd),
    () => 0,
  );
});

const endsWithImportedHistory = Effect.fn("chatImport.structure.endsWithImportedHistory")(
  function* (postId: string) {
    const db = yield* PrismaService;

    const newest = yield* db.teamMessageBoardPostComment.findFirst({
      where: { ...PUBLISHED_COMMENT, postId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { chatArchiveMessage: { select: { id: true } } },
    });

    return newest !== null && newest.chatArchiveMessage !== null;
  },
);

interface QuietAsOfHistoryOptions {
  readonly circle: CircleScope;
  readonly postId: string;
  readonly requestKey: string;
  readonly nowMs: number;
}

const quietAsOfHistory = Effect.fn("chatImport.structure.quietAsOfHistory")(function* ({
  circle,
  postId,
  requestKey,
  nowMs,
}: QuietAsOfHistoryOptions) {
  const state = yield* loadCardState({ teamId: circle.teamId, postId });
  const quiet = Option.flatMap(state, (current) => {
    const quietAtMs = current.lastMessageAtMs + Duration.toMillis(QUIET_AFTER);

    return Option.map(
      Option.filter(
        statusChangeFor(current, { _tag: "Sweep", atMs: quietAtMs, engaged: true }),
        () => quietAtMs <= nowMs,
      ),
      (change) => ({ change, quietAtMs }),
    );
  });

  yield* Effect.transposeMapOption(quiet, ({ change, quietAtMs }) =>
    applyCardChanges({
      circle,
      requestKey: `${requestKey}:quiet`,
      authors: [],
      cardUpdates: [],
      phaseChange: Option.some(
        machinePhaseChange({
          postId,
          change,
          cause: statusCauseOf({ change, inferenceCause: "rules" }),
          provenance: Option.none(),
          evidenceAtMs: quietAtMs,
          circleStatusId: Option.none(),
          why: Option.none(),
          whyMessageId: Option.none(),
          evidenceMessageIds: [],
        }),
      ),
    }),
  );
});

interface BackdateStatusOptions {
  readonly postId: string;
  readonly since: Date;
}

const backdateStatus = Effect.fn("chatImport.structure.backdateStatus")(function* ({
  postId,
  since,
}: BackdateStatusOptions) {
  const db = yield* PrismaService;

  yield* db.$executeRaw(Prisma.sql`
    UPDATE "ConversationStatusChange"
    SET "createdAt" = "evidenceAt"
    WHERE "postId" = ${postId}
      AND "source" = 'machine'
      AND "createdAt" >= ${since}
      AND "evidenceAt" < "createdAt"
  `);
  yield* db.$executeRaw(Prisma.sql`
    UPDATE "ConversationCard" AS card
    SET "phaseChangedAt" = LEAST(card."phaseChangedAt", latest."at"),
      "agreedAt" = CASE
        WHEN card."agreedAt" >= ${since} THEN COALESCE(agreed."at", card."agreedAt")
        ELSE card."agreedAt"
      END
    FROM (
      SELECT max("createdAt") AS "at" FROM "ConversationStatusChange" WHERE "postId" = ${postId}
    ) AS latest,
    (
      SELECT max("createdAt") AS "at"
      FROM "ConversationStatusChange"
      WHERE "postId" = ${postId} AND "toPhase" = 'agreed'
    ) AS agreed
    WHERE card."id" = ${postId}
      AND card."phaseSource" = 'machine'
      AND card."phaseChangedAt" >= ${since}
      AND latest."at" IS NOT NULL
  `);
});

const dismissAgreedNudges = Effect.fn("chatImport.structure.dismissAgreedNudges")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const card = yield* db.conversationCard.findUnique({
    where: { id: postId },
    select: {
      phase: true,
      members: { where: { participant: true }, select: { memberId: true } },
    },
  });

  if (card === null || card.phase !== "agreed" || card.members.length === 0) return;

  yield* db.memberConversationNudgeDismissal.createMany({
    data: Array.map(card.members, ({ memberId }) => ({
      memberId,
      postId,
      nudge: "agreed" as const,
    })),
    skipDuplicates: true,
  });
});

type RefreshedCard = Extract<CardRefreshResult, { _tag: "Refreshed" }>;

const asRefreshed = (result: CardRefreshResult) =>
  result._tag === "Refreshed" ? Option.some<RefreshedCard>(result) : Option.none<RefreshedCard>();

interface RefreshImportedCardOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly requestKey: string;
}

const refreshImportedCard = Effect.fn("chatImport.structure.refreshCard")(function* ({
  teamId,
  postId,
  requestKey,
}: RefreshImportedCardOptions) {
  const refreshed = asRefreshed(yield* runCardRefresh({ teamId, postId, requestKey }));
  const retryKey = `${requestKey}:line-retry`;

  yield* Effect.transposeMapOption(
    Option.flatMap(refreshed, ({ revision, lineRetryAtMs }) => Option.as(lineRetryAtMs, revision)),
    (revision) => runLineRetry({ teamId, postId, revision, requestKey: retryKey }),
  );

  return {
    costUsd: yield* loadRefreshCost([requestKey, retryKey]),
    wakeAtMs: Option.map(
      Option.flatMap(refreshed, ({ deferredAskAtMs }) => deferredAskAtMs),
      (atMs) => atMs + Duration.toMillis(SETTLED_WAKE_MARGIN),
    ),
  };
});

const NOT_REFRESHED = { costUsd: 0, wakeAtMs: Option.none<number>() };

export interface SettleImportedCardOptions {
  readonly circle: CircleScope;
  readonly postId: string;
  readonly requestKey: string;
  readonly refresh: boolean;
}

export const settleImportedCard = Effect.fn("chatImport.structure.settleCard")(
  function* ({ circle, postId, requestKey, refresh }: SettleImportedCardOptions) {
    const nowMs = yield* Clock.currentTimeMillis;

    const refreshed = yield* Effect.if(refresh, {
      onTrue: () => refreshImportedCard({ teamId: circle.teamId, postId, requestKey }),
      onFalse: () => Effect.succeed(NOT_REFRESHED),
    });
    const history = yield* endsWithImportedHistory(postId);

    yield* advanceImportedPostMemoryCursor(postId);
    yield* Effect.annotateCurrentSpan({
      "chat_import.structure.card_refreshed": refresh,
      "chat_import.structure.card_history": history,
      "chat_import.structure.card_wake": Option.isSome(refreshed.wakeAtMs),
    });

    if (!history) return refreshed;

    yield* quietAsOfHistory({ circle, postId, requestKey, nowMs });
    yield* backdateStatus({ postId, since: new Date(nowMs) });
    yield* dismissAgreedNudges(postId);

    return refreshed;
  },
  (effect) =>
    effect.pipe(
      Effect.provideService(CircleChatNotificationScheduling, SILENT_NOTIFICATIONS),
      Effect.provideService(CircleChatScheduling, SILENT_CIRCLE_EVENTS),
    ),
);
