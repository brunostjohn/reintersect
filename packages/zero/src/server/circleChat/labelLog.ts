import type {
  ProactiveFeedbackLogEntry,
  ReactionRemovalLogEntry,
} from "#mutations/circleChat/types";
import { createId } from "@paralleldrive/cuid2";
import { Array, Effect } from "effect";
import { ServerDbTransaction } from "#server/circleChat/dbTransaction";

const INSERT_REACTION_REMOVALS_SQL = `
  INSERT INTO "CommentReactionRemoval" (
    "id", "teamId", "commentId", "reactionId", "emoji", "anchor", "reactorMemberId",
    "reactorActorId", "removedByMemberId", "source", "reactedAt", "removedAt"
  )
  SELECT
    entry."id", entry."teamId", entry."commentId", entry."reactionId", entry."emoji",
    entry."anchor", entry."reactorMemberId", entry."reactorActorId", entry."removedByMemberId",
    'person', entry."reactedAt"::timestamp(3), (now() AT TIME ZONE 'UTC')
  FROM jsonb_to_recordset($1::jsonb) AS entry(
    "id" text, "teamId" text, "commentId" text, "reactionId" text, "emoji" text, "anchor" jsonb,
    "reactorMemberId" text, "reactorActorId" text, "removedByMemberId" text, "reactedAt" text
  )
`;

const INSERT_PROACTIVE_FEEDBACK_SQL = `
  INSERT INTO "ProactiveFeedbackEvent" (
    "id", "teamId", "proactiveMessageId", "proactiveId", "messageId", "kind", "postId",
    "memberId", "feedback", "dismissed", "createdAt"
  )
  VALUES (
    $1, $2, $3, $3, $4, $5::"ProactiveCase", $6, $7, $8::"ProactiveFeedback", $9,
    (now() AT TIME ZONE 'UTC')
  )
`;

export const writeReactionRemovals = Effect.fn("circleChat.writeReactionRemovals")(function* (
  entries: ReadonlyArray<ReactionRemovalLogEntry>,
) {
  const db = yield* ServerDbTransaction;

  if (!Array.isNonEmptyReadonlyArray(entries)) return;

  const rows = Array.map(entries, ({ reactedAt, anchor, ...entry }) => ({
    ...entry,
    id: createId(),
    anchor: anchor ?? null,
    reactedAt: new Date(reactedAt).toISOString(),
  }));

  yield* db.query(INSERT_REACTION_REMOVALS_SQL, [JSON.stringify(rows)]);
});

export const writeProactiveFeedback = Effect.fn("circleChat.writeProactiveFeedback")(function* (
  entry: ProactiveFeedbackLogEntry,
) {
  const db = yield* ServerDbTransaction;

  yield* db.query(INSERT_PROACTIVE_FEEDBACK_SQL, [
    createId(),
    entry.teamId,
    entry.proactiveId,
    entry.messageId,
    entry.kind,
    entry.postId,
    entry.memberId,
    entry.feedback,
    entry.dismissed,
  ]);
});
