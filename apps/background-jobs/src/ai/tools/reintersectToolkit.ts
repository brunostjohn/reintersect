import { Toolkit } from "@effect/ai";
import { Effect } from "effect";
import {
  ReadAppLog,
  ReadAppLogLive,
  ReadCircleChat,
  ReadCircleChatLive,
} from "#ai/tools/circleChat/index";
import { AddTodo, AddTodoLive } from "./addTodo";
import { CheckConnections, CheckConnectionsLive } from "./checkConnections";
import { ExploreRelations, ExploreRelationsLive } from "./exploreRelations";
import { FindInAsset, FindInAssetLive } from "./findInAsset";
import { FindInLink, FindInLinkLive } from "./findInLink";
import { FindPeople, FindPeopleLive } from "./findPeople";
import { Forget, ForgetLive } from "./forget";
import { GetCall, GetCallLive } from "./getCall";
import { GetCalls, GetCallsLive } from "./getCalls";
import { GetCircles, GetCirclesLive } from "./getCircles";
import { GetComponentDetails, GetComponentDetailsLive } from "./getComponentDetails";
import { GetConversations, GetConversationsLive } from "./getConversations";
import { GetRecentActivity, GetRecentActivityLive } from "./getRecentActivity";
import { GetStories, GetStoriesLive } from "./getStories";
import { ListCircleBookmarks, ListCircleBookmarksLive } from "./listCircleBookmarks";
import { ListEmojis, ListEmojisLive } from "./listEmojis";
import { LookupEmoji, LookupEmojiLive } from "./lookupEmoji";
import { MarkTodoDone, MarkTodoDoneLive } from "./markTodoDone";
import { PromoteMemory, PromoteMemoryLive } from "./promoteMemory";
import { ReadCallChat, ReadCallChatLive } from "./readCallChat";
import { ReadCallTranscript, ReadCallTranscriptLive } from "./readCallTranscript";
import { ReadCapabilityGuide, ReadCapabilityGuideLive } from "./readCapabilityGuide";
import { ReadConversation, ReadConversationLive } from "./readConversation";
import { ReadStory, ReadStoryLive } from "./readStory";
import { Remember, RememberLive } from "./remember";
import { RenderAssetPage, RenderAssetPageLive } from "./renderAssetPage";
import { ReportProgress, ReportProgressLive } from "./reportProgress";
import { SearchConversations, SearchConversationsLive } from "./searchConversations";
import { SearchMemories, SearchMemoriesLive } from "./searchMemories";
import { SearchReintersect, SearchReintersectLive } from "./searchReintersect";
import { SetTodos, SetTodosLive } from "./setTodos";
import { TaskComplete, TaskCompleteLive } from "./taskComplete";
import { TaskFailed, TaskFailedLive } from "./taskFailed";
import { UpdateTodoStatus, UpdateTodoStatusLive } from "./updateTodoStatus";
import { ViewAsset, ViewAssetLive } from "./viewAsset";
import { ViewLink, ViewLinkLive } from "./viewLink";
import { WaitForVideo, WaitForVideoLive } from "./waitForVideo";

export const ReintersectToolkit = Toolkit.make(
  SearchReintersect,
  GetCircles,
  ListCircleBookmarks,
  GetConversations,
  ReadConversation,
  ReadCircleChat,
  ReadAppLog,
  GetStories,
  ReadStory,
);

export const AgentOnlyReintersectToolkit = Toolkit.make(
  ReadCapabilityGuide,
  CheckConnections,
  ReportProgress,
  SetTodos,
  AddTodo,
  MarkTodoDone,
  UpdateTodoStatus,
  GetComponentDetails,
  ViewAsset,
  FindInAsset,
  ViewLink,
  FindInLink,
  RenderAssetPage,
  WaitForVideo,
  LookupEmoji,
  ListEmojis,
  SearchMemories,
  ExploreRelations,
  Remember,
  Forget,
  PromoteMemory,
  SearchConversations,
  FindPeople,
  GetCalls,
  GetCall,
  ReadCallTranscript,
  ReadCallChat,
);

export const MemoryToolkit = Toolkit.make(SearchMemories, ExploreRelations, Remember, Forget);

export const MEMORY_TOOL_NAMES = [
  "SearchMemories",
  "ExploreRelations",
  "Remember",
  "Forget",
  "PromoteMemory",
] as const;

