import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { StoryScheduling } from "@reintersect/background-jobs/services/storyScheduling";
import { BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { type PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { AnalyticsTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { Array, type Context, Effect, Exit, Layer, TestClock } from "effect";
import { vi } from "vitest";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { StorySchedulerLive } from "#mutations/server/stories/scheduler";
import { BetterAuth } from "#services/index";
import { CHAT_IMPORT_INVITE_CHUNK_SIZE, inviteChatImportPeople } from "./people";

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

const unusedRedisLayer = Layer.succeed(
  RedisClientService,
  {} as unknown as Context.Tag.Service<typeof RedisClientService>,
);

const testLayer = Layer.mergeAll(
  PrismaService.Default.pipe(Layer.provide(countedPrismaClientLayer)),
  AnalyticsTestLayer,
  BackgroundJobsTestLayer,
  Layer.succeed(BetterAuth, {} as unknown as Context.Tag.Service<typeof BetterAuth>),
  unusedRedisLayer,
  StorySchedulerLive.pipe(
    Layer.provide(StoryScheduling.DefaultWithoutDependencies),
    Layer.provide(Layer.merge(BackgroundJobsTestLayer, unusedRedisLayer)),
  ),
);

interface SeedPersonOptions {
  readonly importId: string;
  readonly sourceUserId: string;
  readonly email: string | null;
  readonly isBot?: boolean;
  readonly matchedMemberId?: string;
  readonly suggestedMemberId?: string;
  readonly inviteDecision?: "invite" | "skip" | "existing" | "excluded";
}

const seedSlackImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.chatImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "oauth",
      wizardStep: "people",
    },
  });
});

const seedPerson = Effect.fn("test.seedPerson")(function* ({
  importId,
  sourceUserId,
  email,
  isBot = false,
  matchedMemberId,
  suggestedMemberId,
  inviteDecision = "invite",
}: SeedPersonOptions) {
  const db = yield* PrismaService;

  return yield* db.chatImportPerson.create({
    data: {
      importId,
      sourceUserId,
      displayName: sourceUserId,
      isBot,
      matchedMemberId,
      suggestedMemberId,
      inviteDecision,
      inviteStatus: matchedMemberId === undefined ? "notInvited" : "alreadyMember",
      contact: { create: { email } },
    },
  });
});

