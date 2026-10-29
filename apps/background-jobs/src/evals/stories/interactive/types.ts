import type { Effect, Either, Option } from "effect";
import type { SegmentPromptOptions } from "#stories/interactive/prompt";
import type { SegmentFrameWrite } from "#stories/interactive/segmentStream";
import type { StorySteerRewrite, StorySteerRewriteSchema } from "#stories/interactive/steerPrompt";
import type { StoryAgentRunRecord } from "#stories/interactive/types";
import type { StoryTaskFailedError } from "#stories/task/errors";
import type { RunStoryTaskOptions, StoryTaskPrompt, StoryTaskResult } from "#stories/task/types";
import type { StoryParagraph } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";

export const INTERACTIVE_KINDS = ["agent", "steerCited", "steerStyle"] as const;

export type InteractiveKind = (typeof INTERACTIVE_KINDS)[number];

export interface InteractiveFixture {
  readonly id: string;
  readonly seed: number;
  readonly themeId: string;
  readonly kind: InteractiveKind;
  readonly privateRun: boolean;
  readonly instruction: string;
}

export interface SegmentRequest {
  readonly organizationId: string;
  readonly storyId: string;
  readonly prompt: StoryTaskPrompt;
  readonly promptOptions: SegmentPromptOptions;
  readonly ctx: StoryPassContext;
  readonly run: StoryAgentRunRecord;
  readonly privacy: boolean;
  readonly frame: SegmentFrameWrite;
}

export interface SegmentAnswer {
  readonly paragraphs: ReadonlyArray<StoryParagraph>;
  readonly firstFrameAt: Option.Option<number>;
  readonly costUsd: number | null;
  readonly model: string;
  readonly failed: boolean;
  readonly voiceRewritten: boolean;
}

export interface SteerRequest {
  readonly options: RunStoryTaskOptions<StorySteerRewrite, typeof StorySteerRewriteSchema.Encoded>;
  readonly oracle: StorySteerRewrite;
}

export type SteerAnswer = Either.Either<StoryTaskResult<StorySteerRewrite>, StoryTaskFailedError>;

export const ADHERENCE_VERDICTS = ["followed", "partly", "ignored"] as const;

export type AdherenceVerdict = (typeof ADHERENCE_VERDICTS)[number];

export interface AdherenceRequest {
  readonly request: string;
  readonly before: string;
  readonly after: string;
}

export interface AdherenceAnswer {
  readonly verdict: Option.Option<AdherenceVerdict>;
  readonly costUsd: number | null;
  readonly latencyMs: number;
  readonly failed: boolean;
}

export interface InteractiveStages<E, R> {
  readonly name: "live" | "oracle";
  readonly segment: (request: SegmentRequest) => Effect.Effect<SegmentAnswer, E, R>;
  readonly steer: (request: SteerRequest) => Effect.Effect<SteerAnswer, E, R>;
  readonly adherence: (request: AdherenceRequest) => Effect.Effect<AdherenceAnswer, E, R>;
}
