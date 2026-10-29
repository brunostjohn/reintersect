import type { CurrentUser } from "@reintersect/effect/services";
import type { lookupEmojiModelOutput } from "#ai/lookupEmojiModelOutput";
import type { renderAssetPageModelOutput } from "#ai/renderAssetPageModelOutput";
import type { AgentConversationContext } from "#ai/tools/conversationContext";
import type { AssetViewContext } from "#ai/tools/viewAsset";
import type { viewAssetModelOutput } from "#ai/viewAssetModelOutput";
import type { waitForVideoModelOutput } from "#ai/waitForVideoModelOutput";
import type { makeDmReachSearch, makeReadMyDirectMessages } from "#circleAgent/dmReach/index";
import type { makeDmTaintGate } from "./dmTaint";
import type { CircleAgentWriteLedger } from "./ledgerTypes";
import type { CircleAgentToolTurn } from "./toolkitTypes";
import { type Tool, Toolkit } from "@effect/ai";
import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema";
import { Array, Effect } from "effect";
import {
  ReadAppLog,
  ReadAppLogLive,
  ReadCircleChat,
  ReadCircleChatLive,
} from "#ai/tools/circleChat/index";
import { ExploreRelations, ExploreRelationsLive } from "#ai/tools/exploreRelations";
import { FindInAsset, FindInAssetLive } from "#ai/tools/findInAsset";
import { FindInLink, FindInLinkLive } from "#ai/tools/findInLink";
import { FindPeople, FindPeopleLive } from "#ai/tools/findPeople";
import { Forget, ForgetLive } from "#ai/tools/forget";
import { GetCall, GetCallLive } from "#ai/tools/getCall";
import { GetCalls, GetCallsLive } from "#ai/tools/getCalls";
import { GetCircles, GetCirclesLive } from "#ai/tools/getCircles";
import { GetConversations, GetConversationsLive } from "#ai/tools/getConversations";
import { GetStories, GetStoriesLive } from "#ai/tools/getStories";
import { ListCircleBookmarks, ListCircleBookmarksLive } from "#ai/tools/listCircleBookmarks";
import { ListEmojis, ListEmojisLive } from "#ai/tools/listEmojis";
import { LookupEmoji, LookupEmojiLive } from "#ai/tools/lookupEmoji";
import { ReadCallChat, ReadCallChatLive } from "#ai/tools/readCallChat";
import { ReadCallTranscript, ReadCallTranscriptLive } from "#ai/tools/readCallTranscript";
import { ReadCapabilityGuide, ReadCapabilityGuideLive } from "#ai/tools/readCapabilityGuide";
import { ReadConversation, ReadConversationLive } from "#ai/tools/readConversation";
import { ReadStory, ReadStoryLive } from "#ai/tools/readStory";
import { Remember, RememberLive } from "#ai/tools/remember";
import { RenderAssetPage, RenderAssetPageLive } from "#ai/tools/renderAssetPage";
import { SearchMemories, SearchMemoriesLive } from "#ai/tools/searchMemories";
import { SearchReintersect, SearchReintersectLive } from "#ai/tools/searchReintersect";
import { ViewAsset, ViewAssetLive } from "#ai/tools/viewAsset";
import { ViewLink, ViewLinkLive } from "#ai/tools/viewLink";
import { PinToCircle, PinToCircleLive } from "./pinToCircle";
import { ScheduleCheckBack, ScheduleCheckBackLive } from "./scheduleCheckBack";
import { CircleWaitForVideo, CircleWaitForVideoLive } from "./videoWaitTool";

export const READ_TOOL_NAMES: ReadonlyArray<string> = [
  ReadCapabilityGuide.name,
  SearchReintersect.name,
  GetCircles.name,
  ListCircleBookmarks.name,
  GetConversations.name,
  ReadConversation.name,
  ReadCircleChat.name,
  ReadAppLog.name,
  GetStories.name,
  ReadStory.name,
  ViewLink.name,
  FindInLink.name,
  ViewAsset.name,
  FindInAsset.name,
  RenderAssetPage.name,
  CircleWaitForVideo.name,
  GetCalls.name,
  GetCall.name,
  ReadCallTranscript.name,
  ReadCallChat.name,
  ListEmojis.name,
  LookupEmoji.name,
];

