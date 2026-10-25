import {
  Actor,
  and,
  asc,
  Call,
  CallInvite,
  CallParticipant,
  CallTranscriptSegment,
  eq,
  Member,
  Organization,
  Person,
  sql,
  User,
} from "@reintersect/database/drizzle";
import { Effect } from "effect";
import { PublicRecapQueryError } from "#errors/index";
import { Drizzle } from "#services/drizzle";

const callId = sql.placeholder("callId");

const servedVersion = sql`(select ${Call.transcriptVersion} from ${Call} where ${Call.id} = ${callId})`;

const inServedTranscript = and(
  eq(CallTranscriptSegment.callId, callId),
  eq(CallTranscriptSegment.transcriptVersion, servedVersion),
);

const hasSummary = sql<boolean>`${Call.summary} is not null`;

const failAs =
  (operation: string) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    self.pipe(
      Effect.tapError(() => Effect.logWarning("A public recap query failed", { operation })),
      Effect.mapError(() => new PublicRecapQueryError({ operation })),
      Effect.withSpan(`calls.publicRecap.query.${operation}`),
    );

export class PublicRecapQueries extends Effect.Service<PublicRecapQueries>()(
  "@reintersect/effect/calls/PublicRecapQueries",
  {
    effect: Effect.gen(function* () {
      const db = yield* Drizzle;

      const inviteByTokenHash = db
        .select({
          id: CallInvite.id,
          callId: CallInvite.callId,
          recapExpiresAt: CallInvite.recapExpiresAt,
          processingStatus: Call.processingStatus,
          hasSummary,
        })
        .from(CallInvite)
        .innerJoin(Call, eq(Call.id, CallInvite.callId))
        .where(eq(CallInvite.recapTokenHash, sql.placeholder("tokenHash")))
        .limit(1)
        .$withCache(false)
        .prepare();

      const inviteParticipantIds = db
        .select({ id: CallParticipant.id })
        .from(CallParticipant)
        .where(eq(CallParticipant.inviteId, sql.placeholder("inviteId")))
        .orderBy(asc(CallParticipant.createdAt), asc(CallParticipant.id))
        .$withCache(false)
        .prepare();

      const callByShareToken = db
        .select({
          id: Call.id,
          status: Call.status,
          processingStatus: Call.processingStatus,
          hasSummary,
        })
        .from(Call)
        .innerJoin(Organization, eq(Organization.id, Call.organizationId))
        .where(
          and(
            eq(Call.recapShareToken, sql.placeholder("token")),
            eq(Organization.publicLinksEnabled, true),
          ),
        )
        .limit(1)
        .$withCache(false)
        .prepare();

      const callProcessingStatus = db
        .select({ processingStatus: Call.processingStatus })
        .from(Call)
        .where(eq(Call.id, callId))
        .limit(1)
        .$withCache(false)
        .prepare();

      const chromeCall = db
        .select({
          id: Call.id,
          title: Call.title,
          startedAt: Call.startedAt,
          endedAt: Call.endedAt,
          durationSeconds: Call.durationSeconds,
          degraded: Call.degraded,
          degradedGapMinutes: Call.degradedGapMinutes,
          status: Call.status,
          processingStatus: Call.processingStatus,
          summary: Call.summary,
          workspaceName: Organization.name,
          workspaceLogo: Organization.logo,
          workspaceLogoTransformedAt: Organization.imageTransformedAt,
        })
        .from(Call)
        .innerJoin(Organization, eq(Organization.id, Call.organizationId))
        .where(eq(Call.id, callId))
        .limit(1)
        .$withCache(false)
        .prepare();

      const chromeParticipants = db
        .select({
          id: CallParticipant.id,
          kind: CallParticipant.kind,
          memberId: CallParticipant.memberId,
          personId: CallParticipant.personId,
          personMemberId: Person.memberId,
          voiceResolution: CallParticipant.voiceResolution,
          deviceParticipantId: CallParticipant.deviceParticipantId,
          voiceIndex: CallParticipant.voiceIndex,
          personName: Person.name,
          guestName: CallParticipant.guestName,
          firstJoinedAt: CallParticipant.firstJoinedAt,
          createdAt: CallParticipant.createdAt,
          userName: User.name,
          userFirstName: User.firstName,
          userLastName: User.lastName,
          userImage: User.image,
          userImageTransformedAt: User.imageTransformedAt,
          externalWorkspaceName: Actor.externalWorkspaceName,
        })
        .from(CallParticipant)
        .leftJoin(Actor, eq(Actor.id, CallParticipant.actorId))
        .leftJoin(Person, eq(Person.id, CallParticipant.personId))
        .leftJoin(Member, eq(Member.id, CallParticipant.memberId))
        .leftJoin(User, eq(User.id, Member.userId))
        .where(eq(CallParticipant.callId, callId))
        .orderBy(asc(CallParticipant.createdAt), asc(CallParticipant.id))
        .$withCache(false)
        .prepare();

      const speakerIds = db
        .select({
          seq: CallTranscriptSegment.seq,
          participantId: CallTranscriptSegment.participantId,
        })
        .from(CallTranscriptSegment)
        .where(inServedTranscript)
        .$withCache(false)
        .prepare();

      return {
        inviteByTokenHash: (tokenHash: string) =>
          inviteByTokenHash.execute({ tokenHash }).pipe(failAs("inviteByTokenHash")),
        inviteParticipantIds: (inviteId: string) =>
          inviteParticipantIds.execute({ inviteId }).pipe(failAs("inviteParticipantIds")),
        callByShareToken: (token: string) =>
          callByShareToken.execute({ token }).pipe(failAs("callByShareToken")),
        callProcessingStatus: (id: string) =>
          callProcessingStatus.execute({ callId: id }).pipe(failAs("callProcessingStatus")),
        chromeCall: (id: string) => chromeCall.execute({ callId: id }).pipe(failAs("chromeCall")),
        chromeParticipants: (id: string) =>
          chromeParticipants.execute({ callId: id }).pipe(failAs("chromeParticipants")),
        speakerIds: (id: string) => speakerIds.execute({ callId: id }).pipe(failAs("speakerIds")),
      };
    }),
  },
) {}
