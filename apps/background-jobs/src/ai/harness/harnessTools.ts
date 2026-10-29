import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import type { ToolEffectContext } from "@reintersect/effect/ai";
import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { loadAgentTurnContext, TurnUser } from "#ai/agentTurnContext";
import type { ClientToolName } from "#ai/clientTools/index";
import type { ConnectedToolsTurn } from "#ai/connectedTools/index";
import type { CodingConversationContextValue } from "#ai/tools/coding/context";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import type { AssetViewContextValue } from "#ai/tools/viewAsset";
import type { CodingToolName } from "#exports/ai/codingToolNames";
import type { LayersProvidedByMainLive } from "#layers";
import type { MemoryScheduling } from "#memory/scheduling";
import type { AgentReferenceScheduler } from "#services/agentReferenceScheduling";
import type { CallDoItScheduling } from "#services/callDoItScheduling";
import type { PageRender } from "#services/pageRender";
import type { SearchSyncScheduler } from "#services/searchSync";
import { effectStreamToolToAiSdkTool, effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import {
  CurrentAiTrace,
  CurrentUser,
  childTraceContext,
  currentAiTrace,
} from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, Record, Scope } from "effect";
import { clientTools } from "#ai/clientTools/index";
import { CONNECTED_TOOL_NAMES, makeConnectedTools } from "#ai/connectedTools/index";
import { lookupEmojiModelOutput } from "#ai/lookupEmojiModelOutput";
import { renderAssetPageModelOutput } from "#ai/renderAssetPageModelOutput";
import { ChatReaders } from "#ai/tools/audience";
import { browserScreenshotModelOutput } from "#ai/tools/coding/browserScreenshotHandler";
import { CodingConversationContext } from "#ai/tools/coding/context";
import {
  CodingToolkitLive,
  OpenRepositoryStreamLive,
  SubmitDraftPullRequestStreamLive,
} from "#ai/tools/coding/handlers";
import { CodingToolkit, OpenRepository, SubmitDraftPullRequest } from "#ai/tools/coding/tools";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import {
  HOSTED_REPOSITORY_TOOL_NAMES,
  loadHostedRepositoryTools,
} from "#ai/tools/hostedRepositories/index";
import { integrationsEnabled } from "#ai/tools/integrations/flag";
import {
  CONNECTED_CIRCLE_WITHHELD_TOOL_NAMES,
  ExecuteToolkit,
  ExecuteToolkitLive,
  FullReintersectToolkit,
  FullReintersectToolkitLive,
  MEMORY_EXTRAS_TOOL_NAMES,
  MEMORY_TOOL_NAMES,
  PrivateConversationToolkit,
  PrivateConversationToolkitLive,
} from "#ai/tools/reintersectToolkit";
import { AssetViewContext } from "#ai/tools/viewAsset";
import { viewAssetModelOutput } from "#ai/viewAssetModelOutput";
import { waitForVideoModelOutput } from "#ai/waitForVideoModelOutput";
import { BROWSER_TOOL_NAMES } from "#exports/ai/codingToolNames";
import { HARNESS_IMAGE_MODALITIES, sandboxImageResult, withSandboxImages } from "./harnessImages";
import { spanHarnessHostTools } from "./harnessToolSpans";

type HarnessToolServices =
  | AgentReferenceScheduler
  | CallDoItScheduling
  | LayersProvidedByMainLive
  | MemoryScheduling
  | PageRender
  | SearchSyncScheduler;

type AgentTurnContext = Effect.Effect.Success<ReturnType<typeof loadAgentTurnContext>>;

export const HARNESS_KNOWLEDGE_TOOL_NAMES = [
  "ReadCapabilityGuide",
  "SearchReintersect",
  "GetCircles",
  "ListCircleBookmarks",
  "GetConversations",
  "ReadConversation",
  "ReadCircleChat",
  "ReadAppLog",
  "GetStories",
  "ReadStory",
  "CheckConnections",
  "ReportProgress",
  "ViewAsset",
  "FindInAsset",
  "ViewLink",
  "FindInLink",
  "RenderAssetPage",
  "WaitForVideo",
  "LookupEmoji",
  "ListEmojis",
  "GetCalls",
  "GetCall",
  "ReadCallTranscript",
  "ReadCallChat",
] as const satisfies ReadonlyArray<keyof typeof FullReintersectToolkit.tools>;

export const HARNESS_PRIVATE_TOOL_NAMES = ["GetRecentActivity"] as const satisfies ReadonlyArray<
  keyof typeof PrivateConversationToolkit.tools
>;

export const HARNESS_CODING_TOOL_NAMES = [
  "ListRepositories",
  "OpenRepository",
  "CommitChanges",
  "SubmitDraftPullRequest",
  "CheckPullRequest",
  "DownloadAsset",
  "PublishFiles",
  "StartPreview",
  "ListPreviews",
  "ShowPreview",
  "StopPreview",
  "MarkPullRequestReady",
  "ClosePullRequest",
  ...BROWSER_TOOL_NAMES,
] as const satisfies ReadonlyArray<CodingToolName>;

