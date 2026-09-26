import type { QuoteSource, QuoteSourceKind } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { extractReintersectLinks, reintersectLinkPostId } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { getQuoteSources } from "@reintersect/tiptap/isomorphic";
import { getLinkHrefs, getMentionedPostIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, HashMap, pipe } from "effect";

type LinkableContent = JSONContent | null | undefined;

interface ContentReferences {
  readonly postIds: ReadonlyArray<string>;
  readonly replyIds: ReadonlyArray<string>;
}

export interface PostLinkReferenceOptions {
  readonly inPost: ReadonlyArray<LinkableContent>;
  readonly inReplies: ReadonlyArray<LinkableContent>;
}

const linkedPostIds = (hrefs: ReadonlyArray<string>) =>
  pipe(
    extractReintersectLinks({ origin: appUrl, texts: hrefs }),
    Array.filterMap(reintersectLinkPostId),
  );

const quotedIds = (quotes: ReadonlyArray<QuoteSource>, kind: QuoteSourceKind) =>
  pipe(
    quotes,
    Array.filter((quote) => quote.kind === kind),
    Array.map(({ id }) => id),
  );

const contentReferences = (contents: ReadonlyArray<LinkableContent>): ContentReferences => {
  const quotes = getQuoteSources(...contents);

  return {
    postIds: [
      ...linkedPostIds(getLinkHrefs(...contents)),
      ...getMentionedPostIds(...contents),
      ...quotedIds(quotes, "post"),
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
        where: { id: { in: quotedReplyIds } },
        select: { id: true, postId: true },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const postIdByReplyId = HashMap.fromIterable(
    Array.map(quotedReplies, ({ id, postId }) => [id, postId] as const),
  );

  const resolve = ({ postIds, replyIds }: ContentReferences) =>
    Array.dedupe([
      ...postIds,
      ...Array.filterMap(replyIds, (replyId) => HashMap.get(postIdByReplyId, replyId)),
    ]);

  return { inPost: resolve(postReferences), inReplies: resolve(replyReferences) };
});
