import type { LiveSchema, Row } from "@reintersect/database/zero";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import { NotAllowedException } from "#effect/errors";
import { ownedAgentConversationById } from "#helpers/index";

type ConversationRow = Row<LiveSchema["tables"]["memberAgentConversation"]>;

export type ConversationSendFields = Pick<
  ConversationRow,
  "id" | "archivedAt" | "hasMultipleParticipants" | "modelProvider" | "modelId" | "reasoningEffort"
>;

interface ConversationSendModel {
  readonly modelProvider: NonNullable<ConversationRow["modelProvider"]>;
  readonly modelId: string;
  readonly reasoningEffort: ConversationRow["reasoningEffort"] | undefined;
}

interface UpdateConversationOnSendOptions {
  readonly conversation: ConversationSendFields;
  readonly joinsAnotherMember: boolean;
  readonly model?: ConversationSendModel;
  readonly now: number;
}

export const updateConversationOnSend = Effect.fn("ai.helpers.updateConversationOnSend")(
  function* ({ conversation, joinsAnotherMember, model, now }: UpdateConversationOnSendOptions) {
    const tx = yield* TransactionService;

    const unarchive = conversation.archivedAt !== null;
    const becomesShared = joinsAnotherMember && !conversation.hasMultipleParticipants;
    const modelChange = Option.fromNullable(model).pipe(
      Option.filter(
        (next) =>
          next.modelProvider !== conversation.modelProvider ||
          next.modelId !== conversation.modelId ||
          (next.reasoningEffort !== undefined &&
            next.reasoningEffort !== conversation.reasoningEffort),
      ),
      Option.map(({ modelProvider, modelId, reasoningEffort }) => ({
        modelProvider,
        modelId,
        ...(reasoningEffort !== undefined && { reasoningEffort }),
      })),
    );

    yield* tx.mutate.memberAgentConversation
      .update({
        id: conversation.id,
        ...(unarchive && { archivedAt: null }),
        ...(becomesShared && { hasMultipleParticipants: true }),
        ...Option.getOrUndefined(modelChange),
        updatedAt: now,
      })
      .pipe(Effect.when(() => unarchive || becomesShared || Option.isSome(modelChange)));
  },
);

export const ownedConversationGuard = Effect.fn("ai.helpers.ownedConversationGuard")(
  function* (options: { conversationId: string; memberId: string }) {
    const tx = yield* TransactionService;

    yield* tx
      .run(
        ownedAgentConversationById(
          { memberId: options.memberId },
          options.conversationId,
        )(builder.memberAgentConversation).one(),
      )
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.mapError(
          () =>
            new NotAllowedException({
              message: "Only the owner can manage sharing for this conversation.",
            }),
        ),
      );
  },
);

export const messageEvent = (conversationId: string, messageId: string) =>
  builder.memberAgentConversationEvent
    .where("conversationId", "=", conversationId)
    .where(({ cmp, or }) =>
      or(cmp("userMessageId", "=", messageId), cmp("assistantMessageId", "=", messageId)),
    );

export const ownMessageReaction = (options: {
  messageId: string;
  emoji: string;
  memberId: string;
}) =>
  builder.memberAgentConversationMessageReaction
    .where(({ cmp, or }) =>
      or(
        cmp("userMessageId", "=", options.messageId),
        cmp("assistantMessageId", "=", options.messageId),
      ),
    )
    .where("emoji", "=", options.emoji)
    .where("memberId", "=", options.memberId)
    .one();
