import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { type PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { RedisClientService } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Array, type Context, Effect, Layer, TestClock } from "effect";
import { vi } from "vitest";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "#__test__/index";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { BetterAuth } from "#services/index";
import { inviteSlackPeople, SLACK_INVITE_CHUNK_SIZE } from "./people";

const SCALE_INVITEES = 3000;

const prismaOperations: string[] = [];

const bulkInviteCalls = vi.hoisted(
  () => [] as { emails: readonly string[]; landingPath?: string }[],
);

vi.mock("#services/index", async () => {
  const effect = await import("effect");

  class BetterAuthTestTag extends effect.Context.Tag("BetterAuthTestTag")<
    BetterAuthTestTag,
    unknown
  >() {}

  return { BetterAuth: BetterAuthTestTag };
});

vi.mock("#routes/member", async () => {
  const effect = await import("effect");

  return {
    bulkInviteMembersCore: (options: { emails: readonly string[]; landingPath?: string }) =>
      effect.Effect.sync(() => {
        bulkInviteCalls.push({ emails: options.emails, landingPath: options.landingPath });

        return {
          invitations: options.emails
            .filter((email) => email !== "taken@acme.test")
            .map((email) => ({ id: `inv_${email}`, email })),
          failures: options.emails
            .filter((email) => email === "taken@acme.test")
            .map((email) => ({ email, reason: "This person already has a pending invite" })),
        };
      }),
  };
});

const paid = new Paid({
  paid: true,
  org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
  member: {
    id: AUSTIN_MEMBER_ID,
    role: "owner",
    userId: AUSTIN_USER_ID,
    organizationId: REINTERSECT_ORG_ID,
    createdAt: new Date(0),
  },
  session: { userId: AUSTIN_USER_ID, activeOrganizationId: REINTERSECT_ORG_ID },
  user: { id: AUSTIN_USER_ID, email: "austin@example.com" },
});

const countedPrismaClientLayer = Layer.effect(
  PrismaClientService,
  Effect.map(
    PrismaClientService,
    (client) =>
      client.$extends({
        query: {
          $allOperations: ({ model, operation, args, query }) => {
            prismaOperations.push(`${model ?? "$raw"}.${operation}`);

            return query(args);
          },
        },
      }) as unknown as PrismaClient,
  ),
).pipe(
  Layer.provide(
    createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(true))),
  ),
);

const testLayer = Layer.mergeAll(
  PrismaService.Default.pipe(Layer.provide(countedPrismaClientLayer)),
  AnalyticsTestLayer,
  BackgroundJobsTestLayer,
  Layer.succeed(BetterAuth, {} as unknown as Context.Tag.Service<typeof BetterAuth>),
  Layer.succeed(
    RedisClientService,
    {} as unknown as Context.Tag.Service<typeof RedisClientService>,
  ),
);

interface SeedPersonOptions {
  readonly importId: string;
  readonly slackUserId: string;
  readonly email: string | null;
  readonly isBot?: boolean;
  readonly matchedMemberId?: string;
  readonly inviteDecision?: "invite" | "skip" | "existing" | "excluded";
}

const seedPerson = Effect.fn("test.seedPerson")(function* ({
  importId,
  slackUserId,
  email,
  isBot = false,
  matchedMemberId,
  inviteDecision = "invite",
}: SeedPersonOptions) {
  const db = yield* PrismaService;

  return yield* db.slackImportPerson.create({
    data: {
      importId,
      slackUserId,
      displayName: slackUserId,
      isBot,
      matchedMemberId,
      inviteDecision,
      inviteStatus: matchedMemberId === undefined ? "notInvited" : "alreadyMember",
      contact: { create: { email } },
    },
  });
});

