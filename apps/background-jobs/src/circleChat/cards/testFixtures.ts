import type { TypeSafeRequestError, TypeSafeUnavailableError } from "@reintersect/effect/errors";
import type { AgreedJevAnswers } from "#circleChat/agreed/types";
import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AiObservabilityDisabled, TypeSafe } from "@reintersect/effect/services";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { Effect, Layer, Option, Schema } from "effect";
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

export const jevAnswers = ({ agreed, proposal, pushback }: AgreedJevAnswers) => ({
  agreed: { type: "noul", noul: agreed },
  proposal: { type: "noul", noul: proposal },
  pushback: { type: "noul", noul: pushback },
});

export type JevAnswer = (
  state: unknown,
) => Effect.Effect<unknown, TypeSafeRequestError | TypeSafeUnavailableError>;

export const PASSING_JEV: JevAnswer = () =>
  Effect.succeed(jevAnswers({ agreed: 0.96, proposal: 0.91, pushback: 0.04 }));

export const jevLayer = (answer: JevAnswer) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: ({ state }) =>
        answer(state).pipe(
          Effect.map((answers) => ({
            model: "jev-test",
            answers,
            usage: { input_tokens: 120, output_tokens: 3 },
          })),
        ) as never,
    }),
  );

export const cardTestLayerWith = (
  model: Layer.Layer<CardTaskModel>,
  jev: JevAnswer = PASSING_JEV,
) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    PosthogTestLayer,
    RedisTestLayer,
    AiObservabilityDisabled,
    model,
    jevLayer(jev),
  );

export const cardTestLayer = (answer: CardAnswers, jev: JevAnswer = PASSING_JEV) =>
  cardTestLayerWith(stubCardModel(answer), jev);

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
