import type { RedisError } from "@reintersect/effect/errors";
import type { Effect, Option } from "effect";
import type { CircleAgentAmbientPayload } from "#circleChat/ambient/window";
import type { OverlapFind } from "#circleChat/overlap/job";
import type { CircleRunSteerPayload } from "#circleChat/runSteer/window";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type { QuietWindowActivity } from "#lib/jobs/quietWindow";
import type { CardRefreshPayload, CirclePassPayload, RecheckPayload } from "./payloads.ts";

export type CirclePass = typeof CirclePassPayload.Type;

export type Recheck = typeof RecheckPayload.Type;

export type CardRefresh = typeof CardRefreshPayload.Type;

export type AmbientWindowJob = typeof CircleAgentAmbientPayload.Type;

export type EnqueueError = AddJobError | GetQueueError;

export type StructuringScheduleError = EnqueueError | RedisError;

export interface DelayedJob<Payload> {
  readonly payload: Payload;
  readonly delayMs: number;
}

export interface AdvanceCircleWindowOptions {
  readonly teamId: string;
  readonly activity: QuietWindowActivity;
  readonly restartKey: Option.Option<string>;
}

export interface AdvanceCardWindowsOptions extends AdvanceCircleWindowOptions {
  readonly postIds: ReadonlyArray<string>;
}

export interface RewindSmalltalkOptions extends AdvanceCircleWindowOptions {
  readonly entryId: string;
}

export interface AdvanceRunSteerOptions {
  readonly runId: string;
  readonly activity: QuietWindowActivity;
}

export interface CirclePromisesJob {
  readonly teamId: string;
  readonly deadlineAt: number;
}

export interface StructuringSchedulingService {
  readonly advancePlace: (
    options: AdvanceCircleWindowOptions,
  ) => Effect.Effect<void, StructuringScheduleError>;
  readonly advanceBatch: (
    options: AdvanceCircleWindowOptions,
  ) => Effect.Effect<void, StructuringScheduleError>;
  readonly advanceCards: (
    options: AdvanceCardWindowsOptions,
  ) => Effect.Effect<void, StructuringScheduleError>;
  readonly place: (job: DelayedJob<CirclePass>) => Effect.Effect<void, EnqueueError>;
  readonly batch: (job: DelayedJob<CirclePass>) => Effect.Effect<void, EnqueueError>;
  readonly recheck: (job: DelayedJob<Recheck>) => Effect.Effect<void, EnqueueError>;
  readonly cardRefresh: (job: DelayedJob<CardRefresh>) => Effect.Effect<void, EnqueueError>;
  readonly findOverlap: (payload: OverlapFind) => Effect.Effect<void, EnqueueError>;
  readonly syncMessages: (messageIds: ReadonlyArray<string>) => Effect.Effect<void, EnqueueError>;
  readonly syncPosts: (postIds: ReadonlyArray<string>) => Effect.Effect<void, EnqueueError>;
  readonly bindConversations: (postIds: ReadonlyArray<string>) => Effect.Effect<void, EnqueueError>;
  readonly extractConversations: (
    postIds: ReadonlyArray<string>,
  ) => Effect.Effect<void, EnqueueError>;
  readonly advanceSmalltalk: (
    options: AdvanceCircleWindowOptions,
  ) => Effect.Effect<void, StructuringScheduleError>;
  readonly rewindSmalltalk: (
    options: RewindSmalltalkOptions,
  ) => Effect.Effect<void, StructuringScheduleError>;
  readonly advancePromises: (
    options: Omit<AdvanceCircleWindowOptions, "restartKey">,
  ) => Effect.Effect<void, StructuringScheduleError>;
  readonly promises: (job: DelayedJob<CirclePromisesJob>) => Effect.Effect<void, EnqueueError>;
  readonly advanceAmbient: (
    options: Omit<AdvanceCircleWindowOptions, "restartKey">,
  ) => Effect.Effect<void, StructuringScheduleError>;
  readonly ambient: (job: DelayedJob<AmbientWindowJob>) => Effect.Effect<void, EnqueueError>;
  readonly advanceRunSteer: (
    options: AdvanceRunSteerOptions,
  ) => Effect.Effect<void, StructuringScheduleError>;
  readonly runSteer: (job: DelayedJob<CircleRunSteerPayload>) => Effect.Effect<void, EnqueueError>;
}

export type PassStep =
  | { readonly _tag: "Busy" }
  | { readonly _tag: "Done"; readonly more: boolean };