export const HARNESS_CLIENT_TOOL_NAMES = {
  claudeCode: ["createConnection"],
  codex: ["createConnection", "multiChoice"],
} as const satisfies Record<HarnessKind, ReadonlyArray<ClientToolName>>;

export const HARNESS_EXECUTE_TOOL_NAMES = [
  "TaskComplete",
  "TaskFailed",
] as const satisfies ReadonlyArray<keyof typeof ExecuteToolkit.tools>;

const HARNESS_ASSET_VIEW: AssetViewContextValue = {
  codingEnabled: true,
  inputModalities: HARNESS_IMAGE_MODALITIES,
};

interface HarnessToolNamesOptions {
  readonly kind: HarnessKind;
  readonly purpose: AgentConversationPurpose;
  readonly memoryAvailable: boolean;
  readonly memoryExtrasAvailable: boolean;
  readonly privateConversation: boolean;
  readonly connectedCircle: boolean;
}

const harnessToolNames = ({
  kind,
  purpose,
  memoryAvailable,
  memoryExtrasAvailable,
  privateConversation,
  connectedCircle,
}: HarnessToolNamesOptions) =>
  Array.difference<string>(
    [
      ...HARNESS_KNOWLEDGE_TOOL_NAMES,
      ...(memoryAvailable ? MEMORY_TOOL_NAMES : []),
      ...(memoryExtrasAvailable ? MEMORY_EXTRAS_TOOL_NAMES : []),
      ...(privateConversation ? HARNESS_PRIVATE_TOOL_NAMES : []),
      ...HARNESS_CODING_TOOL_NAMES,
      ...HARNESS_CLIENT_TOOL_NAMES[kind],
      ...(purpose === "execute" ? HARNESS_EXECUTE_TOOL_NAMES : []),
    ],
    connectedCircle ? CONNECTED_CIRCLE_WITHHELD_TOOL_NAMES : [],
  );

export interface BuildHarnessToolsetOptions {
  readonly kind: HarnessKind;
  readonly purpose: AgentConversationPurpose;
  readonly conversationId: string;
  readonly user: TurnUser;
  readonly turnContext: Pick<
    AgentTurnContext,
    "chatReaders" | "memoryAvailable" | "memoryExtrasAvailable" | "privateConversation"
  >;
  readonly memory: AgentMemoryToolContextValue;
  readonly coding: CodingConversationContextValue;
  readonly hostedRepositories: boolean;
}

