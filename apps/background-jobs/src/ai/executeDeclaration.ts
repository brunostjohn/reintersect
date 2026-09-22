import type { ProviderOptions } from "@ai-sdk/provider-utils";
import type { ModelProvider, PrismaService } from "@reintersect/database";
import type { AgentConversationPurpose, ReasoningEffort } from "@reintersect/effect/schema";
import type { AiPromptRef } from "@reintersect/effect/services";
import type {
  InferUIMessageChunk,
  Instructions,
  LanguageModel,
  ModelMessage,
  ToolSet,
  UIMessageStreamWriter,
} from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { MessageStreamMetadata } from "#ai/streamTiming";
import type { AgentUIMessage } from "#exports/ai/index";
import { streamText, toUIMessageStream } from "@reintersect/effect/ai";
import { withAiSpan } from "@reintersect/effect/services";
import { isStepCount } from "ai";
import { Duration, Effect, HashSet, Option, Record, Ref, Runtime, Stream } from "effect";
import { failOnProviderErrorParts } from "#ai/agentStream";
import { agentTelemetryIntegrations } from "#ai/agentTelemetry";
import { withTrailingCacheBreakpoint } from "#ai/cacheBreakpoints";
import { clientTools } from "#ai/clientTools/index";
import { systemEventToMarkdown } from "#ai/eventsToUiMessages";
import { EXECUTE_DECLARATION_KIND, EXECUTE_DECLARATION_NUDGE } from "#ai/prompts/index";
import { recordStreamTiming } from "#ai/streamTiming";
import { streamErrorMessage } from "#ai/toolErrorText";

export const TASK_OUTCOME_TOOL_NAMES = ["TaskComplete", "TaskFailed"] as const;

export const EXECUTE_DECLARATION_TIMEOUT = Duration.seconds(90);

export type DeclarationSegmentResult = "declared" | "undeclared";

const OUTCOME_TOOL_NAMES = HashSet.fromIterable<string>(TASK_OUTCOME_TOOL_NAMES);

const CLIENT_TOOL_NAMES = HashSet.fromIterable<string>(Record.keys(clientTools));

const DECLARATION_NUDGE_MESSAGE: ModelMessage = {
  role: "user",
  content: [
    {
      type: "text",
      text: systemEventToMarkdown({
        kind: EXECUTE_DECLARATION_KIND,
        body: EXECUTE_DECLARATION_NUDGE,
      }),
    },
  ],
};

const calledToolName = (chunk: InferUIMessageChunk<AgentUIMessage>) =>
  chunk.type === "tool-input-available" ? Option.some(chunk.toolName) : Option.none<string>();

const isOutcomeCall = (chunk: InferUIMessageChunk<AgentUIMessage>) =>
  Option.exists(calledToolName(chunk), (name) => HashSet.has(OUTCOME_TOOL_NAMES, name));

const isClientToolCall = (chunk: InferUIMessageChunk<AgentUIMessage>) =>
  Option.exists(calledToolName(chunk), (name) => HashSet.has(CLIENT_TOOL_NAMES, name));

export interface ExecuteSignals {
  readonly declared: Ref.Ref<boolean>;
  readonly awaitingClient: Ref.Ref<boolean>;
}

export const observeExecuteSignals =
  ({ declared, awaitingClient }: ExecuteSignals) =>
  <E, R>(stream: Stream.Stream<InferUIMessageChunk<AgentUIMessage>, E, R>) =>
    Stream.tap(stream, (chunk) =>
      Effect.when(Ref.set(declared, true), () => isOutcomeCall(chunk)).pipe(
        Effect.zipRight(Effect.when(Ref.set(awaitingClient, true), () => isClientToolCall(chunk))),
      ),
    );

export interface NeedsDeclarationOptions {
  readonly purpose: AgentConversationPurpose;
  readonly end: AgentStreamEnd;
  readonly declared: boolean;
  readonly awaitingClient: boolean;
}

export const needsDeclaration = ({
  purpose,
  end,
  declared,
  awaitingClient,
}: NeedsDeclarationOptions) =>
  purpose === "execute" && end._tag === "completed" && !(declared || awaitingClient);

