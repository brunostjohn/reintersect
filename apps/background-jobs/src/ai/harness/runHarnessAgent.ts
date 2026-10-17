import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { HarnessSandboxSession } from "@reintersect/effect/services";
import type { ClientToolResult } from "#ai/clientTools/index";
import type { CreateAgentOptions } from "#ai/runAgent";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import type { AgentUIMessage } from "#exports/ai/index";
import type { BuildHarnessInstructionsOptions } from "./harnessInstructions";
import { Array, Effect, Option, Ref } from "effect";
import { loadAgentTurnContext } from "#ai/agentTurnContext";
import { startCodingTurn } from "#ai/codingTurnLifecycle";
import { makeMemoryBlockState, maybeMemoryBlock } from "#ai/memoryBlock";
import { prepareReplyMessage } from "#ai/replyMessage";
import { loadAppBuilderTools } from "#ai/tools/appBuilder/index";
import { loadAttendedIntegrationTools } from "#ai/tools/integrations/index";
import { HarnessSessions } from "#services/harnessSessions";
import { buildHarnessContextBlock } from "./harnessContext";
import { buildHarnessInstructions } from "./harnessInstructions";
import { buildHarnessPrompt } from "./harnessPrompt";
import { freezeHarnessToolset } from "./harnessToolSpecs";
import { buildHarnessToolset } from "./harnessTools";
import { harnessTurnLead } from "./harnessTurnInput";
import { openSelectedHarnessTurn } from "./harnessTurnOpener";
import { streamHarnessTurn } from "./harnessTurnStream";

export interface HarnessConversationOwner {
  readonly memberId: string;
  readonly organizationId: string;
}

export interface RunHarnessAgentOptions
  extends Pick<
    CreateAgentOptions,
    | "attributionMemberId"
    | "modelProvider"
    | "modelId"
    | "memberId"
    | "orgId"
    | "userId"
    | "chatId"
    | "purpose"
    | "initiatedFromPostId"
    | "uiMessages"
    | "modelMessages"
    | "reasoningEffortToUse"
    | "streamId"
    | "assistantMessageId"
    | "startedAt"
    | "continuationRepositoryIds"
    | "triggeringUserMessageId"
    | "turnResult"
    | "streamEnd"
    | "nudgeResult"
    | "memoryRecord"
  > {
  readonly kind: HarnessKind;
  readonly owner: HarnessConversationOwner;
  readonly instructionsContext: Pick<BuildHarnessInstructionsOptions, "user" | "workspace">;
  readonly clientToolResult?: ClientToolResult;
  readonly continuing: boolean;
}

export const harnessTurnPrompt = (purpose: AgentConversationPurpose) => ({
  codingEnabled: true,
  compiledPrompt: "",
  promptRef: {
    name: purpose === "execute" ? "reintersect-harness-execute" : "reintersect-harness",
  },
});