export const buildHarnessToolset = Effect.fn("ai.harness.buildToolset")(function* ({
  kind,
  purpose,
  conversationId,
  user,
  turnContext,
  memory,
  coding,
  hostedRepositories,
}: BuildHarnessToolsetOptions) {
  const runtime = yield* Effect.runtime<HarnessToolServices>();
  const scope = yield* Effect.scope;
  const codingToolSemaphore = yield* Effect.makeSemaphore(1);
  const todoSemaphore = yield* Effect.makeSemaphore(1);

  const trace = yield* currentAiTrace;
  const withToolTrace =
    (toolCallId: string) =>
    <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Option.match(trace, {
        onNone: () => effect,
        onSome: (current) =>
          Effect.provideService(effect, CurrentAiTrace, childTraceContext(current, toolCallId)),
      });
  const transformCodingToolEffect = <A, E, R>(
    effect: Effect.Effect<A, E, R>,
    { toolCallId }: ToolEffectContext,
  ) =>
    codingToolSemaphore.withPermits(1)(
      effect.pipe(
        Effect.provideService(ChatReaders, turnContext.chatReaders),
        Effect.provideService(CurrentUser, user),
        Effect.provideService(CodingConversationContext, coding),
        Effect.provideService(Scope.Scope, scope),
        withToolTrace(toolCallId),
      ),
    );
  const withImageContext = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(ChatReaders, turnContext.chatReaders),
      Effect.provideService(CurrentUser, user),
      Effect.provideService(CodingConversationContext, coding),
      Effect.provideService(Scope.Scope, scope),
    );
  const toSandboxImages = (toolCallId: string) => (output: ToolResultOutput) =>
    sandboxImageResult({ toolCallId, output });

  const workspaceTools = yield* effectToolkitToAiSdkToolset({
    toolkit: FullReintersectToolkit,
    transformToolEffect: (effect, { toolCallId }) =>
      effect.pipe(
        Effect.provideService(ChatReaders, turnContext.chatReaders),
        Effect.provideService(CurrentUser, user),
        Effect.provideService(AgentConversationContext, { conversationId, todoSemaphore, memory }),
        Effect.provideService(AssetViewContext, HARNESS_ASSET_VIEW),
        withToolTrace(toolCallId),
      ),
    runtime,
  }).pipe(Effect.provide(FullReintersectToolkitLive));
  const executeTools = yield* effectToolkitToAiSdkToolset({
    toolkit: ExecuteToolkit,
    transformToolEffect: (effect, { toolCallId }) =>
      effect.pipe(Effect.provideService(CurrentUser, user), withToolTrace(toolCallId)),
    runtime,
  }).pipe(Effect.provide(ExecuteToolkitLive));
  const privateConversationTools = yield* effectToolkitToAiSdkToolset({
    toolkit: PrivateConversationToolkit,
    transformToolEffect: (effect, { toolCallId }) =>
      effect.pipe(Effect.provideService(CurrentUser, user), withToolTrace(toolCallId)),
    runtime,
  }).pipe(Effect.provide(PrivateConversationToolkitLive));
  const codingTools = yield* effectToolkitToAiSdkToolset({
    toolkit: CodingToolkit,
    transformToolEffect: transformCodingToolEffect,
    runtime,
  }).pipe(Effect.provide(CodingToolkitLive));
  const hostedRepositoryTools = yield* loadHostedRepositoryTools({
    enabled: hostedRepositories,
    agentKind: kind,
    user,
    coding,
    semaphore: codingToolSemaphore,
  });
  const mcpConnectors = yield* integrationsEnabled(user);
  const connectedTurn: ConnectedToolsTurn = {
    actor: user,
    agentKind: kind,
    conversationId: Option.some(conversationId),
    codingToolsActive: true,
    host: "harness",
    mode: "attended",
    personalConnections: true,
    mcpConnectors,
  };
  const connectedTools = yield* makeConnectedTools(connectedTurn);

  const allowed = HashSet.fromIterable([
    ...CONNECTED_TOOL_NAMES,
    ...harnessToolNames({
      kind,
      purpose,
      memoryAvailable: turnContext.memoryAvailable,
      memoryExtrasAvailable: turnContext.memoryExtrasAvailable,
      privateConversation: turnContext.privateConversation,
      connectedCircle: memory.connectedCircle,
    }),
    ...(hostedRepositories ? HOSTED_REPOSITORY_TOOL_NAMES : []),
  ]);

  const tools = Record.filter(
    {
      ...connectedTools,
      ...clientTools,
      ...workspaceTools,
      ...executeTools,
      ...privateConversationTools,
      ...codingTools,
      ...hostedRepositoryTools,
      OpenRepository: effectStreamToolToAiSdkTool({
        tool: OpenRepository,
        handle: OpenRepositoryStreamLive,
        runtime,
        transformToolEffect: transformCodingToolEffect,
      }),
      SubmitDraftPullRequest: effectStreamToolToAiSdkTool({
        tool: SubmitDraftPullRequest,
        handle: SubmitDraftPullRequestStreamLive,
        runtime,
        transformToolEffect: transformCodingToolEffect,
      }),
      ViewAsset: withSandboxImages({
        tool: workspaceTools.ViewAsset,
        runtime,
        adapt: ({ toolCallId, input, output }) =>
          viewAssetModelOutput({
            codingEnabled: true,
            inputModalities: HARNESS_IMAGE_MODALITIES,
            input,
            output,
          }).pipe(Effect.flatMap(toSandboxImages(toolCallId)), withImageContext),
      }),
      RenderAssetPage: withSandboxImages({
        tool: workspaceTools.RenderAssetPage,
        runtime,
        adapt: ({ toolCallId, input, output }) =>
          renderAssetPageModelOutput({
            input,
            inputModalities: HARNESS_IMAGE_MODALITIES,
            output,
          }).pipe(Effect.flatMap(toSandboxImages(toolCallId)), withImageContext),
      }),
      WaitForVideo: withSandboxImages({
        tool: workspaceTools.WaitForVideo,
        runtime,
        adapt: ({ toolCallId, input, output }) =>
          waitForVideoModelOutput({
            codingEnabled: true,
            inputModalities: HARNESS_IMAGE_MODALITIES,
            input,
            output,
          }).pipe(Effect.flatMap(toSandboxImages(toolCallId)), withImageContext),
      }),
      LookupEmoji: withSandboxImages({
        tool: workspaceTools.LookupEmoji,
        runtime,
        adapt: ({ toolCallId, output }) =>
          lookupEmojiModelOutput(output).pipe(
            Effect.flatMap(toSandboxImages(toolCallId)),
            withImageContext,
          ),
      }),
      BrowserScreenshot: withSandboxImages({
        tool: codingTools.BrowserScreenshot,
        runtime,
        adapt: ({ toolCallId, output }) =>
          browserScreenshotModelOutput({ output, inputModalities: HARNESS_IMAGE_MODALITIES }).pipe(
            Effect.flatMap(toSandboxImages(toolCallId)),
            withImageContext,
          ),
      }),
    },
    (_candidate, name) => HashSet.has(allowed, name),
  );

  return yield* spanHarnessHostTools(tools);
});
