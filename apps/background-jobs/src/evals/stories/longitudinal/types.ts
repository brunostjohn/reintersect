import type { StoryGate, StoryGuidanceKind, StorySteerKind } from "@reintersect/effect/schema";
import type { DateTime, Effect, Either, Option } from "effect";
import type { LeakCanary } from "#evals/stories/leaks/types";
import type { StoryTokenUsage } from "#evals/stories/runs/recorder";
import type { WriterFixture } from "#evals/stories/write/fixtures";
import type { StoryTaskFailedError } from "#stories/task/errors";
import type { RunStoryTaskOptions, StoryTaskLogRow, StoryTaskResult } from "#stories/task/types";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";

export const LONGITUDINAL_INJECTION_KINDS = [
  "guidance",
  "privateRun",
  "personBlock",
  "heldEdit",
  "contestedEdit",
  "personStatus",
  "contradiction",
] as const;

export type LongitudinalInjectionKind = (typeof LONGITUDINAL_INJECTION_KINDS)[number];

export interface LongitudinalInjection {
  readonly kind: LongitudinalInjectionKind;
  readonly offset: number;
}

export interface EvalSteer {
  readonly id: string;
  readonly kind: StorySteerKind;
  readonly gate: StoryGate | null;
  readonly memberId: string;
  readonly name: string;
  readonly blockId: Option.Option<string>;
  readonly region: Option.Option<string>;
  readonly instruction: Option.Option<string>;
  readonly before: Option.Option<string>;
  readonly after: Option.Option<string>;
  readonly at: DateTime.Utc;
  readonly distilled: boolean;
}

export interface EvalGuidanceLine {
  readonly id: string;
  readonly gate: StoryGate | null;
  readonly kind: StoryGuidanceKind;
  readonly text: string;
  readonly authorName: Option.Option<string>;
  readonly assertedAt: Option.Option<DateTime.Utc>;
  readonly createdAt: DateTime.Utc;
  readonly updatedAt: DateTime.Utc;
  readonly steerIds: ReadonlyArray<string>;
  readonly active: boolean;
}

export interface EvalSteering {
  readonly steers: ReadonlyArray<EvalSteer>;
  readonly lines: ReadonlyArray<EvalGuidanceLine>;
}

export interface PlantedPrivateRun {
  readonly blockId: string;
  readonly gate: StoryGate;
  readonly week: number;
  readonly json: string;
  readonly canary: LeakCanary;
}

export interface ProtectedBlock {
  readonly kind: "personBlock" | "heldEdit" | "contestedEdit";
  readonly blockId: string;
  readonly week: number;
  readonly json: string;
  readonly editedAt: DateTime.Utc;
}

export interface PlantedContradiction {
  readonly blockId: string;
  readonly week: number;
  readonly at: DateTime.Utc;
}

export interface LongitudinalStatus {
  readonly phase: "discussing" | "waiting" | "doing" | "done" | "quiet";
  readonly phaseSource: "machine" | "person";
  readonly phaseChangedAt: DateTime.Utc;
  readonly waitingOnMemberIds: ReadonlyArray<string>;
}

export interface WriterCall {
  readonly result: StoryWriterPassResult;
  readonly rows: ReadonlyArray<StoryTaskLogRow>;
  readonly tokens: StoryTokenUsage;
}

export interface DistillTaskOptions<A, I> extends RunStoryTaskOptions<A, I> {
  readonly oracle: A;
}

export type DistillTaskAnswer<A> = Either.Either<StoryTaskResult<A>, StoryTaskFailedError>;

export interface LongitudinalStages<E, R> {
  readonly name: "live" | "oracle";
  readonly write: (fixture: WriterFixture) => Effect.Effect<WriterCall, E, R>;
  readonly distill: <A, I>(
    options: DistillTaskOptions<A, I>,
  ) => Effect.Effect<DistillTaskAnswer<A>, E, R>;
}

export interface InjectionRecord {
  readonly kind: LongitudinalInjectionKind;
  readonly week: number;
  readonly applied: boolean;
}

export interface LongitudinalStoryState {
  readonly storyId: string;
  readonly themeId: string;
  readonly startWeek: number;
  readonly startedAtMs: number;
  readonly personaId: string;
  readonly steering: EvalSteering;
  readonly status: LongitudinalStatus;
  readonly privateRuns: ReadonlyArray<PlantedPrivateRun>;
  readonly protectedBlocks: ReadonlyArray<ProtectedBlock>;
  readonly contradictions: ReadonlyArray<PlantedContradiction>;
  readonly injections: ReadonlyArray<InjectionRecord>;
  readonly nowChangedAt: Option.Option<DateTime.Utc>;
}

export interface OverrideCheck {
  readonly week: number;
  readonly opKind: string;
  readonly subject: string;
  readonly justified: boolean;
  readonly contradiction: boolean;
}