export const runHarnessAgent = Effect.fn("ai.harness.runAgent")(function* (
  options: RunHarnessAgentOptions,
) {
  const sessions = yield* HarnessSessions;

  const { chatId, kind, memberId, modelId, purpose, triggeringUserMessageId } = options;
  const user = { memberId, orgId: options.orgId, userId: options.userId };
  const uiMessages = options.uiMessages as AgentUIMessage[];

  yield* Effect.annotateCurrentSpan({ "harness.kind": kind, "conversation.id": chatId });

  const commitInitiator = yield* Ref.make(options.attributionMemberId);
  const reply = yield* prepareReplyMessage({
    chatId,
    memberId,
    uiMessages,
    assistantMessageId: options.assistantMessageId,
    startedAt: options.startedAt,
    modelProvider: options.modelProvider,
    modelId,
    reasoningEffort: options.reasoningEffortToUse,
  });
  const currentReplyMessageId = yield* Ref.make(reply.replyMessageId);
  const pushRules = yield* Ref.make(Option.none<HarnessSandboxSession>());

  const coding = {
    conversationId: chatId,
    attributionMemberId: commitInitiator,
    triggeringUserMessageId,
    assistantMessageId: currentReplyMessageId,
    pushRules,
    autoPublish: purpose === "execute",
  };

  yield* startCodingTurn({
    conversationId: chatId,
    repositoryIds: options.continuationRepositoryIds,
    user,
    codingContext: coding,
  });

  const turnContext = yield* loadAgentTurnContext({
    codingEnabled: true,
    chatId,
    continuationRepositoryIds: options.continuationRepositoryIds,
    contextMessages: options.modelMessages,
    initiatedFromPostId: options.initiatedFromPostId,
    purpose,
    user,
  });
  const memory: AgentMemoryToolContextValue = {
    allowedScopes: yield* Ref.make(turnContext.memory.allowedScopes),
    privateConversation: turnContext.privateConversation,
    participantMemberIds: turnContext.memory.participantMemberIds,
    triggeringUserMessageId,
    assistantMessageId: currentReplyMessageId,
    attributionMemberId: commitInitiator,
    record: options.memoryRecord,
    sensitiveValues: turnContext.sensitiveValues,
    codingEnabled: true,
    connectedCircle: turnContext.memory.connectedCircle,
    repositories: turnContext.memory.repositories,
  };

  const stored = yield* sessions.load(chatId);
  const appBuilder = yield* loadAppBuilderTools({
    user,
    conversationId: chatId,
    agentKind: kind,
    codingSandbox: true,
    mode: "attended",
  });
  const current = yield* buildHarnessToolset({
    kind,
    purpose,
    conversationId: chatId,
    user,
    turnContext,
    memory,
    coding,
    frozenToolNames: Option.match(stored, {
      onNone: () => [],
      onSome: ({ toolSpecs }) => Array.map(toolSpecs, ({ name }) => name),
    }),
    hostedRepositories: appBuilder.enabled,
  });
  const withIntegrationTools = yield* loadAttendedIntegrationTools({
    conversationId: chatId,
    user,
    agentKind: kind,
  });
  const frozen = yield* freezeHarnessToolset({
    frozen: Option.map(stored, ({ toolSpecs }) => toolSpecs),
    current: withIntegrationTools({ ...appBuilder.tools, ...current }),
  });
  const instructions = yield* Option.match(stored, {
    onNone: () =>
      buildHarnessInstructions({
        purpose,
        conversationId: chatId,
        ...options.instructionsContext,
      }).pipe(
        Effect.map((base) =>
          Option.match(appBuilder.instructions, {
            onNone: () => base,
            onSome: (section) => `${base}\n\n${section}`,
          }),
        ),
      ),
    onSome: (row) => Effect.succeed(row.instructions),
  });

  const memoryState = yield* makeMemoryBlockState;
  const memoryBlock = yield* maybeMemoryBlock({
    circleLabels: turnContext.memory.circleLabels,
    context: memory,
    conversationId: chatId,
    messages: options.modelMessages,
    repositoryLabels: Array.map(turnContext.memory.repositories, ({ label }) => label),
    state: memoryState,
    stepNumber: 0,
    subject: user,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not prepare the memory block", { cause, chatId }).pipe(
        Effect.as(Option.none<string>()),
      ),
    ),
  );
  const prompt = yield* buildHarnessPrompt({
    conversation: { id: chatId, ...options.owner },
    cursor: stored,
    context: buildHarnessContextBlock({
      ...options.instructionsContext,
      memberId,
      promptSuffix: turnContext.promptSuffix,
      memoryBlock,
    }),
    ...harnessTurnLead({
      clientToolResult: options.clientToolResult,
      uiMessages,
      continuing: options.continuing,
    }),
  });

  yield* streamHarnessTurn({
    chatId,
    streamId: options.streamId,
    memberId,
    kind,
    user,
    modelProvider: options.modelProvider,
    modelId,
    reasoningEffort: options.reasoningEffortToUse,
    purpose,
    uiMessages,
    reply,
    currentReplyMessageId,
    prompt,
    commitInitiator,
    coding,
    turnResult: options.turnResult,
    streamEnd: options.streamEnd,
    nudgeResult: options.nudgeResult,
    openTurn: openSelectedHarnessTurn({
      conversationId: chatId,
      user,
      kind,
      modelId,
      reasoningEffort: options.reasoningEffortToUse,
      tools: frozen.tools,
      instructionsForNewSession: instructions,
      toolSpecsForNewSession: frozen.specs,
      streamId: options.streamId,
      attributionMemberId: commitInitiator,
    }).pipe(
      Effect.tap(({ turn }) => Ref.set(pushRules, Option.some(turn.harnessSandbox))),
      Effect.zipLeft(Effect.addFinalizer(() => Ref.set(pushRules, Option.none()))),
    ),
  });
}, Effect.scoped);
