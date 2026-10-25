import type { CallSummary } from "@reintersect/calls";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { Persons, Voiceprints } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, HashMap, HashSet, Layer, Option } from "effect";
import { upsertCallCounterparts } from "./registry";

const FIRST_AT = new Date("2026-09-22T14:00:00.000Z");
const SECOND_AT = new Date("2026-10-06T14:00:00.000Z");

const summaryNaming = (name: string | null): CallSummary => ({
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Pilot terms",
  overview: { text: "The pilot terms came up.", cites: ["s1"] },
  purposes: ["assess"],
  counterpart: name === null ? null : { name },
  nextSteps: [],
  topics: [],
});

interface SeedGuest {
  readonly email: string | null;
  readonly name: string;
}

interface SeedCallOptions {
  readonly callId: string;
  readonly guests: ReadonlyArray<SeedGuest>;
  readonly startedAt: Date;
  readonly summaryName: string | null;
}

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedCall = Effect.fn("test.seedCounterpartCall")(function* ({
  callId,
  guests,
  startedAt,
  summaryName,
}: SeedCallOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: `${callId}-post`,
      authorId: BRUNO_MEMBER_ID,
      teamId: ALL_HANDS_TEAM_ID,
      title: doc("Pilot"),
      content: doc("Pilot terms"),
    },
  });
  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: `${callId}-post`,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      shareToken: `${callId}-share`,
      roomName: `call_${callId}`,
      startedAt,
      processingStatus: "ready",
      summary: summaryNaming(summaryName),
      summaryAt: startedAt,
      summaryTranscriptVersion: 0,
      participants: {
        create: guests.map((seed, index) => ({
          id: `${callId}-guest-${index}`,
          kind: "guest" as const,
          identity: `guest:${callId}-${index}`,
          guestName: seed.name,
          guestEmail: seed.email,
          firstJoinedAt: startedAt,
        })),
      },
    },
  });
});

const withPersons = () =>
  Persons.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(Voiceprints.DefaultWithoutDependencies),
    Layer.provideMerge(Layer.mergeAll(S3TestLayer, createAllDbsLayer({ seed: true }))),
  );

const outsideOwnDomain = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.update({
    where: { id: REINTERSECT_ORG_ID },
    data: { emailDomain: "counterparts-own.example" },
  });

  const member = yield* db.member.findUniqueOrThrow({
    where: { id: FABIA_MEMBER_ID },
    select: { user: { select: { email: true } } },
  });

  return member.user.email.toLowerCase();
});

const contactPeople = Effect.flatMap(PrismaService, (db) =>
  db.callCounterpartContact.findMany({
    where: { teamId: ALL_HANDS_TEAM_ID },
    orderBy: { email: "asc" },
    select: { email: true, person: { select: { kind: true, memberId: true } } },
  }),
);

const counterparts = Effect.flatMap(PrismaService, (db) =>
  db.callCounterpart.findMany({
    where: { teamId: ALL_HANDS_TEAM_ID },
    include: { contacts: { orderBy: { email: "asc" } } },
    orderBy: { normalizedName: "asc" },
  }),
);

