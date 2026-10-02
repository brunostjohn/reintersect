import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { AgentTurnResult } from "@reintersect/effect/services";
import type { UIMessageStreamWriter } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { PersistAssistantResponseFailure } from "#ai/persistAssistantResponse";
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
import { Deferred, Effect, Option, Ref, Stream } from "effect";
import { clientToolsSink } from "#ai/clientTools/sink";
import { finalizeAssistantResponse } from "#ai/finalizeAssistantResponse";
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
  const persisted = yield* Deferred.make<void, PersistAssistantResponseFailure>();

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
        .execute({ writer, transcript })
        .pipe(Effect.flatMap((end) => Ref.set(options.streamEnd, Option.some(end)))),
    onStepEnd: (event) => transcript.step(event.responseMessage),
    onEnd: ({ responseMessage }) =>
      finalizeAssistantResponse({
        responseMessage,
        chatId,
        streamId,
        memberId: options.memberId,
        purpose: options.purpose,
        turnResult: options.turnResult,
        writer: transcript,
      }).pipe(Effect.intoDeferred(persisted), Effect.asVoid),
    runtime,
  });
  const oneShot = redis.oneShot(streamId);
  const resumableStream = yield* resumableStreams
    .forAI<AgentUIMessage>()
    .create(stampStreamCursors({ stream, seed: reply.seed }), streamId);

  yield* oneShot.send;
  yield* Stream.run(resumableStream, clientToolsSink);
  yield* Deferred.await(persisted);
});
