import type { CircleAgentTriggerMode } from "@reintersect/effect/schema";
import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema";
import { Array } from "effect";
import { ExploreRelations } from "#ai/tools/exploreRelations";
import { FindInAsset } from "#ai/tools/findInAsset";
import { FindInLink } from "#ai/tools/findInLink";
import { FindPeople } from "#ai/tools/findPeople";
import { Forget } from "#ai/tools/forget";
import { GetCircles } from "#ai/tools/getCircles";
import { GetConversation } from "#ai/tools/getConversation";
import { GetConversations } from "#ai/tools/getConversations";
import { ListCircleBookmarks } from "#ai/tools/listCircleBookmarks";
import { Remember } from "#ai/tools/remember";
import { SearchMemories } from "#ai/tools/searchMemories";
import { SearchReintersect } from "#ai/tools/searchReintersect";
import { ViewAsset } from "#ai/tools/viewAsset";
import { ViewLink } from "#ai/tools/viewLink";
import { outcomeToolNames } from "#circleAgent/outcomeTools";

export const READ_TOOL_NAMES = [
  SearchReintersect.name,
  GetCircles.name,
  ListCircleBookmarks.name,
  GetConversations.name,
  GetConversation.name,
  ViewLink.name,
  FindInLink.name,
  ViewAsset.name,
  FindInAsset.name,
] as const;

export const MEMORY_READ_TOOL_NAMES = [SearchMemories.name, ExploreRelations.name] as const;

export const MEMORY_EXTRAS_TOOL_NAMES = [FindPeople.name] as const;

export const MEMORY_WRITE_TOOL_NAMES = [Remember.name, Forget.name] as const;

export const SIMULATED_READ_TOOL_NAMES = [
  ...READ_TOOL_NAMES,
  ...MEMORY_READ_TOOL_NAMES,
  ...MEMORY_EXTRAS_TOOL_NAMES,
] as const;

export const CONNECTION_SEARCH_TOOL_NAME = CONNECTOR_TOOL_NAMES.COMPOSIO_SEARCH_TOOLS;

export const CONNECTION_EXECUTE_TOOL_NAME = CONNECTOR_TOOL_NAMES.COMPOSIO_MULTI_EXECUTE_TOOL;

export const CONNECTION_TOOL_NAMES = [
  CONNECTION_SEARCH_TOOL_NAME,
  CONNECTION_EXECUTE_TOOL_NAME,
] as const;

export const OUTCOME_TOOL_NAMES = ["Reply", "StartRun", "StartDecision", "StayQuiet"] as const;

export const CLOSED_TOOL_NAMES: ReadonlyArray<string> = [
  ...SIMULATED_READ_TOOL_NAMES,
  ...MEMORY_WRITE_TOOL_NAMES,
  ...CONNECTION_TOOL_NAMES,
  ...OUTCOME_TOOL_NAMES,
];

export interface OfferedToolsOptions {
  readonly mode: CircleAgentTriggerMode;
  readonly capabilities: {
    readonly memory: boolean;
    readonly memoryExtras: boolean;
    readonly decisions: boolean;
  };
  readonly connectionsAvailable: boolean;
}

export const offeredOutcomeNames = ({ mode, capabilities }: OfferedToolsOptions) =>
  outcomeToolNames({ mode, decisions: capabilities.decisions });

export const offeredToolNames = (options: OfferedToolsOptions) => {
  const { capabilities, connectionsAvailable } = options;

  return Array.flatten<ReadonlyArray<ReadonlyArray<string>>>([
    READ_TOOL_NAMES,
    capabilities.memory ? MEMORY_READ_TOOL_NAMES : [],
    capabilities.memory && capabilities.memoryExtras ? MEMORY_EXTRAS_TOOL_NAMES : [],
    capabilities.memory ? MEMORY_WRITE_TOOL_NAMES : [],
    connectionsAvailable ? CONNECTION_TOOL_NAMES : [],
    offeredOutcomeNames(options),
  ]);
};
