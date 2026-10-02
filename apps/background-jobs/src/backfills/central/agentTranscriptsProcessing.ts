import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { transcriptMessageData } from "@reintersect/database/agentTranscript/prisma";
import { Effect, Option, Predicate, Schema } from "effect";
import { createTranscriptRows } from "#ai/transcript/index";
import { workspaceFilter } from "./mediaDiscovery";
import { BackfillItemFailed } from "./types";

const TRANSCRIPT_TRANSACTION_TIMEOUT_MS = 60_000;

const TextualPartType = Schema.Literal("text", "reasoning");

const StoredEnvelope = Schema.Struct({
  id: Schema.String,
  role: Schema.Literal("assistant"),
  parts: Schema.Array(
    Schema.Union(
      Schema.Struct({ type: TextualPartType, text: Schema.String }),
      Schema.Struct({
        type: Schema.String.pipe(Schema.filter(Predicate.not(Schema.is(TextualPartType)))),
      }),
    ),
  ),
});

export const processAgentTranscript = Effect.fn("backfills.agentTranscripts.process")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("assistantMessageId", request.target.id);

  return yield* db.$transaction(
    Effect.gen(function* () {
      const found = yield* db.memberAgentConversationAssistantMessage
        .findFirst({
          where: {
            id: request.target.id,
            createdAt: { lte: request.cutoff },
            conversation: { organizationId: workspaceFilter(request.scope) },
          },
          select: {
            id: true,
            conversationId: true,
            message: true,
            schemaVersion: true,
            updatedAt: true,
            event: { select: { id: true, sortPath: true } },
          },
        })
        .pipe(Effect.map(Option.fromNullable));

      if (Option.isNone(found))
        return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
      if (found.value.schemaVersion !== 1)
        return { status: "skipped", reason: "already_converted" } as const;

      const { id, conversationId, message, updatedAt, event } = found.value;

      if (event === null) {
        yield* Effect.logWarning("Skipped an assistant message without a turn event", {
          assistantMessageId: id,
        });

        return { status: "skipped", reason: "missing_turn_event" } as const;
      }

      yield* Schema.decodeUnknown(StoredEnvelope)(message).pipe(
        Effect.catchTag("ParseError", () =>
          Effect.fail(new BackfillItemFailed({ code: "invalid_message_envelope" })),
        ),
      );

      const reply = { id, parts: message.parts, metadata: message.metadata };
      const rows = transcriptRows({
        conversationId,
        parentEvent: event,
        message: reply,
        settled: true,
      });

      yield* createTranscriptRows(rows);
      yield* db.memberAgentConversationAssistantMessage.update({
        where: { id },
        data: {
          ...transcriptMessageData({ message: reply, rows, seededAt: updatedAt }),
          updatedAt,
        },
        select: { id: true },
      });

      return {
        status: "succeeded",
        metrics: {
          parts: rows.message.persistedParts,
          steps: rows.message.persistedSteps,
          segments: rows.segments.length,
        },
      } as const;
    }),
    { timeout: TRANSCRIPT_TRANSACTION_TIMEOUT_MS },
  );
});
