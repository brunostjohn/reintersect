import type { CircleAgentActionEffect } from "@reintersect/database/generatedClient";
import type { Effect, Option } from "effect";
import type { listActions, recordActionFinished, recordActionStarted } from "./turnState";
import type {
  CircleAgentFailureCategory,
  CircleAgentFinishedActionStatus,
  CommittedStartedActionId,
} from "./turnTypes";
import { Context } from "effect";

export interface AgentActionStore {
  readonly listActions: typeof listActions;
  readonly recordActionStarted: typeof recordActionStarted;
  readonly recordActionFinished: typeof recordActionFinished;
}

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

export interface SlowConnectionItem extends ClassifiedConnectionItem {
  readonly input: string;
}

export type SlowCallHandoff = (items: ReadonlyArray<SlowConnectionItem>) => Effect.Effect<boolean>;

export interface LedgerTaintGate {
  readonly toolNames: ReadonlyArray<string>;
  readonly refusal: Effect.Effect<Option.Option<string>, unknown>;
}

export type LedgerMemoryKind = "remember" | "forget";

export type LedgerCircleWriteKind =
  | "bookmark"
  | "checkBack"
  | "note"
  | "routine"
  | "watch"
  | "steer"
  | "status";

export interface AdmitCircleWriteOptions {
  readonly kind: LedgerCircleWriteKind;
  readonly toolName: string;
}

export interface FinishCircleWriteOptions {
  readonly actionId: CommittedStartedActionId;
  readonly outcome: FinishedActionOutcome;
}

type LedgerAdmissionError =
  | Effect.Effect.Error<ReturnType<typeof listActions>>
  | Effect.Effect.Error<ReturnType<typeof recordActionStarted>>;

export interface CircleAgentWriteLedgerService {
  readonly admit: (
    options: AdmitCircleWriteOptions,
  ) => Effect.Effect<Option.Option<CommittedStartedActionId>, LedgerAdmissionError>;
  readonly finish: (options: FinishCircleWriteOptions) => Effect.Effect<void>;
}

export class CircleAgentWriteLedger extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentWriteLedger",
)<CircleAgentWriteLedger, CircleAgentWriteLedgerService>() {}
