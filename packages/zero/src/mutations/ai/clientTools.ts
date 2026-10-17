import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import {
  projectItemPreview,
  summarizeChain,
  type TranscriptPart,
} from "@reintersect/database/agentTranscript";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AGENT_CLIENT_TOOL_ACTS, activitySubjectKey } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Predicate, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { conversationTurnState, writableAgentConversationById } from "#helpers/index";
import { clearActivityItemOnAct } from "#mutations/activityItem";
import { isGenerationActive } from "./generation.ts";
import { cancelledClientToolPart, StoredJsonValue } from "./messageParts.ts";
import { RejectClientToolArgsSchema } from "./schemas.ts";

const StoredTranscriptPart = Schema.declare(
  (value): value is TranscriptPart => Predicate.isRecord(value) && Predicate.isString(value.type),
  { identifier: "StoredTranscriptPart" },
);

const StoredChainSummary = Schema.Struct(
  { chainOrdinal: Schema.Number, itemCount: Schema.Number },
  { key: Schema.String, value: StoredJsonValue },
);

const StoredPendingClientTools = Schema.Struct(
  {
    pendingClientTools: Schema.Array(
      Schema.Struct(
        { toolCallId: Schema.String, type: Schema.String },
        { key: Schema.String, value: StoredJsonValue },
      ),
    ),
  },
  { key: Schema.String, value: StoredJsonValue },
);

interface ChainSegmentRow {
  readonly id: string;
  readonly anchor: number;
  readonly complete: boolean;
  readonly firstStepIndex: number;
  readonly lastStepIndex: number;
  readonly summary: ReadonlyJSONValue | null;
}

interface RecountChainSummaryOptions {
  readonly segment: ChainSegmentRow;
  readonly itemId: string;
  readonly settled: TranscriptPart;
}

const recountChainSummary = Effect.fn("ai.rejectClientTool.recountChainSummary")(function* ({
  segment,
  itemId,
  settled,
}: RecountChainSummaryOptions) {
  const tx = yield* TransactionService;

  const rows = yield* tx.run(
    builder.memberAgentConversationAssistantItem
      .where("segmentId", "=", segment.id)
      .where("hidden", "=", false)
      .related("detail"),
  );
  const items = Array.filterMap(rows, ({ id, partIndex, stepIndex, detail }) =>
    Option.map(
      id === itemId
        ? Option.some(settled)
        : Schema.decodeUnknownOption(StoredTranscriptPart)(detail?.part),
      (part) => ({ partIndex, stepIndex, segmentAnchor: segment.anchor, hidden: false, part }),
    ),
  );

  return yield* Schema.decodeUnknownOption(StoredChainSummary)(segment.summary).pipe(
    Option.filter(({ itemCount }) => itemCount === rows.length && items.length === rows.length),
    Option.map((stored) => ({
      ...stored,
      ...summarizeChain({
        segment: {
          kind: "chain",
          anchor: segment.anchor,
          complete: segment.complete,
          firstStepIndex: segment.firstStepIndex,
          lastStepIndex: segment.lastStepIndex,
        },
        items,
        timing: undefined,
        chainOrdinal: stored.chainOrdinal,
      }),
    })),
    Effect.transposeMapOption(Schema.decodeUnknown(StoredJsonValue)),
    Effect.orDie,
  );
});

export const aiClientToolMutators = {
  rejectClientTool: defineEffectMutator(
    RejectClientToolArgsSchema,
    Effect.fn("ai.rejectClientTool.client")(function* ({
      args: { conversationId, messageId, toolCallId, toolName },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const conversation = yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation.related("state")).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (isGenerationActive(conversationTurnState(conversation), now)) return;

      const partType = `tool-${toolName}`;
      const item = yield* tx
        .run(
          builder.memberAgentConversationAssistantItem
            .where("assistantMessageId", "=", messageId)
            .where("toolCallId", "=", toolCallId)
            .where("conversationId", "=", conversationId)
            .where("type", "=", partType)
            .related("detail")
            .related("segment")
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));
      const message = yield* tx
        .run(
          builder.memberAgentConversationAssistantMessage
            .where("id", "=", messageId)
            .where("conversationId", "=", conversationId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      const target = Option.Do.pipe(
        Option.bind("row", () => item),
        Option.bind("segment", ({ row }) => Option.fromNullable(row.segment)),
        Option.bind("settled", ({ row }) =>
          Option.flatMap(Option.fromNullable(row.detail), ({ part }) =>
            cancelledClientToolPart(part),
          ),
        ),
        Option.bind("part", ({ settled }) =>
          Schema.decodeUnknownOption(StoredTranscriptPart)(settled),
        ),
      );
      const transcriptSummary = yield* message.pipe(
        Option.flatMap((row) =>
          Schema.decodeUnknownOption(StoredPendingClientTools)(row.transcriptSummary),
        ),
        Option.filter(({ pendingClientTools }) =>
          Array.some(
            pendingClientTools,
            (tool) => tool.toolCallId === toolCallId && tool.type === partType,
          ),
        ),
        Option.map((summary) => ({
          ...summary,
          pendingClientTools: Array.filter(
            summary.pendingClientTools,
            (tool) => tool.toolCallId !== toolCallId,
          ),
        })),
        Effect.transposeMapOption(Schema.decodeUnknown(StoredJsonValue)),
        Effect.orDie,
      );

      if (Option.isNone(target) && Option.isNone(transcriptSummary)) return;

      yield* Effect.transposeMapOption(target, ({ row, segment, settled, part }) =>
        Effect.gen(function* () {
          const preview = yield* Schema.decodeUnknown(StoredJsonValue)(
            projectItemPreview({
              partIndex: row.partIndex,
              stepIndex: row.stepIndex,
              segmentAnchor: segment.anchor,
              hidden: row.hidden,
              part,
            }),
          ).pipe(Effect.orDie);

          yield* tx.mutate.memberAgentConversationAssistantItemDetail.update({
            itemId: row.id,
            part: settled,
          });
          yield* tx.mutate.memberAgentConversationAssistantItem.update({ id: row.id, preview });

          const summary = yield* recountChainSummary({ segment, itemId: row.id, settled: part });

          yield* Effect.transposeMapOption(summary, (recounted) =>
            tx.mutate.memberAgentConversationAssistantSegment.update({
              id: segment.id,
              summary: recounted,
              updatedAt: now,
            }),
          );
        }),
      );

      yield* tx.mutate.memberAgentConversationAssistantMessage.update({
        id: messageId,
        transcriptSummary: Option.getOrUndefined(transcriptSummary),
        updatedAt: now,
      });
      yield* Effect.forEach(
        AGENT_CLIENT_TOOL_ACTS,
        (act) =>
          clearActivityItemOnAct({
            memberId,
            subjectKey: activitySubjectKey("agentChat", conversationId),
            act,
          }),
        { discard: true },
      );

      return now;
    }),
  ),
};
