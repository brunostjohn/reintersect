import { HttpApiBuilder, KeyValueStore } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { Clock, Effect, Option, Schema } from "effect";
import { Api } from "#api";
import { assertCurrentBillableSubscriptionRow } from "#billing/currentBillableSubscription";
import { DbError, InviteError, UnauthorizedError } from "#errors/index";
import { scheduleActivation } from "#marketing/scheduling";
import { inviteLandingPathKey, isUsableInviteLandingPath } from "#routes/member";
import { InviteRPC } from "#rpc";
import { BetterAuth } from "#services/index";
import { completeMemberJoin } from "#workspaceDomains/memberJoin";

interface ResolvedInvite {
  id: string;
  organizationId: string;
  reactivate: boolean;
  teamId: string | null;
}

/**
 * Records the inviter-side acceptance signals: the `inviteAccepted` activation
 * milestone plus the `invite_accepted_for_inviter` analytics event attributed to
 * the inviter rather than the accepting user. Only fires for standard Better
 * Auth invitations (not the KV reactivation path), and resolves the inviter's
 * user id straight from the invitation row's `inviterId`. Best effort: a
 * missing/failed lookup never blocks the acceptance flow.
 */
const recordInviterAcceptance = Effect.fn("invite.recordInviterAcceptance")(function* (
  invite: ResolvedInvite,
  acceptedMemberId: string,
) {
  if (invite.reactivate) {
    return;
  }

  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const inviteRow = yield* db.invitation
    .findUnique({ where: { id: invite.id }, select: { inviterId: true } })
    .pipe(Effect.orElseSucceed(() => null));

  if (inviteRow?.inviterId) {
    yield* scheduleActivation("inviteAccepted", inviteRow.inviterId);

    yield* analytics
      .forSubject({ userId: inviteRow.inviterId, orgId: invite.organizationId })
      .capture("invite_accepted_for_inviter", {
        invitation_id: invite.id,
        target_member_id: acceptedMemberId,
        $insert_id: `invite-accepted-for-inviter-${invite.id}`,
      });
  }
});

export const InviteApiLive = HttpApiBuilder.group(Api, "Invite", (handlers) =>
  handlers.handle(
    "getInviteInfo",
    Effect.fn("invite.getInviteInfo")(
      function* ({ path: { id } }) {
        const db = yield* PrismaService;
        const { getFile } = yield* S3Service;

        const invitation = yield* db.invitation
          .findUnique({
            where: { id },
            include: { organization: true, user: true },
          })
          .pipe(
            Effect.mapError(() => new DbError({ message: "Failed to get invitation" })),
            Effect.andThen(Option.fromNullable),
            Effect.catchTags({
              NoSuchElementException: () =>
                Effect.fail(new NotFoundError({ message: "Invitation not found" })),
            }),
            Effect.andThen((invite) => {
              if (invite.status !== "pending") {
                return Effect.fail(new NotFoundError({ message: "Invitation not found" }));
              }
              return Effect.succeed(invite);
            }),
          );

        const orgLogo = yield* Effect.if(!!invitation.organization.logo, {
          onTrue: () => getFile({ key: invitation.organization.logo }),
          onFalse: () => Effect.succeed(null),
        });

        const inviterName = userDisplayName(invitation.user, invitation.user.email || "Someone");

        const inviterImage = yield* Effect.if(!!invitation.user.image, {
          onTrue: () => getFile({ key: invitation.user.image }),
          onFalse: () => Effect.succeed(null),
        });

        return {
          orgName: invitation.organization.name,
          orgId: invitation.organization.id,
          orgLogo,
          orgImageTransformedAt: invitation.organization.imageTransformedAt?.getTime() ?? null,
          inviterName,
          inviterImage,
          expiresAt: new Date(invitation.expiresAt).getTime(),
        };
      },
      Effect.onError((e) => Effect.logError("Failed to handle invite.getInviteInfo", { cause: e })),
    ),
  ),
);

