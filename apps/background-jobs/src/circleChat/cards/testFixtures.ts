import type { SettledProposal } from "@reintersect/chat-structuring/contract";
import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Schema } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { CardTaskModel } from "#circleChat/cards/model";
import { promptText } from "#circleChat/prompts/cache";

type CardAnswers = (task: string, prompt: string) => unknown;

const stubCardModel = (answer: CardAnswers) =>
  Layer.succeed(
    CardTaskModel,
    new CardTaskModel({
      generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
        Effect.succeed<CardModelResponse<A>>({
          value: Schema.decodeUnknownOption(request.schema)(
            answer(request.context.task, promptText(request.prompt)),
          ),
          costUsd: Option.some(0.001),
        }),
    }),
  );

export interface SettledProposalFixture extends Partial<SettledProposal> {
  readonly proposalId: string;
  readonly statement: string;
}

export const settledAnswer = (...proposals: ReadonlyArray<SettledProposalFixture>) => ({
  proposals: Array.map(
    proposals,
    (proposal): SettledProposal => ({
      kind: "plan",
      commits: true,
      acceptanceIds: [],
      objectionIds: [],
      ...proposal,
    }),
  ),
});

export const cardTestLayerWith = (model: Layer.Layer<CardTaskModel>) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    PosthogTestLayer,
    RedisTestLayer,
    AiObservabilityDisabled,
    model,
  );

export const cardTestLayer = (answer: CardAnswers) => cardTestLayerWith(stubCardModel(answer));

export interface SendAtOptions {
  readonly ctx: typeof BRUNO_CTX;
  readonly text: string;
  readonly createdAt: number;
  readonly postId?: string;
  readonly replyToMessageId?: string;
  readonly id?: string;
}

export const sendAt = Effect.fn("test.sendAt")(function* ({
  ctx,
  text,
  createdAt,
  postId,
  replyToMessageId,
  id = createId(),
}: SendAtOptions) {
  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
      replyToMessageId,
    },
    ctx,
  });

  return id;
});

export const fileIntoNewConversation = Effect.fn("test.fileIntoNewConversation")(function* (
  messageIds: ReadonlyArray<string>,
) {
  const postId = createId();

  yield* ensureAgentActor;
  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      requestKey: createId(),
      newConversations: [{ key: "N1", postId, titleText: "Export" }],
      placements: messageIds.map((messageId) => ({ messageId, conversation: "new:N1" })),
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});
