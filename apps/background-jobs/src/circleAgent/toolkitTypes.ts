import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { ConnectedToolsSearchActor, CurrentUser } from "@reintersect/effect/services";
import type { Tool as AiSdkTool, ToolSet } from "ai";
import type { Effect, Option } from "effect";
import type { Audience, PairAudience } from "#ai/tools/audience";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import type { ConversationStatusTurn } from "#circleAgent/conversationStatus/types";
import type { NotepadTurn } from "#circleAgent/notepad/types";
import type { CircleAgentReplyTarget } from "./contextTypes";
import type { AgentActionStore, SlowCallHandoff } from "./ledgerTypes";
import type { SteerRunTurn } from "./steerRunTool";
import { Context, Data } from "effect";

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

export interface CircleAgentToolOffers {
  readonly memoryWrites: boolean;
  readonly connections: boolean;
  readonly pin: boolean;
  readonly checkBack: boolean;
  readonly scheduleCall: boolean;
  readonly notes: boolean;
  readonly routines: boolean;
  readonly watches: boolean;
  readonly steer: boolean;
  readonly status: boolean;
}

export type DirectAgentToolOffers = Pick<
  CircleAgentToolOffers,
  "memoryWrites" | "connections" | "scheduleCall"
>;

export type CircleAgentToolPlace = Data.TaggedEnum<{
  Circle: {
    readonly audience: CircleAudience;
    readonly mode: CircleAgentTrigger;
    readonly agentReply: CircleAgentReplyTarget;
    readonly notepad: NotepadTurn;
    readonly connectionActor: ConnectedToolsSearchActor;
    readonly steerRun?: SteerRunTurn;
    readonly conversationStatus?: ConversationStatusTurn;
  };
  Direct: {
    readonly audience: PairAudience;
    readonly offers: DirectAgentToolOffers;
    readonly tools: ToolSet;
    readonly store: AgentActionStore;
  };
}>;

export const CircleAgentToolPlace = Data.taggedEnum<CircleAgentToolPlace>();

export type CirclePlace = Data.TaggedEnum.Value<CircleAgentToolPlace, "Circle">;

export interface BuildCircleAgentToolsOptions {
  readonly turnId: string;
  readonly place: CircleAgentToolPlace;
  readonly capabilities: CircleAgentToolCapabilities;
  readonly memoryPermissions: AgentMemoryToolContextValue;
  readonly currentUser: Context.Tag.Service<typeof CurrentUser>;
  readonly connections: Option.Option<Record<string, AiSdkTool>>;
  readonly integrationTools?: ToolSet;
  readonly outcomeTools: ToolSet;
  readonly callTools: ToolSet;
  readonly timeZone: string | null;
  readonly inputModalities: ReadonlyArray<string>;
  readonly onLimitReached: Effect.Effect<void>;
  readonly onSlowCall: SlowCallHandoff;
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
