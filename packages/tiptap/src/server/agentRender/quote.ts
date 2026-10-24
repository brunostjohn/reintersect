import type { QuoteSourceRef, QuoteSourceView, RenderContext, TagAttributes } from "./types.ts";
import { encodeCallSummaryTargetParam } from "@reintersect/effect/schema/externalReferences";
import { DateTime, Either, Match, Option, pipe } from "effect";
import { decodeQuoteAttrs } from "#isomorphic/index.ts";
import { closeTag, firstPresent, openTag, presentText } from "./tags.ts";

const QUOTE_TAG = "Quote";

export const QUOTE_CLOSE_TAG = closeTag(QUOTE_TAG);

const MS_PER_SECOND = 1000;

interface QuoteIdentity {
  readonly from?: string;
  readonly message?: string;
  readonly at?: string;
}

interface StoredQuoteSource extends QuoteIdentity {
  readonly kind: string;
  readonly details: TagAttributes;
}

const isoOf = (millis: number) => DateTime.formatIso(DateTime.unsafeMake(millis));

const secondsOf = (millis: number) => `${Math.floor(millis / MS_PER_SECOND)}`;

const segmentsOf = (fromSeq: number, toSeq: number) =>
  fromSeq === toSeq ? `s${fromSeq}` : `s${fromSeq}-s${toSeq}`;

const storedSource = (source: QuoteSourceRef): StoredQuoteSource =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ id }) => ({ kind: "post", message: id, details: {} }),
      reply: ({ id }) => ({ kind: "reply", message: id, details: {} }),
      video: ({ id, timeMs, label }) => ({
        kind: "video",
        details: { assetId: id, time: secondsOf(timeMs), label: presentText(label) },
      }),
      call: ({ id, postId, fromSeq, toSeq, startMs, spokenAt }) => ({
        kind: "call",
        at: Option.getOrUndefined(Option.map(Option.fromNullable(spokenAt), isoOf)),
        details: {
          call: id,
          conversation: postId ?? undefined,
          segments: segmentsOf(fromSeq, toSeq),
          time: secondsOf(startMs),
        },
      }),
      callMessage: ({ id, callId, postId, teamSlug, authorName, sentAt }) => ({
        kind: "callMessage",
        from: authorName,
        message: id,
        at: isoOf(sentAt),
        details: { call: callId, conversation: postId, circle: teamSlug },
      }),
      callSummary: ({ id, postId, teamSlug, target }) => ({
        kind: "callSummary",
        details: {
          call: id,
          conversation: postId,
          circle: teamSlug,
          target: encodeCallSummaryTargetParam(target),
        },
      }),
    }),
  );

const liveIdentity = (view: Option.Option<QuoteSourceView>): QuoteIdentity =>
  Option.match(view, {
    onNone: () => ({}),
    onSome: ({ authorName, messageId, at }) => ({ from: authorName, message: messageId, at }),
  });

const quoteAttributes = (source: QuoteSourceRef, view: Option.Option<QuoteSourceView>) => {
  const stored = storedSource(source);
  const live = liveIdentity(view);

  return {
    kind: stored.kind,
    from: firstPresent([live.from, stored.from]),
    message: firstPresent([live.message, stored.message]),
    at: firstPresent([live.at, stored.at]),
    ...stored.details,
  };
};

export const quoteOpenTag = (attrs: unknown, { lookups }: RenderContext) =>
  Either.match(decodeQuoteAttrs(attrs), {
    onLeft: () => openTag(QUOTE_TAG, {}),
    onRight: ({ source }) =>
      openTag(
        QUOTE_TAG,
        quoteAttributes(
          source,
          pipe(
            Option.fromNullable(lookups.quoteSource),
            Option.flatMap((find) => find(source)),
          ),
        ),
      ),
  });
