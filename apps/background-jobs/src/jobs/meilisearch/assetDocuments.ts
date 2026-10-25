import type { FileUpload, Prisma } from "@reintersect/database";
import type { MeilisearchError } from "@reintersect/effect/errors";
import type { AssetLocation } from "#assets/assetDocument";
import { PrismaService } from "@reintersect/database";
import { isTransformableMimeType, LADDER_REVISION } from "@reintersect/effect/imageVariants";
import {
  AssetThumbnailSigningSecret,
  assetThumbnailPath,
  assetThumbnailToken,
  backendUrl,
} from "@reintersect/effect/utils";
import { Array, Config, Effect, HashMap, Match, Option, pipe } from "effect";
import { withUploadDiscordPrivacy } from "#ai/discordPrivacy";
import { assetSourceOf, buildAssetDocument } from "#assets/assetDocument";
import { deriveAsset, needsDerivation } from "#assets/deriveAsset";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

const VECTOR_EMBEDDING_ERROR_CODE = "vector_embedding_error";

export const isVectorEmbeddingError = ({ cause }: MeilisearchError) =>
  cause._tag === "MeilisearchWaitForTaskCause" &&
  Option.contains(cause.errorCode, VECTOR_EMBEDDING_ERROR_CODE);

const CONVERSATION_SELECT = {
  select: {
    deletedAt: true,
    id: true,
    memberId: true,
    organizationId: true,
    sharedWithCircles: { select: { teamId: true } },
    sharedWithMembers: { select: { memberId: true } },
  },
} as const;

const ASSET_SEARCH_INCLUDE = {
  agentConversationAttachment: {
    select: {
      assistantMessage: { select: { conversation: CONVERSATION_SELECT } },
      userMessage: { select: { conversation: CONVERSATION_SELECT } },
    },
  },
  derivative: true,
  member: { select: { organizationId: true } },
  videoAsset: { select: { durationMs: true } },
} as const;

type SearchAsset = Prisma.FileUploadGetPayload<{ include: typeof ASSET_SEARCH_INCLUDE }>;

