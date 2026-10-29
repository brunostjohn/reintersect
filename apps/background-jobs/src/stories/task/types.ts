import type { ModelMessage } from "ai";
import type { Option, Schema } from "effect";
import type { StoryModelRoute, StoryTask } from "#stories/model/routes";
import type { StoryModelCallError, StoryTaskFailedError } from "#stories/task/errors";

export interface StoryTaskPrompt {
  readonly instructions: string;
  readonly user: string;
}

export interface RunStoryTaskOptions<A, I> {
  readonly task: StoryTask;
  readonly organizationId: string;
  readonly storyId?: string;
  readonly schema: Schema.Schema<A, I>;
  readonly prompt: StoryTaskPrompt;
  readonly problems: (value: A) => ReadonlyArray<string>;
  readonly repairOnly?: (value: A) => ReadonlyArray<string>;
  readonly promptVersion: string;
  readonly privacy: boolean;
}

export interface StoryTaskResult<A> {
  readonly value: A;
  readonly costUsd: number | null;
  readonly latencyMs: number;
  readonly repaired: boolean;
  readonly model: string;
}

export type StoryTaskCallOutcome =
  | "accepted"
  | "problems"
  | "malformed"
  | "unavailable"
  | "rejected"
  | "unapplied"
  | "dropped";

export interface StoryTaskLogRow {
  readonly organizationId: string;
  readonly storyId: string | null;
  readonly task: StoryTask;
  readonly model: string;
  readonly promptVersion: string;
  readonly input: Option.Option<unknown>;
  readonly output: Option.Option<unknown>;
  readonly outcome: StoryTaskCallOutcome;
  readonly problems: ReadonlyArray<string>;
  readonly costUsd: number | null;
  readonly latencyMs: number;
}

export interface StoryTaskLogSettlement {
  readonly id: string;
  readonly outcome: StoryTaskCallOutcome;
  readonly problems: ReadonlyArray<string>;
}

export interface StoryCallTelemetry {
  readonly task: StoryTask;
  readonly promptVersion: string;
  readonly privacy: boolean;
}

export interface StoryModelCallOptions<A, I> {
  readonly route: StoryModelRoute;
  readonly schema: Schema.Schema<A, I>;
  readonly instructions: string;
  readonly messages: ReadonlyArray<ModelMessage>;
  readonly telemetry?: StoryCallTelemetry;
}

export interface StoryModelAnswer<A> {
  readonly _tag: "Answer";
  readonly value: A;
  readonly output: unknown;
  readonly text: string;
  readonly costUsd: Option.Option<number>;
}

export interface StoryModelMalformed {
  readonly _tag: "Malformed";
  readonly text: Option.Option<string>;
  readonly output: Option.Option<unknown>;
  readonly issues: string;
  readonly costUsd: Option.Option<number>;
}

export type StoryModelReply<A> = StoryModelAnswer<A> | StoryModelMalformed;

export interface StoryCallSolved<A> {
  readonly _tag: "Solved";
  readonly value: A;
  readonly output: unknown;
  readonly costUsd: Option.Option<number>;
}

export interface StoryCallUnsolved {
  readonly _tag: "Unsolved";
  readonly outcome: "problems" | "malformed";
  readonly output: Option.Option<unknown>;
  readonly problems: ReadonlyArray<string>;
  readonly repair: ReadonlyArray<ModelMessage>;
  readonly costUsd: Option.Option<number>;
}

export interface StoryCallFailed {
  readonly _tag: "Failed";
  readonly error: StoryModelCallError;
}

export type StoryCall<A> = StoryCallSolved<A> | StoryCallUnsolved | StoryCallFailed;

export interface StoryRouteSolved<A> {
  readonly _tag: "Solved";
  readonly value: A;
  readonly repaired: boolean;
  readonly costUsd: Option.Option<number>;
  readonly model: string;
}

export interface StoryRouteFailed {
  readonly _tag: "Failed";
  readonly reason: StoryTaskFailedError["reason"];
  readonly costUsd: Option.Option<number>;
  readonly model: string;
}

export type StoryRouteOutcome<A> = StoryRouteSolved<A> | StoryRouteFailed;
