import type { Tool as AiSdkTool, ToolSet } from "ai";
import type { BuildCircleAgentToolsOptions } from "./toolkitTypes";
import { type Tool, Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Either, Match, Option, Record, Runtime, Schema } from "effect";
import { ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { ExploreRelations, ExploreRelationsLive } from "#ai/tools/exploreRelations";
import { FindInAsset, FindInAssetLive } from "#ai/tools/findInAsset";
import { FindInLink, FindInLinkLive } from "#ai/tools/findInLink";
import { FindPeople, FindPeopleLive } from "#ai/tools/findPeople";
import { Forget, ForgetLive } from "#ai/tools/forget";
import { GetCircles, GetCirclesLive } from "#ai/tools/getCircles";
import { GetConversation, GetConversationLive } from "#ai/tools/getConversation";
import { GetConversations, GetConversationsLive } from "#ai/tools/getConversations";
import { ListCircleBookmarks, ListCircleBookmarksLive } from "#ai/tools/listCircleBookmarks";
import { Remember, RememberLive } from "#ai/tools/remember";
import { SearchMemories, SearchMemoriesLive } from "#ai/tools/searchMemories";
import { SearchReintersect, SearchReintersectLive } from "#ai/tools/searchReintersect";
import { AssetViewContext, ViewAsset, ViewAssetLive } from "#ai/tools/viewAsset";
import { ViewLink, ViewLinkLive } from "#ai/tools/viewLink";
import { CIRCLE_AGENT_CONNECTION_TOOL_NAMES } from "./connections";
import { TOOL_TIMEOUT, toolExecutionFailure, withActionLedger } from "./ledgerTools";
import { outcomeToolNames } from "./outcomeTools";

const READ_TOOL_NAMES: ReadonlyArray<string> = [
  SearchReintersect.name,
  GetCircles.name,
  ListCircleBookmarks.name,
  GetConversations.name,
  GetConversation.name,
  ViewLink.name,
  FindInLink.name,
  ViewAsset.name,
  FindInAsset.name,
];

const MEMORY_READ_TOOL_NAMES: ReadonlyArray<string> = [SearchMemories.name, ExploreRelations.name];

const MEMORY_EXTRAS_TOOL_NAMES: ReadonlyArray<string> = [FindPeople.name];

const MEMORY_WRITE_TOOL_NAMES: ReadonlyArray<string> = [Remember.name, Forget.name];

const TIMED_TOOL_NAMES = Array.flatten([
  READ_TOOL_NAMES,
  MEMORY_READ_TOOL_NAMES,
  MEMORY_EXTRAS_TOOL_NAMES,
  [CONNECTOR_TOOL_NAMES.COMPOSIO_SEARCH_TOOLS],
]);

const READ_TIMEOUT_MESSAGE =
  "This read did not answer within 20 seconds, so it returned nothing. Answer from what you already have, or try a narrower read.";

class ReadToolCallError extends Schema.TaggedError<ReadToolCallError>()("ReadToolCallError", {
  cause: Schema.Defect,
}) {}

type ToolExecute = NonNullable<AiSdkTool["execute"]>;
type ToolExecuteParams = Parameters<ToolExecute>[0];
type ToolExecuteOptions = Parameters<ToolExecute>[1];

const CircleAgentToolkit = Toolkit.make(
  SearchReintersect,
  GetCircles,
  ListCircleBookmarks,
  GetConversations,
  GetConversation,
  ViewLink,
  FindInLink,
  ViewAsset,
  FindInAsset,
  SearchMemories,
  ExploreRelations,
  FindPeople,
  Remember,
  Forget,
);

type CircleAgentToolkitTools = (typeof CircleAgentToolkit)["tools"];

type CircleAgentToolServices = Exclude<
  Tool.Requirements<CircleAgentToolkitTools[keyof CircleAgentToolkitTools]>,
  CurrentUser | AgentConversationContext | AssetViewContext
>;

const CircleAgentToolkitLive = CircleAgentToolkit.toLayer(
  Effect.succeed({
    SearchReintersect: SearchReintersectLive,
    GetCircles: GetCirclesLive,
    ListCircleBookmarks: ListCircleBookmarksLive,
    GetConversations: GetConversationsLive,
    GetConversation: GetConversationLive,
    ViewLink: ViewLinkLive,
    FindInLink: FindInLinkLive,
    ViewAsset: ViewAssetLive,
    FindInAsset: FindInAssetLive,
    SearchMemories: SearchMemoriesLive,
    ExploreRelations: ExploreRelationsLive,
    FindPeople: FindPeopleLive,
    Remember: RememberLive,
    Forget: ForgetLive,
  } satisfies Toolkit.HandlersFrom<CircleAgentToolkitTools>),
);

export const buildCircleAgentTools = Effect.fn("circleAgent.buildTools")(function* ({
  turnId,
  mode,
  capabilities,
  audience,
  memoryPermissions,
  currentUser,
  connections,
  outcomeTools,
}: BuildCircleAgentToolsOptions) {
  const runtime = yield* Effect.runtime<CircleAgentToolServices>();

  const runPromise = Runtime.runPromise(runtime);
  const todoSemaphore = yield* Effect.makeSemaphore(1);
  const handlerTools = yield* effectToolkitToAiSdkToolset({
    toolkit: CircleAgentToolkit,
    transformToolEffect: (effect) =>
      effect.pipe(
        Effect.provideService(ToolAudience, audience),
        Effect.provideService(CurrentUser, currentUser),
        Effect.provideService(AgentConversationContext, {
          todoSemaphore,
          memory: memoryPermissions,
        }),
        Effect.provideService(AssetViewContext, { codingEnabled: false, inputModalities: [] }),
      ),
    runtime,
  }).pipe(Effect.provide(CircleAgentToolkitLive));

  const allowed = Array.flatten([
    READ_TOOL_NAMES,
    capabilities.memory ? MEMORY_READ_TOOL_NAMES : [],
    capabilities.memory && capabilities.memoryExtras ? MEMORY_EXTRAS_TOOL_NAMES : [],
    capabilities.memory ? MEMORY_WRITE_TOOL_NAMES : [],
    Option.isSome(connections) ? CIRCLE_AGENT_CONNECTION_TOOL_NAMES : [],
    outcomeToolNames({ mode, decisions: capabilities.decisions }),
  ]);
  const assembled: ToolSet = {
    ...handlerTools,
    ...Option.getOrElse(connections, () => ({})),
    ...outcomeTools,
  };
  const offered = Record.filter(assembled, (_, name) => Array.contains(allowed, name));

  const withToolTimeout = (original: AiSdkTool): AiSdkTool =>
    Option.match(Option.fromNullable(original.execute), {
      onNone: () => original,
      onSome: (execute) => ({
        ...original,
        execute: async (params: ToolExecuteParams, options: ToolExecuteOptions) =>
          Either.getOrThrowWith(
            await runPromise(
              Effect.tryPromise({
                try: (signal) =>
                  Promise.resolve<unknown>(
                    execute.call(original, params, { ...options, abortSignal: signal }),
                  ),
                catch: (cause) => new ReadToolCallError({ cause }),
              }).pipe(Effect.timeout(TOOL_TIMEOUT), Effect.either),
              { signal: options.abortSignal },
            ),
            (error) =>
              Match.valueTags(error, {
                TimeoutException: () => toolExecutionFailure(READ_TIMEOUT_MESSAGE),
                ReadToolCallError: ({ cause }) => cause,
              }),
          ),
      }),
    });

  const timed = Record.map(
    Record.filter(offered, (_, name) => Array.contains(TIMED_TOOL_NAMES, name)),
    withToolTimeout,
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": turnId,
    "circle_agent.mode": mode,
    "circle_agent.tool_count": Record.size(offered),
  });

  return yield* withActionLedger({ turnId, tools: { ...offered, ...timed } });
});
