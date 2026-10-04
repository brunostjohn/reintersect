import { HttpApiBuilder, HttpServerRequest, KeyValueStore } from "@effect/platform";
import { invalidateWorkspacePublicPages } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, Drizzle } from "@reintersect/effect/services";
import { Effect, Layer, Option, Schema } from "effect";
import { Api } from "#api";
import { joinConvertedWorkspace } from "#connect/conversion";
import { DbError, InviteError } from "#errors/index";
import { previousOrganizationLogo, scheduleImageTransform } from "#imageTransforms";
import { scheduleUserMembersSync } from "#meilisearchSync";
import {
  AuthMiddlewareLive,
  CurrentPaid,
  CurrentSessionAndUser,
  OrgMiddlewareLive,
  PaidMiddlewareLive,
} from "#middleware/index";
import { WorkspaceRPC } from "#rpc";
import { BetterAuth } from "#services/index";
import { genOrgSlug, uploadOrgImage } from "#utils";
import { seedWelcomePost } from "#workspace/seedWelcomePost";

export const WorkspaceApiLive = HttpApiBuilder.group(Api, "Workspaces", (handlers) =>
  handlers
    .handle(
      "createWorkspace",
      Effect.fn("workspace.createWorkspace")(
        function* ({ payload: { name, logo } }) {
          const auth = yield* BetterAuth;
          const analytics = yield* AnalyticsService;
          const { user } = yield* CurrentSessionAndUser;
          const db = yield* PrismaService;
          const request = yield* HttpServerRequest.HttpServerRequest;

          const slug = yield* genOrgSlug(name).pipe(
            Effect.withSpan("utils.genOrgSlug"),
            Effect.mapError(
              () =>
                new DbError({
                  message: "Failed to generate organization slug",
                }),
            ),
          );

          const org = yield* auth.organisation.create({ name, slug });
          yield* scheduleUserMembersSync(user.id);
          yield* seedWelcomePost({
            organizationId: org.id,
            workspaceName: org.name,
            ownerUserId: user.id,
          });

          const session = analytics.forSubject({ userId: user.id, orgId: org.id });

          yield* session.capture("workspace_created", {
            target_workspace_id: org.id,
            workspace_slug: org.slug,
            $set_once: { first_workspace_created_at: new Date() },
          });

          yield* session.groupIdentify("organization", org.id, {
            name: org.name,
            slug: org.slug,
          });

          yield* logo.pipe(
            Option.map(([uploadedLogo]) => uploadedLogo),
            Option.andThen((uploadedLogo) => uploadOrgImage(uploadedLogo, org.id)),
            Effect.flatten,
            Effect.tap((url) =>
              db.organization.update({
                where: { id: org.id },
                data: { logo: url, imageTransformedAt: null },
              }),
            ),
            Effect.tap((url) => scheduleImageTransform({ _tag: "org", id: org.id }, url)),
            Effect.catchTag("NoSuchElementException", () => Effect.succeed(undefined)),
            Effect.mapError(() => new DbError({ message: "Failed to update organization logo" })),
          );

          yield* joinConvertedWorkspace({
            cookieHeader: request.headers.cookie,
            workspace: {
              organizationId: org.id,
              organizationName: org.name,
              user: { id: user.id, email: user.email },
            },
          }).pipe(
            Effect.catchAllDefect((defect) =>
              Effect.logError("Failed to join the new workspace to its connect invite", {
                cause: defect,
              }),
            ),
          );

          return org;
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspace.createWorkspace", { cause: e }),
        ),
      ),
    )
    .handle(
      "updateWorkspace",
      Effect.fn("workspace.updateWorkspace")(
        function* ({
          payload: {
            logo: [logo],
          },
        }) {
          const auth = yield* BetterAuth;
          const { org, member } = yield* CurrentPaid;
          const analytics = yield* AnalyticsService;

          const session = analytics.forSubject({
            memberId: member.id,
            orgId: org.id,
            userId: member.userId,
          });
          const db = yield* PrismaService;

          yield* auth.hasPermission({
            permissions: {
              organization: ["update"],
            },
          });

          const previousLogo = yield* previousOrganizationLogo(org.id).pipe(
            Effect.mapError(() => new DbError({ message: "Failed to load organization logo" })),
          );
          const url = yield* uploadOrgImage(logo, org.id);

          yield* db.organization
            .update({
              where: { id: org.id },
              data: { logo: url, imageTransformedAt: null },
            })
            .pipe(
              Effect.mapError(
                () =>
                  new DbError({
                    message: "Failed to update organization logo",
                  }),
              ),
            );

          yield* scheduleImageTransform(
            { _tag: "org", id: org.id, previousImageKey: previousLogo },
            url,
          );
          yield* invalidateWorkspacePublicPages(org.id);

          yield* session.capture("workspace_image_updated", {
            $set_once: { first_workspace_image_updated_at: new Date() },
          });

          return { key: url };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspace.updateWorkspace", { cause: e }),
        ),
      ),
    )
    .handle(
      "updateWorkspaceImage",
      Effect.fn("workspace.updateWorkspaceImage")(
        function* ({
          payload: {
            image: [image],
          },
        }) {
          const auth = yield* BetterAuth;
          const { org, member } = yield* CurrentPaid;
          const db = yield* PrismaService;
          const analytics = yield* AnalyticsService;

          const session = analytics.forSubject({
            memberId: member.id,
            orgId: org.id,
            userId: member.userId,
          });

          yield* auth.hasPermission({
            permissions: {
              organization: ["update"],
            },
          });

          const previousLogo = yield* previousOrganizationLogo(org.id).pipe(
            Effect.mapError(() => new DbError({ message: "Failed to load organization logo" })),
          );
          const url = yield* uploadOrgImage(image, org.id);

          yield* db.organization
            .update({
              where: { id: org.id },
              data: { logo: url, imageTransformedAt: null },
            })
            .pipe(
              Effect.mapError(
                () =>
                  new DbError({
                    message: "Failed to update organization logo",
                  }),
              ),
            );

          yield* scheduleImageTransform(
            { _tag: "org", id: org.id, previousImageKey: previousLogo },
            url,
          );
          yield* invalidateWorkspacePublicPages(org.id);

          yield* session.capture("workspace_image_updated", {
            $set_once: { first_workspace_image_updated_at: new Date() },
          });

          return { key: url };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspace.updateWorkspaceImage", { cause: e }),
        ),
      ),
    ),
).pipe(Layer.provide(Layer.mergeAll(AuthMiddlewareLive, OrgMiddlewareLive, PaidMiddlewareLive)));

