import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { circleAgentSystemMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Context, Effect, Layer, Option } from "effect";
import { structuringCtx } from "#circleChat/place/actor";
import { ensureAgentActor } from "./actor";

type PostProactiveArgs = Parameters<
  typeof circleChatSystemMutators.postProactive.effect
>[0]["args"];

type OpenSharedConversationArgs = Parameters<
  typeof circleChatSystemMutators.openSharedConversation.effect
>[0]["args"];

type PostUnpromptedChatMessageArgs = Parameters<
  typeof circleAgentSystemMutators.postUnpromptedChatMessage.effect
>[0]["args"];

export interface UnpromptedWriteOptions<A> {
  readonly organizationId: string;
  readonly args: A;
}

const systemCtx = (organizationId: string) =>
  ensureAgentActor.pipe(
    Effect.andThen(structuringCtx({ circle: { organizationId }, targets: [] })),
  );

export const postProactiveWrite = Effect.fn("circleAgent.unprompted.postProactive")(function* ({
  organizationId,
  args,
}: UnpromptedWriteOptions<PostProactiveArgs>) {
  const zero = yield* ServerZero;

  const ctx = yield* systemCtx(organizationId);

  yield* zero.runMutator(circleChatSystemMutators.postProactive, { args, ctx });
});

export const postUnpromptedChatMessageWrite = Effect.fn(
  "circleAgent.unprompted.postUnpromptedChatMessage",
)(function* ({ organizationId, args }: UnpromptedWriteOptions<PostUnpromptedChatMessageArgs>) {
  const zero = yield* ServerZero;

  const ctx = yield* systemCtx(organizationId);

  yield* zero.runMutator(circleAgentSystemMutators.postUnpromptedChatMessage, { args, ctx });
});

export const openSharedConversationWrite = Effect.fn(
  "circleAgent.unprompted.openSharedConversation",
)(function* ({ organizationId, args }: UnpromptedWriteOptions<OpenSharedConversationArgs>) {
  const zero = yield* ServerZero;

  const ctx = yield* systemCtx(organizationId);

  yield* zero.runMutator(circleChatSystemMutators.openSharedConversation, { args, ctx });
});

export const postedContent = Effect.fn("circleAgent.unprompted.postedContent")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  const existing = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: messageId },
    select: { content: true },
  });

  return Option.map(Option.fromNullable(existing), ({ content }) => content as JSONContent);
});

type ProactiveEffect = ReturnType<typeof postProactiveWrite>;

type ChatMessageEffect = ReturnType<typeof postUnpromptedChatMessageWrite>;

type OpenSharedEffect = ReturnType<typeof openSharedConversationWrite>;

type PostedEffect = ReturnType<typeof postedContent>;

export interface CircleAgentUnpromptedWritesService {
  readonly postProactive: (
    options: UnpromptedWriteOptions<PostProactiveArgs>,
  ) => Effect.Effect<void, Effect.Effect.Error<ProactiveEffect>>;
  readonly postChatMessage: (
    options: UnpromptedWriteOptions<PostUnpromptedChatMessageArgs>,
  ) => Effect.Effect<void, Effect.Effect.Error<ChatMessageEffect>>;
  readonly openSharedConversation: (
    options: UnpromptedWriteOptions<OpenSharedConversationArgs>,
  ) => Effect.Effect<void, Effect.Effect.Error<OpenSharedEffect>>;
  readonly postedContent: (
    messageId: string,
  ) => Effect.Effect<Option.Option<JSONContent>, Effect.Effect.Error<PostedEffect>>;
}

export class CircleAgentUnpromptedWrites extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentUnpromptedWrites",
)<CircleAgentUnpromptedWrites, CircleAgentUnpromptedWritesService>() {}

type UnpromptedWritesRequirements =
  | Effect.Effect.Context<ProactiveEffect>
  | Effect.Effect.Context<ChatMessageEffect>
  | Effect.Effect.Context<OpenSharedEffect>
  | Effect.Effect.Context<PostedEffect>;

export const CircleAgentUnpromptedWritesLive = Layer.effect(
  CircleAgentUnpromptedWrites,
  Effect.map(Effect.context<UnpromptedWritesRequirements>(), (services) => ({
    postProactive: (options) => Effect.provide(postProactiveWrite(options), services),
    postChatMessage: (options) => Effect.provide(postUnpromptedChatMessageWrite(options), services),
    openSharedConversation: (options) =>
      Effect.provide(openSharedConversationWrite(options), services),
    postedContent: (messageId) => Effect.provide(postedContent(messageId), services),
  })),
);
