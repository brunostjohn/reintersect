import type { QuoteCallSource } from "@reintersect/tiptap/isomorphic";
import { callRecapPath } from "@reintersect/effect/schema";

export const CALL_QUOTE_RECAP_SOURCE = "citation";

export interface CallQuoteRecapRow {
  readonly id: string;
  readonly postId: string;
  readonly team?: { readonly slug: string } | null;
}

export const callQuoteRecapHref = (
  call: CallQuoteRecapRow | null | undefined,
  source: QuoteCallSource,
) =>
  call?.team
    ? callRecapPath({
        teamSlug: call.team.slug,
        postId: call.postId,
        callId: call.id,
        segment: source.fromSeq,
        source: CALL_QUOTE_RECAP_SOURCE,
      })
    : undefined;