describe("inviteChatImportPeople", () => {
  it.effect("invites the selected people and records every outcome", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      bulkInviteCalls.length = 0;

      const chatImport = yield* db.chatImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          provider: "slack",
          source: "oauth",
          wizardStep: "people",
        },
      });
      const importId = chatImport.id;
      const ada = yield* seedPerson({ importId, sourceUserId: "U1", email: "ADA@acme.test " });
      const taken = yield* seedPerson({ importId, sourceUserId: "U2", email: "taken@acme.test" });
      const noEmail = yield* seedPerson({ importId, sourceUserId: "U3", email: null });
      const unselected = yield* seedPerson({ importId, sourceUserId: "U4", email: "u4@acme.test" });
      const member = yield* seedPerson({
        importId,
        sourceUserId: "U5",
        email: "austin@reintersect.com",
        matchedMemberId: AUSTIN_MEMBER_ID,
        inviteDecision: "existing",
      });
      const bot = yield* seedPerson({
        importId,
        sourceUserId: "B1",
        email: "bot@acme.test",
        isBot: true,
      });

      const result = yield* inviteChatImportPeople({
        importId,
        personIds: [ada.id, taken.id, noEmail.id, member.id, bot.id],
        memberMatches: [],
        dismissedSuggestionPersonIds: [],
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

      const rows = yield* db.chatImportPerson.findMany({ where: { importId } });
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

      const updated = yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } });

      expect(updated).toMatchObject({ invitedCount: 1, wizardStep: "announce" });
      expect(updated.peopleConfirmedAt).not.toBeNull();

      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_people_invited",
      );

      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        import_id: importId,
        provider: "slack",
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

      const chatImport = yield* db.chatImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          provider: "slack",
          source: "oauth",
          wizardStep: "extras",
        },
      });
      const importId = chatImport.id;
      const ada = yield* seedPerson({ importId, sourceUserId: "U1", email: "ada@acme.test" });

      yield* inviteChatImportPeople({
        importId,
        personIds: [ada.id],
        memberMatches: [],
        dismissedSuggestionPersonIds: [],
        headers: Headers.empty,
      });

      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        invitedCount: 1,
        wizardStep: "extras",
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer)),
  );

  it.effect("does not invite anyone twice when the step is confirmed again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      bulkInviteCalls.length = 0;

      const chatImport = yield* db.chatImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          provider: "slack",
          source: "oauth",
          wizardStep: "people",
        },
      });
      const importId = chatImport.id;
      const ada = yield* seedPerson({ importId, sourceUserId: "U1", email: "ada@acme.test" });

      yield* inviteChatImportPeople({
        importId,
        personIds: [ada.id],
        memberMatches: [],
        dismissedSuggestionPersonIds: [],
        headers: Headers.empty,
      });

      const again = yield* inviteChatImportPeople({
        importId,
        personIds: [ada.id],
        memberMatches: [],
        dismissedSuggestionPersonIds: [],
        headers: Headers.empty,
      });

      expect(again).toStrictEqual({ invited: 0, alreadyMembers: 0, failures: [] });
      expect(bulkInviteCalls).toStrictEqual([{ emails: ["ada@acme.test"], landingPath: "/" }]);
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        invitedCount: 1,
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer)),
  );

  it.effect("adopts the live invitation an interrupted earlier confirmation created", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      bulkInviteCalls.length = 0;

      yield* TestClock.setTime(Date.parse("2026-10-01T00:00:00.000Z"));

      const chatImport = yield* db.chatImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          provider: "slack",
          source: "oauth",
          wizardStep: "people",
        },
      });
      const importId = chatImport.id;
      const ada = yield* seedPerson({ importId, sourceUserId: "U1", email: "ada@acme.test" });
      const grace = yield* seedPerson({ importId, sourceUserId: "U2", email: "grace@acme.test" });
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

      const result = yield* inviteChatImportPeople({
        importId,
        personIds: [ada.id, grace.id],
        memberMatches: [],
        dismissedSuggestionPersonIds: [],
        headers: Headers.empty,
      });

      expect(result).toStrictEqual({ invited: 2, alreadyMembers: 0, failures: [] });
      expect(bulkInviteCalls).toStrictEqual([{ emails: ["grace@acme.test"], landingPath: "/" }]);
      expect(yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: ada.id } })).toMatchObject(
        {
          inviteStatus: "invited",
          invitationId: live.id,
          invitedAt: new Date("2026-10-01T00:00:00.000Z"),
        },
      );
      expect(
        yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: grace.id } }),
      ).toMatchObject({ inviteStatus: "invited", invitationId: "inv_grace@acme.test" });
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        invitedCount: 2,
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer)),
  );

  it.effect("records thousands of invitations in a constant number of statements", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      bulkInviteCalls.length = 0;

      const chatImport = yield* db.chatImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          provider: "slack",
          source: "oauth",
          wizardStep: "people",
        },
      });
      const importId = chatImport.id;
      const personIds = Array.makeBy(SCALE_INVITEES, (index) => `sip_scale_${index}`);

      yield* db.chatImportPerson.createMany({
        data: Array.map(personIds, (id, index) => ({
          id,
          importId,
          sourceUserId: `U${index}`,
          displayName: `Person ${index}`,
        })),
      });
      yield* db.chatImportPersonContact.createMany({
        data: Array.map(personIds, (personId, index) => ({
          personId,
          email: `person${index}@acme.test`,
        })),
      });

      prismaOperations.length = 0;

      const result = yield* inviteChatImportPeople({
        importId,
        personIds,
        memberMatches: [],
        dismissedSuggestionPersonIds: [],
        headers: Headers.empty,
      });

      expect(result).toStrictEqual({ invited: SCALE_INVITEES, alreadyMembers: 0, failures: [] });
      expect(bulkInviteCalls).toHaveLength(SCALE_INVITEES / CHAT_IMPORT_INVITE_CHUNK_SIZE);
      expect(prismaOperations).toStrictEqual([
        "ChatImport.findFirst",
        "ChatImportPerson.findMany",
        "Invitation.findMany",
        "$raw.$executeRaw",
        "ChatImportPerson.updateMany",
        "ChatImportPerson.updateMany",
        "ChatImportPerson.count",
        "ChatImport.update",
        "ChatImport.updateMany",
      ]);
      expect(
        yield* db.chatImportPerson.count({
          where: { importId, inviteStatus: "invited", invitationId: { startsWith: "inv_" } },
        }),
      ).toBe(SCALE_INVITEES);
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        invitedCount: SCALE_INVITEES,
        wizardStep: "announce",
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer)),
  );
});

