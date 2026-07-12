import { HttpApiBuilder, KeyValueStore } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import {
  AnalyticsService,
  MeilisearchService,
  RedisClientService,
  S3Service,
} from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { Api } from "@/api";
import { assertCurrentBillableSubscriptionRow } from "@/billing/currentBillableSubscription";
import { DbError, InviteError, UnauthorizedError } from "@/errors";
import { scheduleActivation, scheduleInviteAcceptedMarketing } from "@/marketing/scheduling";
import { InviteRPC } from "@/rpc";
import { BetterAuth } from "@/services";

/**
 * Records the inviter-side `inviteAccepted` activation milestone. Only fires for
 * standard Better Auth invitations (not the KV reactivation path), and resolves
 * the inviter's user id straight from the invitation row's `inviterId`. Best
 * effort: a missing/failed lookup never blocks the acceptance flow.
 */
const scheduleInviterActivation = Effect.fn("invite.scheduleInviterActivation")(function* (invite: {
  id: string;
  reactivate: boolean;
}) {
  if (invite.reactivate) {
    return;
  }

  const db = yield* PrismaService;

  const inviteRow = yield* db.invitation
    .findUnique({ where: { id: invite.id }, select: { inviterId: true } })
    .pipe(Effect.orElseSucceed(() => null));

  if (inviteRow?.inviterId) {
    yield* scheduleActivation("inviteAccepted", inviteRow.inviterId);
  }
});

const addMemberToPublicTeams = Effect.fn("invite.addMemberToPublicTeams")(function* (
  memberId: string,
  orgId: string,
) {
  const db = yield* PrismaService;

  const publicTeams = yield* db.team
    .findMany({
      where: { orgId, visibility: "public" },
      select: { id: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to get public teams" })));

  if (publicTeams.length === 0) return;

  const existingTeamMembers = yield* db.teamMember
    .findMany({
      where: { memberId, teamId: { in: publicTeams.map((t) => t.id) } },
      select: { id: true, teamId: true, disabled: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to get existing team members" })));

  const existingByTeamId = new Map(existingTeamMembers.map((tm) => [tm.teamId, tm]));

  const toReactivate = existingTeamMembers.filter((tm) => tm.disabled);
  const toInsert = publicTeams.filter((t) => !existingByTeamId.has(t.id));

  if (toReactivate.length > 0) {
    yield* db.teamMember
      .updateMany({
        where: { id: { in: toReactivate.map((tm) => tm.id) } },
        data: { disabled: false, subscribed: true, updatedAt: new Date() },
      })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to reactivate team members" })));
  }

  if (toInsert.length > 0) {
    yield* db.teamMember
      .createMany({
        data: toInsert.map((t) => ({
          id: createId(),
          teamId: t.id,
          memberId,
          role: "member" as const,
          disabled: false,
          subscribed: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
      })
      .pipe(
        Effect.mapError(() => new DbError({ message: "Failed to add member to public teams" })),
      );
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

        const inviterName =
          invitation.user.name ??
          [invitation.user.firstName?.trim(), invitation.user.lastName?.trim()]
            .filter(Boolean)
            .join(" ")
            .trim() ??
          invitation.user.email ??
          "Someone";

        const inviterImage = yield* Effect.if(!!invitation.user.image, {
          onTrue: () => getFile({ key: invitation.user.image }),
          onFalse: () => Effect.succeed(null),
        });

        return {
          orgName: invitation.organization.name,
          orgId: invitation.organization.id,
          orgLogo,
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
          const meilisearch = yield* MeilisearchService;
          const analytics = yield* AnalyticsService;
          const redis = yield* RedisClientService;
          const schedule = yield* BackgroundJobs;

          const { session, user } = yield* auth.session.get(headers);

          if (!(session && user)) {
            return yield* Effect.fail(new UnauthorizedError({ message: "Unauthorized" }));
          }

          const kvInvites = kv.forSchema(
            Schema.Struct({
              inviterId: Schema.String,
              memberId: Schema.String,
              organizationId: Schema.String,
            }),
          );

          const invite = id.endsWith("rein")
            ? yield* kvInvites.get(`reintersect::invite::${id}`).pipe(
                Effect.flatten,
                Effect.mapError(() => new InviteError({ message: "Failed to get invitation" })),
                Effect.map(({ memberId, organizationId }) => ({
                  memberId,
                  reactivate: true as const,
                  organizationId,
                  id,
                })),
              )
            : yield* auth.invitation.get({ id }, headers).pipe(
                Effect.map(({ organizationId }) => ({
                  reactivate: false as const,
                  organizationId,
                  id,
                })),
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
                  return yield* Effect.fail(
                    new UnauthorizedError({ message: "Invite belongs to a different user" }),
                  );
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

                yield* analyticsSession.capture("workspace_member_accepted", {
                  target_member_id: memberWithUser.id,
                  $set_once: { first_workspace_member_created_at: new Date() },
                });

                return memberWithUser;
              });

          yield* scheduleInviteAcceptedMarketing(member.user.id, invite.organizationId);

          yield* scheduleInviterActivation(invite);

          yield* addMemberToPublicTeams(member.id, invite.organizationId);

          yield* redis
            .delete(`reintersect::{meilisearchTokens}::${member.id}`)
            .pipe(
              Effect.mapError(() => new DbError({ message: "Failed to delete meilisearch token" })),
            );

          yield* schedule("sync-organization-subscription-seats", {
            payload: { orgId: invite.organizationId },
          }).pipe(
            Effect.mapError(() => new InviteError({ message: "Failed to schedule seat update" })),
          );

          if (member.user.firstName && member.user.lastName) {
            yield* meilisearch.members.addDocument({
              id: member.id,
              userId: member.userId,
              firstName: member.user.firstName,
              lastName: member.user.lastName,
              subtitle: member.subtitle ?? undefined,
              createdAt: Math.floor(new Date(member.createdAt).getTime() / 1000),
              orgId: member.organizationId,
              name: `${member.user.firstName} ${member.user.lastName}`,
              email: member.user.email,
            });
          }

          const waitlist = yield* db.waitlist
            .findFirst({ where: { email: member.user.email } })
            .pipe(
              Effect.map(Option.fromNullable),
              Effect.mapError(() => new DbError({ message: "Failed to get waitlist" })),
            );
          if (Option.isSome(waitlist)) {
            yield* db.waitlist
              .update({
                where: { id: waitlist.value.id },
                data: { accepted: true, acceptedAt: new Date(), updatedAt: new Date() },
              })
              .pipe(Effect.mapError(() => new DbError({ message: "Failed to update waitlist" })));
          }

          return {
            invitation: {
              memberId: member.id,
              reactivate: invite.reactivate,
              organizationId: invite.organizationId,
              id: invite.id,
            },
          };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle invite.acceptInvite", { cause: e }),
        ),
      ),
    };
  }),
);
