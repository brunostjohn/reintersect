import type { ViewContext } from "#connect/viewContext";
import type { ViewLinks } from "#connect/viewPaths";
import type { ViewVisibility } from "#connect/viewVisibility";
import { PrismaService } from "@reintersect/database";
import { cdnPrefixesForStage } from "@reintersect/effect/imageVariants";
import {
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

const ABSOLUTE_URL = /^https?:\/\//iu;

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

  const appStage = yield* Config.string("APP_STAGE").pipe(
    Config.withDefault("development"),
    Effect.orDie,
  );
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

  const apollo = Array.last(cdnPrefixesForStage(appStage));
  const pageUrl = getPublicLinkPermalink({ origin: shareUrl, kind, token });
  const anchorsReplies = kind === "post" && includeReplies;

  return {
    connectionId: PUBLIC_VIEW_CONNECTION_ID,
    key: "",
    links: {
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
      assetPath: (fileId) => publicLinkFilePath({ token, fileId }),
      itemMediaPath: () => Option.none(),
      avatarUrl: (identity) =>
        pipe(
          identity.avatar,
          Option.flatMap(
            ActorAvatar.$match({
              StorageKey: ({ key }) =>
                ABSOLUTE_URL.test(key)
                  ? Option.some(key)
                  : Option.map(apollo, (prefix) => `${prefix}${key}`),
              Url: ({ url }) => Option.some(url),
              Toolkit: ({ slug }) =>
                Option.some(`${backendUrl}/toolkit-logo/${encodeURIComponent(slug)}?v=2`),
            }),
          ),
          Option.getOrNull,
        ),
      callUrl: () => Option.none(),
      callRecapPath: () => Option.none(),
    } satisfies ViewLinks,
    circle,
    peers: [],
    createdByMemberId: null,
    status: "active",
    endedAt: Option.none<Date>(),
    visibility: publicViewVisibility({ teamId: circle.id, postId: sharedPostId }),
  } satisfies ViewContext;
});