export const CONNECTED_CIRCLE_WITHHELD_TOOL_NAMES = ["Remember", "PromoteMemory"] as const;

export const MEMORY_EXTRAS_TOOL_NAMES = ["SearchConversations", "FindPeople"] as const;

interface WithheldAgentToolNamesOptions {
  readonly memoryAvailable: boolean;
  readonly memoryExtrasAvailable: boolean;
  readonly connectedCircle: boolean;
}

export const withheldAgentToolNames = ({
  memoryAvailable,
  memoryExtrasAvailable,
  connectedCircle,
}: WithheldAgentToolNamesOptions) => [
  ...(memoryAvailable ? [] : MEMORY_TOOL_NAMES),
  ...(memoryExtrasAvailable ? [] : MEMORY_EXTRAS_TOOL_NAMES),
  ...(connectedCircle ? CONNECTED_CIRCLE_WITHHELD_TOOL_NAMES : []),
];

export const ExecuteToolkit = Toolkit.make(TaskComplete, TaskFailed);

export const PrivateConversationToolkit = Toolkit.make(GetRecentActivity);

export const ReintersectToolkitLive = {
  SearchReintersect: SearchReintersectLive,
  GetCircles: GetCirclesLive,
  ListCircleBookmarks: ListCircleBookmarksLive,
  GetConversations: GetConversationsLive,
  ReadConversation: ReadConversationLive,
  ReadCircleChat: ReadCircleChatLive,
  ReadAppLog: ReadAppLogLive,
  GetStories: GetStoriesLive,
  ReadStory: ReadStoryLive,
} satisfies Toolkit.HandlersFrom<(typeof ReintersectToolkit)["tools"]>;

export const MemoryToolkitLive = {
  SearchMemories: SearchMemoriesLive,
  ExploreRelations: ExploreRelationsLive,
  Remember: RememberLive,
  Forget: ForgetLive,
} satisfies Toolkit.HandlersFrom<(typeof MemoryToolkit)["tools"]>;

export const AgentOnlyReintersectToolkitLive = {
  ReadCapabilityGuide: ReadCapabilityGuideLive,
  CheckConnections: CheckConnectionsLive,
  ReportProgress: ReportProgressLive,
  SetTodos: SetTodosLive,
  AddTodo: AddTodoLive,
  MarkTodoDone: MarkTodoDoneLive,
  UpdateTodoStatus: UpdateTodoStatusLive,
  GetComponentDetails: GetComponentDetailsLive,
  ViewAsset: ViewAssetLive,
  FindInAsset: FindInAssetLive,
  ViewLink: ViewLinkLive,
  FindInLink: FindInLinkLive,
  RenderAssetPage: RenderAssetPageLive,
  WaitForVideo: WaitForVideoLive,
  LookupEmoji: LookupEmojiLive,
  ListEmojis: ListEmojisLive,
  ...MemoryToolkitLive,
  PromoteMemory: PromoteMemoryLive,
  SearchConversations: SearchConversationsLive,
  FindPeople: FindPeopleLive,
  GetCalls: GetCallsLive,
  GetCall: GetCallLive,
  ReadCallTranscript: ReadCallTranscriptLive,
  ReadCallChat: ReadCallChatLive,
} satisfies Toolkit.HandlersFrom<(typeof AgentOnlyReintersectToolkit)["tools"]>;

export const ExecuteToolkitLive = ExecuteToolkit.toLayer(
  Effect.succeed({
    TaskComplete: TaskCompleteLive,
    TaskFailed: TaskFailedLive,
  } satisfies Toolkit.HandlersFrom<(typeof ExecuteToolkit)["tools"]>),
);

export const PrivateConversationToolkitLive = PrivateConversationToolkit.toLayer(
  Effect.succeed({
    GetRecentActivity: GetRecentActivityLive,
  } satisfies Toolkit.HandlersFrom<(typeof PrivateConversationToolkit)["tools"]>),
);

export const FullReintersectToolkit = Toolkit.merge(
  ReintersectToolkit,
  AgentOnlyReintersectToolkit,
);

export const FullReintersectToolkitLive = FullReintersectToolkit.toLayer(
  Effect.succeed({
    ...ReintersectToolkitLive,
    ...AgentOnlyReintersectToolkitLive,
  }),
);
