import type {
  MemoryKind,
  MemorySalience,
  MemoryScope,
  MemoryStatus,
  MemoryTag,
} from "#schema/index";
import { Schema } from "effect";
import {
  MemoryKindSchema,
  MemorySalienceSchema,
  MemoryScopeKindSchema,
  MemoryStatusSchema,
} from "#schema/index";

const INDEXED_HIT_SALIENCE_DEFAULT = "useful" as const;

const NEVER_USED_EPOCH_SECONDS = 0;

export const IndexedMemoryHit = Schema.Struct({
  id: Schema.String,
  kind: MemoryKindSchema,
  scopeKind: MemoryScopeKindSchema,
  scopeKey: Schema.String,
  status: MemoryStatusSchema,
  text: Schema.String,
  entities: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
  salience: Schema.optionalWith(MemorySalienceSchema, {
    default: () => INDEXED_HIT_SALIENCE_DEFAULT,
  }),
  createdAt: Schema.Number,
  lastUsedAt: Schema.optionalWith(Schema.Number, { default: () => NEVER_USED_EPOCH_SECONDS }),
  useCount: Schema.optionalWith(Schema.Number, { default: () => 0 }),
  validUntil: Schema.Number,
  _rankingScore: Schema.optional(Schema.Number),
});

export type IndexedMemoryHit = typeof IndexedMemoryHit.Type;

export const decodeIndexedMemoryHits = Schema.decodeUnknown(Schema.Array(IndexedMemoryHit));

export type MemoryHop = 0 | 1;

export type MemoryHopSkipReason =
  | "off"
  | "filled"
  | "no_entities"
  | "no_neighbours"
  | "failed"
  | "joined";

export interface RankedMemoryHit {
  readonly hit: IndexedMemoryHit;
  readonly score: number;
}

export type MemorySourceLinkKind =
  | "conversation"
  | "post"
  | "reply"
  | "decision"
  | "command"
  | "codingSession"
  | "connector"
  | "document";

export interface RetrievedMemorySource {
  readonly kind: MemorySourceLinkKind;
  readonly permalink: string | null;
  readonly label: string;
}

export interface RetrievedMemory {
  readonly id: string;
  readonly text: string;
  readonly kind: MemoryKind;
  readonly salience: MemorySalience;
  readonly entities: ReadonlyArray<string>;
  readonly scope: MemoryScope;
  readonly aboutMemberId: string | null;
  readonly createdAt: Date;
  readonly validUntil: Date | null;
  readonly dueAt: Date | null;
  readonly tag: MemoryTag | null;
  readonly score: number;
  readonly hop: MemoryHop;
  readonly sources: ReadonlyArray<RetrievedMemorySource>;
}

export interface MemoryRelation {
  readonly subject: string;
  readonly relation: string;
  readonly object: string;
  readonly memoryId: string;
  readonly scope: MemoryScope;
}

export interface MemoryDedupCandidate {
  readonly id: string;
  readonly text: string;
  readonly kind: MemoryKind;
  readonly scope: MemoryScope;
  readonly status: MemoryStatus;
  readonly contentHash: string;
  readonly createdAt: Date;
  readonly score: number;
}

export interface MemoryDedupGroup {
  readonly factIndex: number;
  readonly candidates: ReadonlyArray<MemoryDedupCandidate>;
}

export interface MemoryDedupFact {
  readonly kind: MemoryKind;
  readonly scope: MemoryScope;
  readonly text: string;
}

export type MemoryNearDuplicateOutcome =
  | { readonly kind: "none" }
  | { readonly kind: "skip"; readonly existingId: string }
  | { readonly kind: "supersede"; readonly existingId: string }
  | { readonly kind: "forgotten"; readonly existingId: string };

export interface MemoryNearDuplicateResult {
  readonly factIndex: number;
  readonly outcome: MemoryNearDuplicateOutcome;
}
