import { HttpApiBuilder, KeyValueStore } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import {
  MeilisearchService,
  PosthogService,
  RedisClientService,
  S3Service,
  Stripe,
} from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { Api } from "@/api";
import { NotFoundError } from "@reintersect/effect/errors";
import { DbError, InviteError, UnauthorizedError } from "@/errors";
import { InviteRPC } from "@/rpc";
import { BetterAuth } from "@/services";

export const InviteApiLive = HttpApiBuilder.group(Api, "Invite", (handlers) =>
  handlers.handle(
    "getInviteInfo",
    Effect.fn("invite.getInviteInfo")(
      function* ({ path: { id } }) {
        const db = yield* PrismaService;
        const { getFile } = yield* S3Service;

        const invitationOrNull = yield* db.invitation
          .findUnique({
            where: { id },
            include: { organization: true, user: true },
          })
          .pipe(Effect.mapError(() => new DbError({ message: "Failed to get invitation" })));

        const invitation = yield* Effect.fromNullable(invitationOrNull).pipe(
          Effect.mapError(() => new NotFoundError({ message: "Invitation not found" })),
          Effect.andThen((invite) => {
            if (invite.status !== "pending") {
              return Effect.fail(new NotFoundError({ message: "Invitation not found" }));
            }
            return Effect.succeed(invite);
          }),
        );

        const orgLogo = yield* getFile({ key: invitation.organization.logo }).pipe(
          Effect.catchAll(() => Effect.succeed(null)),
        );

        const inviterName =
          invitation.user.name ||
          [invitation.user.firstName?.trim(), invitation.user.lastName?.trim()]
            .filter(Boolean)
            .join(" ")
            .trim() ||
          invitation.user.email ||
          "Someone";

        const inviterImage = yield* getFile({ key: invitation.user.image }).pipe(
          Effect.catchAll(() => Effect.succeed(null)),
        );

        return {
          orgName: invitation.organization.name,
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
          const stripe = yield* Stripe;
          const auth = yield* BetterAuth;
          const kv = yield* KeyValueStore.KeyValueStore;
          const meilisearch = yield* MeilisearchService;
          const posthog = yield* PosthogService;
          const redis = yield* RedisClientService;

          const { session, user } = yield* auth.session.get(headers);

          if (!(session && user)) {
            return yield* Effect.fail(new UnauthorizedError({ message: "Unauthorized" }));
          }

          const kvInvites = kv.forSchema(
            Schema.Struct({
              inviterId: Schema.String,
              organizationId: Schema.String,
            }),
          );

          const invite = id.endsWith("rein")
            ? yield* kvInvites.get(id).pipe(
                Effect.flatten,
                Effect.mapError(() => new InviteError({ message: "Failed to get invitation" })),
                Effect.map(({ inviterId, organizationId }) => ({
                  inviterId,
                  reactivate: true,
                  organizationId,
                  id,
                })),
              )
            : yield* auth.invitation.get({ id }, headers).pipe(
                Effect.map(({ inviterId, organizationId }) => ({
                  inviterId,
                  reactivate: false,
                  organizationId,
                  id,
                })),
              );

          const dbSub = yield* db.subscription
            .findFirst({
              where: {
                referenceId: invite.organizationId,
                status: {
                  in: ["active", "past_due"],
                },
                stripeSubscriptionId: {
                  not: null,
                },
              },
              orderBy: {
                createdAt: "desc",
              },
              take: 1,
            })
            .pipe(
              Effect.andThen(Option.fromNullable),
              Effect.mapError(() => new InviteError({ message: "Failed to get subscription" })),
            );

          const {
            items: {
              data: [subItem],
            },
          } = yield* stripe.subscriptions.retrieve(dbSub.stripeSubscriptionId!);
          if (!subItem)
            return yield* Effect.fail(
              new InviteError({ message: "Failed to get subscription item" }),
            );

          const inviteAccept = invite.reactivate
            ? Effect.gen(function* () {
                yield* db.member
                  .update({
                    where: { id: invite.inviterId, organizationId: invite.organizationId },
                    data: { deactivated: false },
                  })
                  .pipe(
                    Effect.mapError(() => new DbError({ message: "Failed to reactivate member" })),
                  );
                yield* kv
                  .remove(`reintersect::invite::${invite.id}`)
                  .pipe(Effect.mapError(() => new DbError({ message: "Failed to remove invite" })));
                yield* posthog.capture({
                  distinctId: invite.inviterId,
                  event: "member_reactivated",
                  properties: {
                    memberId: invite.inviterId,
                  },
                });
              })
            : auth.invitation.accept({ invitationId: invite.id }, headers).pipe(
                Effect.tap(() =>
                  posthog.capture({
                    distinctId: invite.inviterId,
                    event: "member_accepted",
                    properties: {
                      memberId: invite.inviterId,
                    },
                  }),
                ),
              );

          yield* inviteAccept;

          yield* redis
            .delete(`reintersect::{meilisearchTokens}::${invite.inviterId}`)
            .pipe(
              Effect.mapError(() => new DbError({ message: "Failed to delete meilisearch token" })),
            );

          const membersCount = yield* db.member
            .count({ where: { organizationId: invite.organizationId, deactivated: false } })
            .pipe(Effect.mapError(() => new DbError({ message: "Failed to get members count" })));

          yield* stripe.subscriptionItems.update(subItem.id, { quantity: membersCount });

          const member = yield* db.member
            .findUnique({ where: { id: invite.inviterId }, include: { user: true } })
            .pipe(
              Effect.andThen(Option.fromNullable),
              Effect.mapError(() => new DbError({ message: "Failed to get member" })),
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

          return { invitation: invite };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle invite.acceptInvite", { cause: e }),
        ),
      ),
    };
  }),
);
