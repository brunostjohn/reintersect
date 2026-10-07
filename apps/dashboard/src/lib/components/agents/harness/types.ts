import type { AgentToolTiming, WebSearchSource } from "@reintersect/background-jobs/ai";
import type {
  CodingToolPartShape,
  CodingToolState,
  CommandStatus,
} from "$lib/components/agents/parts/codingActivity";
import type { ChainPart } from "$lib/components/agents/parts/types";

export interface HarnessWebSearchStep {
  readonly kind: "webSearch";
  readonly query?: string;
  readonly sources: ReadonlyArray<WebSearchSource>;
}

export interface HarnessSubagentStep {
  readonly kind: "subagent";
  readonly description?: string;
  readonly subagentType?: string;
  readonly prompt?: string;
  readonly result?: string;
  readonly background: boolean;
  readonly agentId?: string;
}

export interface HarnessBackgroundCommandStep {
  readonly kind: "backgroundCommand";
  readonly command: string;
  readonly description?: string;
  readonly taskId?: string;
}

export interface HarnessToolStep {
  readonly kind: "tool";
  readonly name: string;
  readonly server?: string;
  readonly input: unknown;
  readonly output: unknown;
}

export interface HarnessWebPageStep {
  readonly kind: "webPage";
  readonly url?: string;
  readonly prompt?: string;
  readonly summary?: string;
}

export interface HarnessPlanStep {
  readonly kind: "plan";
  readonly plan?: string;
}

export interface HarnessSkillStep {
  readonly kind: "skill";
  readonly skill?: string;
}

export interface HarnessMonitorStep {
  readonly kind: "monitor";
  readonly command?: string;
  readonly url?: string;
  readonly description?: string;
}

export type HarnessAgentAction = "message" | "wait" | "close" | "resume";

export interface HarnessAgentTarget {
  readonly agentIds: ReadonlyArray<string>;
  readonly status?: string;
  readonly reply?: string;
}

export interface HarnessAgentCallStep {
  readonly kind: "agentCall";
  readonly action: HarnessAgentAction;
  readonly targets: ReadonlyArray<HarnessAgentTarget>;
  readonly truncated: boolean;
  readonly message?: string;
  readonly undelivered: boolean;
  readonly reason?: string;
  readonly timedOut: boolean;
}

export type HarnessStep =
  | HarnessWebSearchStep
  | HarnessSubagentStep
  | HarnessBackgroundCommandStep
  | HarnessToolStep
  | HarnessWebPageStep
  | HarnessPlanStep
  | HarnessSkillStep
  | HarnessMonitorStep
  | HarnessAgentCallStep;

export type HarnessDetailStep =
  | HarnessWebPageStep
  | HarnessPlanStep
  | HarnessSkillStep
  | HarnessMonitorStep;

export interface HarnessStepPart {
  readonly type: "harness-step";
  readonly toolCallId: string;
  readonly toolName: string;
  readonly state: CodingToolState;
  readonly step: HarnessStep;
  readonly errorText?: string;
  readonly stopped?: boolean;
  readonly startedAt?: number;
  readonly finishedAt?: number;
  readonly hasDetail?: boolean;
}

export interface WriteFilePart extends Omit<CodingToolPartShape, "type"> {
  readonly type: "tool-WriteFile";
}

export type HarnessNormalizedPart = HarnessStepPart | WriteFilePart;

export interface HarnessToolPart {
  readonly type: string;
  readonly toolCallId: string;
  readonly toolName?: string;
  readonly state: CodingToolState;
  readonly input?: unknown;
  readonly rawInput?: unknown;
  readonly output?: unknown;
  readonly errorText?: string;
  readonly providerExecuted?: boolean;
  readonly startedAt?: number;
  readonly finishedAt?: number;
  readonly hasDetail?: boolean;
}

export interface HarnessCommandResult {
  readonly status: CommandStatus;
  readonly exitCode?: number;
  readonly output?: string;
}

export type HarnessToolTimings = Readonly<Record<string, AgentToolTiming>>;

export interface HarnessItemOptions {
  readonly live: boolean;
  readonly toolTiming?: HarnessToolTimings;
}

export interface HarnessChainItemsOptions extends HarnessItemOptions {
  readonly fullParts?: ReadonlyMap<number, ChainPart>;
}

export interface HarnessToolContext {
  readonly part: HarnessToolPart;
  readonly timing: AgentToolTiming | undefined;
  readonly stopped: boolean;
}
