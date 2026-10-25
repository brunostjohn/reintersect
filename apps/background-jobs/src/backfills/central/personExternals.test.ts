import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Persons, Voiceprints } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { seedCall } from "#calls/callTestFixtures";
import { PersonExternalsBackfill } from "./personExternals";
import { PERSON_EXTERNALS_PER_STEP, personExternalsOutcome } from "./personExternalsProcessing";

const CUTOFF = new Date("2030-01-01T00:00:00.000Z");
const CALL_AT = new Date("2026-09-01T10:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

const processRequest = (checkpoint: ProcessBackfillOptions["checkpoint"]) => ({
  scope: EVERYWHERE,
  cutoff: CUTOFF,
  parameters: {},
  target: {
    kind: "workspace",
    id: REINTERSECT_ORG_ID,
    workspaceIds: [REINTERSECT_ORG_ID],
    attributes: {},
  },
  checkpoint,
  itemId: createId(),
  runId: createId(),
});

const seedContacts = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.person.create({
    data: {
      id: "person-sam",
      organizationId: REINTERSECT_ORG_ID,
      kind: "external",
      name: "Sam Lee",
      normalizedName: "sam lee",
      email: "sam@northwind.test",
      domain: "northwind.test",
    },
  });
  yield* db.callCounterpartContact.createMany({
    data: [
      {
        id: "contact-sam",
        organizationId: REINTERSECT_ORG_ID,
        teamId: ALL_HANDS_TEAM_ID,
        email: "sam@northwind.test",
        name: "Sam",
        lastCallAt: CALL_AT,
      },
      {
        id: "contact-jo",
        organizationId: REINTERSECT_ORG_ID,
        teamId: ALL_HANDS_TEAM_ID,
        email: "jo@northwind.test",
        name: "Jo Park",
        lastCallAt: CALL_AT,
      },
    ],
  });
});

const GUEST_CALL_ID = "call-link-guests";

const guestRow = (id: string, email: string) => ({
  id,
  callId: GUEST_CALL_ID,
  kind: "guest" as const,
  identity: `guest:${id}`,
  guestName: "Guest",
  guestEmail: email,
});

const memberEmail = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.member.findUniqueOrThrow({
      where: { id: memberId },
      select: { user: { select: { email: true } } },
    }),
  ).pipe(Effect.map(({ user }) => user.email.toLowerCase()));

const contactRow = (id: string, email: string) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
  email,
  name: "Contact",
  lastCallAt: CALL_AT,
});

const seedMemberEmails = Effect.gen(function* () {
  const db = yield* PrismaService;

  const fabia = yield* memberEmail(FABIA_MEMBER_ID);
  const bruno = yield* memberEmail(BRUNO_MEMBER_ID);

  yield* seedCall({ callId: GUEST_CALL_ID });
  yield* db.callParticipant.createMany({
    data: [guestRow("guest-ada", "ada@northwind.test"), guestRow("guest-fabia", fabia)],
  });
  yield* db.callInvite.create({
    data: { callId: GUEST_CALL_ID, email: fabia, invitedById: BRUNO_MEMBER_ID, sentAt: CALL_AT },
  });
  yield* db.callCounterpartContact.createMany({
    data: [contactRow("contact-fabia", fabia), contactRow("contact-bruno", bruno)],
  });
});

const VoiceLayer = Persons.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Voiceprints.DefaultWithoutDependencies),
);

const withPersons = () =>
  VoiceLayer.pipe(
    Layer.provideMerge(Layer.mergeAll(S3TestLayer, createAllDbsLayer({ seed: true }))),
  );

const runAllPhases = Effect.iterate(
  { checkpoint: null as ProcessBackfillOptions["checkpoint"], outcomes: 0, last: null as unknown },
  {
    while: ({ checkpoint, outcomes }) => outcomes === 0 || (checkpoint !== null && outcomes < 10),
    body: ({ outcomes, checkpoint }) =>
      PersonExternalsBackfill.process(processRequest(checkpoint)).pipe(
        Effect.map((outcome) => ({
          checkpoint: outcome.status === "pending" ? outcome.checkpoint : null,
          outcomes: outcomes + 1,
          last: outcome,
        })),
      ),
  },
);

