import type { ActorIdentityRow } from "@reintersect/database";
import type { SlackQuoteResource } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { SlackScopeContext } from "#connect/slack/renderScope";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { connectViewQuoteKey, videoMomentSearch } from "@reintersect/effect/schema";
import { actorIdentity } from "@reintersect/effect/utils";
import { decodeQuoteAttrs } from "@reintersect/tiptap/isomorphic";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Either, HashMap, Match, Option, pipe, Record, String } from "effect";
import { documentNodes } from "#connect/chat/renderReferences";
import { connectionRootUrl, viewerConversationUrls } from "#connect/chat/renderScope";
import { slackCardUrl } from "#connect/slack/renderScope";

const QUOTED_SELECT = {
  editedAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} as const;

interface QuotedTitle {
  readonly title: JSONContent;
  readonly aiGeneratedTitle: string | null;
}

const plainTitle = ({ title, aiGeneratedTitle }: QuotedTitle) =>
  convertToPlainText("title", title).pipe(
    Effect.catchTag("ConvertToTextError", () => Effect.succeed(aiGeneratedTitle ?? "")),
    Effect.map((text) =>
      Option.getOrNull(Option.liftPredicate(String.trim(text), String.isNonEmpty)),
    ),
  );

const authorName = (author: ActorIdentityRow) => {
  const identity = actorIdentity(author);

  return Option.match(identity.external, {
    onNone: () => identity.name,
    onSome: ({ workspaceName }) => `${identity.name} · ${workspaceName}`,
  });
};

const quoteSources = (documents: ReadonlyArray<JSONContent>) =>
  Array.filterMap(
    Array.filter(Array.flatMap(documents, documentNodes), ({ type }) => type === "quote"),
    ({ attrs }) => Option.map(Either.getRight(decodeQuoteAttrs(attrs)), ({ source }) => source),
  );

interface QuoteResourcesOptions {
  readonly context: SlackScopeContext;
  readonly documents: ReadonlyArray<JSONContent>;
  readonly slackLinks: HashMap.HashMap<string, string>;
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
  slackLinks,
}: QuoteResourcesOptions) {
  const db = yield* PrismaService;

  const sources = quoteSources(documents);
  const [posts, replies, videos] = yield* Effect.all(
    [
      db.teamMessageBoardPost.findMany({
        where: { id: { in: idsOf(sources, "post") } },
        select: { ...QUOTED_SELECT, id: true, title: true, aiGeneratedTitle: true },
      }),
      db.teamMessageBoardPostComment.findMany({
        where: { id: { in: idsOf(sources, "reply") } },
        select: {
          ...QUOTED_SELECT,
          id: true,
          postId: true,
          post: { select: { title: true, aiGeneratedTitle: true } },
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
      id: {
        in: Array.filterMap(videos, ({ uploadLocation, locationId }) =>
          Option.filter(Option.fromNullable(locationId), () => uploadLocation === "Comment"),
        ),
      },
    },
    select: { id: true, postId: true },
  });
  const videoPosts = HashMap.fromIterable(
    Array.filterMap(videos, ({ id, uploadLocation, locationId }) =>
      pipe(
        Option.fromNullable(locationId),
        Option.flatMap((location) =>
          uploadLocation === "Post"
            ? Option.some(location)
            : Option.map(
                Array.findFirst(videoReplies, (reply) => reply.id === location),
                ({ postId }) => postId,
              ),
        ),
        Option.map((postId) => [id, postId] as const),
      ),
    ),
  );
  const viewerUrls = yield* viewerConversationUrls({
    context,
    postIds: [
      ...Array.map(posts, ({ id }) => id),
      ...Array.map(replies, ({ postId }) => postId),
      ...HashMap.values(videoPosts),
    ],
  });

  const linkOf = (rowId: string, rootPostId: string) =>
    Option.getOrElse(HashMap.get(slackLinks, rowId), () =>
      slackCardUrl(
        Option.getOrElse(HashMap.get(viewerUrls, rootPostId), () => connectionRootUrl(context)),
      ),
    );

  const postEntries = yield* Effect.forEach(posts, (post) =>
    Effect.map(plainTitle(post), (conversationTitle) => ({
      key: connectViewQuoteKey({ kind: "post", id: post.id }),
      resource: {
        authorName: authorName(post.author),
        url: linkOf(post.id, post.id),
        conversationTitle,
        editedSince: post.editedAt !== null,
      } satisfies SlackQuoteResource,
    })),
  );
  const replyEntries = yield* Effect.forEach(replies, (reply) =>
    Effect.map(plainTitle(reply.post), (conversationTitle) => ({
      key: connectViewQuoteKey({ kind: "reply", id: reply.id }),
      resource: {
        authorName: authorName(reply.author),
        url: linkOf(reply.id, reply.postId),
        conversationTitle,
        editedSince: reply.editedAt !== null,
      } satisfies SlackQuoteResource,
    })),
  );
  const videoEntries = Array.filterMap(sources, (source) =>
    Match.value(source).pipe(
      Match.when({ kind: "video" }, ({ id, timeMs }) =>
        Option.flatMap(HashMap.get(videoPosts, id), (postId) =>
          Option.map(HashMap.get(viewerUrls, postId), (url) => ({
            key: connectViewQuoteKey({ kind: "video", id, timeMs }),
            resource: {
              authorName: "",
              url: slackCardUrl(`${url}${videoMomentSearch({ fileUploadId: id, timeMs })}`),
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