export const WorkspaceRPCLive = WorkspaceRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing WorkspaceRPC");

    return {
      WorkspaceCheckInvite: Effect.fn("workspace.checkInvite")(
        function* ({ id }) {
          const db = yield* Drizzle;
          const { user } = yield* CurrentSessionAndUser;

          const invite = yield* db.query.Invitation.findFirst({
            where: {
              id,
              status: "pending",
              expiresAt: { gt: new Date() },
            },
            columns: { email: true },
          }).pipe(
            Effect.mapError(
              () =>
                new DbError({
                  message: "Failed to check invitation",
                }),
            ),
            Effect.map(Option.fromNullable),
          );

          if (Option.isNone(invite)) return { matches: false };

          return { matches: invite.value.email.toLowerCase() === user.email.toLowerCase() };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspace.checkInvite", { cause: e }),
        ),
      ),
      WorkspaceGetInvite: Effect.fn("workspace.getInvite")(
        function* ({ id }) {
          const db = yield* Drizzle;
          const { user } = yield* CurrentSessionAndUser;
          const kv = yield* KeyValueStore.KeyValueStore;

          const inviteMaybe = yield* db.query.Invitation.findFirst({
            where: {
              id,
              status: "pending",
              expiresAt: { gt: new Date() },
            },
            with: {
              organization: true,
              user: true,
            },
          }).pipe(
            Effect.mapError(
              () =>
                new DbError({
                  message: "Failed to get invitation",
                }),
            ),
            Effect.map(Option.fromNullable),
          );

          if (Option.isSome(inviteMaybe)) {
            const invite = inviteMaybe.value;
            const inviteUser = yield* Option.fromNullable(invite.user).pipe(
              Effect.mapError(
                () =>
                  new InviteError({
                    message: "Failed to find inviting user",
                  }),
              ),
            );
            const inviteOrganization = yield* Option.fromNullable(invite.organization).pipe(
              Effect.mapError(
                () =>
                  new InviteError({
                    message: "Failed to find inviting organization",
                  }),
              ),
            );

            if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
              return yield* new InviteError({
                message: "Invite belongs to a different user",
              });
            }

            const inviterFirstName =
              inviteUser.firstName?.trim() || inviteUser.name?.split(" ")[0]?.trim() || "Someone";

            return {
              inviterProfile: Option.fromNullable(inviteUser.image),
              orgProfile: Option.fromNullable(inviteOrganization.logo),
              orgImageTransformedAt: inviteOrganization.imageTransformedAt?.getTime() ?? null,
              inviterFirstName,
              inviterLastName: inviteUser.lastName ?? "",
              orgName: inviteOrganization.name,
              orgId: inviteOrganization.id,
              inviteId: invite.id,
            };
          }

          if (!id.endsWith("rein"))
            return yield* new InviteError({
              message: "Invalid invite ID",
            });

          const redisInvites = kv.forSchema(
            Schema.Struct({
              inviterId: Schema.String,
            }),
          );
          const { inviterId } = yield* redisInvites.get(id).pipe(
            Effect.flatten,
            Effect.mapError(
              () =>
                new InviteError({
                  message: "Failed to get invitation",
                }),
            ),
          );

          const memberInviter = yield* db.query.Member.findFirst({
            where: { id: inviterId },
            with: {
              user: true,
            },
          }).pipe(
            Effect.andThen(Option.fromNullable),
            Effect.mapError(
              () =>
                new InviteError({
                  message: "Failed to find inviting member",
                }),
            ),
          );

          const orgInviter = yield* db.query.Organization.findFirst({
            where: { id: memberInviter.organizationId },
          }).pipe(
            Effect.andThen(Option.fromNullable),
            Effect.mapError(
              () =>
                new InviteError({
                  message: "Failed to find inviting organization",
                }),
            ),
          );

          const inviterFirstName =
            memberInviter.user?.firstName?.trim() ||
            memberInviter.user?.name?.split(" ")[0]?.trim() ||
            "Someone";

          return {
            inviterProfile: Option.fromNullable(memberInviter.user?.image),
            orgProfile: Option.fromNullable(orgInviter.logo),
            orgImageTransformedAt: orgInviter.imageTransformedAt?.getTime() ?? null,
            inviterFirstName,
            inviterLastName: memberInviter.user?.lastName ?? "",
            orgName: orgInviter.name,
            orgId: orgInviter.id,
            inviteId: id,
          };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspace.getInvite", { cause: e }),
        ),
      ),
    };
  }),
);
