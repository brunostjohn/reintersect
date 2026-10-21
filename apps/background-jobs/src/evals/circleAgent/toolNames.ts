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
import { insertToolKey } from "#ai/tools/integrations/toolKeys";
import { ListCircleBookmarks } from "#ai/tools/listCircleBookmarks";
import { ListEmojis } from "#ai/tools/listEmojis";
import { LookupEmoji } from "#ai/tools/lookupEmoji";
import { ReadCallChat } from "#ai/tools/readCallChat";
import { ReadCallTranscript } from "#ai/tools/readCallTranscript";
import { ReadCapabilityGuide } from "#ai/tools/readCapabilityGuide";
import { ReadConversation } from "#ai/tools/readConversation";
import { Remember } from "#ai/tools/remember";
import { SearchMemories } from "#ai/tools/searchMemories";
import { SearchReintersect } from "#ai/tools/searchReintersect";
import { ViewAsset } from "#ai/tools/viewAsset";
import { ViewLink } from "#ai/tools/viewLink";
import { outcomeToolNames } from "#circleAgent/outcomeTools";
import { PinToCircle, pinToCircleOffered } from "#circleAgent/pinToCircle";
import { SCHEDULE_CALL_TOOL_NAME } from "#circleAgent/scheduleCallTool";
import { checkBackOffered, ScheduleCheckBack } from "#circleAgent/scheduleCheckBack";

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
  ViewLink.name,
  FindInLink.name,
  ViewAsset.name,
  FindInAsset.name,
  ...CALL_READ_TOOL_NAMES,
  ListEmojis.name,
  LookupEmoji.name,
] as const;

export const MEMORY_READ_TOOL_NAMES = [SearchMemories.name, ExploreRelations.name] as const;

export const MEMORY_EXTRAS_TOOL_NAMES = [FindPeople.name] as const;

export const MEMORY_WRITE_TOOL_NAMES = [Remember.name, Forget.name] as const;

export const PIN_TOOL_NAME = PinToCircle.name;

export const CHECK_BACK_TOOL_NAME = ScheduleCheckBack.name;

export const CIRCLE_WRITE_TOOL_NAMES = [PIN_TOOL_NAME, CHECK_BACK_TOOL_NAME] as const;

export const SIMULATED_READ_TOOL_NAMES = [
  ...READ_TOOL_NAMES,
  ...MEMORY_READ_TOOL_NAMES,
  ...MEMORY_EXTRAS_TOOL_NAMES,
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
  "StayQuiet",
] as const;

export const MESSAGE_OUTCOME_TOOL_NAMES: ReadonlyArray<string> = ["Reply", "StartChat"];

export const CLOSED_TOOL_NAMES: ReadonlyArray<string> = [
  ...SIMULATED_READ_TOOL_NAMES,
  ...MEMORY_WRITE_TOOL_NAMES,
  ...CIRCLE_WRITE_TOOL_NAMES,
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
}

export const canPin = (role: CircleAgentEvalRole) => role !== "member";

export const EVAL_CHAT_OFFER = "none" as const;

export const offeredOutcomeNames = ({ mode, capabilities }: OfferedToolsOptions) =>
  outcomeToolNames({ mode, decisions: capabilities.decisions, handoff: EVAL_CHAT_OFFER });

export const offeredToolNames = (options: OfferedToolsOptions) => {
  const { mode, capabilities, connectionsAvailable, role } = options;

  return Array.flatten<ReadonlyArray<ReadonlyArray<string>>>([
    READ_TOOL_NAMES,
    capabilities.memory ? MEMORY_READ_TOOL_NAMES : [],
    capabilities.memory && capabilities.memoryExtras ? MEMORY_EXTRAS_TOOL_NAMES : [],
    capabilities.memory ? MEMORY_WRITE_TOOL_NAMES : [],
    pinToCircleOffered({ mode, pin: canPin(role) }) ? [PIN_TOOL_NAME] : [],
    checkBackOffered(mode) ? [CHECK_BACK_TOOL_NAME] : [],
    connectionsAvailable ? CONNECTION_TOOL_NAMES : [],
    integrationToolNames(options),
    [SCHEDULE_CALL_TOOL_NAME],
    offeredOutcomeNames(options),
  ]);
};