export interface RunDeclarationSegmentOptions {
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
  readonly model: LanguageModel;
  readonly instructions: Instructions | undefined;
  readonly messages: readonly ModelMessage[];
  readonly tools: ToolSet;
  readonly replyMessageId: string;
  readonly meta: Ref.Ref<MessageStreamMetadata>;
  readonly modelProvider: ModelProvider;
  readonly promptRef: AiPromptRef;
  readonly reasoning?: Exclude<ReasoningEffort, "max"> | undefined;
  readonly providerOptions?: ProviderOptions | undefined;
  readonly runtime: Runtime.Runtime<PrismaService>;
}

const declarationSegment = Effect.fn("ai.executeDeclaration.segment")(function* (
  options: RunDeclarationSegmentOptions,
) {
  const declared = yield* Ref.make(false);
  const telemetryIntegrations = yield* agentTelemetryIntegrations({
    modelProvider: options.modelProvider,
    prompt: options.promptRef,
    spanName: "agent_declaration",
    modelParameters: { reasoning_effort: options.reasoning },
  });

  const { fullStream } = yield* streamText({
    model: options.model,
    instructions: options.instructions,
    messages: withTrailingCacheBreakpoint([...options.messages, DECLARATION_NUDGE_MESSAGE]),
    telemetry: {
      isEnabled: true,
      functionId: "declareAgentOutcome",
      recordInputs: false,
      recordOutputs: false,
      integrations: telemetryIntegrations,
    },
    reasoning: options.reasoning,
    tools: options.tools,
    activeTools: [...TASK_OUTCOME_TOOL_NAMES],
    toolChoice: "required",
    toolOrder: [],
    providerOptions: options.providerOptions,
    stopWhen: isStepCount(1),
  });

  const uiStream = yield* toUIMessageStream<ToolSet, AgentUIMessage>({
    stream: failOnProviderErrorParts(fullStream),
    sendStart: true,
    sendFinish: true,
    onError: streamErrorMessage,
    generateMessageId: () => options.replyMessageId,
    messageMetadata: ({ part }) =>
      Runtime.runSync(options.runtime)(recordStreamTiming({ part, meta: options.meta })),
    runtime: options.runtime,
  });

  yield* Stream.runForEach(
    Stream.tap(uiStream, (chunk) =>
      Effect.when(Ref.set(declared, true), () => isOutcomeCall(chunk)),
    ),
    (chunk) => Effect.sync(() => options.writer.write(chunk)),
  );

  return yield* Effect.map(
    Ref.get(declared),
    (declaredOutcome): DeclarationSegmentResult => (declaredOutcome ? "declared" : "undeclared"),
  );
});

export const runDeclarationSegment = (options: RunDeclarationSegmentOptions) =>
  declarationSegment(options).pipe(
    Effect.scoped,
    Effect.timeout(EXECUTE_DECLARATION_TIMEOUT),
    withAiSpan({
      name: "execute_declaration",
      input: { reply_message_id: options.replyMessageId },
      output: (result) => ({ result }),
      properties: { feature: "agent" },
    }),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("The execute declaration segment produced no outcome", { cause }).pipe(
        Effect.as<DeclarationSegmentResult>("undeclared"),
      ),
    ),
  );

export interface DeclareOutcomeOptions
  extends Omit<RunDeclarationSegmentOptions, "messages" | "replyMessageId"> {
  readonly purpose: AgentConversationPurpose;
  readonly end: AgentStreamEnd;
  readonly signals: ExecuteSignals;
  readonly declarationContext: Ref.Ref<readonly ModelMessage[]>;
  readonly currentReplyMessageId: Ref.Ref<string>;
  readonly nudgeResult: Ref.Ref<Option.Option<DeclarationSegmentResult>>;
}

export const declareOutcome = Effect.fn("ai.executeDeclaration.declareOutcome")(function* (
  options: DeclareOutcomeOptions,
) {
  const declared = yield* Ref.get(options.signals.declared);
  const awaitingClient = yield* Ref.get(options.signals.awaitingClient);

  if (!needsDeclaration({ purpose: options.purpose, end: options.end, declared, awaitingClient })) {
    return;
  }

  const result = yield* runDeclarationSegment({
    ...options,
    messages: yield* Ref.get(options.declarationContext),
    replyMessageId: yield* Ref.get(options.currentReplyMessageId),
  });

  yield* Ref.set(options.nudgeResult, Option.some(result));
});
