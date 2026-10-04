import type { JSONContent } from "@tiptap/core";
import type {
  QuoteCallMessageSource,
  QuoteCallSource,
  QuoteCallSummarySource,
  QuoteConversationSource,
  QuoteSource,
  QuoteVideoSource,
} from "#isomorphic/index.ts";
import type { SharedCallTarget, SharedDocumentScope } from "./types.ts";
import { Either, HashMap, HashSet, Match, Option, pipe } from "effect";
import { decodeQuoteAttrs } from "#isomorphic/index.ts";
import { keptNode, noticeQuote, quoteBlock } from "./sharedNodes.ts";

export const UNSHARED_QUOTE_TEXT = "A quote from a conversation that is not shared here";

export const UNSHARED_CALL_QUOTE_TEXT = "A quote from a call that is not shared here";

type CallQuoteSource = QuoteCallSource | QuoteCallMessageSource | QuoteCallSummarySource;

export const quoteSource = (node: JSONContent) =>
  pipe(
    Option.liftPredicate(node, ({ type }) => type === "quote"),
    Option.flatMap(({ attrs }) => Either.getRight(decodeQuoteAttrs(attrs))),
    Option.map(({ source }) => source),
  );

const callIdOf = (source: CallQuoteSource) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      call: ({ id }) => id,
      callMessage: ({ callId }) => callId,
      callSummary: ({ id }) => id,
    }),
  );

export const quotedCallId = (source: QuoteSource) =>
  Match.value(source).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.discriminator("kind")("call", "callMessage", "callSummary", (call) =>
      Option.some(callIdOf(call)),
    ),
    Match.orElse(() => Option.none()),
  );

interface RetargetCallSourceOptions {
  readonly source: CallQuoteSource;
  readonly target: SharedCallTarget;
}

const retargetCallSource = ({ source, target }: RetargetCallSourceOptions) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      call: (call) => ({ ...call, id: target.callId, postId: target.postId }),
      callMessage: (message) => ({
        ...message,
        callId: target.callId,
        postId: target.postId,
        teamSlug: target.teamSlug,
      }),
      callSummary: (summary) => ({
        ...summary,
        id: target.callId,
        postId: target.postId,
        teamSlug: target.teamSlug,
      }),
    }),
  );

export interface SanitizeQuoteOptions {
  readonly node: JSONContent;
  readonly scope: SharedDocumentScope;
  readonly keepNodes: boolean;
  readonly children: () => ReadonlyArray<JSONContent>;
}

export const sanitizeQuote = ({ node, scope, keepNodes, children }: SanitizeQuoteOptions) => {
  const kept = (attrs: JSONContent["attrs"]) => ({
    ...keptNode(node),
    attrs,
    content: [...children()],
  });

  const conversationQuote = ({ kind, id }: QuoteConversationSource | QuoteVideoSource) =>
    pipe(
      Option.liftPredicate(
        id,
        (shared) => HashSet.has(scope.sharedIds, shared) && (keepNodes || kind !== "video"),
      ),
      Option.map(() => (keepNodes ? kept(node.attrs) : quoteBlock(children()))),
      Option.getOrElse(() => noticeQuote(UNSHARED_QUOTE_TEXT)),
    );

  const callQuote = (source: CallQuoteSource) =>
    Option.match(HashMap.get(scope.calls, callIdOf(source)), {
      onNone: () => noticeQuote(UNSHARED_CALL_QUOTE_TEXT),
      onSome: (target) => kept({ ...node.attrs, source: retargetCallSource({ source, target }) }),
    });

  return Option.match(quoteSource(node), {
    onNone: () => noticeQuote(UNSHARED_QUOTE_TEXT),
    onSome: (source) =>
      Match.value(source).pipe(
        Match.withReturnType<JSONContent>(),
        Match.discriminator("kind")("post", "reply", "video", conversationQuote),
        Match.discriminator("kind")("call", "callMessage", "callSummary", callQuote),
        Match.exhaustive,
      ),
  });
};
