import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import {
  authenticateGuest,
  CALL_MAX_GUESTS,
  CallChatBody,
  enterCallAsGuest,
  hashSecret,
  postGuestChatMessage,
} from "@reintersect/effect/calls";
import { Effect } from "effect";
import { CallRoutesTestLayer, CallsConfigProvider, seedCall, seedGuest } from "./callTestFixtures";

const FAR_FUTURE = new Date("2100-01-01T00:00:00.000Z");

const enterByShareLink = (callId: string, email = "greta@example.com") =>
  enterCallAsGuest({ shareToken: `${callId}-share`, name: "Greta Guest", email, nowMs: 0 });

interface EnterByInviteOptions {
  readonly inviteToken: string;
  readonly name: string;
  readonly email?: string;
}

const enterByInvite = ({ inviteToken, name, email = "greta@example.com" }: EnterByInviteOptions) =>
  enterCallAsGuest({ inviteToken, name, email, nowMs: 0 });

interface SeedSentInviteOptions {
  readonly callId: string;
  readonly email: string;
  readonly inviteToken: string;
}

const seedSentInvite = ({ callId, email, inviteToken }: SeedSentInviteOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.callInvite.create({
      data: {
        callId,
        email,
        invitedById: BRUNO_MEMBER_ID,
        tokenHash: hashSecret(inviteToken),
        sentAt: new Date(0),
      },
    }),
  );

const claimOf = (inviteId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.callInvite.findUniqueOrThrow({ where: { id: inviteId }, select: { participantId: true } }),
  ).pipe(Effect.map(({ participantId }) => participantId));

const chatBody = (text: string) =>
  CallChatBody.make(
    JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    }),
  );

const provideCalls = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer));

describe("authenticateGuest", () => {
  it.effect("accepts the issued credential and refuses a wrong secret", () =>
    Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const entered = yield* enterByShareLink(callId);
      const authenticated = yield* authenticateGuest(entered.credential);
      const wrongSecret = `${entered.participant.id}.${"A".repeat(43)}`;
      const error = yield* authenticateGuest(wrongSecret).pipe(Effect.flip);

      expect(authenticated.participant.id).toBe(entered.participant.id);
      expect(error).toMatchObject({ _tag: "CallGuestUnauthorizedError", reason: "mismatch" });
    }).pipe(provideCalls),
  );

  it.effect("refuses an expired credential", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const entered = yield* enterByShareLink(callId);

      yield* db.callGuestCredential.update({
        where: { participantId: entered.participant.id },
        data: { expiresAt: new Date(0) },
      });

      const error = yield* authenticateGuest(entered.credential).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallGuestUnauthorizedError", reason: "expired" });
    }).pipe(provideCalls),
  );

  it.effect("refuses a credential once the call has ended", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const entered = yield* enterByShareLink(callId);

      yield* db.call.update({ where: { id: callId }, data: { status: "ended" } });

      const error = yield* authenticateGuest(entered.credential).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallGuestUnauthorizedError", reason: "ended" });
    }).pipe(provideCalls),
  );
});

