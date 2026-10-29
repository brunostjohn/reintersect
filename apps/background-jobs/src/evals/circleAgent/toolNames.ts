import type { CircleAgentTriggerMode } from "@reintersect/effect/schema";
import type { CircleAgentEvalRole } from "#evals/circleAgent/types";
import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema";
import { Array } from "effect";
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
import { insertToolKey } from "#ai/tools/integrations/toolKeys";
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
import { dmReachOffered, ReadMyDirectMessages } from "#circleAgent/dmReach/index";
import { allowsWrite, circleAgentModeTraits, offersOutcome } from "#circleAgent/modes";
import { notepadToolOffers } from "#circleAgent/notepad/policy";
import {
  NOTE_TOOL_NAMES,
  NOTEPAD_TOOL_NAMES,
  ROUTINE_TOOL_NAMES,
  WATCH_TOOL_NAMES,
} from "#circleAgent/notepad/tools";
import { outcomeToolNames } from "#circleAgent/outcomeTools";
import { PinToCircle, pinToCircleOffered } from "#circleAgent/pinToCircle";
import { SCHEDULE_CALL_TOOL_NAME } from "#circleAgent/scheduleCallTool";
import { checkBackOffered, ScheduleCheckBack } from "#circleAgent/scheduleCheckBack";
import { SteerRun } from "#circleAgent/steerRunTool";
import { CircleWaitForVideo } from "#circleAgent/videoWaitTool";

export const CALL_READ_TOOL_NAMES = [
  GetCalls.name,
  GetCall.name,
  ReadCallTranscript.name,
  ReadCallChat.name,
] as const;

export const READ_TOOL_NAMES = [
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
  ...CALL_READ_TOOL_NAMES,
  ListEmojis.name,
  LookupEmoji.name,
] as const;

export const MEMORY_READ_TOOL_NAMES = [SearchMemories.name, ExploreRelations.name] as const;

export const MEMORY_EXTRAS_TOOL_NAMES = [FindPeople.name] as const;

export const MEMORY_WRITE_TOOL_NAMES = [Remember.name, Forget.name] as const;

export const DM_READ_TOOL_NAME = ReadMyDirectMessages.name;

export const WAIT_FOR_VIDEO_TOOL_NAME = CircleWaitForVideo.name;

export const PIN_TOOL_NAME = PinToCircle.name;

export const CHECK_BACK_TOOL_NAME = ScheduleCheckBack.name;

export const STEER_TOOL_NAME = SteerRun.name;

export const STATUS_TOOL_NAME = SetConversationStatus.name;

export const CIRCLE_WRITE_TOOL_NAMES = [
  PIN_TOOL_NAME,
  CHECK_BACK_TOOL_NAME,
  STEER_TOOL_NAME,
  STATUS_TOOL_NAME,
] as const;

export const SIMULATED_READ_TOOL_NAMES = [
  ...READ_TOOL_NAMES,
  ...MEMORY_READ_TOOL_NAMES,
  ...MEMORY_EXTRAS_TOOL_NAMES,
  DM_READ_TOOL_NAME,
] as const;

export const CONNECTION_SEARCH_TOOL_NAME = CONNECTOR_TOOL_NAMES.COMPOSIO_SEARCH_TOOLS;

export const CONNECTION_SCHEMAS_TOOL_NAME = CONNECTOR_TOOL_NAMES.COMPOSIO_GET_TOOL_SCHEMAS;

export const CONNECTION_EXECUTE_TOOL_NAME = CONNECTOR_TOOL_NAMES.COMPOSIO_MULTI_EXECUTE_TOOL;

export const CONNECTION_TOOL_NAMES = [
  CONNECTION_SEARCH_TOOL_NAME,
  CONNECTION_SCHEMAS_TOOL_NAME,
  CONNECTION_EXECUTE_TOOL_NAME,
] as const;

export const OUTCOME_TOOL_NAMES = [
  "Reply",
  "React",
  "StartRun",
  "StartDecision",
  "StartChat",
  "OpenSharedConversation",
  "StayQuiet",
] as const;

export const SHARED_CONVERSATION_TOOL_NAME = "OpenSharedConversation";

export const MESSAGE_OUTCOME_TOOL_NAMES: ReadonlyArray<string> = [
  "Reply",
  "StartChat",
  SHARED_CONVERSATION_TOOL_NAME,
];

