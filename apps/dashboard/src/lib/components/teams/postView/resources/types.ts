import type { QueryResultType } from "@reintersect/database/zero";
import type {
  ConnectorResourceProviderValue,
  ExternalReferenceDetails,
} from "@reintersect/effect/schema";
import type { ProvenanceResourceSource, ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { queries } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import type { ResourceChipState } from "./resourceChip";

export type LinkedResource = NonNullable<
  QueryResultType<typeof queries.posts.thisPost>
>["resources"][number];

export type DecisionResource = NonNullable<
  NonNullable<QueryResultType<typeof queries.posts.thisPost>>["currentDecision"]
>["resources"][number];

export type PostResourceGroup = "linked" | "related";

export interface ResourceRow {
  readonly provider: ConnectorResourceProviderValue;
  readonly externalRef: string;
  readonly url: string | null;
  readonly title: string;
  readonly savedTitle: string | null;
  readonly state: string | null;
  readonly stateType: string | null;
  readonly stateColor: string | null;
  readonly synced: boolean;
  readonly details: ExternalReferenceDetails | undefined;
  readonly group: PostResourceGroup;
  readonly chip: ResourceChipState;
  readonly reason: string | null;
}

export interface DecisionResourceStatement {
  readonly content: JSONContent;
  readonly sourcesKey: string;
  readonly offset: number;
  readonly text: string;
  readonly sources: readonly ProvenanceResourceSource[];
}

export interface DecisionResourceSegment {
  readonly inlineReference: boolean;
  readonly content: JSONContent;
  readonly text: string;
  readonly sources: readonly ProvenanceSource[];
  readonly sourcesKey: string;
  readonly parent: string;
}