describe("upsertCallCounterparts", () => {
  it.effect(
    "counts a call once however many times its summary is processed",
    () =>
      Effect.gen(function* () {
        yield* seedCall({
          callId: "counterparts-call-1",
          guests: [{ email: "alex@northwind.com", name: "Alex Chen" }],
          startedAt: FIRST_AT,
          summaryName: "Northwind",
        });

        const first = yield* upsertCallCounterparts("counterparts-call-1");

        yield* upsertCallCounterparts("counterparts-call-1");

        const rows = yield* counterparts;

        expect(rows).toEqual([
          expect.objectContaining({
            name: "Northwind",
            normalizedName: "northwind",
            domain: "northwind.com",
            callCount: 1,
            firstCallAt: FIRST_AT,
            lastCallAt: FIRST_AT,
            contacts: [expect.objectContaining({ email: "alex@northwind.com", name: "Alex Chen" })],
          }),
        ]);
        expect(Option.map(first.primary, ({ name }) => name)).toStrictEqual(
          Option.some("Northwind"),
        );
        expect(
          Option.map(
            HashMap.get(first.byParticipant, "counterparts-call-1-guest-0"),
            ({ id }) => id,
          ),
        ).toStrictEqual(Option.some(rows[0]?.id));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "reuses a company first seen by its domain when a later call names it differently",
    () =>
      Effect.gen(function* () {
        yield* seedCall({
          callId: "counterparts-call-1",
          guests: [{ email: "alex@northwind.com", name: "Alex Chen" }],
          startedAt: FIRST_AT,
          summaryName: null,
        });
        yield* upsertCallCounterparts("counterparts-call-1");
        yield* seedCall({
          callId: "counterparts-call-2",
          guests: [
            { email: "jo@northwind.com", name: "Jo Park" },
            { email: null, name: "Link guest" },
          ],
          startedAt: SECOND_AT,
          summaryName: "Northwind Traders",
        });

        const second = yield* upsertCallCounterparts("counterparts-call-2");
        const rows = yield* counterparts;

        expect(rows).toEqual([
          expect.objectContaining({
            name: "Northwind",
            domain: "northwind.com",
            callCount: 2,
            firstCallAt: FIRST_AT,
            lastCallAt: SECOND_AT,
            contacts: [
              expect.objectContaining({ email: "alex@northwind.com", lastCallAt: FIRST_AT }),
              expect.objectContaining({ email: "jo@northwind.com", lastCallAt: SECOND_AT }),
            ],
          }),
        ]);
        expect(second.all.map(({ name }) => name)).toStrictEqual(["Northwind"]);
        expect(HashSet.size(second.internalParticipantIds)).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves our own people and free mail out of the company list",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.organization.update({
          where: { id: REINTERSECT_ORG_ID },
          data: { emailDomain: "counterparts-own.example" },
        });
        yield* seedCall({
          callId: "counterparts-call-1",
          guests: [
            { email: "dana@counterparts-own.example", name: "Dana" },
            { email: "sam@gmail.com", name: "Sam" },
          ],
          startedAt: FIRST_AT,
          summaryName: null,
        });

        const result = yield* upsertCallCounterparts("counterparts-call-1");
        const contacts = yield* db.callCounterpartContact.findMany({
          where: { teamId: ALL_HANDS_TEAM_ID },
        });

        expect(yield* counterparts).toEqual([]);
        expect(contacts).toEqual([
          expect.objectContaining({ email: "sam@gmail.com", name: "Sam", counterpartId: null }),
        ]);
        expect(HashSet.toValues(result.internalParticipantIds)).toStrictEqual([
          "counterparts-call-1-guest-0",
        ]);
        expect(Option.isNone(result.primary)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "links a link guest's typed email to an external Person, never to a member's Person",
    () =>
      Effect.gen(function* () {
        const memberEmail = yield* outsideOwnDomain;

        yield* seedCall({
          callId: "counterparts-call-1",
          guests: [
            { email: "alex@northwind.com", name: "Alex Chen" },
            { email: memberEmail, name: "Fabia" },
          ],
          startedAt: FIRST_AT,
          summaryName: null,
        });
        yield* upsertCallCounterparts("counterparts-call-1");

        const linked = yield* contactPeople;

        expect(linked).toContainEqual({
          email: "alex@northwind.com",
          person: { kind: "external", memberId: null },
        });
        expect(linked).toContainEqual({ email: memberEmail, person: null });
      }).pipe(Effect.provide(withPersons())),
    { timeout: 60_000 },
  );

  it.effect(
    "links an email a member's sent invite went to, even a member's",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const memberEmail = yield* outsideOwnDomain;

        yield* seedCall({
          callId: "counterparts-call-1",
          guests: [{ email: memberEmail, name: "Fabia" }],
          startedAt: FIRST_AT,
          summaryName: null,
        });

        const invite = yield* db.callInvite.create({
          data: {
            callId: "counterparts-call-1",
            email: memberEmail,
            invitedById: BRUNO_MEMBER_ID,
            sentAt: FIRST_AT,
          },
        });

        yield* db.callParticipant.update({
          where: { id: "counterparts-call-1-guest-0" },
          data: { inviteId: invite.id },
        });
        yield* upsertCallCounterparts("counterparts-call-1");

        expect(yield* contactPeople).toStrictEqual([
          { email: memberEmail, person: { kind: "member", memberId: FABIA_MEMBER_ID } },
        ]);
      }).pipe(Effect.provide(withPersons())),
    { timeout: 60_000 },
  );
});