export const HANDOFF_OUTCOME_TOOL_NAMES: ReadonlyArray<string> = [
  "StartRun",
  "StartChat",
  "StartDecision",
];

export const CLOSED_TOOL_NAMES: ReadonlyArray<string> = [
  ...SIMULATED_READ_TOOL_NAMES,
  ...MEMORY_WRITE_TOOL_NAMES,
  ...CIRCLE_WRITE_TOOL_NAMES,
  ...NOTEPAD_TOOL_NAMES,
  ...CONNECTION_TOOL_NAMES,
  SCHEDULE_CALL_TOOL_NAME,
  ...OUTCOME_TOOL_NAMES,
];

export interface IntegrationToolNamesOptions {
  readonly integrations?: ReadonlyArray<{ readonly slug: string; readonly type: string }>;
}

export const integrationToolNames = ({ integrations = [] }: IntegrationToolNamesOptions) =>
  Array.map(integrations, ({ slug, type }) => insertToolKey({ slug, blockType: type }));

export interface OfferedToolsOptions extends IntegrationToolNamesOptions {
  readonly mode: CircleAgentTriggerMode;
  readonly capabilities: {
    readonly memory: boolean;
    readonly memoryExtras: boolean;
    readonly decisions: boolean;
  };
  readonly connectionsAvailable: boolean;
  readonly role: CircleAgentEvalRole;
  readonly liveRun?: unknown;
}

export const canPin = (role: CircleAgentEvalRole) => role !== "member";

export const EVAL_CHAT_OFFER = "none" as const;

export const offeredOutcomeNames = ({ mode, capabilities }: OfferedToolsOptions) =>
  outcomeToolNames({ mode, decisions: capabilities.decisions, handoff: EVAL_CHAT_OFFER });

const EVAL_CIRCLE_PLACE = { external: false, connected: false } as const;

export const statusToolOffered = (mode: CircleAgentTriggerMode) =>
  allowsWrite(circleAgentModeTraits(mode), "status");

export const dmReachIn = (mode: CircleAgentTriggerMode) =>
  circleAgentModeTraits(mode).dmReach && dmReachOffered({ trigger: mode, ...EVAL_CIRCLE_PLACE });

const writeToolNames = ({ mode, capabilities, role, liveRun }: OfferedToolsOptions) => {
  const traits = circleAgentModeTraits(mode);
  const notepad = notepadToolOffers({ trigger: mode, ...EVAL_CIRCLE_PLACE });

  return Array.flatten<ReadonlyArray<ReadonlyArray<string>>>([
    capabilities.memory && allowsWrite(traits, "memory") ? MEMORY_WRITE_TOOL_NAMES : [],
    pinToCircleOffered({ traits, pin: canPin(role) }) ? [PIN_TOOL_NAME] : [],
    checkBackOffered(traits) ? [CHECK_BACK_TOOL_NAME] : [],
    allowsWrite(traits, "note") && notepad.notes ? NOTE_TOOL_NAMES : [],
    allowsWrite(traits, "routine") && notepad.routines ? ROUTINE_TOOL_NAMES : [],
    allowsWrite(traits, "watch") && notepad.watches ? WATCH_TOOL_NAMES : [],
    allowsWrite(traits, "steer") && liveRun !== undefined ? [STEER_TOOL_NAME] : [],
    statusToolOffered(mode) ? [STATUS_TOOL_NAME] : [],
  ]);
};

export const offeredToolNames = (options: OfferedToolsOptions) => {
  const { mode, capabilities, connectionsAvailable } = options;
  const traits = circleAgentModeTraits(mode);

  return Array.flatten<ReadonlyArray<ReadonlyArray<string>>>([
    READ_TOOL_NAMES,
    capabilities.memory ? MEMORY_READ_TOOL_NAMES : [],
    capabilities.memory && capabilities.memoryExtras ? MEMORY_EXTRAS_TOOL_NAMES : [],
    writeToolNames(options),
    connectionsAvailable && traits.connectionTools ? CONNECTION_TOOL_NAMES : [],
    traits.integrationTools ? integrationToolNames(options) : [],
    offersOutcome(traits, "ScheduleCall") ? [SCHEDULE_CALL_TOOL_NAME] : [],
    dmReachIn(mode) ? [DM_READ_TOOL_NAME] : [],
    offeredOutcomeNames(options),
  ]);
};
