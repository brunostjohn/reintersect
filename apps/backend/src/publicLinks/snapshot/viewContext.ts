import type { ActorIdentity } from "@reintersect/effect/utils";
import type { ViewContext } from "#connect/viewContext";
import type { ViewLinks } from "#connect/viewPaths";
import type { ViewVisibility } from "#connect/viewVisibility";
import { PrismaService } from "@reintersect/database";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { cdnPrefixesForStage } from "@reintersect/effect/imageVariants";
import {
  formatChatMessagePermalinkHash,
  formatReplyPermalinkHash,
  getPublicLinkPermalink,
  publicLinkFilePath,
} from "@reintersect/effect/schema";
import { ActorAvatar, backendUrl, shareUrl } from "@reintersect/effect/utils";
import { Array, Config, Effect, Option, pipe } from "effect";
import { VIEW_CONTEXT_CIRCLE_SELECT } from "#connect/viewContext";
import { conversationNotFound } from "#connect/viewVisibility";
import { DbError } from "#errors/index";

const PUBLIC_VIEW_CONNECTION_ID = "public-link";

const NO_PUBLIC_POST = "";

const ABSOLUTE_URL = /^https?:\/\//iu;

export const publicCdnPrefix = Effect.gen(function* () {
  const appStage = yield* Config.string("APP_STAGE").pipe(
    Config.withDefault("development"),
    Effect.orDie,
  );

  return Array.last(cdnPrefixesForStage(appStage));
});

export const absoluteCdnUrl = (prefix: Option.Option<string>, key: string) =>
  ABSOLUTE_URL.test(key) ? Option.some(key) : Option.map(prefix, (value) => `${value}${key}`);

export const publicAvatarUrl = (apollo: Option.Option<string>) => (identity: ActorIdentity) =>
  pipe(
    identity.avatar,
    Option.flatMap(
      ActorAvatar.$match({
        StorageKey: ({ key }) => absoluteCdnUrl(apollo, key),
        Url: ({ url }) => Option.some(url),
        Toolkit: ({ slug }) =>
          Option.some(`${backendUrl}/toolkit-logo/${encodeURIComponent(slug)}?v=2`),
      }),
    ),
    Option.getOrNull,
  );

export interface PublicViewVisibilityOptions {
  readonly teamId: string;
  readonly postId: string;
}

export const publicViewVisibility = ({ teamId, postId }: PublicViewVisibilityOptions) =>
  ({
    teamId,
    until: Option.none<Date>(),
    publicPostId: Option.some(postId),
  }) satisfies ViewVisibility;

interface PublicViewLinksOptions {
  readonly token: string;
  readonly apollo: Option.Option<string>;
  readonly conversationPath: ViewLinks["conversationPath"];
  readonly conversationUrl: ViewLinks["conversationUrl"];
  readonly messagePath: (messageId: string) => Option.Option<string>;
}

const publicViewLinks = ({ token, apollo, ...paths }: PublicViewLinksOptions) =>
  ({
    ...paths,
    assetPath: (fileId) => publicLinkFilePath({ token, fileId }),
    itemMediaPath: () => Option.none(),
    avatarUrl: publicAvatarUrl(apollo),
    callUrl: () => Option.none(),
    callRecapPath: () => Option.none(),
  }) satisfies ViewLinks;

export interface PublicViewContextOptions {
  readonly kind: "post" | "decision";
  readonly postId: string;
  readonly includeReplies: boolean;
  readonly token: string;
}

export const publicViewContext = Effect.fn("publicLinks.snapshot.viewContext")(function* ({
  kind,
  postId: sharedPostId,
  includeReplies,
  token,
}: PublicViewContextOptions) {
  const db = yield* PrismaService;

  const apollo = yield* publicCdnPrefix;
  const circle = yield* db.teamMessageBoardPost
    .findUnique({
      where: { id: sharedPostId },
      select: { team: { select: VIEW_CONTEXT_CIRCLE_SELECT } },
    })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the shared circle" })),
      Effect.andThen((post) => Option.fromNullable(post?.team)),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(conversationNotFound())),
    );

  yield* Effect.annotateCurrentSpan({ "post.id": sharedPostId, "team.id": circle.id });

  const pageUrl = getPublicLinkPermalink({ origin: shareUrl, kind, token });
  const anchorsReplies = kind === "post" && includeReplies;

  return {
    connectionId: PUBLIC_VIEW_CONNECTION_ID,
    key: "",
    links: publicViewLinks({
      token,
      apollo,
      conversationPath: ({ postId, replyId }) =>
        pipe(
          Option.fromNullable(replyId),
          Option.filter(() => anchorsReplies && postId === sharedPostId),
          Option.match({
            onNone: () => "",
            onSome: (id) => formatReplyPermalinkHash({ replyId: id }),
          }),
        ),
      conversationUrl: (postId) => (postId === sharedPostId ? pageUrl : ""),
      messagePath: () => Option.none(),
    }),
    circle,
    peers: [],
    createdByMemberId: null,
    status: "active",
    endedAt: Option.none<Date>(),
    visibility: publicViewVisibility({ teamId: circle.id, postId: sharedPostId }),
  } satisfies ViewContext;
});

export interface PublicChatContextOptions {
  readonly kind: "chatMessage" | "chatConversation" | "decision";
  readonly teamId: string;
  readonly postId: Option.Option<string>;
  readonly token: string;
}

export const publicChatContext = Effect.fn("publicLinks.snapshot.chatContext")(function* ({
  kind,
  teamId,
  postId: sharedPostId,
  token,
}: PublicChatContextOptions) {
  const db = yield* PrismaService;

  const apollo = yield* publicCdnPrefix;
  const circle = yield* db.team
    .findUnique({ where: { id: teamId }, select: VIEW_CONTEXT_CIRCLE_SELECT })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the shared circle" })),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => new PublicLinkUnavailableError()),
    );

  yield* Effect.annotateCurrentSpan({ "team.id": circle.id });

  const pageUrl = getPublicLinkPermalink({ origin: shareUrl, kind, token });

  return {
    connectionId: PUBLIC_VIEW_CONNECTION_ID,
    key: "",
    links: publicViewLinks({
      token,
      apollo,
      conversationPath: ({ replyId }) =>
        Option.match(Option.fromNullable(replyId), {
          onNone: () => "",
          onSome: formatChatMessagePermalinkHash,
        }),
      conversationUrl: (postId) => (Option.contains(sharedPostId, postId) ? pageUrl : ""),
      messagePath: (messageId) =>
        Option.liftPredicate(
          formatChatMessagePermalinkHash(messageId),
          () => kind === "chatConversation",
        ),
    }),
    circle,
    peers: [],
    createdByMemberId: null,
    status: "active",
    endedAt: Option.none<Date>(),
    visibility: publicViewVisibility({ teamId: circle.id, postId: NO_PUBLIC_POST }),
  } satisfies ViewContext;
});
