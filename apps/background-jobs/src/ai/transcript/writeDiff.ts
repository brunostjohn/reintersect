import type { TranscriptRowDiff, WriteTranscriptDiffOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { storedItemDetail } from "@reintersect/database/agentTranscript";
import {
  toPrismaDetailUpdate,
  toPrismaItemUpdate,
  toPrismaOutputUpsert,
  toPrismaSegmentUpdate,
} from "@reintersect/database/agentTranscript/prisma";
import { Array, Effect, Match, Option } from "effect";
import { createTranscriptRows } from "./createRows";

const OPEN_MESSAGE = { completedAt: null };

export const diffCounts = ({
  create,
  update,
  removeSegmentIds,
  removeItemIds,
}: TranscriptRowDiff) => ({
  created: create.segments.length + create.items.length + create.details.length,
  updated: update.segments.length + update.items.length + update.details.length,
  removed: removeSegmentIds.length + removeItemIds.length,
});

export const writeTranscriptDiff = Effect.fn("ai.transcript.writeDiff")(function* ({
  conversationId,
  messageId,
  diff,
  messageColumns,
  messageWrite,
  reopen,
}: WriteTranscriptDiffOptions) {
  const db = yield* PrismaService;

  const { create, update, removeSegmentIds, removeItemIds } = diff;
  const counts = diffCounts(diff);
  const message = Match.value(messageWrite).pipe(
    Match.tagsExhaustive({
      Step: ({ shell }) => ({
        where: OPEN_MESSAGE,
        data: Option.match(Option.fromNullable(shell), {
          onNone: () => ({}),
          onSome: (stepShell) => ({ message: stepShell }),
        }),
      }),
      Seal: ({ shell, completedAt }) => ({
        where: OPEN_MESSAGE,
        data: { message: shell, completedAt },
      }),
      Revise: () => ({ where: {}, data: {} }),
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "chat.message_id": messageId,
    "transcript.created": counts.created,
    "transcript.updated": counts.updated,
    "transcript.removed": counts.removed,
  });

  yield* createTranscriptRows(create);
  yield* Effect.forEach(
    update.segments,
    (row) =>
      db.memberAgentConversationAssistantSegment.update({
        select: { id: true },
        where: { id: row.id },
        data: toPrismaSegmentUpdate(row),
      }),
    { discard: true },
  );
  yield* Effect.forEach(
    update.items,
    (row) =>
      db.memberAgentConversationAssistantItem.update({
        select: { id: true },
        where: { id: row.id },
        data: toPrismaItemUpdate(row),
      }),
    { discard: true },
  );
  yield* Effect.forEach(
    Array.map(update.details, storedItemDetail),
    ({ detail, output }) =>
      db.memberAgentConversationAssistantItemDetail
        .update({
          select: { itemId: true },
          where: { itemId: detail.itemId },
          data: toPrismaDetailUpdate(detail),
        })
        .pipe(
          Effect.zipRight(
            Effect.transposeMapOption(output, (row) =>
              db.memberAgentConversationAssistantItemOutput.upsert(toPrismaOutputUpsert(row)),
            ),
          ),
        ),
    { discard: true },
  );

  yield* Effect.when(
    db.memberAgentConversationAssistantSegment.deleteMany({
      where: { id: { in: removeSegmentIds }, assistantMessageId: messageId },
    }),
    () => Array.isNonEmptyReadonlyArray(removeSegmentIds),
  );
  yield* Effect.when(
    db.memberAgentConversationAssistantItem.deleteMany({
      where: { id: { in: removeItemIds }, assistantMessageId: messageId },
    }),
    () => Array.isNonEmptyReadonlyArray(removeItemIds),
  );

  yield* db.memberAgentConversationAssistantMessage.updateMany({
    where: { id: messageId, conversationId, ...(reopen ? {} : message.where) },
    data: { ...messageColumns, ...(reopen ? OPEN_MESSAGE : {}), ...message.data },
  });
});
