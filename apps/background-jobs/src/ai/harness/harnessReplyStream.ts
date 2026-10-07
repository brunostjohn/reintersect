import type { ConversationType } from "@reintersect/database";
import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { AgentTurnResult } from "@reintersect/effect/services";
import type { UIMessageStreamWriter } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { prepareReplyMessage } from "#ai/replyMessage";
import type { TranscriptWriter } from "#ai/transcript/index";
import type { AgentUIMessage } from "#exports/ai/index";
import type { LayersProvidedByMainLive } from "#layers";
import type { MemoryScheduling } from "#memory/scheduling";
import type { AgentReferenceScheduler } from "#services/agentReferenceScheduling";
import type { CallDoItScheduling } from "#services/callDoItScheduling";
import type { HarnessBackupScheduling } from "#services/harnessBackupScheduling";
import type { PageRender } from "#services/pageRender";
import type { SearchSyncScheduler } from "#services/searchSync";
import { createUIMessageStream } from "@reintersect/effect/ai";
import { RedisClientService, ResumableStreams } from "@reintersect/effect/services";
import { Effect, Option, Ref } from "effect";
import { makeReplySettlement } from "#ai/replySettlement";
import { streamErrorMessage } from "#ai/toolErrorText";
import { makeTranscriptWriter, stampStreamCursors } from "#ai/transcript/index";

export type HarnessTurnServices =
  | AgentReferenceScheduler
  | CallDoItScheduling
  | HarnessBackupScheduling
  | LayersProvidedByMainLive
  | MemoryScheduling
  | PageRender
  | SearchSyncScheduler;

export type PreparedReply = Effect.Effect.Success<ReturnType<typeof prepareReplyMessage>>;

export interface HarnessReplyWriter {
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
  readonly transcript: TranscriptWriter;
}

export interface HarnessReplyStreamOptions {
  readonly agent: ConversationType;
  readonly chatId: string;
  readonly streamId: string;
  readonly memberId: string;
  readonly purpose: AgentConversationPurpose;
  readonly uiMessages: AgentUIMessage[];
  readonly reply: PreparedReply;
  readonly turnResult: Ref.Ref<AgentTurnResult>;
  readonly streamEnd: Ref.Ref<Option.Option<AgentStreamEnd>>;
  readonly execute: (
    reply: HarnessReplyWriter,
  ) => Effect.Effect<AgentStreamEnd, never, HarnessTurnServices>;
}

export const streamHarnessReply = Effect.fn("ai.harness.streamReply")(function* (
  options: HarnessReplyStreamOptions,
) {
  const resumableStreams = yield* ResumableStreams;
  const redis = yield* RedisClientService;
  const runtime = yield* Effect.runtime<HarnessTurnServices>();

  const { chatId, streamId, reply } = options;
  const transcript = yield* makeTranscriptWriter({ conversationId: chatId, streamId });
  const settlement = yield* makeReplySettlement({
    agent: options.agent,
    chatId,
    streamId,
    memberId: options.memberId,
    purpose: options.purpose,
    replyMessageId: reply.replyMessageId,
    seedMessage: reply.seedMessage,
    turnResult: options.turnResult,
    streamEnd: options.streamEnd,
    transcript,
  });

  yield* Effect.when(
    transcript.reopen(reply.replyMessageId),
    () => reply.seedMessage !== undefined,
  );

  const stream = yield* createUIMessageStream<AgentUIMessage, HarnessTurnServices>({
    originalMessages: options.uiMessages,
    generateId: () => reply.replyMessageId,
    onError: streamErrorMessage,
    execute: (writer) =>
      options
        .execute({ writer: settlement.following(writer), transcript })
        .pipe(Effect.flatMap((end) => Ref.set(options.streamEnd, Option.some(end)))),
    onStepEnd: settlement.onStepEnd,
    onEnd: settlement.onEnd,
    runtime,
  });
  const oneShot = redis.oneShot(streamId);
  const resumableStream = yield* resumableStreams
    .forAI<AgentUIMessage>()
    .create(stampStreamCursors({ stream, seed: reply.seed }), streamId);

  yield* oneShot.send;
  yield* settlement.settle(resumableStream);
});
