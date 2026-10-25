import type { ActorIdentityRow, Prisma } from "@reintersect/database";
import type { QuoteConversationSource, QuoteSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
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
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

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

const QUOTED_UPLOAD_SELECT = {
  id: true,
  uploadLocation: true,
  locationId: true,
} satisfies Prisma.FileUploadSelect;

type QuotedUpload = Prisma.FileUploadGetPayload<{ select: typeof QUOTED_UPLOAD_SELECT }>;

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

type SourceIdentity = Pick<QuoteSource, "kind" | "id">;

const sourceKey = ({ kind, id }: SourceIdentity) => `${kind}:${id}`;

const idsOfKind = (sources: ReadonlyArray<SourceIdentity>, kind: QuoteSource["kind"]) =>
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

const uploadOwner = ({ uploadLocation, locationId }: QuotedUpload) =>
  Option.flatMap(Option.fromNullable(locationId), (id) =>
    Match.value(uploadLocation).pipe(
      Match.when("Post", () => Option.some<QuoteConversationSource>({ kind: "post", id })),
      Match.when("Comment", () => Option.some<QuoteConversationSource>({ kind: "reply", id })),
      Match.orElse(() => Option.none()),
    ),
  );

const quotedNoun = (source: QuoteSource) =>
  Match.value(source).pipe(
    Match.when({ kind: "post" }, () => "post"),
    Match.when({ kind: "reply" }, () => "reply"),
    Match.when({ kind: "video" }, ({ timeMs }) => `video at ${formatVideoTimestamp(timeMs)}`),
    Match.when({ kind: "call" }, ({ startMs }) => `call at ${formatVideoTimestamp(startMs)}`),
    Match.when({ kind: "callMessage" }, () => "message in the call chat"),
    Match.when({ kind: "callSummary" }, () => "call summary"),
    Match.exhaustive,
  );

const visibleTitle = ({ origin, quoting }: Omit<AttributedCaptionOptions, "source">) =>
  Option.liftPredicate(
    origin.title,
    () => origin.teamId === quoting.teamId || origin.visibility === "public",
  );

const attributedCaption = ({ origin, quoting, source }: AttributedCaptionOptions) => {
  const subject = `${origin.authorName}'s ${quotedNoun(source)}`;

  if (origin.postId === quoting.postId) return `Quoting ${subject}:`;

  return Option.match(visibleTitle({ origin, quoting }), {
    onNone: () => `Quoting ${subject} in another conversation:`,
    onSome: (title) =>
      source.kind === "post"
        ? `Quoting ${subject} "${title}":`
        : `Quoting ${subject} in "${title}":`,
  });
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
  const uploads = yield* db.fileUpload.findMany({
    where: { id: { in: idsOfKind(sources, "video") } },
    select: QUOTED_UPLOAD_SELECT,
  });
  const uploadOwners = Array.filterMap(uploads, (upload) =>
    Option.map(uploadOwner(upload), (owner) => [upload.id, owner] as const),
  );
  const attributable = [...sources, ...Array.map(uploadOwners, ([, owner]) => owner)];
  const [posts, replies] = yield* Effect.all(
    [
      db.teamMessageBoardPost.findMany({
        where: { id: { in: Array.dedupe([postId, ...idsOfKind(attributable, "post")]) } },
        select: QUOTED_POST_SELECT,
      }),
      db.teamMessageBoardPostComment.findMany({
        where: { ...PUBLISHED_COMMENT, id: { in: Array.dedupe(idsOfKind(attributable, "reply")) } },
        select: QUOTED_REPLY_SELECT,
      }),
    ],
    { concurrency: 2 },
  );
  const conversationOrigins = HashMap.fromIterable(
    yield* Effect.all([
      ...posts.map((post) =>
        originEntry({ author: post.author, key: sourceKey({ kind: "post", id: post.id }), post }),
      ),
      ...Array.filterMap(replies, (reply) =>
        Option.map(Option.fromNullable(reply.post), (post) =>
          originEntry({
            author: reply.author,
            key: sourceKey({ kind: "reply", id: reply.id }),
            post,
          }),
        ),
      ),
    ]),
  );
  const origins = HashMap.union(
    conversationOrigins,
    HashMap.fromIterable(
      Array.filterMap(uploadOwners, ([uploadId, owner]) =>
        Option.map(
          HashMap.get(conversationOrigins, sourceKey(owner)),
          (origin) => [sourceKey({ kind: "video", id: uploadId }), origin] as const,
        ),
      ),
    ),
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
