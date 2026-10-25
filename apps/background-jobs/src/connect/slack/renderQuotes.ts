import type { ActorIdentityRow } from "@reintersect/database";
import type { SlackQuoteResource } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { ChatScopeContext } from "#connect/chat/types";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { connectViewQuoteKey, videoMomentSearch } from "@reintersect/effect/schema";
import { actorIdentity } from "@reintersect/effect/utils";
import { decodeQuoteAttrs } from "@reintersect/tiptap/isomorphic";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Either, HashMap, Match, Option, pipe, Record, String } from "effect";
import { documentNodes } from "#connect/chat/renderReferences";
import { connectionRootUrl, viewerConversationUrls } from "#connect/chat/renderScope";
import { messageViewUrl, withUrlSearch } from "#connect/messages/links";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const QUOTED_SELECT = {
  editedAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} as const;

interface QuotedTitle {
  readonly title: JSONContent;
  readonly aiGeneratedTitle: string | null;
}

const nonEmptyTitle = (text: string | null) =>
  Option.filter(Option.map(Option.fromNullable(text), String.trim), String.isNonEmpty);

const plainTitle = ({ title, aiGeneratedTitle }: QuotedTitle) =>
  convertToPlainText("title", title).pipe(
    Effect.catchTag("ConvertToTextError", () => Effect.succeed("")),
    Effect.map((written) =>
      Option.getOrNull(
        Option.orElse(nonEmptyTitle(written), () => nonEmptyTitle(aiGeneratedTitle)),
      ),
    ),
  );

const authorName = (author: ActorIdentityRow) => {
  const identity = actorIdentity(author);

  return Option.match(identity.external, {
    onNone: () => identity.name,
    onSome: ({ workspaceName }) => `${identity.name} · ${workspaceName}`,
  });
};

interface QuoteHome {
  readonly messageId: Option.Option<string>;
  readonly postId: string | null;
}

interface QuotedReply {
  readonly id: string;
  readonly postId: string | null;
  readonly streamEntry: { readonly id: string } | null;
}

const quoteHome = (
  { connection, sourcePeer }: ChatScopeContext,
  { id, postId, streamEntry }: QuotedReply,
): QuoteHome => ({
  messageId: Option.liftPredicate(
    id,
    () => streamEntry !== null && sourcePeer.id === connection.hostPeerId,
  ),
  postId,
});

const quoteSources = (documents: ReadonlyArray<JSONContent>) =>
  Array.filterMap(
    Array.filter(Array.flatMap(documents, documentNodes), ({ type }) => type === "quote"),
    ({ attrs }) => Option.map(Either.getRight(decodeQuoteAttrs(attrs)), ({ source }) => source),
  );

export interface QuoteResourcesOptions {
  readonly context: ChatScopeContext;
  readonly documents: ReadonlyArray<JSONContent>;
  readonly links: HashMap.HashMap<string, string>;
  readonly cardUrl: (url: string) => string;
}

const idsOf = (sources: ReturnType<typeof quoteSources>, kind: "post" | "reply" | "video") =>
  Array.dedupe(
    Array.filterMap(sources, (source) =>
      Option.liftPredicate(source.id, () => source.kind === kind),
    ),
  );

