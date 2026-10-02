import type { TranscriptRows } from "@reintersect/database/agentTranscript";
import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Schema } from "effect";
import { builder } from "#builder";
import { StoredJsonValue } from "./messageParts.ts";

interface AssistantMessageColumnsOptions {
  readonly message: { readonly id: string; readonly metadata: ReadonlyJSONValue };
  readonly rows: TranscriptRows;
}

export const assistantMessageColumns = ({
  message: { id, metadata },
  rows,
}: AssistantMessageColumnsOptions) => ({
  message: { id, role: "assistant" as const, parts: [], metadata },
  persistedSteps: rows.message.persistedSteps,
  persistedParts: rows.message.persistedParts,
  transcriptSummary: Schema.decodeUnknownSync(StoredJsonValue)(rows.message.transcriptSummary),
  schemaVersion: rows.message.schemaVersion,
});

interface UpsertTranscriptRowsOptions {
  readonly rows: TranscriptRows;
  readonly now: number;
}

export const upsertTranscriptRows = Effect.fn("ai.transcript.upsertRows")(function* ({
  rows,
  now,
}: UpsertTranscriptRowsOptions) {
  const tx = yield* TransactionService;

  yield* Effect.forEach(
    rows.segments,
    ({ part, summary, ...segment }) =>
      Effect.gen(function* () {
        const stored = yield* Effect.all({
          part: Schema.decodeUnknown(StoredJsonValue)(part),
          summary: Schema.decodeUnknown(StoredJsonValue)(summary),
        }).pipe(Effect.orDie);

        yield* tx.mutate.memberAgentConversationAssistantSegment.upsert({
          ...segment,
          ...stored,
          createdAt: now,
          updatedAt: now,
        });
      }),
    { discard: true },
  );
  yield* Effect.forEach(
    rows.events,
    (event) => tx.mutate.memberAgentConversationEvent.upsert(event),
    { discard: true },
  );
  yield* Effect.forEach(
    rows.items,
    ({ preview, ...item }) =>
      Effect.gen(function* () {
        const storedPreview = yield* Schema.decodeUnknown(StoredJsonValue)(preview).pipe(
          Effect.orDie,
        );

        yield* tx.mutate.memberAgentConversationAssistantItem.upsert({
          ...item,
          preview: storedPreview,
        });
      }),
    { discard: true },
  );
  yield* Effect.forEach(
    rows.details,
    ({ part, ...detail }) =>
      Effect.gen(function* () {
        const storedPart = yield* Schema.decodeUnknown(StoredJsonValue)(part).pipe(Effect.orDie);

        yield* tx.mutate.memberAgentConversationAssistantItemDetail.upsert({
          ...detail,
          part: storedPart,
        });
      }),
    { discard: true },
  );
});

interface DeleteTurnTranscriptOptions {
  readonly eventId: string;
  readonly messageId: string;
}

export const deleteTurnTranscript = Effect.fn("ai.transcript.deleteTurn")(function* ({
  eventId,
  messageId,
}: DeleteTurnTranscriptOptions) {
  const tx = yield* TransactionService;

  const items = yield* tx.run(
    builder.memberAgentConversationAssistantItem.where("assistantMessageId", "=", messageId),
  );
  const children = yield* tx.run(
    builder.memberAgentConversationEvent.where("parentId", "=", eventId),
  );
  const segments = yield* tx.run(
    builder.memberAgentConversationAssistantSegment.where("assistantMessageId", "=", messageId),
  );
  const deleteCascadedRows = Effect.all(
    [
      Effect.forEach(
        items,
        ({ id }) => tx.mutate.memberAgentConversationAssistantItemDetail.delete({ itemId: id }),
        { discard: true },
      ),
      Effect.forEach(children, ({ id }) => tx.mutate.memberAgentConversationEvent.delete({ id }), {
        discard: true,
      }),
    ],
    { discard: true },
  );

  yield* Effect.unless(deleteCascadedRows, () => tx.location === "server");
  yield* Effect.forEach(
    items,
    ({ id }) => tx.mutate.memberAgentConversationAssistantItem.delete({ id }),
    { discard: true },
  );
  yield* Effect.forEach(
    segments,
    ({ id }) => tx.mutate.memberAgentConversationAssistantSegment.delete({ id }),
    { discard: true },
  );
});
