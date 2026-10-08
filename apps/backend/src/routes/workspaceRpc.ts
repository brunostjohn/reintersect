import { KeyValueStore } from "@effect/platform";
import { Drizzle } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { DbError, InviteError } from "#errors/index";
import { CurrentSessionAndUser } from "#middleware/index";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { WorkspaceRPC } from "#rpc";
import { ensureReferralCode } from "#workspaceAccess/index";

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
      WorkspaceEnsureReferralCode: () =>
        CurrentOrgAndMember.pipe(
          Effect.flatMap(({ org }) => ensureReferralCode(org.id)),
          Effect.withSpan("workspace.ensureReferralCode"),
          Effect.onError((e) =>
            Effect.logError("Failed to handle workspace.ensureReferralCode", { cause: e }),
          ),
        ),
    };
  }),
);
