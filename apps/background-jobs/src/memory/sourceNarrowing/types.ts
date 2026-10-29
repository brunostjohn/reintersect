import type { MemoryScope, MemoryScopeCircle } from "@reintersect/agent-memory";
import type { StoryGate } from "@reintersect/effect/schema";
import type { HashMap, HashSet, Option } from "effect";
import type { NarrowSourceKindSchema, NarrowSourceMemoriesPayload } from "./contract.ts";
import { Data } from "effect";

export type NarrowSourceKind = typeof NarrowSourceKindSchema.Type;

export type NarrowSourceMemoriesInput = typeof NarrowSourceMemoriesPayload.Type;

export interface SourceMemory {
  readonly id: string;
  readonly scopeKey: string;
  readonly scope: Option.Option<MemoryScope>;
  readonly sources: ReadonlyArray<StoryGate>;
}

export interface SourceReaderFacts {
  readonly readers: HashMap.HashMap<StoryGate, HashSet.HashSet<string>>;
  readonly sharedCircleIds: HashMap.HashMap<StoryGate, ReadonlyArray<string>>;
  readonly activeMemberCount: number;
}

export type NarrowingDecision = Data.TaggedEnum<{
  Keep: Record<never, never>;
  Narrow: { readonly scope: MemoryScopeCircle };
  Retire: Record<never, never>;
}>;

export const NarrowingDecision = Data.taggedEnum<NarrowingDecision>();

export interface SourceMemoriesPageOptions {
  readonly organizationId: string;
  readonly source: NarrowSourceKind;
  readonly id: string;
  readonly after: Option.Option<string>;
}

export interface LoadSourceReaderFactsOptions {
  readonly organizationId: string;
  readonly memories: ReadonlyArray<SourceMemory>;
  readonly activeMemberCount: number;
}

export interface NarrowPageState {
  readonly after: Option.Option<string>;
  readonly pages: number;
  readonly done: boolean;
  readonly narrowed: number;
  readonly retired: number;
}

export interface NarrowPageOptions {
  readonly organizationId: string;
  readonly source: NarrowSourceKind;
  readonly id: string;
  readonly activeMemberCount: number;
  readonly state: NarrowPageState;
}