describe("inviteChatImportPeople member matches and suggestions", () => {
  it.effect("claims matches before invites, never invites them and clears dismissals", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      bulkInviteCalls.length = 0;

      const { id: importId } = yield* seedSlackImport;
      const maya = yield* seedPerson({
        importId,
        sourceUserId: "U1",
        email: "maya.personal@gmail.test",
        suggestedMemberId: FABIA_MEMBER_ID,
      });
      const grace = yield* seedPerson({ importId, sourceUserId: "U2", email: "grace@acme.test" });
      const zed = yield* seedPerson({
        importId,
        sourceUserId: "U3",
        email: "zed@acme.test",
        suggestedMemberId: BRUNO_MEMBER_ID,
      });
      const ada = yield* seedPerson({
        importId,
        sourceUserId: "U4",
        email: "ada@acme.test",
        suggestedMemberId: AUSTIN_MEMBER_ID,
      });

      const result = yield* inviteChatImportPeople({
        importId,
        personIds: [maya.id, grace.id, zed.id],
        memberMatches: [
          { personId: maya.id, memberId: FABIA_MEMBER_ID },
          { personId: grace.id, memberId: BRUNO_MEMBER_ID },
        ],
        dismissedSuggestionPersonIds: [zed.id],
        headers: Headers.empty,
      });
      const rows = yield* db.chatImportPerson.findMany({ where: { importId } });
      const byId = new Map(rows.map((row) => [row.id, row]));

      expect(result).toStrictEqual({ invited: 1, alreadyMembers: 2, failures: [] });
      expect(bulkInviteCalls).toStrictEqual([{ emails: ["zed@acme.test"], landingPath: "/" }]);
      expect(byId.get(maya.id)).toMatchObject({
        matchedMemberId: FABIA_MEMBER_ID,
        matchedUserId: FABIA_USER_ID,
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
        invitationId: null,
      });
      expect(byId.get(grace.id)).toMatchObject({
        matchedMemberId: BRUNO_MEMBER_ID,
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
      });
      expect(byId.get(zed.id)).toMatchObject({
        suggestedMemberId: null,
        inviteDecision: "invite",
        inviteStatus: "invited",
      });
      expect(byId.get(ada.id)).toMatchObject({
        suggestedMemberId: AUSTIN_MEMBER_ID,
        matchedMemberId: null,
        inviteDecision: "skip",
      });

      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_people_invited",
      );

      expect(events.map(({ properties }) => properties)).toMatchObject([
        {
          import_id: importId,
          provider: "slack",
          invited: 1,
          matched_existing: 2,
          matched_by_admin: 2,
          suggested_matches: 3,
          suggestions_accepted: 1,
          suggestions_dismissed: 1,
          failed: 0,
        },
      ]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer)),
  );

  it.effect(
    "adds a hand-matched member to the private circles their channels entitle them to",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        bulkInviteCalls.length = 0;

        const { id: importId } = yield* seedSlackImport;
        const maya = yield* seedPerson({ importId, sourceUserId: "U1", email: "maya@acme.test" });
        const team = yield* db.team.create({
          data: {
            name: "Leads",
            emoji: "🔒",
            slug: "people-match-leads",
            orgId: REINTERSECT_ORG_ID,
            visibility: "private",
          },
        });

        yield* db.chatImportGroup.create({
          data: {
            importId,
            name: "Leads",
            emoji: "🔒",
            position: 0,
            confirmed: true,
            teamId: team.id,
            createSlug: "leads",
            channels: {
              create: {
                importId,
                sourceChannelId: "C_LEADS",
                name: "leads",
                isPrivate: true,
                memberSourceIds: ["U1"],
              },
            },
          },
        });
        yield* inviteChatImportPeople({
          importId,
          personIds: [],
          memberMatches: [{ personId: maya.id, memberId: FABIA_MEMBER_ID }],
          dismissedSuggestionPersonIds: [],
          headers: Headers.empty,
        });

        expect(
          yield* db.teamMember.count({ where: { teamId: team.id, memberId: FABIA_MEMBER_ID } }),
        ).toBe(1);
      }).pipe(
        Effect.provideService(CurrentPaid, paid),
        Effect.provide(Layer.merge(testLayer, RedisTestLayer)),
      ),
  );

  it.effect("refuses an unknown dismissal or match before inviting anyone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      bulkInviteCalls.length = 0;

      const { id: importId } = yield* seedSlackImport;
      const maya = yield* seedPerson({
        importId,
        sourceUserId: "U1",
        email: "maya@acme.test",
        suggestedMemberId: FABIA_MEMBER_ID,
      });
      const bot = yield* seedPerson({
        importId,
        sourceUserId: "B1",
        email: null,
        isBot: true,
        inviteDecision: "excluded",
      });
      const attempts = [
        { memberMatches: [], dismissedSuggestionPersonIds: [maya.id, "missing"] },
        {
          memberMatches: [{ personId: bot.id, memberId: FABIA_MEMBER_ID }],
          dismissedSuggestionPersonIds: [],
        },
        {
          memberMatches: [{ personId: maya.id, memberId: FABIA_MEMBER_ID }],
          dismissedSuggestionPersonIds: ["missing"],
        },
      ];

      const exits = yield* Effect.forEach(attempts, (attempt) =>
        Effect.exit(
          inviteChatImportPeople({
            importId,
            personIds: [maya.id],
            ...attempt,
            headers: Headers.empty,
          }),
        ),
      );

      expect(exits).toStrictEqual([
        Exit.fail(new ChatImportStateError({ expected: "suggested person" })),
        Exit.fail(new ChatImportStateError({ expected: "matchable person" })),
        Exit.fail(new ChatImportStateError({ expected: "suggested person" })),
      ]);
      expect(bulkInviteCalls).toStrictEqual([]);
      expect(
        yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: maya.id } }),
      ).toMatchObject({
        matchedMemberId: null,
        suggestedMemberId: FABIA_MEMBER_ID,
        inviteStatus: "notInvited",
      });
      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).peopleConfirmedAt,
      ).toBeNull();
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer)),
  );
});
