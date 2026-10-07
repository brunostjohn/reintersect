import type { ConversationType } from "@reintersect/database";
import type { AiGenerationError, ResumableStreamsError } from "@reintersect/effect/errors";
import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { AgentTurnResult } from "@reintersect/effect/services";
import type { InferUIMessageChunk, UIMessageStreamOutcome, UIMessageStreamWriter } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { PersistAssistantResponseFailure } from "#ai/persistAssistantResponse";
import type { TranscriptWriter } from "#ai/transcript/index";
import type { AgentErrorData, AgentUIMessage, Metadata } from "#exports/ai/index";
import {
  Array,
  Deferred,
  Duration,
  Effect,
  Match,
  Option,
  pipe,
  Ref,
  Runtime,
  Stream,
} from "effect";
import { internalAgentError, streamFailedAgentError } from "#ai/agentErrorCards";
import { clientToolsSink } from "#ai/clientTools/sink";
import { finalizeAssistantResponse } from "#ai/finalizeAssistantResponse";
import { GENERIC_STREAM_ERROR_TEXT, streamErrorMessage } from "#ai/toolErrorText";
import { AGENT_ERROR_PART_ID, isAgentErrorPart } from "#exports/ai/index";

export const REPLY_PERSIST_TIMEOUT = Duration.seconds(10);

type AgentUIMessageChunk = InferUIMessageChunk<AgentUIMessage>;

type ReplySettlement =
  | { readonly _tag: "Sealed" }
  | { readonly _tag: "Failed"; readonly detail: Option.Option<string> }
  | { readonly _tag: "Unsaved" };

const SEALED: ReplySettlement = { _tag: "Sealed" };

const UNSAVED: ReplySettlement = { _tag: "Unsaved" };

const failed = (detail: Option.Option<string>): ReplySettlement => ({ _tag: "Failed", detail });

const ABANDONED_REPLY_END: AgentStreamEnd = {
  _tag: "failed",
  attempt: 1,
  providerCause: Option.none(),
};

interface ReplySegment {
  readonly messageId: string;
  readonly metadata: Metadata;
}

const openedSegment = (messageId: string): ReplySegment => ({ messageId, metadata: {} });

const followReplySegment = (segment: ReplySegment, chunk: AgentUIMessageChunk) =>
  Match.value(chunk).pipe(
    Match.when({ type: "start" }, ({ messageId, messageMetadata }) =>
      messageId === undefined || messageId === segment.messageId
        ? { ...segment, metadata: { ...segment.metadata, ...messageMetadata } }
        : { messageId, metadata: messageMetadata ?? {} },
    ),
    Match.when({ type: Match.is("message-metadata", "finish") }, ({ messageMetadata }) => ({
      ...segment,
      metadata: { ...segment.metadata, ...messageMetadata },
    })),
    Match.orElse(() => segment),
  );

const failureDetail = (error: unknown) =>
  pipe(
    Option.fromNullable(error),
    Option.map(streamErrorMessage),
    Option.filter((text) => text !== GENERIC_STREAM_ERROR_TEXT),
  );

interface AbandonedReplyOptions {
  readonly segment: ReplySegment;
  readonly stepped: Option.Option<AgentUIMessage>;
  readonly seed: AgentUIMessage | undefined;
  readonly card: AgentErrorData;
}

const abandonedReply = ({
  segment,
  stepped,
  seed,
  card,
}: AbandonedReplyOptions): AgentUIMessage => {
  const isSegment = ({ id }: AgentUIMessage) => id === segment.messageId;
  const persisted = pipe(
    Option.filter(stepped, isSegment),
    Option.orElse(() => Option.filter(Option.fromNullable(seed), isSegment)),
    Option.getOrElse(
      (): AgentUIMessage => ({ id: segment.messageId, role: "assistant", parts: [] }),
    ),
  );

  return {
    ...persisted,
    metadata: { ...persisted.metadata, ...segment.metadata },
    parts: [
      ...Array.filter(
        persisted.parts,
        (part) =>
          !isAgentErrorPart(part) ||
          (part.id !== AGENT_ERROR_PART_ID && part.data.phase === "recovered"),
      ),
      { type: "data-agentError", id: AGENT_ERROR_PART_ID, data: card },
    ],
  };
};

