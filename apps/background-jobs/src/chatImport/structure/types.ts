import type { Cause, Option } from "effect";
import type {
  SettledCard,
  StructureCard,
  StructureCircle,
  StructureState,
} from "#chatImport/structure/state";

export interface StepProgress {
  readonly state: StructureState;
  readonly costUsd: number;
  readonly messages: number;
  readonly conversations: number;
  readonly delayMs: number;
}

export type LaneOutcome =
  | { readonly _tag: "Deferred" }
  | { readonly _tag: "Closed" }
  | { readonly _tag: "WeekDone" }
  | { readonly _tag: "Placed"; readonly touchedPostIds: ReadonlyArray<string> }
  | {
      readonly _tag: "Refreshed";
      readonly done: ReadonlyArray<StructureCard>;
      readonly settled: ReadonlyArray<SettledCard>;
    }
  | { readonly _tag: "Retrying"; readonly failures: number }
  | { readonly _tag: "Stalled" }
  | { readonly _tag: "Held" }
  | { readonly _tag: "Abandoned"; readonly dropped: ReadonlyArray<StructureCard> };

export interface LaneResult {
  readonly circle: StructureCircle;
  readonly outcomes: ReadonlyArray<LaneOutcome>;
  readonly costUsd: number;
  readonly messages: number;
  readonly conversations: number;
}

export interface LaneFailure {
  readonly cause: Cause.Cause<unknown>;
  readonly cards: ReadonlyArray<StructureCard>;
}

export interface LaneRun {
  readonly result: LaneResult;
  readonly failure: Option.Option<LaneFailure>;
}

export interface SettledLane {
  readonly result: LaneResult;
  readonly defects: ReadonlyArray<Cause.Cause<never>>;
}