const LOCATION_COMMENT_SELECT = {
  id: true,
  repliesToId: true,
  teamId: true,
  team: { select: { orgId: true } },
  post: { select: { id: true, team: { select: { orgId: true } }, teamId: true } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type LocationComment = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof LOCATION_COMMENT_SELECT;
}>;

const appStage = Config.string("APP_STAGE").pipe(Config.withDefault("development"));

type ThumbnailAsset = Pick<
  FileUpload,
  "id" | "mimeType" | "transformRevision" | "transformStatus" | "width"
>;

const hasThumbnail = (asset: ThumbnailAsset, thumbnailKey: string | null) =>
  thumbnailKey !== null ||
  (isTransformableMimeType(asset.mimeType) &&
    asset.transformStatus === "Completed" &&
    asset.transformRevision === LADDER_REVISION &&
    asset.width !== null);

const makeThumbnailUrl = Effect.fn("meilisearch.makeAssetThumbnailUrl")(function* () {
  if ((yield* appStage) !== "production") {
    return (_asset: ThumbnailAsset, _thumbnailKey: string | null) => undefined;
  }

  const secret = yield* AssetThumbnailSigningSecret;
  const base = backendUrl.replace(/\/+$/u, "");

  return (asset: ThumbnailAsset, thumbnailKey: string | null) =>
    hasThumbnail(asset, thumbnailKey)
      ? `${base}${assetThumbnailPath(asset.id, assetThumbnailToken({ fileUploadId: asset.id, secret }))}`
      : undefined;
}, Effect.orDie);

const loadLocationParents = Effect.fn("meilisearch.loadAssetLocationParents")(function* (
  assets: ReadonlyArray<Pick<SearchAsset, "locationId" | "uploadLocation">>,
) {
  const db = yield* PrismaService;

  const locationIds = (location: "Comment" | "Post") =>
    Array.filterMap(assets, ({ locationId, uploadLocation }) =>
      uploadLocation === location ? Option.fromNullable(locationId) : Option.none(),
    );
  const posts = yield* db.teamMessageBoardPost.findMany({
    select: { id: true, team: { select: { orgId: true } }, teamId: true },
    where: { id: { in: locationIds("Post") } },
  });
  const comments = yield* db.teamMessageBoardPostComment.findMany({
    select: LOCATION_COMMENT_SELECT,
    where: { id: { in: locationIds("Comment") }, ...PUBLISHED_COMMENT },
  });

  return {
    comments: HashMap.fromIterable(Array.map(comments, (comment) => [comment.id, comment])),
    posts: HashMap.fromIterable(Array.map(posts, (post) => [post.id, post])),
  };
});

type LocationParents = Effect.Effect.Success<ReturnType<typeof loadLocationParents>>;

const commentCircle = ({ post, team, teamId }: LocationComment) =>
  Option.orElse(
    Option.map(Option.fromNullable(post), (filed) => ({
      orgId: filed.team.orgId,
      postId: filed.id,
      teamId: filed.teamId,
    })),
    () =>
      Option.map(
        Option.all({ circle: Option.fromNullable(team), id: Option.fromNullable(teamId) }),
        ({ circle, id }) => ({ orgId: circle.orgId, postId: null, teamId: id }),
      ),
  );

const conversationLocation = (asset: SearchAsset) =>
  pipe(
    Option.fromNullable(asset.agentConversationAttachment),
    Option.flatMap(({ assistantMessage, userMessage }) =>
      Option.fromNullable(userMessage?.conversation ?? assistantMessage?.conversation),
    ),
    Option.filter(({ deletedAt }) => deletedAt === null),
    Option.map(
      (conversation): AssetLocation => ({
        conversationId: conversation.id,
        orgId: conversation.organizationId,
        ownerMemberId: conversation.memberId,
        sharedWithCircles: Array.map(conversation.sharedWithCircles, ({ teamId }) => teamId),
        sharedWithMembers: Array.map(conversation.sharedWithMembers, ({ memberId }) => memberId),
        source: "agent_conversation",
      }),
    ),
  );

const resolveAssetLocation = (asset: SearchAsset, parents: LocationParents) => {
  if (asset.status !== "Uploaded") return Option.none<AssetLocation>();

  const locationId = Option.fromNullable(asset.locationId);

  return Match.value(assetSourceOf(asset)).pipe(
    Match.when("post", () =>
      Option.flatMap(locationId, (id) => HashMap.get(parents.posts, id)).pipe(
        Option.map(
          ({ id, team, teamId }): AssetLocation => ({
            orgId: team.orgId,
            postId: id,
            source: "post",
            teamId,
          }),
        ),
      ),
    ),
    Match.when("reply", () =>
      Option.flatMap(locationId, (id) => HashMap.get(parents.comments, id)).pipe(
        Option.flatMap((comment) =>
          Option.map(
            commentCircle(comment),
            ({ orgId, postId, teamId }): AssetLocation => ({
              commentId: comment.id,
              commentParentId: comment.repliesToId,
              orgId,
              postId,
              source: "reply",
              teamId,
            }),
          ),
        ),
      ),
    ),
    Match.when("agent_conversation", () => conversationLocation(asset)),
    Match.orElse(() => Option.none<AssetLocation>()),
  );
};

const loadLiveAssets = Effect.fn("meilisearch.loadLiveAssets")(function* (
  assets: ReadonlyArray<SearchAsset>,
) {
  const parents = yield* loadLocationParents(assets);

  return Array.filterMap(assets, (asset) =>
    Option.map(resolveAssetLocation(asset, parents), (location) => ({ asset, location })),
  );
});

const loadLiveAsset = Effect.fn("meilisearch.loadLiveAsset")(function* (fileUploadId: string) {
  const db = yield* PrismaService;

  const asset = yield* db.fileUpload.findUnique({
    include: ASSET_SEARCH_INCLUDE,
    where: { id: fileUploadId },
  });

  return Array.head(yield* loadLiveAssets(Array.fromNullable(asset)));
});

export const loadAssetDocument = Effect.fn("meilisearch.loadAssetDocument")(function* (
  fileUploadId: string,
) {
  const derivable = yield* loadLiveAsset(fileUploadId);
  if (Option.isNone(derivable)) return Option.none();

  const derivative = yield* deriveAsset(derivable.value.asset).pipe(
    withUploadDiscordPrivacy(derivable.value.asset),
  );
  const current = yield* loadLiveAsset(fileUploadId);
  const thumbnailUrl = yield* makeThumbnailUrl();

  return Option.map(current, ({ asset, location }) =>
    buildAssetDocument({
      durationMs: asset.videoAsset?.durationMs ?? undefined,
      location,
      text: derivative,
      thumbnailUrl: thumbnailUrl(asset, derivative.thumbnailKey),
      upload: asset,
    }),
  );
});

export const loadAssetDocumentsPage = Effect.fn("meilisearch.loadAssetDocumentsPage")(function* (
  cursor: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const assets = yield* db.fileUpload.findMany({
    include: ASSET_SEARCH_INCLUDE,
    orderBy: { id: "asc" },
    take: REINDEX_PAGE_SIZE,
    where: { ...getReindexWhere(cursor), status: "Uploaded" },
  });
  const live = yield* loadLiveAssets(assets);
  const thumbnailUrl = yield* makeThumbnailUrl();

  return {
    documents: Array.map(live, ({ asset, location }) =>
      buildAssetDocument({
        durationMs: asset.videoAsset?.durationMs ?? undefined,
        location,
        text: asset.derivative,
        thumbnailUrl: thumbnailUrl(asset, asset.derivative?.thumbnailKey ?? null),
        upload: asset,
      }),
    ),
    nextCursor: getNextReindexCursor(assets),
    skipped: [],
    underived: pipe(
      live,
      Array.filter(({ asset }) => needsDerivation(asset)),
      Array.map(({ asset }) => asset.id),
    ),
    unsummarized: Array.filterMap(live, ({ asset }) =>
      pipe(
        Option.fromNullable(asset.derivative),
        Option.filter(
          ({ derivationRevision, partCount, summarizedRevision }) =>
            !needsDerivation(asset) && partCount > 0 && summarizedRevision < derivationRevision,
        ),
        Option.map(({ derivationRevision }) => ({ derivationRevision, fileUploadId: asset.id })),
      ),
    ),
  };
});

export const loadLiveAssetDocumentIds = Effect.fn("meilisearch.loadLiveAssetDocumentIds")(
  function* (documentIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const assets = yield* db.fileUpload.findMany({
      include: ASSET_SEARCH_INCLUDE,
      where: { id: { in: Array.fromIterable(documentIds) }, status: "Uploaded" },
    });
    const live = yield* loadLiveAssets(assets);

    return Array.map(live, ({ asset }) => asset.id);
  },
);

export const loadLiveAssetDocumentsById = Effect.fn("meilisearch.loadLiveAssetDocumentsById")(
  function* (fileUploadIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const assets = yield* db.fileUpload.findMany({
      include: ASSET_SEARCH_INCLUDE,
      where: { id: { in: Array.fromIterable(fileUploadIds) }, status: "Uploaded" },
    });
    const live = yield* loadLiveAssets(assets);

    return Array.map(live, ({ asset, location }) =>
      buildAssetDocument({
        location,
        text: asset.derivative,
        thumbnailUrl: undefined,
        upload: asset,
      }),
    );
  },
);
