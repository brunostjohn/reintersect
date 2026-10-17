import type { TranscriptPart, TranscriptRows } from "@reintersect/database/agentTranscript";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { TransactionService } from "@reintersect/effect/clientServices";
import { builder } from "@reintersect/zero";
import { accessibleAgentConversationById, conversationTurnState } from "@reintersect/zero/helpers";
import {
  aiTranscriptUpgradeClientMutators,
  assistantMessageColumns,
  MAX_TRANSCRIPT_UPGRADES,
  StoredJsonValue,
  UpgradeTranscriptsArgsSchema,
  upsertTranscriptRows,
} from "@reintersect/zero/mutations";
import { Clock, Effect, Option, Predicate, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

const LEGACY_SCHEMA_VERSION = 1;

export const MAX_TRANSCRIPT_UPGRADE_ROWS = 5000;

const TextualPartType = Schema.Literal("text", "reasoning");

const StoredTranscriptPart = Schema.declare(
  (value): value is TranscriptPart =>
    Predicate.hasProperty(value, "type") &&
    (!Schema.is(TextualPartType)(value.type) ||
      (Predicate.hasProperty(value, "text") && Predicate.isString(value.text))),
  { identifier: "StoredTranscriptPart" },
);

const LegacyAssistantMessage = Schema.Struct({
  id: Schema.String,
  role: Schema.Literal("assistant"),
  metadata: Schema.optionalWith(StoredJsonValue, { default: () => ({}) }),
  parts: Schema.mutable(Schema.Array(StoredTranscriptPart)),
});

const writtenRows = ({ segments, events, items, details }: TranscriptRows) =>
  segments.length + events.length + items.length + details.length;

const FinishedMetadata = Schema.Struct({
  timing: Schema.Struct({ finishedAt: Schema.Number }),
});

export const aiTranscriptUpgradeServerMutators = {
  upgradeTranscripts: defineServerEffectMutator(
    UpgradeTranscriptsArgsSchema,
    Effect.fn("ai.upgradeTranscripts.server")(function* ({ args: { conversationId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* aiTranscriptUpgradeClientMutators.upgradeTranscripts.effect({
        args: { conversationId },
        ctx,
      });

      const conversation = yield* tx.run(
        accessibleAgentConversationById(
          { memberId: ctx.memberId },
          conversationId,
        )(builder.memberAgentConversation)
          .related("state")
          .one(),
      );

      if (conversation === undefined) return;

      const { ongoingStreamId } = conversationTurnState(conversation);

      const messages = yield* tx.run(
        builder.memberAgentConversationAssistantMessage
          .where("conversationId", "=", conversationId)
          .where("schemaVersion", "=", LEGACY_SCHEMA_VERSION)
          .related("event")
          .orderBy("createdAt", "desc")
          .limit(MAX_TRANSCRIPT_UPGRADES),
      );

      yield* Effect.reduce(messages, 0, (written, row) =>
        Effect.gen(function* () {
          if (written >= MAX_TRANSCRIPT_UPGRADE_ROWS || row.event == null) return written;
          if (row.completedAt == null && ongoingStreamId != null) return written;

          const { event } = row;
          const upgraded = Schema.decodeUnknownOption(LegacyAssistantMessage)(row.message).pipe(
            Option.flatMap((legacy) =>
              Option.liftThrowable(transcriptRows)({
                conversationId,
                parentEvent: { id: event.id, sortPath: event.sortPath },
                message: { id: row.id, parts: legacy.parts, metadata: legacy.metadata },
                settled: true,
              }).pipe(Option.map((built) => ({ message: legacy, rows: built }))),
            ),
          );

          if (Option.isNone(upgraded)) {
            yield* Effect.logWarning("Skipped an agent reply that could not be upgraded", {
              assistantMessageId: row.id,
            });

            return written;
          }

          const { message, rows } = upgraded.value;

          yield* tx.mutate.memberAgentConversationAssistantMessage.update({
            id: row.id,
            ...assistantMessageColumns({
              message: { id: row.id, metadata: message.metadata },
              rows,
            }),
            completedAt:
              row.completedAt ??
              Option.match(Schema.decodeUnknownOption(FinishedMetadata)(message.metadata), {
                onNone: () => row.updatedAt,
                onSome: ({ timing }) => timing.finishedAt,
              }),
          });
          yield* upsertTranscriptRows({ rows, now });

          return written + writtenRows(rows);
        }),
      );
    }),
  ),
};