export const STORY_TOOL_NAMES: ReadonlyArray<string> = [GetStories.name, ReadStory.name];

export const MEMORY_READ_TOOL_NAMES: ReadonlyArray<string> = [
  SearchMemories.name,
  ExploreRelations.name,
];

export const MEMORY_EXTRAS_TOOL_NAMES: ReadonlyArray<string> = [FindPeople.name];

export const MEMORY_WRITE_TOOL_NAMES: ReadonlyArray<string> = [Remember.name, Forget.name];

const UNTIMED_READ_TOOL_NAMES: ReadonlyArray<string> = [CircleWaitForVideo.name];

export const TIMED_TOOL_NAMES = Array.difference(
  Array.flatten([
    READ_TOOL_NAMES,
    MEMORY_READ_TOOL_NAMES,
    MEMORY_EXTRAS_TOOL_NAMES,
    [CONNECTOR_TOOL_NAMES.COMPOSIO_SEARCH_TOOLS, CONNECTOR_TOOL_NAMES.COMPOSIO_GET_TOOL_SCHEMAS],
  ]),
  UNTIMED_READ_TOOL_NAMES,
);

export const SharedAgentToolkit = Toolkit.make(
  ReadCapabilityGuide,
  SearchReintersect,
  GetCircles,
  ListCircleBookmarks,
  GetConversations,
  ReadConversation,
  ReadCircleChat,
  ReadAppLog,
  GetStories,
  ReadStory,
  ViewLink,
  FindInLink,
  ViewAsset,
  FindInAsset,
  RenderAssetPage,
  CircleWaitForVideo,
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
);

export const CircleWriteToolkit = Toolkit.make(PinToCircle, ScheduleCheckBack);

type SharedAgentToolkitTools = (typeof SharedAgentToolkit)["tools"];

type CircleWriteToolkitTools = (typeof CircleWriteToolkit)["tools"];

type ModelOutputServices =
  | Effect.Effect.Context<ReturnType<typeof viewAssetModelOutput>>
  | Effect.Effect.Context<ReturnType<typeof renderAssetPageModelOutput>>
  | Effect.Effect.Context<ReturnType<typeof lookupEmojiModelOutput>>
  | Effect.Effect.Context<ReturnType<typeof waitForVideoModelOutput>>;

type DmReachServices =
  | Effect.Effect.Context<ReturnType<typeof makeReadMyDirectMessages>>
  | Effect.Effect.Context<ReturnType<typeof makeDmReachSearch>>
  | Effect.Effect.Context<ReturnType<typeof makeDmTaintGate>>;

export type CircleAgentToolServices = Exclude<
  | Tool.Requirements<SharedAgentToolkitTools[keyof SharedAgentToolkitTools]>
  | Tool.Requirements<CircleWriteToolkitTools[keyof CircleWriteToolkitTools]>
  | ModelOutputServices
  | DmReachServices,
  | CurrentUser
  | AgentConversationContext
  | AssetViewContext
  | CircleAgentToolTurn
  | CircleAgentWriteLedger
>;

export const SharedAgentToolkitLive = SharedAgentToolkit.toLayer(
  Effect.succeed({
    ReadCapabilityGuide: ReadCapabilityGuideLive,
    SearchReintersect: SearchReintersectLive,
    GetCircles: GetCirclesLive,
    ListCircleBookmarks: ListCircleBookmarksLive,
    GetConversations: GetConversationsLive,
    ReadConversation: ReadConversationLive,
    ReadCircleChat: ReadCircleChatLive,
    ReadAppLog: ReadAppLogLive,
    GetStories: GetStoriesLive,
    ReadStory: ReadStoryLive,
    ViewLink: ViewLinkLive,
    FindInLink: FindInLinkLive,
    ViewAsset: ViewAssetLive,
    FindInAsset: FindInAssetLive,
    RenderAssetPage: RenderAssetPageLive,
    WaitForVideo: CircleWaitForVideoLive,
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
  } satisfies Toolkit.HandlersFrom<SharedAgentToolkitTools>),
);

export const CircleWriteToolkitLive = CircleWriteToolkit.toLayer(
  Effect.succeed({
    PinToCircle: PinToCircleLive,
    ScheduleCheckBack: ScheduleCheckBackLive,
  } satisfies Toolkit.HandlersFrom<CircleWriteToolkitTools>),
);