describe("enterCallAsGuest", () => {
  it.effect("counts only guests who are present or hold a live credential toward the cap", () =>
    Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
      yield* Effect.forEach(
        Array.from({ length: CALL_MAX_GUESTS }),
        () => seedGuest({ callId, credentialExpiresAt: new Date(0) }),
        { discard: true },
      );

      const entered = yield* enterByShareLink(callId);

      expect(entered.participant.kind).toBe("guest");
    }).pipe(provideCalls),
  );

  it.effect("refuses a new guest once the active guests fill the cap", () =>
    Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
      yield* Effect.forEach(
        Array.from({ length: CALL_MAX_GUESTS - 1 }),
        () => seedGuest({ callId, credentialExpiresAt: FAR_FUTURE }),
        { discard: true },
      );
      yield* seedGuest({ callId, present: true });

      const error = yield* enterByShareLink(callId).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallNotJoinableError", callId, reason: "guestsFull" });
    }).pipe(provideCalls),
  );

  it.effect("reuses the invited guest on re-entry and refuses a cancelled invite", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();
      const inviteToken = "invite-token-for-greta";

      yield* seedCall({ callId, status: "scheduled" });

      const invite = yield* seedSentInvite({ callId, email: "greta@example.com", inviteToken });
      const first = yield* enterByInvite({ inviteToken, name: "Greta" });
      const second = yield* enterByInvite({ inviteToken, name: "Greta G" });

      expect(second.participant.id).toBe(first.participant.id);
      expect(second.participant.guestName).toBe("Greta G");
      expect(first.participant).toMatchObject({
        inviteId: invite.id,
        guestEmail: "greta@example.com",
        emailVerifiedAt: new Date(0),
      });
      expect(yield* db.callParticipant.count({ where: { callId, kind: "guest" } })).toBe(1);
      expect(yield* claimOf(invite.id)).toBe(first.participant.id);

      yield* db.callInvite.update({ where: { id: invite.id }, data: { cancelledAt: new Date(0) } });

      const error = yield* enterByInvite({ inviteToken, name: "Greta" }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallLinkInvalidError", reason: "inviteRevoked" });
    }).pipe(provideCalls),
  );

  it.effect("gives an invite holder who typed another email a new unverified guest each time", () =>
    Effect.gen(function* () {
      const callId = createId();
      const inviteToken = "invite-token-forwarded";

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const invite = yield* seedSentInvite({ callId, email: "greta@example.com", inviteToken });
      const first = yield* enterByInvite({ inviteToken, name: "Otto", email: "otto@example.com" });
      const second = yield* enterByInvite({ inviteToken, name: "Otto", email: "otto@example.com" });

      expect(second.participant.id).not.toBe(first.participant.id);
      expect(first.participant).toMatchObject({
        inviteId: invite.id,
        guestEmail: "otto@example.com",
        emailVerifiedAt: null,
      });
      expect(yield* claimOf(invite.id)).toBeNull();
    }).pipe(provideCalls),
  );
});

describe("enterCallAsGuest invite takeover", () => {
  it.effect("never lets a link guest who typed an invited email take over the invite", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();
      const inviteToken = "invite-token-for-sam";

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const invite = yield* seedSentInvite({ callId, email: "sam@acme.com", inviteToken });
      const impostor = yield* enterByShareLink(callId, "sam@acme.com");

      expect(impostor.participant).toMatchObject({ inviteId: invite.id, emailVerifiedAt: null });
      expect(yield* claimOf(invite.id)).toBeNull();

      const sam = yield* enterByInvite({ inviteToken, name: "Sam", email: "sam@acme.com" });
      const rejoined = yield* enterByInvite({ inviteToken, name: "Sam", email: "sam@acme.com" });
      const impostorRow = yield* db.callParticipant.findUniqueOrThrow({
        where: { id: impostor.participant.id },
      });

      expect(sam.participant.id).not.toBe(impostor.participant.id);
      expect(sam.participant.emailVerifiedAt).toStrictEqual(new Date(0));
      expect(rejoined.participant.id).toBe(sam.participant.id);
      expect(impostorRow.emailVerifiedAt).toBeNull();
      expect(yield* claimOf(invite.id)).toBe(sam.participant.id);
    }).pipe(provideCalls),
  );

  it.effect(
    "gives the invited guest a new row when an unverified guest already holds the claim",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const callId = createId();
        const inviteToken = "invite-token-claimed-earlier";

        yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

        const invite = yield* seedSentInvite({ callId, email: "sam@acme.com", inviteToken });
        const earlier = yield* seedGuest({ callId, present: true });

        yield* db.callInvite.update({
          where: { id: invite.id },
          data: { participantId: earlier.id },
        });

        const sam = yield* enterByInvite({ inviteToken, name: "Sam", email: "sam@acme.com" });

        expect(sam.participant.id).not.toBe(earlier.id);
        expect(sam.participant.emailVerifiedAt).toStrictEqual(new Date(0));
        expect(yield* claimOf(invite.id)).toBe(sam.participant.id);
        expect(
          yield* db.callParticipant.findUniqueOrThrow({ where: { id: earlier.id } }),
        ).toMatchObject({ emailVerifiedAt: null });
      }).pipe(provideCalls),
  );
});

