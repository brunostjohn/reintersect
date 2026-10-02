import type { ModelProvider } from "@reintersect/database";
import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { ToolSet, UIMessageStreamWriter } from "ai";
import type { TurnUser } from "#ai/agentTurnContext";
import type { DeclarationSegmentResult, ExecuteSignals } from "#ai/executeDeclaration";
import type { ReadSandboxFile } from "#ai/harness/activity/index";
import type { SteerBoundarySignal } from "#ai/splitSteerSegments";
import type { CodingConversationContextValue } from "#ai/tools/coding/context";
import type { TranscriptWriter } from "#ai/transcript/index";
import type { AgentUIMessage } from "#exports/ai/index";
import type { HarnessPrompt } from "./harnessPrompt";
import type { HarnessReplyStreamOptions, HarnessTurnServices } from "./harnessReplyStream";
import type { HarnessTurn, OpenHarnessTurnError } from "./types";
import { toUIMessageStream } from "@reintersect/effect/ai";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Deferred, Effect, Option, Ref, Runtime, Scope, Stream } from "effect";
import { priorReplyFailure } from "#ai/agentError";
import { runAgentStream } from "#ai/agentStream";
import { observeExecuteSignals } from "#ai/executeDeclaration";
import { makeHarnessActivityRecorder, markHarnessTasksLost } from "#ai/harness/activity/index";
import { splitSteerSegments } from "#ai/splitSteerSegments";
import { makeMessageTiming, recordStreamTiming } from "#ai/streamTiming";
import { streamErrorMessage } from "#ai/toolErrorText";
import { claimSteersIncludedInContext } from "#exports/services/messageQueue";
import { markHarnessAccount } from "./harnessCredentials";
import { assertHarnessRepositoriesPublished, declareHarnessOutcome } from "./harnessExecute";
import { recordHarnessPromptDelivery } from "./harnessPrompt";
import { streamHarnessReply } from "./harnessReplyStream";
import { recordHarnessCompaction, writeHarnessTodos } from "./harnessSideChannels";
import { makeHarnessSteerState, releaseHarnessSteers, steerHarnessTurn } from "./harnessSteer";
import { harnessUIStream } from "./harnessStream";
import { capHarnessTurn } from "./harnessTurnCap";
import {
  endFailedHarnessTurn,
  HarnessNothingToSendError,
  sandboxWentAway,
} from "./harnessTurnFailure";
import { abortUnfinishedHarnessTurn } from "./harnessTurnRelease";

const NOTHING_TO_SEND = "There was no new message to send to the agent.";

export interface OpenedHarnessTurn {
  readonly turn: HarnessTurn;
  readonly readSandboxFile: ReadSandboxFile<unknown>;
}

export interface StreamHarnessTurnOptions extends Omit<HarnessReplyStreamOptions, "execute"> {
  readonly kind: HarnessKind;
  readonly user: TurnUser;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
  readonly currentReplyMessageId: Ref.Ref<string>;
  readonly prompt: HarnessPrompt;
  readonly attributeSenders: boolean;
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

interface ReplyChunksOptions {
  readonly turn: HarnessTurn;
  readonly fullStream: HarnessFullStream;
  readonly onRaw: (rawValue: unknown) => Effect.Effect<void, never, HarnessTurnServices>;
  readonly messageId: string;
  readonly originalMessages?: AgentUIMessage[];
  readonly segmentReset?: Ref.Ref<boolean>;
}

interface TurnParts {
  readonly turn: HarnessTurn;
  readonly onRaw: (rawValue: unknown) => Effect.Effect<void, never, HarnessTurnServices>;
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
  const boundary = {
    boundary: yield* Ref.make(Option.none<SteerBoundarySignal>()),
    segmentReset: yield* Ref.make(false),
  };
  const signals: ExecuteSignals = {
    declared: yield* Ref.make(false),
    awaitingClient: yield* Ref.make(false),
  };
  const steer = yield* makeHarnessSteerState;
  const todoSemaphore = yield* Effect.makeSemaphore(1);
  const delivered = yield* Ref.make(false);
  const sandboxGone = yield* Ref.make(false);

  yield* claimSteersIncludedInContext(chatId, streamId, prompt.eventIds);

  const noteSandboxGone = (error: unknown) =>
    Ref.set(sandboxGone, true).pipe(Effect.when(() => sandboxWentAway(error)));

