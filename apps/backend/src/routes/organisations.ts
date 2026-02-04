import { genOrgSlug, uploadOrgImage } from "@/utils";
import { HttpApiBuilder } from "@effect/platform";
import { Api } from "@/api";
import { CurrentOrgAndMember, CurrentPaid } from "@/middleware";
import { PrismaService } from "@reintersect/database";
import { BetterAuth, PosthogService, S3Service } from "@/services";
import { Option, Array, Effect, pipe, Layer } from "effect";
import { DbError, GenericError } from "@/errors";
import { OrganisationRPC } from "@/rpc";
import { PaidMiddlewareLive } from "@/middleware";

export const OrganisationApiLive = HttpApiBuilder.group(Api, "Organisations", (handlers) =>
  handlers.handle(
    "updateOrganisation",
    Effect.fn("organisations.updateOrganisation")(function* ({ payload: { name, logo } }) {
      const { org, user } = yield* CurrentPaid;
      const db = yield* PrismaService;
      const posthog = yield* PosthogService;
      const auth = yield* BetterAuth;

      yield* auth.hasPermission({
        permission: {
          organization: ["update"],
        },
      });

      const resolvedLogo = yield* logo.pipe(
        Option.map(([logo]) => logo),
        Option.andThen((logo) => uploadOrgImage(logo, org.id)),
        Effect.flatten,
        Effect.tap(() =>
          posthog.capture({
            distinctId: user.id,
            event: "org_image_updated",
            groups: {
              company: org.id,
            },
          }),
        ),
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
          data: { logo: resolvedLogo, slug: resolvedSlug },
        })
        .pipe(Effect.mapError(() => new DbError({ message: "Failed to update organization" })));
    }),
  ),
).pipe(Layer.provide(PaidMiddlewareLive));

export const OrganisationRPCLive = OrganisationRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing OrganisationRPC");

    return {
      GetOrganisations: Effect.fn("organisations.getOrganisations")(function* () {
        const db = yield* PrismaService;
        const { user, org } = yield* CurrentOrgAndMember;

        const orgs = yield* db.organization
          .findMany({
            where: {
              members: {
                some: { userId: user.id },
              },
            },
          })
          .pipe(Effect.mapError(() => new DbError({ message: "Failed to get organizations" })));

        return yield* pipe(
          orgs,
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
      }),
    };
  }),
);
