import type { ModelProvider } from "@reintersect/database";
import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { ToolSet, UIMessageStreamWriter } from "ai";
import type { TurnUser } from "#ai/agentTurnContext";
import type { DeclarationSegmentResult, ExecuteSignals } from "#ai/executeDeclaration";
import type { HarnessActivityRecorder, ReadSandboxFile } from "#ai/harness/activity/index";
import type { SteerBoundarySignal } from "#ai/splitSteerSegments";
import type { CodingConversationContextValue } from "#ai/tools/coding/context";
import type { TranscriptWriter } from "#ai/transcript/index";
import type { AgentUIMessage } from "#exports/ai/index";
import type { HarnessPrompt } from "./harnessPrompt";
import type { HarnessReplyStreamOptions, HarnessTurnServices } from "./harnessReplyStream";
import type { HarnessTurn, OpenHarnessTurnError } from "./types";
import { toUIMessageStream } from "@reintersect/effect/ai";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Deferred, Effect, Match, Option, Ref, Runtime, Scope, Stream } from "effect";
import { priorReplyFailure } from "#ai/agentError";
import { runAgentStream } from "#ai/agentStream";
import { observeExecuteSignals } from "#ai/executeDeclaration";
import { makeHarnessActivityRecorder, markHarnessTasksLost } from "#ai/harness/activity/index";
import { segmentRelativeChunk } from "#ai/segmentRelativeChunk";
import { splitSteerSegments } from "#ai/splitSteerSegments";
import { makeMessageTiming, recordStreamTiming } from "#ai/streamTiming";
import { streamErrorMessage } from "#ai/toolErrorText";
import { claimSteersIncludedInContext } from "#exports/services/messageQueue";
import { makeHarnessAccountSwap } from "./harnessAccountSwap";
import { assertHarnessRepositoriesPublished, declareHarnessOutcome } from "./harnessExecute";
import { makeHarnessLiveCompaction } from "./harnessLiveCompaction";
import { recordHarnessPromptDelivery } from "./harnessPrompt";
import { streamHarnessReply } from "./harnessReplyStream";
import { writeHarnessTodos } from "./harnessSideChannels";
import { makeHarnessSteerState, releaseHarnessSteers, steerHarnessTurn } from "./harnessSteer";
import { harnessUIStream } from "./harnessStream";
import { capHarnessTurn } from "./harnessTurnCap";
import {
  endFailedHarnessTurn,
  HarnessNothingToSendError,
  sandboxWentAway,
} from "./harnessTurnFailure";
import { CONTINUE_PROMPT } from "./harnessTurnInput";
import { abortUnfinishedHarnessTurn } from "./harnessTurnRelease";

const NOTHING_TO_SEND = "There was no new message to send to the agent.";

export interface OpenedHarnessTurn {
  readonly turn: HarnessTurn;
  readonly readSandboxFile: ReadSandboxFile<unknown>;
}

export interface StreamHarnessTurnOptions
  extends Omit<HarnessReplyStreamOptions, "execute" | "agent"> {
  readonly kind: HarnessKind;
  readonly user: TurnUser;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
  readonly currentReplyMessageId: Ref.Ref<string>;
  readonly prompt: HarnessPrompt;
  readonly commitInitiator: Ref.Ref<string | undefined>;
  readonly coding: CodingConversationContextValue;
  readonly nudgeResult: Ref.Ref<Option.Option<DeclarationSegmentResult>>;
  readonly openTurn: Effect.Effect<
    OpenedHarnessTurn,
    OpenHarnessTurnError,
    HarnessTurnServices | Scope.Scope
  >;
}

type HarnessFullStream = Effect.Effect.Success<
  ReturnType<HarnessTurn["agent"]["stream"]>
>["fullStream"];

type HarnessAccountSwap = Effect.Effect.Success<ReturnType<typeof makeHarnessAccountSwap>>;

interface TurnParts {
  readonly turn: HarnessTurn;
  readonly recorder: HarnessActivityRecorder;
  readonly swap: HarnessAccountSwap;
}

interface ReplyChunksOptions extends TurnParts {
  readonly fullStream: HarnessFullStream;
  readonly messageId: string;
  readonly originalMessages?: AgentUIMessage[];
}

interface MainStreamOptions extends TurnParts {
  readonly transcript: TranscriptWriter;
}

interface FollowUpOptions extends TurnParts {
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
}

