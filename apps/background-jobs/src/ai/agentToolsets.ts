import type { ToolEffectContext } from "@reintersect/effect/ai";
import type { AgentConversationPurpose, ModelDetails } from "@reintersect/effect/schema";
import type { ToolSet } from "ai";
import type { TurnUser } from "#ai/agentTurnContext";
import type { ChatReaderSet } from "#ai/tools/audience";
import type { CodingConversationContextValue } from "#ai/tools/coding/context";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import type { AgentTurnContext, AgentTurnServices } from "#ai/types";
import type { DirectRunScope } from "#dmExtras/agent/runScope";
import { effectStreamToolToAiSdkTool, effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { CurrentAiTrace, CurrentUser, childTraceContext } from "@reintersect/effect/services";
import { type Context, Effect, Option, Record, Runtime, Scope, Stream, Struct } from "effect";
import { makeConnectedTools } from "#ai/connectedTools/index";
import { Audience, ChatReaders, ToolAudience } from "#ai/tools/audience";
import { browserScreenshotModelOutput } from "#ai/tools/coding/browserScreenshotHandler";
import { CodingConversationContext } from "#ai/tools/coding/context";
import {
  CodingToolkitLive,
  normalizeCodingToolFailure,
  OpenRepositoryStreamLive,
  runCommandStream,
  SubmitDraftPullRequestStreamLive,
} from "#ai/tools/coding/handlers";
import { awaitTasksStream } from "#ai/tools/coding/taskHandlers";
import {
  AwaitTasks,
  CodingToolkit,
  OpenRepository,
  RunCommand,
  SubmitDraftPullRequest,
} from "#ai/tools/coding/tools";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { loadHostedRepositoryTools } from "#ai/tools/hostedRepositories/index";
import { integrationsEnabled } from "#ai/tools/integrations/flag";
import { loadAttendedIntegrationTools } from "#ai/tools/integrations/index";
import {
  ExecuteToolkit,
  ExecuteToolkitLive,
  FullReintersectToolkit,
  FullReintersectToolkitLive,
  PrivateConversationToolkit,
  PrivateConversationToolkitLive,
  withheldAgentToolNames,
} from "#ai/tools/reintersectToolkit";
import { AssetViewContext } from "#ai/tools/viewAsset";
import { agentChatTools } from "#dmExtras/agent/runTools";
import { DirectScopedToolkit, DirectScopedToolkitLive } from "#dmExtras/agent/scopedTools";
import { DirectReadToolkit, DirectReadToolkitLive } from "#dmExtras/agent/tools";
import { clientTools } from "./clientTools";
import { lookupEmojiModelOutput } from "./lookupEmojiModelOutput";
import { readFileModelOutput } from "./readFileModelOutput";
import { renderAssetPageModelOutput } from "./renderAssetPageModelOutput";
import { viewAssetModelOutput } from "./viewAssetModelOutput";
import { waitForVideoModelOutput } from "./waitForVideoModelOutput";

export interface AgentToolsetsOptions {
  readonly user: TurnUser;
  readonly chatId: string;
  readonly purpose: AgentConversationPurpose;
  readonly codingEnabled: boolean;
  readonly modelDetails: ModelDetails;
  readonly turnContext: AgentTurnContext;
  readonly memoryToolContext: AgentMemoryToolContextValue;
  readonly codingConversationContext: CodingConversationContextValue;
  readonly trace: Option.Option<Context.Tag.Service<typeof CurrentAiTrace>>;
  readonly runtime: Runtime.Runtime<AgentTurnServices>;
  readonly turnRuntime: Runtime.Runtime<AgentTurnServices>;
  readonly direct: Option.Option<DirectRunScope>;
  readonly appBuilderTools: Readonly<Record<string, ToolSet[string]>>;
  readonly hostedRepositories: boolean;
}

export const makeAgentToolsets = Effect.fn("ai.makeAgentToolsets")(function* ({
  user,
  chatId,
  purpose,
  codingEnabled,
  modelDetails,
  turnContext,
  memoryToolContext,
  codingConversationContext,
  trace,
  runtime,
  turnRuntime,
  direct,
  appBuilderTools,
  hostedRepositories,
}: AgentToolsetsOptions) {
  const scope = yield* Effect.scope;
  const codingToolSemaphore = yield* Effect.makeSemaphore(1);
  const todoSemaphore = yield* Effect.makeSemaphore(1);

  const { memory, privateConversation } = turnContext;
  const inputModalities = modelDetails.inputModalities ?? [];

  const withToolTrace =
    (toolCallId: string) =>
    <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Option.match(trace, {
        onNone: () => effect,
        onSome: (current) =>
          Effect.provideService(effect, CurrentAiTrace, childTraceContext(current, toolCallId)),
      });

  const toolAudience = Option.match(direct, {
    onNone: () => Audience.Caller(),
    onSome: ({ audience }) => audience,
  });
  const toolChatReaders = Option.match(direct, {
    onNone: () => turnContext.chatReaders,
    onSome: () => Option.none<ChatReaderSet>(),
  });
  const withAudience = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(ToolAudience, toolAudience),
      Effect.provideService(ChatReaders, toolChatReaders),
    );
  const conversationContext = {
    conversationId: chatId,
    todoSemaphore,
    memory: memoryToolContext,
    ...Option.match(direct, {
      onNone: () => ({}),
      onSome: ({ audience }) => ({ emojiCircleIds: audience.allowedCircleIds }),
    }),
  };

  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: FullReintersectToolkit,
    transformToolEffect: (effect, { toolCallId }) =>
      effect.pipe(
        withAudience,
        Effect.provideService(CurrentUser, user),
        Effect.provideService(AgentConversationContext, conversationContext),
        Effect.provideService(AssetViewContext, { codingEnabled, inputModalities }),
        withToolTrace(toolCallId),
      ),
    runtime,
  }).pipe(Effect.provide(FullReintersectToolkitLive));
  const scopedTools = Struct.omit(
    tools,
    ...withheldAgentToolNames({
      memoryAvailable: turnContext.memoryAvailable,
      memoryExtrasAvailable: turnContext.memoryExtrasAvailable,
      connectedCircle: memory.connectedCircle,
    }),
  );
  const turnTools = {
    ...scopedTools,
    ViewAsset: {
      ...tools.ViewAsset,
      toModelOutput: ({
        input,
        output,
      }: Parameters<NonNullable<typeof tools.ViewAsset.toModelOutput>>[0]) =>
        viewAssetModelOutput({ codingEnabled, inputModalities, input, output }).pipe(
          withAudience,
          Effect.provideService(CurrentUser, user),
          Runtime.runPromise(turnRuntime),
        ),
    },
    RenderAssetPage: {
      ...tools.RenderAssetPage,
      toModelOutput: ({
        input,
        output,
      }: Parameters<NonNullable<typeof tools.RenderAssetPage.toModelOutput>>[0]) =>
        renderAssetPageModelOutput({ input, inputModalities, output }).pipe(
          withAudience,
          Effect.provideService(CurrentUser, user),
          Runtime.runPromise(turnRuntime),
        ),
    },
    WaitForVideo: {
      ...tools.WaitForVideo,
      toModelOutput: ({
        input,
        output,
      }: Parameters<NonNullable<typeof tools.WaitForVideo.toModelOutput>>[0]) =>
        waitForVideoModelOutput({ codingEnabled, inputModalities, input, output }).pipe(
          withAudience,
          Effect.provideService(CurrentUser, user),
          Runtime.runPromise(turnRuntime),
        ),
    },
    LookupEmoji: {
      ...tools.LookupEmoji,
      toModelOutput: ({
        output,
      }: Parameters<NonNullable<typeof tools.LookupEmoji.toModelOutput>>[0]) =>
        lookupEmojiModelOutput(output).pipe(
          Effect.provideService(CurrentUser, user),
          Runtime.runPromise(turnRuntime),
        ),
    },
  };

  const executeTools = yield* Effect.if(purpose === "execute", {
    onTrue: () =>
      effectToolkitToAiSdkToolset({
        toolkit: ExecuteToolkit,
        transformToolEffect: (effect, { toolCallId }) =>
          effect.pipe(Effect.provideService(CurrentUser, user), withToolTrace(toolCallId)),
        runtime,
      }).pipe(Effect.provide(ExecuteToolkitLive)),
    onFalse: () => Effect.succeed({}),
  });

  const directTools = yield* Option.match(direct, {
    onNone: () => Effect.succeed({}),
    onSome: ({ audience }) =>
      effectToolkitToAiSdkToolset({
        toolkit: DirectReadToolkit,
        transformToolEffect: (effect, { toolCallId }) =>
          effect.pipe(
            Effect.provideService(ToolAudience, audience),
            Effect.provideService(CurrentUser, user),
            withToolTrace(toolCallId),
          ),
        runtime,
      }).pipe(Effect.provide(DirectReadToolkitLive)),
  });
  const directVariants = yield* Option.match(direct, {
    onNone: () => Effect.succeed({}),
    onSome: ({ audience }) =>
      effectToolkitToAiSdkToolset({
        toolkit: DirectScopedToolkit,
        transformToolEffect: (effect, { toolCallId }) =>
          effect.pipe(
            Effect.provideService(ToolAudience, audience),
            Effect.provideService(CurrentUser, user),
            Effect.provideService(AgentConversationContext, conversationContext),
            withToolTrace(toolCallId),
          ),
        runtime,
      }).pipe(Effect.provide(DirectScopedToolkitLive)),
  });

  const privateConversationTools = yield* Effect.if(privateConversation, {
    onTrue: () =>
      effectToolkitToAiSdkToolset({
        toolkit: PrivateConversationToolkit,
        transformToolEffect: (effect, { toolCallId }) =>
          effect.pipe(Effect.provideService(CurrentUser, user), withToolTrace(toolCallId)),
        runtime,
      }).pipe(Effect.provide(PrivateConversationToolkitLive)),
    onFalse: () => Effect.succeed({}),
  });

  const codingTools = yield* effectToolkitToAiSdkToolset({
    toolkit: CodingToolkit,
    transformToolEffect: (effect, { toolCallId }) =>
      codingToolSemaphore.withPermits(1)(
        effect.pipe(
          withAudience,
          Effect.provideService(CurrentUser, user),
          Effect.provideService(CodingConversationContext, codingConversationContext),
          Effect.provideService(Scope.Scope, scope),
          withToolTrace(toolCallId),
        ),
      ),
    runtime,
  }).pipe(Effect.provide(CodingToolkitLive));
  const codingToolsForModel = {
    ...codingTools,
    ReadFile: {
      ...codingTools.ReadFile,
      toModelOutput: ({
        input,
        output,
      }: Parameters<NonNullable<typeof codingTools.ReadFile.toModelOutput>>[0]) =>
        readFileModelOutput({ input, output, inputModalities }).pipe(
          Effect.provideService(CurrentUser, user),
          Effect.provideService(CodingConversationContext, codingConversationContext),
          Effect.provideService(Scope.Scope, scope),
          Runtime.runPromise(turnRuntime),
        ),
    },
    BrowserScreenshot: {
      ...codingTools.BrowserScreenshot,
      toModelOutput: ({
        output,
      }: Parameters<NonNullable<typeof codingTools.BrowserScreenshot.toModelOutput>>[0]) =>
        browserScreenshotModelOutput({ output, inputModalities }).pipe(
          Effect.provideService(CurrentUser, user),
          Effect.provideService(CodingConversationContext, codingConversationContext),
          Effect.provideService(Scope.Scope, scope),
          Runtime.runPromise(turnRuntime),
        ),
    },
  };

  const transformTaskToolEffect = <A, E, R>(
    effect: Effect.Effect<A, E, R>,
    { toolCallId }: ToolEffectContext,
  ) =>
    effect.pipe(
      withAudience,
      Effect.provideService(CurrentUser, user),
      Effect.provideService(CodingConversationContext, codingConversationContext),
      Effect.provideService(Scope.Scope, scope),
      withToolTrace(toolCallId),
    );
  const transformCodingToolEffect = <A, E, R>(
    effect: Effect.Effect<A, E, R>,
    context: ToolEffectContext,
  ) => codingToolSemaphore.withPermits(1)(transformTaskToolEffect(effect, context));
  const streamingRunCommand = effectStreamToolToAiSdkTool({
    tool: RunCommand,
    handle: (input) =>
      normalizeCodingToolFailure(runCommandStream(input)).pipe(
        Effect.map((results) =>
          results.pipe(
            Stream.catchAll((failure) =>
              Stream.fromEffect(normalizeCodingToolFailure(Effect.fail(failure))),
            ),
            Stream.provideService(CodingConversationContext, codingConversationContext),
            Stream.provideContext(runtime.context),
          ),
        ),
      ),
    runtime,
    transformToolEffect: transformCodingToolEffect,
  });
  const streamingOpenRepository = effectStreamToolToAiSdkTool({
    tool: OpenRepository,
    handle: OpenRepositoryStreamLive,
    runtime,
    transformToolEffect: transformCodingToolEffect,
  });
  const streamingAwaitTasks = effectStreamToolToAiSdkTool({
    tool: AwaitTasks,
    handle: (input) =>
      normalizeCodingToolFailure(awaitTasksStream(input)).pipe(
        Effect.map((snapshots) =>
          snapshots.pipe(
            Stream.catchAll((failure) =>
              Stream.fromEffect(normalizeCodingToolFailure(Effect.fail(failure))),
            ),
            Stream.provideService(CodingConversationContext, codingConversationContext),
            Stream.provideContext(runtime.context),
          ),
        ),
      ),
    runtime,
    transformToolEffect: transformTaskToolEffect,
  });
  const streamingSubmitDraftPullRequest = effectStreamToolToAiSdkTool({
    tool: SubmitDraftPullRequest,
    handle: SubmitDraftPullRequestStreamLive,
    runtime,
    transformToolEffect: transformCodingToolEffect,
  });

  const hostedRepositoryTools = yield* loadHostedRepositoryTools({
    enabled: codingEnabled && hostedRepositories,
    agentKind: "reintersect",
    user,
    coding: codingConversationContext,
    semaphore: codingToolSemaphore,
  });

  const withIntegrationTools = yield* loadAttendedIntegrationTools({
    conversationId: chatId,
    user,
    agentKind: "reintersect",
  });
  const mcpConnectors = yield* integrationsEnabled(user);
  const connectedTools = yield* makeConnectedTools({
    actor: user,
    agentKind: "reintersect",
    conversationId: Option.some(chatId),
    codingToolsActive: codingEnabled,
    host: "agent",
    mode: "attended",
    personalConnections: true,
    mcpConnectors,
  });

  const runCodingTools = codingEnabled
    ? {
        ...appBuilderTools,
        ...hostedRepositoryTools,
        ...codingToolsForModel,
        OpenRepository: streamingOpenRepository,
        RunCommand: streamingRunCommand,
        AwaitTasks: streamingAwaitTasks,
        SubmitDraftPullRequest: streamingSubmitDraftPullRequest,
      }
    : {};

  return {
    agentTools: agentChatTools({
      direct,
      tools: withIntegrationTools({
        ...connectedTools,
        ...clientTools,
        ...turnTools,
        ...executeTools,
        ...privateConversationTools,
        ...runCodingTools,
      }),
      ownToolNames: [...Record.keys(connectedTools), ...Record.keys(clientTools)],
      codingToolNames: Record.keys(runCodingTools),
      directTools,
      directVariants,
    }),
    executeTools,
    codingToolNames: new Set(Object.keys(codingToolsForModel)),
  };
});
