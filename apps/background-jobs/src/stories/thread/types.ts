import type { StoryComposeFailure, StorySourceKind } from "@reintersect/effect/schema";
import type { Option } from "effect";
import { Data } from "effect";

export interface FindStoryThreadRequest {
  readonly storyId: string;
}

export interface ComposingStory {
  readonly id: string;
  readonly organizationId: string;
  readonly prompt: string;
  readonly requesterId: string;
}

export interface ThreadCandidate {
  readonly sourceKey: string;
  readonly kind: StorySourceKind;
  readonly sourceId: string;
  readonly roomKey: string;
  readonly gateKey: string;
  readonly startedAt: Date;
  readonly lastActivityAt: Date;
  readonly cosine: number;
}

export interface ThreadJudgeUnit {
  readonly handle: string;
  readonly candidate: ThreadCandidate;
  readonly title: string;
  readonly summary: Option.Option<string>;
  readonly place: Option.Option<string>;
}

export type ThreadVerdict = Data.TaggedEnum<{
  Found: { readonly units: ReadonlyArray<ThreadJudgeUnit> };
  Empty: Record<never, never>;
}>;

export const ThreadVerdict = Data.taggedEnum<ThreadVerdict>();

export interface ThreadTitle {
  readonly title: string;
  readonly emoji: string;
}

export type ComposeFailure = Exclude<StoryComposeFailure, "no_match">;

export type ComposeOutcome = Data.TaggedEnum<{
  Empty: Record<never, never>;
  Failed: { readonly failure: ComposeFailure };
}>;

export const ComposeOutcome = Data.taggedEnum<ComposeOutcome>();
