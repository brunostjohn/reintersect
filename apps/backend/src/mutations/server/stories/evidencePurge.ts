import type {
  CircleEvidenceLookup,
  EditedTurnLookup,
  RegeneratedTurnLookup,
  RequestEvidencePurgeRequest,
  StoryEvidenceRef,
  StoryEvidenceRefKind,
} from "#mutations/server/stories/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { ServerDbTransaction } from "@reintersect/zero/server";
import { Array, Effect, Option, Schema } from "effect";
import { StoryScheduler } from "#mutations/server/stories/scheduler";

const AGENT_CHAT_ANSWER_IDS_SQL = `
  SELECT answer."id"
  FROM "MemberAgentConversationAssistantMessage" AS answer
  WHERE answer."conversationId" = $1
`;

const CITED_CIRCLE_REFS_SQL = `
  SELECT DISTINCT citation."refKind" AS "kind", citation."refId" AS "id"
  FROM "StoryCitation" AS citation
  WHERE citation."organizationId" = $1
    AND (
      (
        citation."refKind" = 'conversation'
        AND EXISTS (
          SELECT 1
          FROM "TeamMessageBoardPost" AS post
          WHERE post."id" = citation."refId" AND post."teamId" = $2
        )
      )
      OR (
        citation."refKind" = 'chatMessage'
        AND EXISTS (
          SELECT 1
          FROM "TeamMessageBoardPostComment" AS message
          LEFT JOIN "TeamMessageBoardPost" AS post ON post."id" = message."postId"
          WHERE message."id" = citation."refId"
            AND (message."teamId" = $2 OR post."teamId" = $2)
        )
      )
      OR (
        citation."refKind" = 'call'
        AND EXISTS (
          SELECT 1
          FROM "Call" AS recorded
          LEFT JOIN "TeamMessageBoardPost" AS post ON post."id" = recorded."postId"
          WHERE recorded."id" = citation."refId"
            AND (recorded."teamId" = $2 OR post."teamId" = $2)
        )
      )
      OR (
        citation."refKind" = 'decision'
        AND EXISTS (
          SELECT 1
          FROM "TeamMessageBoardPostDecision" AS decided
          JOIN "TeamMessageBoardPost" AS post ON post."id" = decided."postId"
          WHERE decided."id" = citation."refId" AND post."teamId" = $2
        )
      )
    )
`;

const POST_CASCADE_IDS_SQL = `
  SELECT 'call' AS "kind", recorded."id"
  FROM "Call" AS recorded
  WHERE recorded."postId" = $1
  UNION ALL
  SELECT 'decision' AS "kind", decided."id"
  FROM "TeamMessageBoardPostDecision" AS decided
  WHERE decided."postId" = $1
`;

const IdRowsSchema = Schema.Array(Schema.Struct({ id: Schema.String }));

const CircleRefRowsSchema = Schema.Array(
  Schema.Struct({
    kind: Schema.Literal("chatMessage", "conversation", "call", "decision"),
    id: Schema.String,
  }),
);

const PostCascadeRowsSchema = Schema.Array(
  Schema.Struct({ kind: Schema.Literal("call", "decision"), id: Schema.String }),
);

export const evidenceRefsOf = (kind: StoryEvidenceRefKind, ids: ReadonlyArray<string>) =>
  Array.map(ids, (id): StoryEvidenceRef => ({ kind, id }));

export const agentChatEvidenceRefs = Effect.fn("stories.evidencePurge.agentChatRefs")(function* (
  conversationId: string,
) {
  const db = yield* ServerDbTransaction;

  const rows = yield* db.query(AGENT_CHAT_ANSWER_IDS_SQL, [conversationId]);
  const answers = yield* Schema.decodeUnknown(IdRowsSchema)(rows).pipe(Effect.orDie);

  return [
    ...evidenceRefsOf("agentChat", [conversationId]),
    ...evidenceRefsOf(
      "agentMessage",
      Array.map(answers, ({ id }) => id),
    ),
  ];
});

export const circleEvidenceRefs = Effect.fn("stories.evidencePurge.circleRefs")(function* ({
  organizationId,
  teamId,
}: CircleEvidenceLookup) {
  const db = yield* ServerDbTransaction;

  const rows = yield* db.query(CITED_CIRCLE_REFS_SQL, [organizationId, teamId]);

  return yield* Schema.decodeUnknown(CircleRefRowsSchema)(rows).pipe(Effect.orDie);
});

export const postCascadeEvidenceRefs = Effect.fn("stories.evidencePurge.postCascadeRefs")(
  function* (postId: string) {
    const db = yield* ServerDbTransaction;

    const rows = yield* db.query(POST_CASCADE_IDS_SQL, [postId]);

    return yield* Schema.decodeUnknown(PostCascadeRowsSchema)(rows).pipe(Effect.orDie);
  },
);

export const regeneratedTurnEvidenceRefs = Effect.fn("stories.evidencePurge.regeneratedTurnRefs")(
  function* ({ conversationId, assistantMessageId }: RegeneratedTurnLookup) {
    const tx = yield* TransactionService;

    const event = yield* tx.run(
      builder.memberAgentConversationEvent
        .where("conversationId", "=", conversationId)
        .where("assistantMessageId", "=", assistantMessageId)
        .one(),
    );

    return evidenceRefsOf("agentMessage", [
      assistantMessageId,
      ...Option.toArray(Option.map(Option.fromNullable(event), ({ id }) => id)),
    ]);
  },
);

export const editedTurnEvidenceRefs = Effect.fn("stories.evidencePurge.editedTurnRefs")(function* ({
  conversationId,
  userMessageId,
}: EditedTurnLookup) {
  const tx = yield* TransactionService;

  const edited = yield* tx.run(
    builder.memberAgentConversationEvent
      .where("conversationId", "=", conversationId)
      .where("userMessageId", "=", userMessageId)
      .one(),
  );
  const trailing = yield* Effect.transposeMapOption(Option.fromNullable(edited), ({ sortPath }) =>
    tx.run(
      builder.memberAgentConversationEvent
        .where("conversationId", "=", conversationId)
        .where("parentId", "IS", null)
        .where("sortPath", ">", sortPath),
    ),
  );

  return evidenceRefsOf(
    "agentMessage",
    Option.match(trailing, {
      onNone: () => Array.empty<string>(),
      onSome: (events) =>
        Array.flatMap(events, ({ id, assistantMessageId }) => [
          id,
          ...Option.toArray(Option.fromNullable(assistantMessageId)),
        ]),
    }),
  );
});

export const deferEvidencePurge = ({ organizationId, refs }: RequestEvidencePurgeRequest) =>
  defer(
    Effect.flatMap(StoryScheduler, (scheduler) =>
      scheduler.requestEvidencePurge({ organizationId, refs }),
    ),
  ).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(refs)));