  const replyChunks = ({ turn, fullStream, onRaw, ...message }: ReplyChunksOptions) =>
    toUIMessageStream<ToolSet, AgentUIMessage>({
      stream: harnessUIStream({
        stream: fullStream,
        provider: turn.provider,
        secrets: turn.secrets,
        onRaw,
        onCompaction: recordHarnessCompaction({
          conversationId: chatId,
          kind: options.kind,
          user,
          replyMessageId: options.currentReplyMessageId,
        }),
        onTodos: writeHarnessTodos({ conversationId: chatId, user, todoSemaphore }),
      }).pipe(Stream.provideContext(runtime.context)),
      sendReasoning: true,
      sendSources: true,
      sendStart: true,
      sendFinish: true,
      onError: streamErrorMessage,
      originalMessages: message.originalMessages,
      generateMessageId: () => message.messageId,
      messageMetadata: ({ part }) =>
        Runtime.runSync(runtime)(
          recordStreamTiming({ part, meta, segmentReset: message.segmentReset }),
        ),
      runtime,
    });

  const mainStream =
    ({ turn, onRaw, transcript }: MainStreamOptions) =>
    () =>
      Effect.gen(function* () {
        const stepStarted = yield* Deferred.make<void>();

        const result = yield* turn.agent.stream({ session: turn.session, prompt: prompt.text });

        yield* Ref.set(delivered, true);

        const chunks = yield* replyChunks({
          turn,
          fullStream: result.fullStream,
          onRaw,
          messageId: reply.replyMessageId,
          originalMessages: options.uiMessages,
          segmentReset: boundary.segmentReset,
        });

        yield* steerHarnessTurn({
          conversationId: chatId,
          streamId,
          attributeSenders: options.attributeSenders,
          turn,
          boundary,
          commitInitiator: options.commitInitiator,
          state: steer,
          stepStarted,
        }).pipe(Effect.provide(runtime.context));

        return splitSteerSegments(observeExecuteSignals(signals)(chunks), {
          chatId,
          modelProvider: options.modelProvider,
          modelId: options.modelId,
          reasoningEffort: options.reasoningEffort,
          boundary: boundary.boundary,
          currentReplyMessageId: options.currentReplyMessageId,
          seedMessage: reply.seedMessage,
          writer: transcript,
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
    ({ turn, onRaw, writer }: FollowUpOptions) =>
    (text: string) =>
      Effect.gen(function* () {
        const declared = yield* Ref.make(false);

        const result = yield* turn.agent.stream({ session: turn.session, prompt: text });
        const chunks = yield* replyChunks({
          turn,
          fullStream: result.fullStream,
          onRaw,
          messageId: yield* Ref.get(options.currentReplyMessageId),
        });

        yield* Stream.runForEach(
          observeExecuteSignals({ declared, awaitingClient: yield* Ref.make(false) })(chunks),
          (chunk) => Effect.sync(() => writer.write(chunk)),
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
    execute: ({ writer, transcript }) =>
      Effect.gen(function* () {
        if (!prompt.hasInput)
          return yield* new HarnessNothingToSendError({ message: NOTHING_TO_SEND });

        const { turn, readSandboxFile } = yield* options.openTurn;
        const recorder = yield* makeHarnessActivityRecorder({
          conversationId: chatId,
          assistantMessageId: options.currentReplyMessageId,
          readSandboxFile: (path, fromByte) =>
            readSandboxFile(path, fromByte).pipe(Effect.tapError(noteSandboxGone)),
          secrets: turn.secrets,
        });
        const parts = { turn, onRaw: recorder.onRaw };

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
          writer,
          provider: turn.provider,
          priorFailure: priorReplyFailure(reply.seedMessage),
          retryLimit: 0,
          openStream: mainStream({ ...parts, transcript }),
        }).pipe(
          Effect.tap((ended) =>
            Option.match(
              Option.all({
                accountRowId: turn.accountRowId,
                cause: ended._tag === "failed" ? ended.providerCause : Option.none(),
              }),
              {
                onNone: () => Effect.void,
                onSome: ({ accountRowId, cause }) =>
                  markHarnessAccount({
                    userId: user.userId,
                    kind: options.kind,
                    accountRowId,
                    modelId: options.modelId,
                    cause,
                  }),
              },
            ),
          ),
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
          capHarnessTurn(writer),
        );

        yield* assertHarnessRepositoriesPublished({ user, coding: options.coding });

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
        endFailedHarnessTurn({ writer, provider: options.modelProvider, conversationId: chatId }),
        Effect.provideService(Scope.Scope, scope),
      ),
  });
});
