import { HttpApiBuilder } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { AnalyticsService, Drizzle, S3Service } from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, pipe } from "effect";
import { Api } from "#api";
import { DbError } from "#errors/index";
import {
  clearImageTransformStamp,
  previousOrganizationLogo,
  scheduleImageTransform,
} from "#imageTransforms";
import { CurrentOrgAndMember, CurrentPaid, PaidMiddlewareLive } from "#middleware/index";
import { OrganisationRPC } from "#rpc";
import { BetterAuth } from "#services/index";
import { genOrgSlug, uploadOrgImage } from "#utils";

export const OrganisationApiLive = HttpApiBuilder.group(Api, "Organisations", (handlers) =>
  handlers.handle(
    "updateOrganisation",
    Effect.fn("organisations.updateOrganisation")(
      function* ({ payload: { name, logo } }) {
        const { member, org, user } = yield* CurrentPaid;
        const db = yield* PrismaService;
        const analytics = yield* AnalyticsService;
        const auth = yield* BetterAuth;

        const session = analytics.sessionFromAuth({ user, member, org });

        yield* auth.hasPermission({
          permissions: {
            organization: ["update"],
          },
        });

        const previousLogo = yield* previousOrganizationLogo(org.id).pipe(
          Effect.mapError(() => new DbError({ message: "Failed to load organization logo" })),
        );
        const resolvedLogo = yield* logo.pipe(
          Option.map(([logo]) => logo),
          Option.andThen((logo) => uploadOrgImage(logo, org.id)),
          Effect.flatten,
          Effect.catchTag("NoSuchElementException", () => Effect.succeed(undefined)),
        );

        const resolvedSlug = yield* name.pipe(
          Option.andThen((name) => genOrgSlug(name, org.id)),
          Effect.flatten,
          Effect.catchTag("NoSuchElementException", () => Effect.succeed(undefined)),
          Effect.mapError(
            () => new GenericError({ message: "Failed to generate organization slug" }),
          ),
        );

        yield* db.organization
          .update({
            where: { id: org.id },
            data: {
              logo: resolvedLogo,
              slug: resolvedSlug,
              ...clearImageTransformStamp(resolvedLogo),
            },
          })
          .pipe(Effect.mapError(() => new DbError({ message: "Failed to update organization" })));

        if (resolvedLogo !== undefined) {
          yield* scheduleImageTransform(
            { _tag: "org", id: org.id, previousImageKey: previousLogo },
            resolvedLogo,
          );

          yield* session.capture("workspace_image_updated", {
            $set_once: { first_workspace_image_updated_at: new Date() },
          });
        }
      },
      Effect.onError((e) =>
        Effect.logError("Failed to handle organisations.updateOrganisation", { cause: e }),
      ),
    ),
  ),
).pipe(Layer.provide(PaidMiddlewareLive));

export const OrganisationRPCLive = OrganisationRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing OrganisationRPC");

    return {
      GetOrganisations: Effect.fn("organisations.getOrganisations")(
        function* () {
          const db = yield* Drizzle;
          const { user, org } = yield* CurrentOrgAndMember;

          const orgs = yield* db.query.Member.findMany({
            where: {
              userId: user.id,
            },
            with: {
              organization: true,
            },
          }).pipe(
            Effect.mapError(() => new DbError({ message: "Failed to get organizations" })),
            Effect.andThen(Array.map((member) => member.organization)),
          );

          return yield* pipe(
            orgs,
            Array.filterMap(Option.fromNullable),
            Array.map(({ id, logo, ...rest }) =>
              Effect.gen(function* () {
                const { getFile } = yield* S3Service;

                return {
                  active: id === org.id,
                  id,
                  ...rest,
                  logoUrl: yield* getFile({ key: logo }),
                };
              }),
            ),
            Effect.all,
          );
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle organisations.getOrganisations", { cause: e }),
        ),
      ),
    };
  }),
);
