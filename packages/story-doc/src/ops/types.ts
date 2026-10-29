import type { StoryGate } from "@reintersect/effect/schema";
import type { Node, Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import type { Transform } from "@tiptap/pm/transform";
import type { Either, HashSet, Option } from "effect";
import type { StoryRejectReason, StoryRevertChange, StoryWriteOrigin } from "./schema.ts";

export type StoryStreamPhase = "open" | "done" | "ended";

export interface StoryStreamState {
  readonly seq: number;
  readonly phase: StoryStreamPhase;
  readonly updatedAt: number;
}

export type StoryStreams = ReadonlyMap<string, StoryStreamState>;

export interface ApplyWriteOptions {
  readonly schema: ProseMirrorSchema;
  readonly isProtected: (blockId: string) => boolean;
  readonly passGateCovers: (gate: StoryGate | null) => boolean;
  readonly newBlockId: () => string;
  readonly now: number;
  readonly streams: StoryStreams;
  readonly absorbSource: (fromStoryId: string) => Option.Option<Node>;
}

export interface OpChange {
  readonly before: ReadonlyArray<Node>;
  readonly after: ReadonlyArray<Node>;
  readonly inverse: ReadonlyArray<StoryRevertChange>;
}

export type OpOutcome = Either.Either<OpChange, StoryRejectReason>;

export interface OpContext {
  readonly scratch: Transform;
  readonly origin: StoryWriteOrigin;
  readonly options: ApplyWriteOptions;
}

export interface LocatedBlock {
  readonly node: Node;
  readonly pos: number;
  readonly index: number;
  readonly parent: Node;
  readonly container: Option.Option<LocatedBlock>;
  readonly gate: StoryGate | null;
}

export interface InsertionPoint {
  readonly pos: number;
  readonly docLevel: boolean;
  readonly gate: StoryGate | null;
}

export type PurgedRefs = HashSet.HashSet<string>;

export interface PurgeOwnership {
  readonly machine: boolean;
  readonly deletable: boolean;
}

export interface PurgeScope {
  readonly purged: PurgedRefs;
  readonly ownershipOf: (blockId: string) => PurgeOwnership;
}
