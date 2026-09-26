import type { ActorIdentityRow, Prisma } from "@reintersect/database";
import type { QuoteSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { actorDisplayName } from "@reintersect/effect/utils";
import {
  decodeQuoteAttrs,
  getQuoteNodes,
  getQuoteSources,
  isQuoteNode,
  quoteCaption,
} from "@reintersect/tiptap/isomorphic";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Either, HashMap, Match, Option, pipe } from "effect";

const QUOTED_TEAM_SELECT = {
  id: true,
  orgId: true,
  visibility: true,
} satisfies Prisma.TeamSelect;

type QuotedTeam = Prisma.TeamGetPayload<{ select: typeof QUOTED_TEAM_SELECT }>;

const QUOTED_POST_SELECT = {
  id: true,
  title: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  team: { select: QUOTED_TEAM_SELECT },
} satisfies Prisma.TeamMessageBoardPostSelect;

const QUOTED_REPLY_SELECT = {
  id: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  post: { select: { id: true, title: true, team: { select: QUOTED_TEAM_SELECT } } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

interface QuoteOrigin {
  readonly authorName: string;
  readonly orgId: string;
  readonly postId: string;
  readonly teamId: string;
  readonly title: string;
  readonly visibility: QuotedTeam["visibility"];
}

interface OriginEntryOptions {
  readonly author: ActorIdentityRow;
  readonly key: string;
  readonly post: {
    readonly id: string;
    readonly title: JSONContent;
    readonly team: QuotedTeam;
  };
}

interface AttributeQuotesOptions {
  readonly content: JSONContent;
  readonly postId: string;
}

interface AttributedCaptionOptions {
  readonly origin: QuoteOrigin;
  readonly quoting: QuoteOrigin;
  readonly source: QuoteSource;
}

const sourceKey = ({ kind, id }: QuoteSource) => `${kind}:${id}`;

const idsOfKind = (sources: ReadonlyArray<QuoteSource>, kind: QuoteSource["kind"]) =>
  pipe(
    sources,
    Array.filter((source) => source.kind === kind),
    Array.map(({ id }) => id),
  );

const originEntry = Effect.fn("memory.quoteAttribution.origin")(function* ({
  author,
  key,
  post,
}: OriginEntryOptions) {
  const title = yield* convertToPlainText("title", post.title);
  const origin: QuoteOrigin = {
    authorName: actorDisplayName(author),
    orgId: post.team.orgId,
    postId: post.id,
    teamId: post.team.id,
    title,
    visibility: post.team.visibility,
  };

  return [key, origin] as const;
});

const visibleTitle = ({ origin, quoting }: Omit<AttributedCaptionOptions, "source">) =>
  Option.liftPredicate(
    origin.title,
    () => origin.teamId === quoting.teamId || origin.visibility === "public",
  );

const attributedCaption = ({ origin, quoting, source }: AttributedCaptionOptions) => {
  const author = origin.authorName;

  if (origin.postId === quoting.postId) return `Quoting ${author}'s ${source.kind}:`;

  const title = visibleTitle({ origin, quoting });

  return Match.value(source.kind).pipe(
    Match.when("post", () =>
      Option.match(title, {
        onNone: () => `Quoting ${author}'s post in another conversation:`,
        onSome: (value) => `Quoting ${author}'s post "${value}":`,
      }),
    ),
    Match.when("reply", () =>
      Option.match(title, {
        onNone: () => `Quoting ${author}'s reply in another conversation:`,
        onSome: (value) => `Quoting ${author}'s reply in "${value}":`,
      }),
    ),
    Match.exhaustive,
  );
};

const attributedQuote = (node: JSONContent, caption: string): JSONContent => ({
  type: "blockquote",
  content: [
    { type: "paragraph", content: [{ type: "text", text: caption }] },
    ...(node.content ?? []),
  ],
});

const replaceQuotes = (node: JSONContent, captionFor: (attrs: unknown) => string): JSONContent => {
  if (isQuoteNode(node)) return attributedQuote(node, captionFor(node.attrs));
  if (!node.content) return node;

  return { ...node, content: node.content.map((child) => replaceQuotes(child, captionFor)) };
};

export const attributeQuotes = Effect.fn("memory.quoteAttribution")(function* ({
  content,
  postId,
}: AttributeQuotesOptions) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(getQuoteNodes(content))) return content;

  const sources = getQuoteSources(content);
  const [posts, replies] = yield* Effect.all(
    [
      db.teamMessageBoardPost.findMany({
        where: { id: { in: Array.dedupe([postId, ...idsOfKind(sources, "post")]) } },
        select: QUOTED_POST_SELECT,
      }),
      db.teamMessageBoardPostComment.findMany({
        where: { id: { in: idsOfKind(sources, "reply") } },
        select: QUOTED_REPLY_SELECT,
      }),
    ],
    { concurrency: 2 },
  );
  const origins = HashMap.fromIterable(
    yield* Effect.all([
      ...posts.map((post) =>
        originEntry({ author: post.author, key: sourceKey({ kind: "post", id: post.id }), post }),
      ),
      ...replies.map((reply) =>
        originEntry({
          author: reply.author,
          key: sourceKey({ kind: "reply", id: reply.id }),
          post: reply.post,
        }),
      ),
    ]),
  );
  const quoting = HashMap.get(origins, sourceKey({ kind: "post", id: postId }));
  const captionFor = (attrs: unknown) =>
    pipe(
      Either.getRight(decodeQuoteAttrs(attrs)),
      Option.flatMap(({ source }) =>
        pipe(
          HashMap.get(origins, sourceKey(source)),
          Option.flatMap((origin) =>
            Option.map(
              Option.filter(quoting, ({ orgId }) => orgId === origin.orgId),
              (quotingOrigin) => attributedCaption({ origin, quoting: quotingOrigin, source }),
            ),
          ),
        ),
      ),
      Option.getOrElse(() => quoteCaption(attrs)),
    );

  return replaceQuotes(content, captionFor);
});
