import type { ActorIdentityKind } from "@reintersect/effect/clientUtils";
import type {
  ProvenanceMessageSourceKind,
  ProvenanceSource,
  QuoteCallMessageSource,
  QuoteCallSource,
  QuoteCallSummarySource,
} from "@reintersect/tiptap/isomorphic";
import type { FromAdapter } from "#svelte/adapters/reactiveQuery.ts";

export interface CitationSourceArgs {
  readonly kind: ProvenanceMessageSourceKind;
  readonly ref: string;
}

export interface CitationAuthorData {
  readonly id: string;
  readonly kind: ActorIdentityKind;
  readonly name: string | undefined;
  readonly imageUrl: string | undefined;
  readonly imageSrcset?: string;
}

export interface CitedMessageData {
  readonly authorId: string | null;
  readonly author: CitationAuthorData | undefined;
  readonly content: unknown;
  readonly createdAt: number | null;
  readonly editedAt: number | null;
}

export interface CitationSourceData {
  readonly message: CitedMessageData | null;
  readonly href: string | undefined;
  readonly postId?: string;
  readonly teamId?: string;
}

export interface CallQuoteSourceData {
  readonly href: string | undefined;
}

export interface CallSummarySourceData {
  readonly title: string | undefined;
  readonly summary: unknown;
  readonly href: string | null;
}

export interface CitationDataAdapter {
  readonly useCitationSource: FromAdapter<CitationSourceData, CitationSourceArgs>;
  readonly useCitationSourcePrefetch?: (args: () => CitationSourceArgs) => void;
  readonly useCallQuoteSource?: FromAdapter<CallQuoteSourceData, QuoteCallSource>;
  readonly useCallMessageSource?: FromAdapter<CallQuoteSourceData, QuoteCallMessageSource>;
  readonly useCallSummarySource?: FromAdapter<CallSummarySourceData, QuoteCallSummarySource>;
  readonly onOpen?: (sources: ReadonlyArray<ProvenanceSource>) => void;
}
