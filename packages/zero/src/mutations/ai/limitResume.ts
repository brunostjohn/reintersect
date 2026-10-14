import { TransactionService } from "@reintersect/effect/clientServices";
import { activitySubjectKey, Cuid2Schema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { writableAgentConversationById } from "#helpers/index";
import { clearActivityItemOnAct } from "#mutations/activityItem";
import { StoredJsonValue } from "./messageParts.ts";

const RESUME_AFTER_RESET_GRACE_MS = 60_000;

export const ResumeWhenAvailableArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  assistantMessageId: Cuid2Schema,
});

const OpenRecord = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const LimitedTurnCard = Schema.Struct(
  {
    type: Schema.Literal("data-agentError"),
    data: Schema.Struct(
      {
        kind: Schema.Literal("provider-usage-limit"),
        phase: Schema.Literal("failed"),
        resetsAt: Schema.Number,
        failedStreamId: Schema.String,
        nextAttemptAt: Schema.optional(Schema.Number),
      },
      OpenRecord,
    ),
  },
  OpenRecord,
);

export const aiLimitResumeClientMutators = {
  resumeWhenAvailable: defineEffectMutator(
    ResumeWhenAvailableArgsSchema,
    Effect.fn("ai.resumeWhenAvailable.client")(function* ({
      args: { conversationId, assistantMessageId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.flatMap(
            Option.match({
              onNone: () =>
                new NotAllowedException({
                  message: "You don't have access to this conversation.",
                }),
              onSome: Effect.succeed,
            }),
          ),
        );

      const lastEvent = yield* tx.run(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", conversationId)
          .where("parentId", "IS", null)
          .orderBy("sortPath", "desc")
          .one(),
      );

      if (lastEvent?.assistantMessageId !== assistantMessageId) {
        return yield* new NotAllowedException({
          message: "Only the latest reply can be resumed.",
        });
      }

      const segments = yield* tx.run(
        builder.memberAgentConversationAssistantSegment
          .where("conversationId", "=", conversationId)
          .where("assistantMessageId", "=", assistantMessageId)
          .where("kind", "=", "error"),
      );
      const limited = yield* Array.findFirst(segments, (segment) =>
        Option.map(Schema.decodeUnknownOption(LimitedTurnCard)(segment.part), (card) => ({
          segmentId: segment.id,
          card,
        })),
      ).pipe(
        Option.match({
          onNone: () =>
            new NotAllowedException({
              message: "This reply isn't waiting on a usage limit.",
            }),
          onSome: Effect.succeed,
        }),
      );

      if (limited.card.data.nextAttemptAt !== undefined) return Option.none();

      const resetsAt = limited.card.data.resetsAt * 1000;
      const resumeAt = resetsAt + RESUME_AFTER_RESET_GRACE_MS;
      const part = yield* Schema.decodeUnknown(StoredJsonValue)({
        ...limited.card,
        data: { ...limited.card.data, nextAttemptAt: resumeAt },
      }).pipe(Effect.orDie);

      yield* tx.mutate.memberAgentConversationAssistantSegment.update({
        id: limited.segmentId,
        part,
        updatedAt: now,
      });
      yield* clearActivityItemOnAct({
        memberId,
        subjectKey: activitySubjectKey("agentChat", conversationId),
        act: "retry",
      });

      return Option.some({ failedStreamId: limited.card.data.failedStreamId, resetsAt, resumeAt });
    }),
  ),
};
