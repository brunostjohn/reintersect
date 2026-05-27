import { HttpApiBuilder, KeyValueStore } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, Drizzle } from "@reintersect/effect/services";
import { Effect, Layer, Option, Schema } from "effect";
import { Api } from "@/api";
import { DbError, InviteError } from "@/errors";
import {
  AuthMiddlewareLive,
  CurrentPaid,
  CurrentSessionAndUser,
  OrgMiddlewareLive,
  PaidMiddlewareLive,
} from "@/middleware";
import { WorkspaceRPC } from "@/rpc";
import { BetterAuth } from "@/services";
import { genOrgSlug, uploadOrgImage } from "@/utils";

export const WorkspaceApiLive = HttpApiBuilder.group(Api, "Workspaces", (handlers) =>
  handlers
    .handle(
      "createWorkspace",
      Effect.fn("workspace.createWorkspace")(
        function* ({ payload: { name, logo } }) {
          const auth = yield* BetterAuth;
          const kv = yield* KeyValueStore.KeyValueStore;
          const analytics = yield* AnalyticsService;
          const { user } = yield* CurrentSessionAndUser;
          const db = yield* PrismaService;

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
          yield* kv.remove(`reintersect::orgsForUser::${user.id}`).pipe(
            Effect.mapError(
              () =>
                new DbError({
                  message: "Failed to remove organization from user's key value store",
                }),
            ),
          );

          const session = analytics.forSubject({ userId: user.id, orgId: org.id });

          yield* session.capture("workspace_created", {
            workspace_id: org.id,
            workspace_slug: org.slug,
            $set_once: { first_workspace_created_at: new Date() },
          });

          yield* session.groupIdentify("company", org.id, {
            name: org.name,
            slug: org.slug,
          });

          yield* logo.pipe(
            Option.map(([logo]) => logo),
            Option.andThen((logo) => uploadOrgImage(logo, org.id)),
            Effect.flatten,
            Effect.tap((url) =>
              db.organization.update({
                where: { id: org.id },
                data: { logo: url },
              }),
            ),
            Effect.catchTag("NoSuchElementException", () => Effect.succeed(undefined)),
            Effect.mapError(() => new DbError({ message: "Failed to update organization logo" })),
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

          const url = yield* uploadOrgImage(logo, org.id);

          yield* db.organization
            .update({
              where: { id: org.id },
              data: { logo: url },
            })
            .pipe(
              Effect.mapError(
                () =>
                  new DbError({
                    message: "Failed to update organization logo",
                  }),
              ),
            );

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

          const url = yield* uploadOrgImage(image, org.id);

          yield* db.organization
            .update({
              where: { id: org.id },
              data: { logo: url },
            })
            .pipe(
              Effect.mapError(
                () =>
                  new DbError({
                    message: "Failed to update organization logo",
                  }),
              ),
            );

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
      WorkspaceGetInvite: Effect.fn("workspace.getInvite")(
        function* ({ id }) {
          const db = yield* Drizzle;
          const { user } = yield* CurrentSessionAndUser;
          const kv = yield* KeyValueStore.KeyValueStore;

          const inviteMaybe = yield* db.query.Invitation.findFirst({
            where: {
              id,
              user: {
                id: user.id,
              },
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

            return {
              inviterProfile: Option.fromNullable(invite.user!.image!),
              orgProfile: Option.fromNullable(invite.organization!.logo!),
              inviterFirstName: invite.user!.firstName!,
              inviterLastName: invite.user!.lastName!,
              orgName: invite.organization!.name,
              orgId: invite.organization!.id,
              inviteId: invite.id,
            };
          }

          if (!id.endsWith("rein"))
            return yield* Effect.fail(
              new InviteError({
                message: "Invalid invite ID",
              }),
            );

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

          return {
            inviterProfile: Option.fromNullable(memberInviter.user!.image!),
            orgProfile: Option.fromNullable(orgInviter.logo),
            inviterFirstName: memberInviter.user!.firstName!,
            inviterLastName: memberInviter.user!.lastName!,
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
