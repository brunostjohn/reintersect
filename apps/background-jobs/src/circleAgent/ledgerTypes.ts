import type { CircleAgentActionEffect } from "@reintersect/database/generatedClient";
import type { Option } from "effect";
import type {
  CircleAgentFailureCategory,
  CircleAgentFinishedActionStatus,
  CommittedStartedActionId,
} from "./turnTypes";

export interface ActionTarget {
  readonly targetUrl: Option.Option<string>;
  readonly targetRef: Option.Option<string>;
}

export interface FinishedActionOutcome extends ActionTarget {
  readonly status: CircleAgentFinishedActionStatus;
  readonly failureCategory: Option.Option<CircleAgentFailureCategory>;
}

export interface ClassifiedConnectionItem {
  readonly toolSlug: string;
  readonly toolkit: string;
  readonly effect: CircleAgentActionEffect;
}

export interface StartedConnectionItem extends ClassifiedConnectionItem {
  readonly actionId: CommittedStartedActionId;
}

export type LedgerMemoryKind = "remember" | "forget";
