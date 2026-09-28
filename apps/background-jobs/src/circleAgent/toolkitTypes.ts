import type { CircleAgentTriggerMode } from "@reintersect/effect/schema";
import type { CurrentUser } from "@reintersect/effect/services";
import type { Tool as AiSdkTool, ToolSet } from "ai";
import type { Context, Data, Option } from "effect";
import type { Audience } from "#ai/tools/audience";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";

export interface OutcomeToolsOptions {
  readonly mode: CircleAgentTriggerMode;
  readonly decisions: boolean;
}

export interface CircleAgentToolCapabilities {
  readonly memory: boolean;
  readonly memoryExtras: boolean;
  readonly decisions: boolean;
}

export type CircleAudience = Data.TaggedEnum.Value<Audience, "Circle">;

export interface BuildCircleAgentToolsOptions {
  readonly turnId: string;
  readonly mode: CircleAgentTriggerMode;
  readonly capabilities: CircleAgentToolCapabilities;
  readonly audience: CircleAudience;
  readonly memoryPermissions: AgentMemoryToolContextValue;
  readonly currentUser: Context.Tag.Service<typeof CurrentUser>;
  readonly connections: Option.Option<Record<string, AiSdkTool>>;
  readonly outcomeTools: ToolSet;
}
