import type { Tool as AiSdkTool, ToolSet } from "ai";
import type { BuildCircleAgentToolsOptions } from "./toolkitTypes";
import { type Tool, Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option, Record, Runtime } from "effect";
import { lookupEmojiModelOutput } from "#ai/lookupEmojiModelOutput";
import { ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { ExploreRelations, ExploreRelationsLive } from "#ai/tools/exploreRelations";
import { FindInAsset, FindInAssetLive } from "#ai/tools/findInAsset";
import { FindInLink, FindInLinkLive } from "#ai/tools/findInLink";
import { FindPeople, FindPeopleLive } from "#ai/tools/findPeople";
import { Forget, ForgetLive } from "#ai/tools/forget";
import { GetCall, GetCallLive } from "#ai/tools/getCall";
import { GetCalls, GetCallsLive } from "#ai/tools/getCalls";
import { GetCircles, GetCirclesLive } from "#ai/tools/getCircles";
import { GetConversation, GetConversationLive } from "#ai/tools/getConversation";
import { GetConversations, GetConversationsLive } from "#ai/tools/getConversations";
import { ListCircleBookmarks, ListCircleBookmarksLive } from "#ai/tools/listCircleBookmarks";
import { ListEmojis, ListEmojisLive } from "#ai/tools/listEmojis";
import { LookupEmoji, LookupEmojiLive } from "#ai/tools/lookupEmoji";
import { ReadCallChat, ReadCallChatLive } from "#ai/tools/readCallChat";
import { ReadCallTranscript, ReadCallTranscriptLive } from "#ai/tools/readCallTranscript";
import { Remember, RememberLive } from "#ai/tools/remember";
import { SearchMemories, SearchMemoriesLive } from "#ai/tools/searchMemories";
import { SearchReintersect, SearchReintersectLive } from "#ai/tools/searchReintersect";
import { AssetViewContext, ViewAsset, ViewAssetLive } from "#ai/tools/viewAsset";
import { ViewLink, ViewLinkLive } from "#ai/tools/viewLink";
import { viewAssetModelOutput } from "#ai/viewAssetModelOutput";
import { CIRCLE_AGENT_CONNECTION_TOOL_NAMES } from "./connections";
import { withActionLedger } from "./ledgerTools";
import { CircleAgentWriteLedger } from "./ledgerTypes";
import { PinToCircle, PinToCircleLive, pinToCircleOffered } from "./pinToCircle";
import { SCHEDULE_CALL_TOOL_NAME } from "./scheduleCallTool";
import { checkBackOffered, ScheduleCheckBack, ScheduleCheckBackLive } from "./scheduleCheckBack";
import { CircleAgentToolTurn } from "./toolkitTypes";
import { withReadTimeout } from "./toolTimeout";
import { makeCircleAgentWriteLedger } from "./writeLedger";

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
  GetCalls.name,
  GetCall.name,
  ReadCallTranscript.name,
  ReadCallChat.name,
  ListEmojis.name,
  LookupEmoji.name,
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
  GetCalls,
  GetCall,
  ReadCallTranscript,
  ReadCallChat,
  ListEmojis,
  LookupEmoji,
  SearchMemories,
  ExploreRelations,
  FindPeople,
  Remember,
  Forget,
  PinToCircle,
  ScheduleCheckBack,
);

type CircleAgentToolkitTools = (typeof CircleAgentToolkit)["tools"];

type ModelOutputServices =
  | Effect.Effect.Context<ReturnType<typeof viewAssetModelOutput>>
  | Effect.Effect.Context<ReturnType<typeof lookupEmojiModelOutput>>;

