import type { ToolSet } from "ai";
import { Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { Effect, type Runtime } from "effect";
import { ReadAppLog, ReadCircleChat } from "#ai/tools/circleChat/index";
import { ExploreRelations } from "#ai/tools/exploreRelations";
import { FindInAsset } from "#ai/tools/findInAsset";
import { FindInLink } from "#ai/tools/findInLink";
import { FindPeople } from "#ai/tools/findPeople";
import { Forget } from "#ai/tools/forget";
import { GetCall } from "#ai/tools/getCall";
import { GetCalls } from "#ai/tools/getCalls";
import { GetCircles } from "#ai/tools/getCircles";
import { GetConversations } from "#ai/tools/getConversations";
import { GetStories } from "#ai/tools/getStories";
import { ListCircleBookmarks } from "#ai/tools/listCircleBookmarks";
import { ListEmojis } from "#ai/tools/listEmojis";
import { LookupEmoji } from "#ai/tools/lookupEmoji";
import { ReadCallChat } from "#ai/tools/readCallChat";
import { ReadCallTranscript } from "#ai/tools/readCallTranscript";
import { ReadCapabilityGuide } from "#ai/tools/readCapabilityGuide";
import { ReadConversation } from "#ai/tools/readConversation";
import { ReadStory } from "#ai/tools/readStory";
import { Remember } from "#ai/tools/remember";
import { RenderAssetPage } from "#ai/tools/renderAssetPage";
import { SearchMemories } from "#ai/tools/searchMemories";
import { SearchReintersect } from "#ai/tools/searchReintersect";
import { ViewAsset } from "#ai/tools/viewAsset";
import { ViewLink } from "#ai/tools/viewLink";
import { SetConversationStatus } from "#circleAgent/conversationStatus/tool";
import { DmReachSearchReintersect, ReadMyDirectMessages } from "#circleAgent/dmReach/index";
import { CancelRoutine, CancelWatch } from "#circleAgent/notepad/cancelSchedules";
import { CreateRoutine } from "#circleAgent/notepad/createRoutine";
import { CreateWatch } from "#circleAgent/notepad/createWatch";
import { NoteDone, NoteUpdate } from "#circleAgent/notepad/noteChange";
import { NoteWrite } from "#circleAgent/notepad/noteWrite";
import { PinToCircle } from "#circleAgent/pinToCircle";
import { ScheduleCall } from "#circleAgent/scheduleCallTool";
import { ScheduleCheckBack } from "#circleAgent/scheduleCheckBack";
import { SteerRun } from "#circleAgent/steerRunTool";
import { CircleWaitForVideo } from "#circleAgent/videoWaitTool";

const SimulatedToolkit = Toolkit.make(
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
  PinToCircle,
  ScheduleCheckBack,
  ScheduleCall,
  NoteWrite,
  NoteUpdate,
  NoteDone,
  CreateRoutine,
  CancelRoutine,
  CreateWatch,
  CancelWatch,
  SteerRun,
  SetConversationStatus,
);

const DmReachToolkit = Toolkit.make(DmReachSearchReintersect, ReadMyDirectMessages);

export const replaced = () => Effect.dieMessage("An eval simulator replaces this handler");

const SimulatedToolkitHandlers = SimulatedToolkit.toLayer(
  Effect.succeed({
    ReadCapabilityGuide: replaced,
    SearchReintersect: replaced,
    GetCircles: replaced,
    ListCircleBookmarks: replaced,
    GetConversations: replaced,
    ReadConversation: replaced,
    ReadCircleChat: replaced,
    ReadAppLog: replaced,
    GetStories: replaced,
    ReadStory: replaced,
    ViewLink: replaced,
    FindInLink: replaced,
    ViewAsset: replaced,
    FindInAsset: replaced,
    RenderAssetPage: replaced,
    WaitForVideo: replaced,
    GetCalls: replaced,
    GetCall: replaced,
    ReadCallTranscript: replaced,
    ReadCallChat: replaced,
    ListEmojis: replaced,
    LookupEmoji: replaced,
    SearchMemories: replaced,
    ExploreRelations: replaced,
    FindPeople: replaced,
    Remember: replaced,
    Forget: replaced,
    PinToCircle: replaced,
    ScheduleCheckBack: replaced,
    ScheduleCall: replaced,
    NoteWrite: replaced,
    NoteUpdate: replaced,
    NoteDone: replaced,
    CreateRoutine: replaced,
    CancelRoutine: replaced,
    CreateWatch: replaced,
    CancelWatch: replaced,
    SteerRun: replaced,
    SetConversationStatus: replaced,
  } satisfies Toolkit.HandlersFrom<(typeof SimulatedToolkit)["tools"]>),
);

const DmReachToolkitHandlers = DmReachToolkit.toLayer(
  Effect.succeed({
    SearchReintersect: replaced,
    ReadMyDirectMessages: replaced,
  } satisfies Toolkit.HandlersFrom<(typeof DmReachToolkit)["tools"]>),
);

export const simulatedDefinitions = Effect.fn("evals.circleAgent.simulatedDefinitions")(function* (
  runtime: Runtime.Runtime<never>,
) {
  const shared: ToolSet = yield* effectToolkitToAiSdkToolset({
    toolkit: SimulatedToolkit,
    runtime,
    transformToolEffect: replaced,
  }).pipe(Effect.provide(SimulatedToolkitHandlers));
  const dmReach: ToolSet = yield* effectToolkitToAiSdkToolset({
    toolkit: DmReachToolkit,
    runtime,
    transformToolEffect: replaced,
  }).pipe(Effect.provide(DmReachToolkitHandlers));

  return { shared, dmReach };
});