export const loadQuoteResources = Effect.fn("connect.slack.quoteResources")(function* ({
  context,
  documents,
  links,
  cardUrl,
}: QuoteResourcesOptions) {
  const db = yield* PrismaService;

  const sources = quoteSources(documents);

  if (!Array.isNonEmptyReadonlyArray(sources)) return Record.empty<string, SlackQuoteResource>();

  const [posts, replies, videos] = yield* Effect.all(
    [
      db.teamMessageBoardPost.findMany({
        where: { id: { in: idsOf(sources, "post") } },
        select: { ...QUOTED_SELECT, id: true, title: true, aiGeneratedTitle: true },
      }),
      db.teamMessageBoardPostComment.findMany({
        where: { id: { in: idsOf(sources, "reply") }, ...PUBLISHED_COMMENT },
        select: {
          ...QUOTED_SELECT,
          id: true,
          post: { select: { id: true, title: true, aiGeneratedTitle: true } },
          streamEntry: { select: { id: true } },
        },
      }),
      db.fileUpload.findMany({
        where: { id: { in: idsOf(sources, "video") }, uploadLocation: { in: ["Post", "Comment"] } },
        select: { id: true, uploadLocation: true, locationId: true },
      }),
    ],
    { concurrency: 3 },
  );
  const videoReplies = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      id: {
        in: Array.filterMap(videos, ({ uploadLocation, locationId }) =>
          Option.filter(Option.fromNullable(locationId), () => uploadLocation === "Comment"),
        ),
      },
    },
    select: { id: true, postId: true, streamEntry: { select: { id: true } } },
  });
  const videoHomes = HashMap.fromIterable(
    Array.filterMap(videos, ({ id, uploadLocation, locationId }) =>
      pipe(
        Option.fromNullable(locationId),
        Option.flatMap((location) =>
          uploadLocation === "Post"
            ? Option.some<QuoteHome>({ messageId: Option.none(), postId: location })
            : Option.map(
                Array.findFirst(videoReplies, (reply) => reply.id === location),
                (reply) => quoteHome(context, reply),
              ),
        ),
        Option.map((home) => [id, home] as const),
      ),
    ),
  );
  const viewerUrls = yield* viewerConversationUrls({
    context,
    postIds: Array.filterMap(
      [
        ...Array.map(posts, ({ id }) => id),
        ...Array.map(replies, ({ post }) => post?.id),
        ...Array.map(Array.fromIterable(HashMap.values(videoHomes)), ({ postId }) => postId),
      ],
      Option.fromNullable,
    ),
  });

  const viewerUrl = ({ messageId, postId }: QuoteHome) =>
    pipe(
      Option.map(messageId, (id) =>
        messageViewUrl({ connection: context.connection, messageId: id }),
      ),
      Option.orElse(() =>
        Option.flatMap(Option.fromNullable(postId), (id) => HashMap.get(viewerUrls, id)),
      ),
    );
  const linkOf = (rowId: string, home: QuoteHome) =>
    Option.getOrElse(HashMap.get(links, rowId), () =>
      cardUrl(Option.getOrElse(viewerUrl(home), () => connectionRootUrl(context))),
    );

  const postEntries = yield* Effect.forEach(posts, (post) =>
    Effect.map(plainTitle(post), (conversationTitle) => ({
      key: connectViewQuoteKey({ kind: "post", id: post.id }),
      resource: {
        authorName: authorName(post.author),
        url: linkOf(post.id, { messageId: Option.none(), postId: post.id }),
        conversationTitle,
        editedSince: post.editedAt !== null,
      } satisfies SlackQuoteResource,
    })),
  );
  const replyEntries = yield* Effect.forEach(replies, (reply) =>
    Effect.map(
      Effect.transposeMapOption(Option.fromNullable(reply.post), plainTitle),
      (conversationTitle) => ({
        key: connectViewQuoteKey({ kind: "reply", id: reply.id }),
        resource: {
          authorName: authorName(reply.author),
          url: linkOf(reply.id, quoteHome(context, { ...reply, postId: reply.post?.id ?? null })),
          conversationTitle: Option.getOrNull(
            Option.flatMap(conversationTitle, Option.fromNullable),
          ),
          editedSince: reply.editedAt !== null,
        } satisfies SlackQuoteResource,
      }),
    ),
  );
  const videoEntries = Array.filterMap(sources, (source) =>
    Match.value(source).pipe(
      Match.when({ kind: "video" }, ({ id, timeMs }) =>
        Option.flatMap(HashMap.get(videoHomes, id), (home) =>
          Option.map(viewerUrl(home), (url) => ({
            key: connectViewQuoteKey({ kind: "video", id, timeMs }),
            resource: {
              authorName: "",
              url: cardUrl(withUrlSearch(url, videoMomentSearch({ fileUploadId: id, timeMs }))),
              conversationTitle: null,
              editedSince: false,
            } satisfies SlackQuoteResource,
          })),
        ),
      ),
      Match.orElse(() => Option.none()),
    ),
  );

  return Record.fromEntries(
    Array.map(
      [...postEntries, ...replyEntries, ...videoEntries],
      ({ key, resource }) => [key, resource] as const,
    ),
  );
});
