import type { StoryGate } from "@reintersect/effect/schema";
import type { CurrentUser } from "@reintersect/effect/services";
import type { ToolSet } from "ai";
import type { StoryTaskPrompt } from "#stories/task/types";
import type { buildPassContext } from "#stories/write/context";
import type { NoChange, StoryOp, StoryOpDrop, StoryWriteProblem } from "#stories/write/contract";
import type { StoryEvidenceEntry, StoryPassContext } from "#stories/write/types";
import { type Context, Data, type Effect, type HashMap, type Option, type Ref } from "effect";

export type StoryPassBuilt = Effect.Effect.Success<ReturnType<typeof buildPassContext>>;

export type StoryReader = Context.Tag.Service<typeof CurrentUser>;

export type StoryReadDraft = Omit<StoryEvidenceEntry, "key">;

export type StoryReadFacts = Omit<StoryReadDraft, "excerpt">;

export interface StoryEvidenceRegistry {
  readonly register: (draft: StoryReadDraft) => Effect.Effect<string>;
  readonly evidence: Effect.Effect<ReadonlyMap<string, StoryEvidenceEntry>>;
}

export interface StoryMemoryFacts {
  readonly scopeGate: StoryGate | null;
  readonly source: Option.Option<StoryReadFacts>;
}

export interface StoryReadStoryFacts {
  readonly gate: StoryGate | null;
  readonly writing: boolean;
  readonly postIds: ReadonlyArray<string>;
  readonly decisionIds: ReadonlyArray<string>;
}

export interface StoryReadFactsBundle {
  readonly container: Option.Option<StoryGate | null>;
  readonly circles: HashMap.HashMap<string, StoryGate | null>;
  readonly messages: HashMap.HashMap<string, StoryReadFacts>;
  readonly decisions: HashMap.HashMap<string, StoryReadFacts>;
  readonly cards: HashMap.HashMap<string, StoryReadFacts>;
  readonly answers: HashMap.HashMap<string, StoryReadFacts>;
  readonly segments: HashMap.HashMap<string, StoryReadDraft>;
  readonly memories: HashMap.HashMap<string, StoryMemoryFacts>;
  readonly stories: HashMap.HashMap<string, StoryReadStoryFacts>;
}

export interface StoryReadScope {
  readonly covered: (gate: StoryGate | null) => boolean;
  readonly registry: StoryEvidenceRegistry;
}

export interface StoryReadContent {
  readonly postIds: ReadonlyArray<string>;
  readonly messageIds: ReadonlyArray<string>;
  readonly decisionIds: ReadonlyArray<string>;
}

export interface StoryReadContentOptions {
  readonly output: unknown;
  readonly facts: StoryReadFactsBundle;
}

export interface StoryToolRead {
  readonly input: unknown;
  readonly output: unknown;
}

export type StoryWriterFailure = "unavailable" | "rejected" | "noOutcome";

export type StoryWriterOutcome = Data.TaggedEnum<{
  Submitted: {
    readonly ops: ReadonlyArray<StoryOp>;
    readonly drops: ReadonlyArray<StoryOpDrop>;
    readonly problems: ReadonlyArray<StoryWriteProblem>;
    readonly summary: string;
  };
  NoChange: { readonly reason: NoChange["reason"] };
  Failed: { readonly reason: StoryWriterFailure };
}>;

export const StoryWriterOutcome = Data.taggedEnum<StoryWriterOutcome>();

export interface StoryWriterLoop {
  readonly organizationId: string;
  readonly ctx: StoryPassContext;
  readonly registry: StoryEvidenceRegistry;
  readonly readTools: ToolSet;
  readonly privacy: boolean;
  readonly privateReads: Ref.Ref<boolean>;
  readonly prompt: StoryTaskPrompt;
}

export interface StoryWriterPassResult {
  readonly outcome: StoryWriterOutcome;
  readonly ctx: StoryPassContext;
  readonly costUsd: number | null;
  readonly latencyMs: number;
  readonly steps: number;
  readonly toolCalls: number;
  readonly repaired: boolean;
  readonly model: string;
  readonly promptVersion: string;
}

export interface StoryWriterRun extends StoryWriterPassResult {
  readonly taskLogId: Option.Option<string>;
}