type CircleAgentToolServices = Exclude<
  Tool.Requirements<CircleAgentToolkitTools[keyof CircleAgentToolkitTools]> | ModelOutputServices,
  | CurrentUser
  | AgentConversationContext
  | AssetViewContext
  | CircleAgentToolTurn
  | CircleAgentWriteLedger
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
    GetCalls: GetCallsLive,
    GetCall: GetCallLive,
    ReadCallTranscript: ReadCallTranscriptLive,
    ReadCallChat: ReadCallChatLive,
    ListEmojis: ListEmojisLive,
    LookupEmoji: LookupEmojiLive,
    SearchMemories: SearchMemoriesLive,
    ExploreRelations: ExploreRelationsLive,
    FindPeople: FindPeopleLive,
    Remember: RememberLive,
    Forget: ForgetLive,
    PinToCircle: PinToCircleLive,
    ScheduleCheckBack: ScheduleCheckBackLive,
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
  callTools,
  agentReply,
  timeZone,
  inputModalities,
  onLimitReached,
}: BuildCircleAgentToolsOptions) {
  const runtime = yield* Effect.runtime<CircleAgentToolServices>();

  const runPromise = Runtime.runPromise(runtime);
  const todoSemaphore = yield* Effect.makeSemaphore(1);
  const writeLedger = yield* makeCircleAgentWriteLedger(turnId);
  const toolTurn = {
    turnId,
    organizationId: currentUser.orgId,
    postId: audience.sourcePostId,
    circleId: audience.circleId,
    threadRootId: agentReply.threadRootId,
    promiseReplyId: agentReply.replyId,
    timeZone,
  };
  const handlerTools = yield* effectToolkitToAiSdkToolset({
    toolkit: CircleAgentToolkit,
    transformToolEffect: (effect) =>
      effect.pipe(
        Effect.provideService(ToolAudience, audience),
        Effect.provideService(CurrentUser, currentUser),
        Effect.provideService(AgentConversationContext, {
          emojiCircleIds: [audience.circleId],
          todoSemaphore,
          memory: memoryPermissions,
        }),
        Effect.provideService(AssetViewContext, { codingEnabled: false, inputModalities }),
        Effect.provideService(CircleAgentToolTurn, toolTurn),
        Effect.provideService(CircleAgentWriteLedger, writeLedger),
      ),
    runtime,
  }).pipe(Effect.provide(CircleAgentToolkitLive));

  const modelTools: ToolSet = {
    ...handlerTools,
    ViewAsset: {
      ...handlerTools.ViewAsset,
      toModelOutput: ({
        input,
        output,
      }: Parameters<NonNullable<typeof handlerTools.ViewAsset.toModelOutput>>[0]) =>
        viewAssetModelOutput({ codingEnabled: false, inputModalities, input, output }).pipe(
          Effect.provideService(ToolAudience, audience),
          Effect.provideService(CurrentUser, currentUser),
          runPromise,
        ),
    },
    LookupEmoji: {
      ...handlerTools.LookupEmoji,
      toModelOutput: ({
        output,
      }: Parameters<NonNullable<typeof handlerTools.LookupEmoji.toModelOutput>>[0]) =>
        lookupEmojiModelOutput(output).pipe(
          Effect.provideService(CurrentUser, currentUser),
          runPromise,
        ),
    },
  };

  const settled = mode === "checkBack";
  const writesMemory = capabilities.memory && !settled && !memoryPermissions.connectedCircle;
  const allowed = Array.flatten([
    READ_TOOL_NAMES,
    capabilities.memory ? MEMORY_READ_TOOL_NAMES : [],
    capabilities.memory && capabilities.memoryExtras ? MEMORY_EXTRAS_TOOL_NAMES : [],
    writesMemory ? MEMORY_WRITE_TOOL_NAMES : [],
    Option.isSome(connections) && !settled ? CIRCLE_AGENT_CONNECTION_TOOL_NAMES : [],
    pinToCircleOffered({ mode, pin: capabilities.pin }) ? [PinToCircle.name] : [],
    checkBackOffered(mode) ? [ScheduleCheckBack.name] : [],
    settled ? [] : [SCHEDULE_CALL_TOOL_NAME],
    Record.keys(outcomeTools),
  ]);
  const assembled: ToolSet = {
    ...modelTools,
    ...Option.getOrElse(connections, (): Record<string, AiSdkTool> => ({})),
    ...callTools,
    ...outcomeTools,
  };
  const offered = Record.filter(assembled, (_, name) => Array.contains(allowed, name));
  const timed = Record.map(
    Record.filter(offered, (_, name) => Array.contains(TIMED_TOOL_NAMES, name)),
    (original) => withReadTimeout({ original, runPromise }),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": turnId,
    "circle_agent.mode": mode,
    "circle_agent.tool_count": Record.size(offered),
  });

  return yield* withActionLedger({ turnId, tools: { ...offered, ...timed }, onLimitReached });
});
