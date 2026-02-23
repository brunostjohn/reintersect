import { createId } from "@paralleldrive/cuid2";
import { HttpApiBuilder } from "@effect/platform";
import { Api } from "@/api";
import { Effect, Option, Layer } from "effect";
import { CurrentPaid } from "@/middleware";
import { PrismaService } from "@reintersect/database";
import { DbError, GenericError, NotFoundError } from "@/errors";
import { MeilisearchService, PosthogService, S3Service } from "@/services";
import { FileSystem } from "@effect/platform";
import { PaidMiddlewareLive } from "@/middleware";

const teamWithSlugWhereUserIsAdminOrOwner = (
  slug: string,
  user: { id: string },
  org: { id: string },
) => ({
  slug,
  orgId: org.id,
  teamMembers: {
    some: {
      role: { not: "Member" as const },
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
        const { org, user } = yield* CurrentPaid;
        const db = yield* PrismaService;
        const fs = yield* FileSystem.FileSystem;
        const { uploadFile, getFile } = yield* S3Service;
        const meilisearch = yield* MeilisearchService;
        const posthog = yield* PosthogService;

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

        if (Option.isNone(banner)) return;

        const key = `${team.id}/banner/${createId()}`;
        const file = yield* fs
          .readFile(banner.value[0].path)
          .pipe(Effect.mapError(() => new GenericError({ message: "Failed to read file" })));

        yield* uploadFile({
          key,
          file,
          bucket: "aphrodite",
        });

        const teamUpdated = yield* db.team
          .update({
            where: { id: team.id },
            data: { image: key },
          })
          .pipe(Effect.mapError(() => new DbError({ message: "Failed to update team" })));

        yield* meilisearch.circles.updateDocument({
          id: teamUpdated.id,
          name: teamUpdated.name,
          emoji: teamUpdated.emoji,
          slug: teamUpdated.slug,
          orgId: teamUpdated.orgId,
          image: yield* getFile({ key: teamUpdated.image }),
        });

        yield* posthog.capture({
          distinctId: user.id,
          event: "team_banner_updated",
          groups: {
            company: org.id,
            team: slug,
          },
        });
      },
      Effect.onError((e) =>
        Effect.logError("Failed to handle team.updateTeamBanner", { cause: e }),
      ),
    ),
  ),
).pipe(Layer.provide(PaidMiddlewareLive));