export interface ReplySettlementOptions {
  readonly agent: ConversationType;
  readonly chatId: string;
  readonly streamId: string;
  readonly memberId: string;
  readonly purpose: AgentConversationPurpose;
  readonly replyMessageId: string;
  readonly seedMessage: AgentUIMessage | undefined;
  readonly turnResult: Ref.Ref<AgentTurnResult>;
  readonly streamEnd: Ref.Ref<Option.Option<AgentStreamEnd>>;
  readonly transcript: TranscriptWriter;
}

interface ReplyStepEvent {
  readonly responseMessage: AgentUIMessage;
}

interface ReplyEndEvent {
  readonly outcome: UIMessageStreamOutcome;
  readonly responseMessage: AgentUIMessage;
}

export const makeReplySettlement = Effect.fn("ai.makeReplySettlement")(function* (
  options: ReplySettlementOptions,
) {
  const runtime = yield* Effect.runtime<never>();

  const persisted = yield* Deferred.make<ReplySettlement, PersistAssistantResponseFailure>();
  const segment = yield* Ref.make(openedSegment(options.replyMessageId));
  const stepped = yield* Ref.make(Option.none<AgentUIMessage>());

  const finalize = (responseMessage: AgentUIMessage) =>
    finalizeAssistantResponse({
      responseMessage,
      chatId: options.chatId,
      streamId: options.streamId,
      memberId: options.memberId,
      purpose: options.purpose,
      turnResult: options.turnResult,
      writer: options.transcript,
    });

  const sealAbandoned = (reason: "failed" | "unsaved", card: AgentErrorData) =>
    Effect.gen(function* () {
      const abandoned = abandonedReply({
        segment: yield* Ref.get(segment),
        stepped: yield* Ref.get(stepped),
        seed: options.seedMessage,
        card,
      });

      yield* Effect.annotateCurrentSpan({ "reply.abandoned": reason });
      yield* Effect.logError("The agent's reply did not finish, so it was sealed with an error", {
        conversationId: options.chatId,
        streamId: options.streamId,
        messageId: abandoned.id,
        reason,
      });
      yield* Ref.set(options.streamEnd, Option.some(ABANDONED_REPLY_END));
      yield* finalize(abandoned);
    });

  const following = (
    writer: UIMessageStreamWriter<AgentUIMessage>,
  ): UIMessageStreamWriter<AgentUIMessage> => ({
    ...writer,
    write: (chunk) => {
      Runtime.runSync(runtime)(
        Ref.update(segment, (current) => followReplySegment(current, chunk)),
      );
      writer.write(chunk);
    },
  });

  const onStepEnd = ({ responseMessage }: ReplyStepEvent) =>
    options.transcript
      .step(responseMessage)
      .pipe(Effect.zipRight(Ref.set(stepped, Option.some(responseMessage))));

  const onEnd = ({ outcome, responseMessage }: ReplyEndEvent) =>
    Effect.asVoid(
      Match.value(outcome).pipe(
        Match.when({ status: "failed" }, ({ error }) =>
          Deferred.succeed(persisted, failed(failureDetail(error))),
        ),
        Match.orElse(() =>
          finalize(responseMessage).pipe(Effect.as(SEALED), Effect.intoDeferred(persisted)),
        ),
      ),
    );

  const settle = (
    resumableStream: Stream.Stream<AgentUIMessageChunk, AiGenerationError | ResumableStreamsError>,
  ) =>
    Effect.gen(function* () {
      yield* Stream.run(resumableStream, clientToolsSink).pipe(
        Effect.catchTag("AiGenerationError", () =>
          Deferred.succeed(persisted, failed(Option.none())),
        ),
      );

      const settlement = yield* Deferred.await(persisted).pipe(
        Effect.timeout(REPLY_PERSIST_TIMEOUT),
        Effect.catchTag("TimeoutException", () => Effect.succeed(UNSAVED)),
      );

      yield* Match.value(settlement).pipe(
        Match.tagsExhaustive({
          Sealed: () => Effect.void,
          Failed: ({ detail }) =>
            sealAbandoned(
              "failed",
              Option.match(detail, {
                onNone: () => streamFailedAgentError(options.agent),
                onSome: (text) => ({
                  ...internalAgentError({ agent: options.agent }),
                  detail: text,
                }),
              }),
            ),
          Unsaved: () => sealAbandoned("unsaved", streamFailedAgentError(options.agent)),
        }),
      );
    });

  return { following, onStepEnd, onEnd, settle };
});
