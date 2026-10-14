import type { ConnectViewCircle } from "@reintersect/effect/schema";
import type { ConnectViewTarget, ViewContext } from "./viewContext";
import { PrismaService } from "@reintersect/database";
import { DateTime, Effect, Option, pipe, String } from "effect";
import { DbError } from "#errors/index";
import { presignAssetObject } from "#utils/assetPresign";
import { resolveBannerVariant } from "#utils/assetVariants";
import { loadViewContext } from "./viewContext";
import { loadViewMembers, loadViewRecentAuthors, viewPeers } from "./viewPeople";
import { loadViewSurface } from "./viewSurface";
import { visibleDecisionWhere, visiblePostsWhere } from "./viewVisibility";
import { workspaceLogoUrl } from "./workspace";

const VIEW_BANNER_WIDTH = 2048;

const countFailure = () => new DbError({ message: "Failed to count the shared conversations" });

const viewBannerUrl = Effect.fn("connect.view.bannerUrl")(function* (
  circle: ViewContext["circle"],
) {
  return yield* Option.match(Option.fromNullable(circle.image), {
    onNone: () => Effect.succeed(null),
    onSome: (imageKey) => {
      const banner = resolveBannerVariant({
        imageKey,
        imageTransformedAt: circle.imageTransformedAt,
        selector: Option.some({ width: VIEW_BANNER_WIDTH, format: "webp" as const }),
      });

      return presignAssetObject({ key: banner.key, bucket: banner.bucket }).pipe(
        Effect.catchTags({
          NotFoundError: () => Effect.succeed(null),
          S3Error: (error) =>
            Effect.logWarning("Could not sign the shared circle banner", error).pipe(
              Effect.as(null),
            ),
        }),
      );
    },
  });
});

export const loadViewCircle = Effect.fn("connect.view.circle")(function* (
  target: ConnectViewTarget,
) {
  const db = yield* PrismaService;

  const context = yield* loadViewContext(target);
  const { circle, visibility } = context;

  const [
    conversationCount,
    decisionCount,
    hostWorkspaceLogoUrl,
    bannerUrl,
    people,
    recentAuthors,
    surface,
  ] = yield* Effect.all(
    [
      db.teamMessageBoardPost
        .count({ where: visiblePostsWhere(visibility) })
        .pipe(Effect.mapError(countFailure)),
      db.teamMessageBoardPost
        .count({
          where: {
            ...visiblePostsWhere(visibility),
            currentDecision: { is: visibleDecisionWhere(visibility) },
          },
        })
        .pipe(Effect.mapError(countFailure)),
      workspaceLogoUrl(circle.org.logo),
      viewBannerUrl(circle),
      loadViewMembers(context),
      loadViewRecentAuthors(context),
      loadViewSurface(context),
    ],
    { concurrency: 7 },
  );

  return {
    connectionId: context.connectionId,
    circleName: circle.name,
    circleEmoji: circle.emoji,
    circleDescription: pipe(
      Option.fromNullable(circle.description),
      Option.map(String.trim),
      Option.filter(String.isNonEmpty),
      Option.getOrNull,
    ),
    bannerUrl,
    bannerSeed: circle.slug,
    hostOrganizationId: circle.orgId,
    hostWorkspaceName: circle.org.name,
    hostWorkspaceLogoUrl,
    peers: viewPeers(context.peers),
    memberCount: people.memberCount,
    members: people.members,
    recentAuthors,
    status: context.status,
    endedAt: Option.getOrNull(Option.map(context.endedAt, DateTime.unsafeMake)),
    conversationCount,
    decisionCount,
    surface,
  } satisfies ConnectViewCircle;
});
