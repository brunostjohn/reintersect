import {
  Call,
  CallInvite,
  eq,
  Member,
  Organization,
  sql,
  User,
} from "@reintersect/database/drizzle";
import { Effect } from "effect";
import { PublicRecapQueryError } from "#errors/index";
import { Drizzle } from "#services/drizzle";

export class PublicRsvpQueries extends Effect.Service<PublicRsvpQueries>()(
  "@reintersect/effect/calls/PublicRsvpQueries",
  {
    effect: Effect.gen(function* () {
      const db = yield* Drizzle;

      const inviteByTokenHash = db
        .select({
          inviteId: CallInvite.id,
          callId: CallInvite.callId,
          email: CallInvite.email,
          rsvp: CallInvite.rsvp,
          cancelledAt: CallInvite.cancelledAt,
          title: Call.title,
          scheduledFor: Call.scheduledFor,
          durationMinutes: Call.durationMinutes,
          status: Call.status,
          shareToken: Call.shareToken,
          workspaceName: Organization.name,
          workspaceLogo: Organization.logo,
          workspaceLogoTransformedAt: Organization.imageTransformedAt,
          inviterId: Member.id,
          inviterName: User.name,
          inviterFirstName: User.firstName,
          inviterLastName: User.lastName,
          inviterImage: User.image,
          inviterImageTransformedAt: User.imageTransformedAt,
        })
        .from(CallInvite)
        .innerJoin(Call, eq(Call.id, CallInvite.callId))
        .innerJoin(Organization, eq(Organization.id, Call.organizationId))
        .innerJoin(Member, eq(Member.id, CallInvite.invitedById))
        .innerJoin(User, eq(User.id, Member.userId))
        .where(eq(CallInvite.tokenHash, sql.placeholder("tokenHash")))
        .limit(1)
        .$withCache(false)
        .prepare();

      return {
        inviteByTokenHash: (tokenHash: string) =>
          inviteByTokenHash.execute({ tokenHash }).pipe(
            Effect.tapError(() =>
              Effect.logWarning("A public RSVP query failed", { operation: "rsvpInvite" }),
            ),
            Effect.mapError(() => new PublicRecapQueryError({ operation: "rsvpInvite" })),
            Effect.withSpan("calls.publicRsvp.query.invite"),
          ),
      };
    }),
  },
) {}