export const streamHarnessTurn = Effect.fn("ai.harness.streamTurn")(function* (
  options: StreamHarnessTurnOptions,
) {
  const runtime = yield* Effect.runtime<HarnessTurnServices>();
  const scope = yield* Effect.scope;

  const { chatId, streamId, reply, prompt, user } = options;
  const meta = yield* makeMessageTiming(options.uiMessages, reply.startedAt);
  const boundary = { boundary: yield* Ref.make(Option.none<SteerBoundarySignal>()) };
  const segmentStepOffset = yield* Ref.make(0);
  const segmentPartStartedAt = yield* Ref.make<number | undefined>(undefined);

  const signals: ExecuteSignals = {
    declared: yield* Ref.make(false),
    awaitingClient: yield* Ref.make(false),
  };
  const steer = yield* makeHarnessSteerState;
  const todoSemaphore = yield* Effect.makeSemaphore(1);
  const delivered = yield* Ref.make(false);
  const sandboxGone = yield* Ref.make(false);

  const compaction = yield* makeHarnessLiveCompaction({
    ...boundary,
    conversationId: chatId,
    kind: options.kind,
    user,
    replyMessageId: options.currentReplyMessageId,
    commitInitiator: options.commitInitiator,
  });

  yield* Effect.addFinalizer(() => compaction.release);
  yield* claimSteersIncludedInContext(chatId, streamId, prompt.eventIds);

  const noteSandboxGone = (error: unknown) =>
    Ref.set(sandboxGone, true).pipe(Effect.when(() => sandboxWentAway(error)));

  const replyChunks = ({ turn, fullStream, recorder, swap, ...message }: ReplyChunksOptions) =>
    toUIMessageStream<ToolSet, AgentUIMessage>({
      stream: harnessUIStream({
        stream: fullStream.pipe(
          Stream.tap((part) =>
            Match.value(part).pipe(
              Match.when({ type: "tool-call" }, recorder.onToolCall),
              Match.when({ type: Match.is("tool-result", "tool-error") }, recorder.onToolResult),
              Match.when({ type: "finish-step" }, () => compaction.onStepFinished),
              Match.orElse(() => Effect.void),
            ),
          ),
        ),
        provider: turn.provider,
        secrets: turn.secrets,
        onRaw: (raw) =>
          compaction
            .onStatus(raw)
            .pipe(Effect.zipRight(swap.observe(raw)), Effect.zipRight(recorder.onRaw(raw))),
        onCompaction: compaction.onCompaction,
        onTodos: writeHarnessTodos({ conversationId: chatId, user, todoSemaphore }),
      }).pipe(Stream.provideContext(runtime.context)),
      sendReasoning: true,
      sendSources: true,
      sendStart: true,
      sendFinish: true,
      onError: streamErrorMessage,
      originalMessages: message.originalMessages,
      generateMessageId: () => message.messageId,
      messageMetadata: ({ part }) => Runtime.runSync(runtime)(recordStreamTiming({ part, meta })),
      runtime,
    });

  const continuationChunks = ({ turn, recorder, swap }: TurnParts) =>
    Effect.gen(function* () {
      const result = yield* turn.agent.stream({ session: turn.session, prompt: CONTINUE_PROMPT });

      return yield* replyChunks({
        turn,
        fullStream: result.fullStream,
        recorder,
        swap,
        messageId: yield* Ref.get(options.currentReplyMessageId),
      });
    });

  const mainStream =
    ({ turn, recorder, swap, transcript }: MainStreamOptions) =>
    () =>
      Effect.gen(function* () {
        const attemptScope = yield* Effect.scope;
        const stepStarted = yield* Deferred.make<void>();

        const result = yield* turn.agent.stream({ session: turn.session, prompt: prompt.text });

        yield* Ref.set(delivered, true);

        const chunks = yield* replyChunks({
          turn,
          fullStream: result.fullStream,
          recorder,
          swap,
          messageId: reply.replyMessageId,
          originalMessages: options.uiMessages,
        });
        const continued = swap.continueAcross(
          chunks,
          continuationChunks({ turn, recorder, swap }).pipe(
            Effect.provideService(Scope.Scope, attemptScope),
          ),
        );

        yield* steerHarnessTurn({
          conversationId: chatId,
          streamId,
          turn,
          boundary,
          commitInitiator: options.commitInitiator,
          state: steer,
          stepStarted,
        }).pipe(Effect.provideService(Scope.Scope, attemptScope), Effect.provide(runtime.context));

        return splitSteerSegments(observeExecuteSignals(signals)(continued), {
          chatId,
          modelProvider: options.modelProvider,
          modelId: options.modelId,
          reasoningEffort: options.reasoningEffort,
          boundary: boundary.boundary,
          currentReplyMessageId: options.currentReplyMessageId,
          seedMessage: reply.seedMessage,
          writer: transcript,
          segmentStepOffset,
          segmentPartStartedAt,
        }).pipe(
          Stream.tap((chunk) =>
            Deferred.succeed(stepStarted, undefined).pipe(
              Effect.when(() => chunk.type === "start-step"),
            ),
          ),
          Stream.provideContext(runtime.context),
        );
      });

  const followUp =
    ({ turn, recorder, swap, writer }: FollowUpOptions) =>
    (text: string) =>
      Effect.gen(function* () {
        const declared = yield* Ref.make(false);
        const stepOffset = yield* Ref.get(segmentStepOffset);
        const partStartedAt = yield* Ref.get(segmentPartStartedAt);

        const result = yield* turn.agent.stream({ session: turn.session, prompt: text });
        const chunks = yield* replyChunks({
          turn,
          fullStream: result.fullStream,
          recorder,
          swap,
          messageId: yield* Ref.get(options.currentReplyMessageId),
        });

        yield* Stream.runForEach(
          observeExecuteSignals({ declared, awaitingClient: yield* Ref.make(false) })(chunks),
          (chunk) =>
            Effect.sync(() =>
              writer.write(
                segmentRelativeChunk(chunk, { offset: stepOffset, startedAt: partStartedAt }),
              ),
            ),
        );

        return (yield* Ref.get(declared)) ? ("declared" as const) : ("undeclared" as const);
      }).pipe(
        Effect.scoped,
        Effect.catchAllCause((cause) =>
          Effect.logWarning("The agent's outcome follow-up failed", {
            cause,
            conversationId: chatId,
          }).pipe(Effect.as<DeclarationSegmentResult>("undeclared")),
        ),
      );

  yield* streamHarnessReply({
    ...options,
    agent: options.kind,
    execute: ({ writer, transcript }) =>
      Effect.gen(function* () {
        if (!prompt.hasInput)
          return yield* new HarnessNothingToSendError({ message: NOTHING_TO_SEND });

        const { turn, readSandboxFile } = yield* options.openTurn;
        const recorder = yield* makeHarnessActivityRecorder({
          conversationId: chatId,
          streamId,
          agentKind: options.kind,
          user,
          assistantMessageId: options.currentReplyMessageId,
          readSandboxFile: (path, fromByte) =>
            readSandboxFile(path, fromByte).pipe(Effect.tapError(noteSandboxGone)),
          secrets: turn.secrets,
        });
        const swap = yield* makeHarnessAccountSwap({
          turn,
          kind: options.kind,
          user,
          conversationId: chatId,
          streamId,
          modelId: options.modelId,
          writer,
          replyMessageId: options.currentReplyMessageId,
          priorFailure: Option.fromNullable(priorReplyFailure(reply.seedMessage)),
        });
        const parts = { turn, recorder, swap };

        yield* Effect.addFinalizer(() =>
          abortUnfinishedHarnessTurn({ turn, conversationId: chatId }),
        );
        yield* Effect.addFinalizer(() =>
          Ref.get(sandboxGone).pipe(
            Effect.flatMap((gone) => recorder.reconcile({ sandboxAlive: !gone })),
          ),
        );
        yield* Effect.addFinalizer(() =>
          Ref.get(steer.delivered).pipe(
            Effect.flatMap((steered) =>
              recordHarnessPromptDelivery({ conversationId: chatId, prompt, steered }),
            ),
            Effect.whenEffect(Ref.get(delivered)),
            logAndIgnoreFailure({
              label: "Failed to record what the agent was sent",
              context: { conversationId: chatId },
            }),
          ),
        );
        yield* Effect.addFinalizer(() => releaseHarnessSteers(chatId, streamId));

        const end = yield* runAgentStream({
          agent: options.kind,
          writer,
          provider: turn.provider,
          conversationId: chatId,
          streamId,
          priorFailure: priorReplyFailure(reply.seedMessage),
          retryLimit: 0,
          openStream: mainStream({ ...parts, transcript }),
        }).pipe(
          Effect.tap(swap.settle),
          Effect.tap((ended) =>
            declareHarnessOutcome({
              purpose: options.purpose,
              end: ended,
              signals,
              waitingOnMember: turn.session.hasUnfinishedTurn(),
              nudgeResult: options.nudgeResult,
              followUp: followUp({ ...parts, writer }),
            }),
          ),
          capHarnessTurn({ writer, agent: options.kind }),
        );

        yield* assertHarnessRepositoriesPublished({
          user,
          coding: options.coding,
          writer,
          provider: turn.provider,
        });

        return end;
      }).pipe(
        Effect.tapError((error) =>
          Ref.set(sandboxGone, true).pipe(
            Effect.zipRight(
              markHarnessTasksLost(chatId).pipe(
                logAndIgnoreFailure({
                  label: "Failed to mark the agent's running tasks as lost",
                  context: { conversationId: chatId },
                }),
              ),
            ),
            Effect.when(() => sandboxWentAway(error)),
          ),
        ),
        endFailedHarnessTurn({
          writer,
          agent: options.kind,
          provider: options.modelProvider,
          conversationId: chatId,
          streamId,
        }),
        Effect.provideService(Scope.Scope, scope),
      ),
  });
});
