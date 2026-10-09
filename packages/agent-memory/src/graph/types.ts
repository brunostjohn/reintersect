import type { Option } from "effect";
import type { MemoryEntityType, MemorySubject } from "#schema/index";

export interface ReadableGraphOptions {
  readonly subject: MemorySubject;
}

export interface ReadableGraphNode {
  readonly key: string;
  readonly name: string;
  readonly type: MemoryEntityType;
  readonly memberId: string | null;
  readonly mentions: number;
  readonly firstSeenAt: Date;
  readonly touched: boolean;
  readonly inCircle: boolean;
}

export interface ReadableGraphEdge {
  readonly source: string;
  readonly target: string;
  readonly relation: string;
  readonly count: number;
  readonly firstSeenAt: Date;
}

export interface ReadableGraphCoMention {
  readonly left: string;
  readonly right: string;
  readonly count: number;
}

export interface ReadableGraph {
  readonly nodes: ReadonlyArray<ReadableGraphNode>;
  readonly edges: ReadonlyArray<ReadableGraphEdge>;
  readonly coMentions: ReadonlyArray<ReadableGraphCoMention>;
}

export interface GraphEntityRow {
  readonly normalizedName: string;
  readonly name: string;
  readonly type: MemoryEntityType;
  readonly memberId: string | null;
  readonly count: number;
  readonly firstSeenAt: number;
}

export interface GraphAliasRow {
  readonly aliasNormalized: string;
  readonly canonicalNormalized: string;
  readonly canonicalName: string;
}

export interface GraphRelationRow {
  readonly subjectNormalized: string;
  readonly objectNormalized: string;
  readonly relation: string;
  readonly count: number;
  readonly firstSeenAt: number;
}

export interface GraphMentionRow {
  readonly memoryId: string;
  readonly normalizedName: string;
}

export type GraphKeyOf = (normalizedName: string) => Option.Option<string>;

export interface GraphTally {
  readonly key: string;
  readonly weight: number;
  readonly firstSeenAt: number;
}
