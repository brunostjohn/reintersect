import { FileSystem, HttpApiBuilder } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { GenericError, NotFoundError } from "@reintersect/effect/errors";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { DbError } from "#errors/index";
import { scheduleImageTransform } from "#imageTransforms";
import { scheduleCircleSync } from "#meilisearchSync";
import { CurrentPaid, PaidMiddlewareLive } from "#middleware/index";
import { requireRasterImageType } from "#utils";

const teamWithSlugWhereUserIsAdminOrOwner = (
  slug: string,
  user: { id: string },
  org: { id: string },
) => ({
  slug,
  orgId: org.id,
  teamMembers: {
    some: {
      role: { not: "member" as const },
      member: {
        userId: user.id,
      },
    },
  },
});

export const TeamApiLive = HttpApiBuilder.group(Api, "Teams", (handlers) =>
  handlers.handle(
    "updateTeam",
    Effect.fn("team.updateTeamBanner")(
      function* ({ payload: { banner }, path: { slug } }) {
        const { member, org, user } = yield* CurrentPaid;
        const db = yield* PrismaService;
        const fs = yield* FileSystem.FileSystem;
        const { uploadFile } = yield* S3Service;
        const analytics = yield* AnalyticsService;

        const team = yield* db.team
          .findFirst({
            where: {
              ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org),
            },
          })
          .pipe(
            Effect.mapError(() => new DbError({ message: "Failed to find team" })),
            Effect.andThen(Option.fromNullable),
            Effect.mapError(
              () =>
                new NotFoundError({
                  message: "Team not found",
                }),
            ),
          );

        const session = analytics.sessionFromAuth({ user, member, org }, { circleId: team.id });

        if (Option.isNone(banner)) return;

        const [bannerFile] = banner.value;
        const contentType = yield* requireRasterImageType(bannerFile.contentType);
        const key = `${team.id}/banner/${createId()}`;
        const file = yield* fs
          .readFile(bannerFile.path)
          .pipe(Effect.mapError(() => new GenericError({ message: "Failed to read file" })));

        yield* uploadFile({
          key,
          file,
          bucket: "aphrodite",
          contentType,
        });

        const teamUpdated = yield* db.team
          .update({
            where: { id: team.id },
            data: { image: key, imageTransformedAt: null },
          })
          .pipe(Effect.mapError(() => new DbError({ message: "Failed to update team" })));

        yield* scheduleImageTransform(
          { _tag: "team", id: teamUpdated.id, previousImageKey: team.image ?? undefined },
          key,
        );
        yield* scheduleCircleSync(teamUpdated.id);

        yield* session.capture("circle_banner_updated", {
          target_circle_id: teamUpdated.id,
          $set_once: { first_circle_banner_updated_at: new Date() },
        });
      },
      Effect.onError((e) =>
        Effect.logError("Failed to handle team.updateTeamBanner", { cause: e }),
      ),
    ),
  ),
).pipe(Layer.provide(PaidMiddlewareLive));
