import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { enterCallAsGuest, hashSecret } from "@reintersect/effect/calls";
import { Persons, Voiceprints } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { seedCall } from "./callTestFixtures";
import { linkGuestPerson } from "./guestPerson";

const GuestPersonTestLayer = Persons.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Voiceprints.DefaultWithoutDependencies),
  Layer.provideMerge(createServerTestLayer({ seed: true })),
);

const memberEmail = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.member.findUniqueOrThrow({ where: { id: memberId }, select: { user: true } }),
  ).pipe(Effect.map(({ user }) => user.email.toLowerCase()));

const seedLiveCall = Effect.suspend(() =>
  seedCall({ callId: createId(), status: "live", startedAt: new Date(0) }),
);

interface SeedInviteOptions {
  readonly callId: string;
  readonly email: string;
  readonly sentAt: Date | null;
}

const seedInvite = Effect.fn("test.seedInvite")(function* ({
  callId,
  email,
  sentAt,
}: SeedInviteOptions) {
  const db = yield* PrismaService;

  const token = `invite-${createId()}`;

  yield* db.callInvite.create({
    data: { callId, email, invitedById: BRUNO_MEMBER_ID, tokenHash: hashSecret(token), sentAt },
  });

  return token;
});

interface EnterOptions {
  readonly callId: string;
  readonly email: string;
  readonly inviteToken?: string;
}

const enterAndLink = Effect.fn("test.enterAndLink")(function* ({
  callId,
  email,
  inviteToken,
}: EnterOptions) {
  const entered = yield* enterCallAsGuest({
    ...(inviteToken === undefined ? { shareToken: `${callId}-share` } : { inviteToken }),
    name: "Greta Guest",
    email,
    nowMs: 0,
  });

  yield* linkGuestPerson(entered);

  return entered.participant.id;
});

const linked = (participantId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.callParticipant.findUniqueOrThrow({
      where: { id: participantId },
      select: { person: true, emailVerifiedAt: true, enrollsVoice: true },
    }),
  );

const externalsWithEmail = (email: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.person.count({ where: { organizationId: REINTERSECT_ORG_ID, email, kind: "external" } }),
  );

const seedExternal = (email: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.person.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        kind: "external",
        name: "Sam Lee",
        normalizedName: "sam lee",
        email,
        domain: "acme.com",
      },
    }),
  );