describe("PersonExternalsBackfill", () => {
  it.effect(
    "discovers the workspace with unlinked counterpart contacts",
    () =>
      Effect.gen(function* () {
        yield* seedContacts;

        const page = yield* PersonExternalsBackfill.discover({
          scope: EVERYWHERE,
          cutoff: CUTOFF,
          cursor: null,
          parameters: {},
        });

        const workspace = page.items.find(({ id }) => id === REINTERSECT_ORG_ID);

        expect(workspace?.attributes.missing).toBeGreaterThanOrEqual(2);
      }).pipe(Effect.provide(withPersons())),
    { timeout: 120_000 },
  );

  it.effect(
    "links contacts by email, reusing the Person that already has the email, and does it once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedContacts;

        const { last } = yield* runAllPhases;
        const contacts = yield* db.callCounterpartContact.findMany({
          where: { id: { in: ["contact-sam", "contact-jo"] } },
          orderBy: { id: "asc" },
          select: { id: true, personId: true, person: { select: { email: true, kind: true } } },
        });
        const rerun = yield* runAllPhases;

        expect(last).toMatchObject({ status: "succeeded" });
        expect(contacts).toEqual([
          {
            id: "contact-jo",
            personId: expect.any(String),
            person: { email: "jo@northwind.test", kind: "external" },
          },
          {
            id: "contact-sam",
            personId: "person-sam",
            person: { email: "sam@northwind.test", kind: "external" },
          },
        ]);
        expect(rerun.last).toEqual({ status: "skipped", reason: "already_complete" });
      }).pipe(Effect.provide(withPersons())),
    { timeout: 120_000 },
  );

  it.effect(
    "links guests' typed emails to external Persons only, and a member's email only from a sent invite",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMemberEmails;
        yield* runAllPhases;

        const guests = yield* db.callParticipant.findMany({
          where: { callId: GUEST_CALL_ID, id: { in: ["guest-ada", "guest-fabia"] } },
          orderBy: { id: "asc" },
          select: {
            id: true,
            enrollsVoice: true,
            person: { select: { email: true, kind: true } },
          },
        });
        const contacts = yield* db.callCounterpartContact.findMany({
          where: { id: { in: ["contact-fabia", "contact-bruno"] } },
          orderBy: { id: "asc" },
          select: { id: true, person: { select: { kind: true, memberId: true } } },
        });

        expect(guests).toEqual([
          {
            id: "guest-ada",
            enrollsVoice: false,
            person: { email: "ada@northwind.test", kind: "external" },
          },
          { id: "guest-fabia", enrollsVoice: false, person: null },
        ]);
        expect(contacts).toEqual([
          { id: "contact-bruno", person: null },
          { id: "contact-fabia", person: { kind: "member", memberId: FABIA_MEMBER_ID } },
        ]);
      }).pipe(Effect.provide(withPersons())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips when the runtime has no Persons service",
    () =>
      Effect.gen(function* () {
        yield* seedContacts;

        const outcome = yield* PersonExternalsBackfill.process(processRequest(null));

        expect(outcome).toEqual({ status: "skipped", reason: "persons_unavailable" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 120_000 },
  );

  it("walks guests, contacts and actors in order and pages a full step", () => {
    const fullStep = {
      ids: Array.from({ length: PERSON_EXTERNALS_PER_STEP }, (_, index) => `id-${index}`),
      linked: 3,
    };

    expect(
      personExternalsOutcome({ checkpoint: { phase: 0, after: null, linked: 0 }, step: fullStep }),
    ).toEqual({
      status: "pending",
      checkpoint: { phase: 0, after: `id-${PERSON_EXTERNALS_PER_STEP - 1}`, linked: 3 },
    });
    expect(
      personExternalsOutcome({
        checkpoint: { phase: 1, after: "id-9", linked: 3 },
        step: { ids: ["id-10"], linked: 1 },
      }),
    ).toEqual({ status: "pending", checkpoint: { phase: 2, after: null, linked: 4 } });
    expect(
      personExternalsOutcome({
        checkpoint: { phase: 2, after: null, linked: 4 },
        step: { ids: [], linked: 0 },
      }),
    ).toEqual({ status: "succeeded", metrics: { linked: 4 } });
  });
});
