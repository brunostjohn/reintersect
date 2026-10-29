import type { StoryAudience } from "@reintersect/effect/schema";
import type { Array, Effect, Either, HashMap } from "effect";
import type { StoriesCorpus, UnitEmbeddings } from "#evals/stories/corpus/types";
import type { StoryTaskFailedError } from "#stories/task/errors";
import type { JudgeDuplicatesOptions } from "#stories/themes/dedupeJudge";
import type { DuplicateGroup } from "#stories/themes/dedupeSchemas";
import type {
  ThemeJudgeCluster,
  ThemeJudgeClusterResult,
  ThemeJudgeStory,
} from "#stories/themes/judgeSchemas";
import type { DetectionCluster, DetectionRoom, StoryUnitJudgement } from "#stories/themes/types";
import type { LoadedStoryUnit } from "#stories/units/types";

export const REPLAY_STANDINGS = ["live", "dismissed", "merged"] as const;

export type ReplayStanding = (typeof REPLAY_STANDINGS)[number];

export interface ReplayStory {
  readonly storyId: string;
  readonly roomKey: string;
  readonly audience: StoryAudience;
  readonly title: string;
  readonly emoji: string | null;
  readonly standing: ReplayStanding;
  readonly unitKeys: ReadonlyArray<string>;
  readonly createdWeek: number;
  readonly createdUnitKeys: ReadonlyArray<string>;
}

export const REPLAY_EVENT_KINDS = [
  "created",
  "joined",
  "absorbed",
  "promoted",
  "dismissed",
  "oneOff",
  "smallTalk",
  "folded",
] as const;

export type ReplayEventKind = (typeof REPLAY_EVENT_KINDS)[number];

export interface ReplayEvent {
  readonly kind: ReplayEventKind;
  readonly week: number;
  readonly roomKey: string;
  readonly storyId: string | null;
  readonly targetStoryId: string | null;
  readonly unitKeys: ReadonlyArray<string>;
}

export interface JudgeCallRecord {
  readonly week: number;
  readonly roomKey: string;
  readonly clusters: number;
  readonly promptChars: number;
  readonly model: string;
  readonly latencyMs: number;
  readonly costUsd: number | null;
  readonly repaired: boolean;
  readonly failed: boolean;
  readonly reason: string | null;
}

export interface ReplayState {
  readonly stories: ReadonlyArray<ReplayStory>;
  readonly judgements: HashMap.HashMap<string, StoryUnitJudgement>;
  readonly events: ReadonlyArray<ReplayEvent>;
  readonly calls: ReadonlyArray<JudgeCallRecord>;
  readonly checks: ReadonlyArray<JudgeCallRecord>;
  readonly sourceGates: HashMap.HashMap<string, string>;
}

export interface ThemeJudgeRequest {
  readonly organizationId: string;
  readonly clusters: Array.NonEmptyReadonlyArray<ThemeJudgeCluster>;
  readonly stories: ReadonlyArray<ThemeJudgeStory>;
  readonly privacy: boolean;
}

export interface ThemeJudgeAnswer {
  readonly clusters: ReadonlyArray<ThemeJudgeClusterResult>;
  readonly costUsd: number | null;
  readonly latencyMs: number;
  readonly repaired: boolean;
  readonly model: string;
}

export interface SameRunCheckAnswer {
  readonly groups: ReadonlyArray<DuplicateGroup>;
  readonly costUsd: number | null;
  readonly latencyMs: number;
  readonly repaired: boolean;
  readonly model: string;
}

export interface ThemeJudgeStage<E, R> {
  readonly name: "live" | "oracle";
  readonly judge: (
    request: ThemeJudgeRequest,
    state: ReplayState,
  ) => Effect.Effect<Either.Either<ThemeJudgeAnswer, StoryTaskFailedError>, E, R>;
  readonly checkSameRun: (
    request: JudgeDuplicatesOptions,
    state: ReplayState,
  ) => Effect.Effect<Either.Either<SameRunCheckAnswer, StoryTaskFailedError>, E, R>;
}

export interface ThemeReplayOptions<E, R> {
  readonly corpus: StoriesCorpus;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
  readonly embeddings: UnitEmbeddings;
  readonly stage: ThemeJudgeStage<E, R>;
}

export interface RoomRunContext {
  readonly room: DetectionRoom;
  readonly week: number;
  readonly judgedAt: Date;
}

export interface MatchedClusterOptions extends RoomRunContext {
  readonly cluster: DetectionCluster;
}

export interface JudgedClusterOptions extends MatchedClusterOptions {
  readonly result: ThemeJudgeClusterResult;
}