describe("linkGuestPerson", () => {
  it.effect(
    "links an invited guest to the Person for the invited email, even a member's, and enrolls them",
    Effect.fn(
      function* () {
        const call = yield* seedLiveCall;
        const email = yield* memberEmail(FABIA_MEMBER_ID);
        const inviteToken = yield* seedInvite({ callId: call.id, email, sentAt: new Date(0) });

        const guest = yield* linked(yield* enterAndLink({ callId: call.id, email, inviteToken }));

        expect(guest.person).toMatchObject({ kind: "member", memberId: FABIA_MEMBER_ID });
        expect(guest.emailVerifiedAt).toBeInstanceOf(Date);
        expect(guest.enrollsVoice).toBe(true);
      },
      Effect.provide(GuestPersonTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "links an invited outside guest to the external Person with the invite's email",
    Effect.fn(
      function* () {
        const call = yield* seedLiveCall;
        const existing = yield* seedExternal("sam@acme.com");
        const inviteToken = yield* seedInvite({
          callId: call.id,
          email: "sam@acme.com",
          sentAt: new Date(0),
        });

        const guest = yield* linked(
          yield* enterAndLink({ callId: call.id, email: "sam@acme.com", inviteToken }),
        );

        expect(guest.person).toMatchObject({ id: existing.id, kind: "external" });
        expect(guest.emailVerifiedAt).toBeInstanceOf(Date);
        expect(guest.enrollsVoice).toBe(true);
      },
      Effect.provide(GuestPersonTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "links a link guest's typed outside email to a new external Person and enrolls them",
    Effect.fn(
      function* () {
        const call = yield* seedLiveCall;

        const guest = yield* linked(
          yield* enterAndLink({ callId: call.id, email: "dana@acme.com" }),
        );

        expect(guest.person).toMatchObject({
          kind: "external",
          memberId: null,
          email: "dana@acme.com",
        });
        expect(guest.emailVerifiedAt).toBeNull();
        expect(guest.enrollsVoice).toBe(true);
        expect(yield* externalsWithEmail("dana@acme.com")).toBe(1);
      },
      Effect.provide(GuestPersonTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "reuses the external Person that already has a link guest's typed email",
    Effect.fn(
      function* () {
        const call = yield* seedLiveCall;
        const existing = yield* seedExternal("sam@acme.com");

        const guest = yield* linked(
          yield* enterAndLink({ callId: call.id, email: "sam@acme.com" }),
        );

        expect(guest.person).toMatchObject({ id: existing.id });
        expect(guest.emailVerifiedAt).toBeNull();
        expect(yield* externalsWithEmail("sam@acme.com")).toBe(1);
      },
      Effect.provide(GuestPersonTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "never links a link guest who typed a member's email, and never enrolls them",
    Effect.fn(
      function* () {
        const persons = yield* Persons;
        const call = yield* seedLiveCall;
        const email = yield* memberEmail(FABIA_MEMBER_ID);

        yield* persons.ensureMemberPerson(FABIA_MEMBER_ID);

        const guest = yield* linked(yield* enterAndLink({ callId: call.id, email }));

        expect(guest).toStrictEqual({ person: null, emailVerifiedAt: null, enrollsVoice: false });
        expect(yield* externalsWithEmail(email)).toBe(0);
      },
      Effect.provide(GuestPersonTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "never links a member's Person when a sent invite's email is typed on the share link",
    Effect.fn(
      function* () {
        const call = yield* seedLiveCall;
        const email = yield* memberEmail(FABIA_MEMBER_ID);

        yield* seedInvite({ callId: call.id, email, sentAt: new Date(0) });

        const guest = yield* linked(yield* enterAndLink({ callId: call.id, email }));

        expect(guest).toStrictEqual({ person: null, emailVerifiedAt: null, enrollsVoice: false });
        expect(yield* externalsWithEmail(email)).toBe(0);
      },
      Effect.provide(GuestPersonTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "treats an invite holder who typed another email as a link guest with that email",
    Effect.fn(
      function* () {
        const call = yield* seedLiveCall;
        const inviteToken = yield* seedInvite({
          callId: call.id,
          email: "dana@acme.com",
          sentAt: new Date(0),
        });

        const guest = yield* linked(
          yield* enterAndLink({ callId: call.id, email: "eve@acme.com", inviteToken }),
        );

        expect(guest.person).toMatchObject({ kind: "external", email: "eve@acme.com" });
        expect(guest.emailVerifiedAt).toBeNull();
        expect(guest.enrollsVoice).toBe(true);
        expect(yield* externalsWithEmail("dana@acme.com")).toBe(0);
      },
      Effect.provide(GuestPersonTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "treats an invite that was never sent like a typed email",
    Effect.fn(
      function* () {
        const call = yield* seedLiveCall;
        const email = yield* memberEmail(FABIA_MEMBER_ID);
        const inviteToken = yield* seedInvite({ callId: call.id, email, sentAt: null });

        const guest = yield* linked(yield* enterAndLink({ callId: call.id, email, inviteToken }));

        expect(guest).toStrictEqual({ person: null, emailVerifiedAt: null, enrollsVoice: false });
        expect(yield* externalsWithEmail(email)).toBe(0);
      },
      Effect.provide(GuestPersonTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves a guest someone already named untouched",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const call = yield* seedLiveCall;
        const named = yield* seedExternal("sam@acme.com");

        const entered = yield* enterCallAsGuest({
          shareToken: `${call.id}-share`,
          name: "Greta Guest",
          email: "dana@acme.com",
          nowMs: 0,
        });
        const participant = yield* db.callParticipant.update({
          where: { id: entered.participant.id },
          data: { personId: named.id },
        });

        yield* linkGuestPerson({ call: entered.call, participant });

        expect(yield* linked(participant.id)).toMatchObject({
          person: { id: named.id },
          enrollsVoice: false,
        });
        expect(yield* externalsWithEmail("dana@acme.com")).toBe(0);
      },
      Effect.provide(GuestPersonTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