export const InviteRPCLive = InviteRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing InviteRPC");

    return {
      AcceptInvite: Effect.fn("invite.acceptInvite")(
        function* ({ id }, { headers }) {
          const db = yield* PrismaService;
          const auth = yield* BetterAuth;
          const kv = yield* KeyValueStore.KeyValueStore;
          const analytics = yield* AnalyticsService;

          const { session, user } = yield* auth.session.get(headers);

          if (!(session && user)) {
            return yield* new UnauthorizedError({ message: "Unauthorized" });
          }

          const kvInvites = kv.forSchema(
            Schema.Struct({
              inviterId: Schema.String,
              memberId: Schema.String,
              organizationId: Schema.String,
              teamId: Schema.optional(Schema.String),
            }),
          );

          const invite = id.endsWith("rein")
            ? yield* kvInvites.get(`reintersect::invite::${id}`).pipe(
                Effect.flatten,
                Effect.mapError(() => new InviteError({ message: "Failed to get invitation" })),
                Effect.map(({ memberId, organizationId, teamId }) => ({
                  memberId,
                  reactivate: true as const,
                  organizationId,
                  id,
                  teamId: teamId ?? null,
                })),
              )
            : yield* auth.invitation.get({ id }, headers).pipe(
                Effect.flatMap(({ organizationId }) =>
                  db.invitation.findUnique({ where: { id }, select: { teamId: true } }).pipe(
                    Effect.orElseSucceed(() => null),
                    Effect.map((row) => ({
                      reactivate: false as const,
                      organizationId,
                      id,
                      teamId: row?.teamId ?? null,
                    })),
                  ),
                ),
              );

          yield* assertCurrentBillableSubscriptionRow(invite.organizationId).pipe(
            Effect.mapError(() => new InviteError({ message: "Failed to get subscription" })),
          );

          const member = invite.reactivate
            ? yield* Effect.gen(function* () {
                const memberToReactivate = yield* db.member
                  .findFirst({
                    where: { id: invite.memberId, organizationId: invite.organizationId },
                    select: { userId: true },
                  })
                  .pipe(
                    Effect.andThen(Option.fromNullable),
                    Effect.mapError(() => new DbError({ message: "Failed to get member" })),
                  );

                if (memberToReactivate.userId !== user.id) {
                  return yield* new UnauthorizedError({
                    message: "Invite belongs to a different user",
                  });
                }

                const reactivated = yield* db.member
                  .update({
                    where: { id: invite.memberId, organizationId: invite.organizationId },
                    data: { deactivated: false },
                    include: { user: true },
                  })
                  .pipe(
                    Effect.mapError(() => new DbError({ message: "Failed to reactivate member" })),
                  );
                yield* kv
                  .remove(`reintersect::invite::${invite.id}`)
                  .pipe(Effect.mapError(() => new DbError({ message: "Failed to remove invite" })));
                const analyticsSession = analytics.forSubject({
                  memberId: reactivated.id,
                  orgId: invite.organizationId,
                  userId: reactivated.user.id,
                });

                yield* analyticsSession.capture("workspace_member_reactivated", {
                  target_member_id: reactivated.id,
                  $set_once: { first_workspace_member_created_at: new Date() },
                });
                return reactivated;
              })
            : yield* Effect.gen(function* () {
                const invitation = yield* db.invitation
                  .findUniqueOrThrow({ where: { id: invite.id }, select: { createdAt: true } })
                  .pipe(Effect.option);
                const { member: acceptedMember } = yield* auth.invitation
                  .accept({ invitationId: invite.id }, headers)
                  .pipe(
                    Effect.mapError(
                      () => new InviteError({ message: "Failed to accept invitation" }),
                    ),
                  );
                const memberWithUser = yield* db.member
                  .findUnique({
                    where: { id: acceptedMember.id },
                    include: { user: true },
                  })
                  .pipe(
                    Effect.andThen(Option.fromNullable),
                    Effect.mapError(() => new DbError({ message: "Failed to get member" })),
                  );
                const analyticsSession = analytics.forSubject({
                  memberId: memberWithUser.id,
                  orgId: invite.organizationId,
                  userId: memberWithUser.user.id,
                });

                const acceptedAt = yield* Clock.currentTimeMillis;

                yield* analyticsSession.capture("workspace_member_accepted", {
                  invitation_id: invite.id,
                  time_to_accept_ms: invitation.pipe(
                    Option.map(({ createdAt }) => Math.max(0, acceptedAt - createdAt.getTime())),
                    Option.getOrUndefined,
                  ),
                  $insert_id: `workspace-member-accepted-${invite.id}`,
                  target_member_id: memberWithUser.id,
                  $set_once: { first_workspace_member_created_at: new Date() },
                });

                return memberWithUser;
              });

          yield* recordInviterAcceptance(invite, member.id);

          yield* completeMemberJoin({
            memberId: member.id,
            userId: member.user.id,
            userEmail: member.user.email,
            organizationId: invite.organizationId,
            teamIds: invite.teamId === null ? [] : [invite.teamId],
          });

          const landingPathKey = inviteLandingPathKey(invite.id);

          const landingPath = yield* kv.get(landingPathKey).pipe(
            Effect.tap(() => kv.remove(landingPathKey)),
            Effect.map((stored) =>
              stored.pipe(Option.filter(isUsableInviteLandingPath), Option.getOrNull),
            ),
            Effect.orElseSucceed(() => null),
          );

          return {
            invitation: {
              memberId: member.id,
              reactivate: invite.reactivate,
              organizationId: invite.organizationId,
              id: invite.id,
            },
            landingPath,
          };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle invite.acceptInvite", { cause: e }),
        ),
      ),
    };
  }),
);