describe("enterCallAsGuest with a member's name", () => {
  const enterAs = (callId: string, name: string) =>
    enterCallAsGuest({ shareToken: `${callId}-share`, name, email: "greta@example.com", nowMs: 0 });

  it.effect(
    "refuses the name of a circle member or the call's creator in any case or spacing",
    () =>
      Effect.gen(function* () {
        const callId = createId();

        yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

        for (const name of ["Fabia Becaus", "  fabia   BECAUS ", "bruno st john"]) {
          const error = yield* enterAs(callId, name).pipe(Effect.flip);

          expect(error).toMatchObject({ _tag: "CallGuestNameInvalidError", reason: "taken" });
        }
      }).pipe(provideCalls),
  );

  it.effect("accepts a name no member holds", () =>
    Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const entered = yield* enterAs(callId, "Fabia B");

      expect(entered.participant.guestName).toBe("Fabia B");
    }).pipe(provideCalls),
  );
});

describe("enterCallAsGuest by share link", () => {
  it.effect("records the guest's email as an invite from the call's creator", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const first = yield* enterByShareLink(callId);
      const second = yield* enterByShareLink(callId);
      const invites = yield* db.callInvite.findMany({ where: { callId } });

      expect(invites).toHaveLength(1);
      expect(invites[0]).toMatchObject({
        email: "greta@example.com",
        invitedById: BRUNO_MEMBER_ID,
        participantId: null,
        tokenHash: null,
      });
      expect(first.participant).toMatchObject({
        guestEmail: "greta@example.com",
        inviteId: invites[0]?.id,
      });
      expect(second.participant.id).not.toBe(first.participant.id);
      expect(second.participant.inviteId).toBe(invites[0]?.id);
    }).pipe(provideCalls),
  );

  it.effect("links a share-link guest to the emailed invite for the same address", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const invite = yield* db.callInvite.create({
        data: {
          callId,
          email: "greta@example.com",
          invitedById: BRUNO_MEMBER_ID,
          tokenHash: hashSecret("emailed-invite-token"),
          sentAt: new Date(0),
        },
      });
      const entered = yield* enterByShareLink(callId);

      expect(entered.participant).toMatchObject({
        inviteId: invite.id,
        invitedAt: new Date(0),
        emailVerifiedAt: null,
      });
      expect(yield* db.callInvite.count({ where: { callId } })).toBe(1);
      expect(yield* claimOf(invite.id)).toBeNull();
    }).pipe(provideCalls),
  );
});

describe("postGuestChatMessage", () => {
  it.effect("accepts guest chat only while the guest is admitted and connected", () =>
    Effect.gen(function* () {
      const callId = createId();

      const lobby = yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
      const absent = yield* seedGuest({ callId });
      const present = yield* seedGuest({ callId, present: true });
      const joinable = { ...lobby, presentMemberCount: 1 };

      const inLobby = yield* postGuestChatMessage({
        call: lobby,
        participant: present,
        body: chatBody("Hello?"),
        nowMs: 0,
      }).pipe(Effect.flip);
      const notConnected = yield* postGuestChatMessage({
        call: joinable,
        participant: absent,
        body: chatBody("Hello?"),
        nowMs: 0,
      }).pipe(Effect.flip);
      const posted = yield* postGuestChatMessage({
        call: joinable,
        participant: present,
        body: chatBody("Hello!"),
        nowMs: 0,
      });

      expect(inLobby).toMatchObject({ _tag: "CallChatClosedError", callId });
      expect(notConnected).toMatchObject({ _tag: "CallChatClosedError", callId });
      expect(posted).toMatchObject({
        participantId: present.id,
        kind: "guest",
        memberId: null,
        image: null,
        body: chatBody("Hello!"),
      });
    }).pipe(provideCalls),
  );
});
