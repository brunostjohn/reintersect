import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { CurrentUser } from "@reintersect/effect/services";
import type { Tool as AiSdkTool, ToolSet } from "ai";
import type { Data, Effect, Option } from "effect";
import type { Audience } from "#ai/tools/audience";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import type { CircleAgentReplyTarget } from "./contextTypes";
import { Context } from "effect";

export interface CircleAgentToolCapabilities {
  readonly memory: boolean;
  readonly memoryExtras: boolean;
  readonly decisions: boolean;
  readonly pin: boolean;
}

export type CircleAudience = Data.TaggedEnum.Value<Audience, "Circle">;

export interface ScheduleCallToolOptions {
  readonly member: { readonly memberId: string; readonly orgId: string };
  readonly circleId: string;
  readonly timeZone: string;
  readonly writtenTexts: ReadonlyArray<string>;
  readonly relationships: boolean;
  readonly connectedCircle: boolean;
}

export interface BuildCircleAgentToolsOptions {
  readonly turnId: string;
  readonly mode: CircleAgentTrigger;
  readonly capabilities: CircleAgentToolCapabilities;
  readonly audience: CircleAudience;
  readonly memoryPermissions: AgentMemoryToolContextValue;
  readonly currentUser: Context.Tag.Service<typeof CurrentUser>;
  readonly connections: Option.Option<Record<string, AiSdkTool>>;
  readonly outcomeTools: ToolSet;
  readonly callTools: ToolSet;
  readonly agentReply: CircleAgentReplyTarget;
  readonly timeZone: string | null;
  readonly inputModalities: ReadonlyArray<string>;
  readonly onLimitReached: Effect.Effect<void>;
}

export interface CircleAgentToolTurnValue {
  readonly turnId: string;
  readonly organizationId: string;
  readonly postId: string;
  readonly circleId: string;
  readonly threadRootId: string | null;
  readonly promiseReplyId: string;
  readonly timeZone: string | null;
}

export class CircleAgentToolTurn extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentToolTurn",
)<CircleAgentToolTurn, CircleAgentToolTurnValue>() {}
