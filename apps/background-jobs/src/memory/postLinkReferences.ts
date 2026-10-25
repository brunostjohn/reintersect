import type { QuoteSource, QuoteSourceKind } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { resolvePublicRecapLinkPostIds } from "@reintersect/effect/calls";
import { extractReintersectLinks, reintersectLinkPostId } from "@reintersect/effect/schema";
import { appUrl, shareUrl } from "@reintersect/effect/utils";
import { getQuoteSources } from "@reintersect/tiptap/isomorphic";
import { getLinkHrefs, getMentionedPostIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

type LinkableContent = JSONContent | null | undefined;

interface ContentReferences {
  readonly postIds: ReadonlyArray<string>;
  readonly replyIds: ReadonlyArray<string>;
  readonly links: ReadonlyArray<string>;
}

export interface PostLinkReferenceOptions {
  readonly inPost: ReadonlyArray<LinkableContent>;
  readonly inReplies: ReadonlyArray<LinkableContent>;
}

const quotedIds = (quotes: ReadonlyArray<QuoteSource>, kind: QuoteSourceKind) =>
  pipe(
    quotes,
    Array.filter((quote) => quote.kind === kind),
    Array.map(({ id }) => id),
  );

const contentReferences = (contents: ReadonlyArray<LinkableContent>): ContentReferences => {
  const quotes = getQuoteSources(...contents);
  const links = extractReintersectLinks({
    origin: appUrl,
    shareOrigin: shareUrl,
    texts: getLinkHrefs(...contents),
  });

  return {
    links,
    postIds: [
      ...Array.filterMap(links, reintersectLinkPostId),
      ...getMentionedPostIds(...contents),
      ...quotedIds(quotes, "post"),
      ...Array.filterMap(quotes, (quote) =>
        quote.kind === "call" || quote.kind === "callMessage" || quote.kind === "callSummary"
          ? Option.fromNullable(quote.postId)
          : Option.none(),
      ),
    ],
    replyIds: quotedIds(quotes, "reply"),
  };
};

export const loadReferencedPostIds = Effect.fn("memory.postLinks.references")(function* ({
  inPost,
  inReplies,
}: PostLinkReferenceOptions) {
  const db = yield* PrismaService;

  const postReferences = contentReferences(inPost);
  const replyReferences = contentReferences(inReplies);
  const quotedReplyIds = Array.dedupe([...postReferences.replyIds, ...replyReferences.replyIds]);

  const quotedReplies = yield* Effect.if(Array.isNonEmptyReadonlyArray(quotedReplyIds), {
    onTrue: () =>
      db.teamMessageBoardPostComment.findMany({
        where: { ...PUBLISHED_COMMENT, id: { in: quotedReplyIds } },
        select: { id: true, postId: true },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const postIdByReplyId = HashMap.fromIterable(
    Array.filterMap(quotedReplies, ({ id, postId }) =>
      Option.map(Option.fromNullable(postId), (filed) => [id, filed] as const),
    ),
  );

  const sharedPostIds = (links: ReadonlyArray<string>) =>
    resolvePublicRecapLinkPostIds({ links, shareOrigin: shareUrl });
  const [sharedInPost, sharedInReplies] = yield* Effect.all([
    sharedPostIds(postReferences.links),
    sharedPostIds(replyReferences.links),
  ]);

  const resolve = ({ postIds, replyIds }: ContentReferences, shared: ReadonlyArray<string>) =>
    Array.dedupe([
      ...postIds,
      ...shared,
      ...Array.filterMap(replyIds, (replyId) => HashMap.get(postIdByReplyId, replyId)),
    ]);

  return {
    inPost: resolve(postReferences, sharedInPost),
    inReplies: resolve(replyReferences, sharedInReplies),
  };
});