describe("inviteSlackPeople", () => {
  it.effect("invites the selected people and records every outcome", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      bulkInviteCalls.length = 0;

      const slackImport = yield* db.slackImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          source: "oauth",
          wizardStep: "people",
        },
      });
      const importId = slackImport.id;
      const ada = yield* seedPerson({ importId, slackUserId: "U1", email: "ADA@acme.test " });
      const taken = yield* seedPerson({ importId, slackUserId: "U2", email: "taken@acme.test" });
      const noEmail = yield* seedPerson({ importId, slackUserId: "U3", email: null });
      const unselected = yield* seedPerson({ importId, slackUserId: "U4", email: "u4@acme.test" });
      const member = yield* seedPerson({
        importId,
        slackUserId: "U5",
        email: "austin@reintersect.com",
        matchedMemberId: AUSTIN_MEMBER_ID,
        inviteDecision: "existing",
      });
      const bot = yield* seedPerson({
        importId,
        slackUserId: "B1",
        email: "bot@acme.test",
        isBot: true,
      });

      const result = yield* inviteSlackPeople({
        importId,
        personIds: [ada.id, taken.id, noEmail.id, member.id, bot.id],
        headers: Headers.empty,
      });

      expect(result).toStrictEqual({
        invited: 1,
        alreadyMembers: 1,
        failures: [{ personId: taken.id, reason: "This person already has a pending invite" }],
      });
      expect(bulkInviteCalls).toStrictEqual([
        { emails: ["ada@acme.test", "taken@acme.test"], landingPath: "/" },
      ]);

      const rows = yield* db.slackImportPerson.findMany({ where: { importId } });
      const byId = new Map(rows.map((row) => [row.id, row]));

      expect(byId.get(ada.id)).toMatchObject({
        inviteDecision: "invite",
        inviteStatus: "invited",
        invitationId: "inv_ada@acme.test",
      });
      expect(byId.get(ada.id)?.invitedAt).not.toBeNull();
      expect(byId.get(taken.id)).toMatchObject({ inviteStatus: "failed", invitationId: null });
      expect(byId.get(noEmail.id)).toMatchObject({ inviteStatus: "notInvited" });
      expect(byId.get(unselected.id)).toMatchObject({ inviteDecision: "skip" });
      expect(byId.get(member.id)).toMatchObject({
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
      });
      expect(byId.get(bot.id)).toMatchObject({ inviteStatus: "notInvited" });

      const updated = yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } });

      expect(updated).toMatchObject({ invitedCount: 1, wizardStep: "announce" });
      expect(updated.peopleConfirmedAt).not.toBeNull();

      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_people_invited",
      );

      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        import_id: importId,
        invited: 1,
        matched_existing: 1,
        failed: 1,
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer)),
  );

  it.effect("keeps a later wizard step when invites are sent again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      bulkInviteCalls.length = 0;

      const slackImport = yield* db.slackImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          source: "oauth",
          wizardStep: "extras",
        },
      });
      const importId = slackImport.id;
      const ada = yield* seedPerson({ importId, slackUserId: "U1", email: "ada@acme.test" });

      yield* inviteSlackPeople({ importId, personIds: [ada.id], headers: Headers.empty });

      expect(yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        invitedCount: 1,
        wizardStep: "extras",
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer)),
  );

  it.effect("does not invite anyone twice when the step is confirmed again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      bulkInviteCalls.length = 0;

      const slackImport = yield* db.slackImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          source: "oauth",
          wizardStep: "people",
        },
      });
      const importId = slackImport.id;
      const ada = yield* seedPerson({ importId, slackUserId: "U1", email: "ada@acme.test" });

      yield* inviteSlackPeople({ importId, personIds: [ada.id], headers: Headers.empty });

      const again = yield* inviteSlackPeople({
        importId,
        personIds: [ada.id],
        headers: Headers.empty,
      });

      expect(again).toStrictEqual({ invited: 0, alreadyMembers: 0, failures: [] });
      expect(bulkInviteCalls).toStrictEqual([{ emails: ["ada@acme.test"], landingPath: "/" }]);
      expect(yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        invitedCount: 1,
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer)),
  );

  it.effect("adopts the live invitation an interrupted earlier confirmation created", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      bulkInviteCalls.length = 0;

      yield* TestClock.setTime(Date.parse("2026-10-01T00:00:00.000Z"));

      const slackImport = yield* db.slackImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          source: "oauth",
          wizardStep: "people",
        },
      });
      const importId = slackImport.id;
      const ada = yield* seedPerson({ importId, slackUserId: "U1", email: "ada@acme.test" });
      const grace = yield* seedPerson({ importId, slackUserId: "U2", email: "grace@acme.test" });
      const live = yield* db.invitation.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          email: "ada@acme.test",
          status: "pending",
          expiresAt: new Date("2026-10-08T00:00:00.000Z"),
          inviterId: AUSTIN_USER_ID,
        },
      });

      yield* db.invitation.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          email: "grace@acme.test",
          status: "pending",
          expiresAt: new Date("2026-09-30T00:00:00.000Z"),
          inviterId: AUSTIN_USER_ID,
        },
      });

      const result = yield* inviteSlackPeople({
        importId,
        personIds: [ada.id, grace.id],
        headers: Headers.empty,
      });

      expect(result).toStrictEqual({ invited: 2, alreadyMembers: 0, failures: [] });
      expect(bulkInviteCalls).toStrictEqual([{ emails: ["grace@acme.test"], landingPath: "/" }]);
      expect(
        yield* db.slackImportPerson.findUniqueOrThrow({ where: { id: ada.id } }),
      ).toMatchObject({
        inviteStatus: "invited",
        invitationId: live.id,
        invitedAt: new Date("2026-10-01T00:00:00.000Z"),
      });
      expect(
        yield* db.slackImportPerson.findUniqueOrThrow({ where: { id: grace.id } }),
      ).toMatchObject({ inviteStatus: "invited", invitationId: "inv_grace@acme.test" });
      expect(yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        invitedCount: 2,
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer)),
  );

  it.effect("records thousands of invitations in a constant number of statements", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      bulkInviteCalls.length = 0;

      const slackImport = yield* db.slackImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          source: "oauth",
          wizardStep: "people",
        },
      });
      const importId = slackImport.id;
      const personIds = Array.makeBy(SCALE_INVITEES, (index) => `sip_scale_${index}`);

      yield* db.slackImportPerson.createMany({
        data: Array.map(personIds, (id, index) => ({
          id,
          importId,
          slackUserId: `U${index}`,
          displayName: `Person ${index}`,
        })),
      });
      yield* db.slackImportPersonContact.createMany({
        data: Array.map(personIds, (personId, index) => ({
          personId,
          email: `person${index}@acme.test`,
        })),
      });

      prismaOperations.length = 0;

      const result = yield* inviteSlackPeople({ importId, personIds, headers: Headers.empty });

      expect(result).toStrictEqual({ invited: SCALE_INVITEES, alreadyMembers: 0, failures: [] });
      expect(bulkInviteCalls).toHaveLength(SCALE_INVITEES / SLACK_INVITE_CHUNK_SIZE);
      expect(prismaOperations).toStrictEqual([
        "SlackImport.findFirst",
        "SlackImportPerson.findMany",
        "Invitation.findMany",
        "$raw.$executeRaw",
        "SlackImportPerson.updateMany",
        "SlackImportPerson.updateMany",
        "SlackImportPerson.count",
        "SlackImport.update",
        "SlackImport.updateMany",
      ]);
      expect(
        yield* db.slackImportPerson.count({
          where: { importId, inviteStatus: "invited", invitationId: { startsWith: "inv_" } },
        }),
      ).toBe(SCALE_INVITEES);
      expect(yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        invitedCount: SCALE_INVITEES,
        wizardStep: "announce",
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer)),
  );
});
