import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { StoryScheduling } from "@reintersect/background-jobs/services/storyScheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Array, type Context, Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { CurrentPaid } from "#middleware/paid/definition";
import { StorySchedulerLive } from "#mutations/server/stories/scheduler";
import { BetterAuth } from "#services/index";
import { discordJoinUrl } from "./joinLink";
import { allowDiscordPeople, confirmDiscordPeople } from "./people";
import { discordAdmin, memoryRedisLayer, pglitePrismaLayer, seedDiscordImport } from "./testing";

const bulkInviteCalls = vi.hoisted(() => [] as { emails: readonly string[] }[]);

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
    bulkInviteMembersCore: (options: { emails: readonly string[] }) =>
      effect.Effect.sync(() => {
        bulkInviteCalls.push({ emails: options.emails });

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

const testLayer = () => {
  const redis = memoryRedisLayer();

  return Layer.mergeAll(
    pglitePrismaLayer(),
    AnalyticsTestLayer,
    BackgroundJobsTestLayer,
    redis,
    Layer.succeed(BetterAuth, {} as unknown as Context.Tag.Service<typeof BetterAuth>),
    StorySchedulerLive.pipe(
      Layer.provide(StoryScheduling.DefaultWithoutDependencies),
      Layer.provide(Layer.merge(BackgroundJobsTestLayer, redis)),
    ),
  );
};

const asAdmin = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provideService(CurrentPaid, discordAdmin), Effect.provide(testLayer()));

interface SeedPersonOptions {
  readonly importId: string;
  readonly sourceUserId: string;
  readonly isBot?: boolean;
  readonly matchedMemberId?: string;
  readonly suggestedMemberId?: string;
  readonly actorId?: string;
  readonly inviteDecision?: "invite" | "skip" | "existing" | "excluded";
}

const seedPerson = ({
  importId,
  sourceUserId,
  isBot = false,
  matchedMemberId,
  suggestedMemberId,
  actorId,
  inviteDecision = "skip",
}: SeedPersonOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImportPerson.create({
      data: {
        importId,
        sourceUserId,
        displayName: sourceUserId,
        username: sourceUserId.toLowerCase(),
        isBot,
        matchedMemberId,
        suggestedMemberId,
        actorId,
        inviteDecision,
        inviteStatus: matchedMemberId === undefined ? "notInvited" : "alreadyMember",
      },
    }),
  );

const textDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedOutsideMember = Effect.gen(function* () {
  const db = yield* PrismaService;

  const user = yield* db.user.create({
    data: { name: "Outsider", email: "outsider@discord-people.test", emailVerified: true },
  });

  return yield* db.member.create({
    data: { organizationId: SANDBOX_ORG_ID, userId: user.id, role: "member" },
  });
});

describe("confirmDiscordPeople", () => {
  it.effect("lets the chosen people join, emails typed addresses and skips the rest", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      bulkInviteCalls.length = 0;

      const chatImport = yield* seedDiscordImport({ wizardStep: "people" });
      const importId = chatImport.id;
      const ada = yield* seedPerson({ importId, sourceUserId: "D1" });
      const typed = yield* seedPerson({ importId, sourceUserId: "D2" });
      const taken = yield* seedPerson({ importId, sourceUserId: "D3" });
      const rest = yield* seedPerson({ importId, sourceUserId: "D4", inviteDecision: "invite" });
      const member = yield* seedPerson({
        importId,
        sourceUserId: "D5",
        matchedMemberId: AUSTIN_MEMBER_ID,
        inviteDecision: "existing",
      });
      const bot = yield* seedPerson({
        importId,
        sourceUserId: "B1",
        isBot: true,
        inviteDecision: "excluded",
      });

      const result = yield* confirmDiscordPeople({
        importId,
        allowPersonIds: [ada.id, member.id, bot.id],
        emails: [
          { personId: typed.id, email: " Typed@Acme.test " },
          { personId: taken.id, email: "taken@acme.test" },
          { personId: bot.id, email: "bot@acme.test" },
        ],
        memberMatches: [],
        dismissedSuggestionPersonIds: [],
        headers: Headers.empty,
      });

      const refreshed = yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } });
      const rows = yield* db.chatImportPerson.findMany({
        where: { importId },
        include: { contact: true },
      });
      const byId = new Map(rows.map((row) => [row.id, row]));

      expect(result).toStrictEqual({
        allowed: 3,
        invited: 1,
        alreadyMembers: 1,
        failures: [{ personId: taken.id, reason: "This person already has a pending invite" }],
        joinUrl: discordJoinUrl(refreshed.joinToken ?? ""),
      });
      expect(bulkInviteCalls).toStrictEqual([{ emails: ["typed@acme.test", "taken@acme.test"] }]);
      expect(byId.get(ada.id)).toMatchObject({
        inviteDecision: "invite",
        inviteStatus: "notInvited",
      });
      expect(byId.get(typed.id)).toMatchObject({
        inviteDecision: "invite",
        inviteStatus: "invited",
        invitationId: "inv_typed@acme.test",
        contact: { email: "typed@acme.test" },
      });
      expect(byId.get(taken.id)).toMatchObject({
        inviteDecision: "invite",
        inviteStatus: "failed",
      });
      expect(byId.get(rest.id)).toMatchObject({ inviteDecision: "skip" });
      expect(byId.get(member.id)).toMatchObject({ inviteDecision: "existing" });
      expect(byId.get(bot.id)).toMatchObject({ inviteDecision: "excluded", contact: null });
      expect(refreshed).toMatchObject({ wizardStep: "announce", invitedCount: 1 });
      expect(refreshed.joinToken).toMatch(/^[\w-]{32}$/);
      expect(refreshed.peopleConfirmedAt).toBeInstanceOf(Date);

      const captured = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_people_invited",
      );

      expect(captured.map(({ properties }) => properties)).toMatchObject([
        { import_id: importId, provider: "discord", invited: 3, matched_existing: 1, failed: 1 },
      ]);
    }).pipe(asAdmin),
  );

  it.effect("mints the join link once and moves an archive import straight to extras", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* seedDiscordImport({ source: "export", wizardStep: "people" });
      const ada = yield* seedPerson({ importId: chatImport.id, sourceUserId: "D1" });

      const first = yield* confirmDiscordPeople({
        importId: chatImport.id,
        allowPersonIds: [ada.id],
        emails: [],
        memberMatches: [],
        dismissedSuggestionPersonIds: [],
        headers: Headers.empty,
      });
      const second = yield* confirmDiscordPeople({
        importId: chatImport.id,
        allowPersonIds: [],
        emails: [],
        memberMatches: [],
        dismissedSuggestionPersonIds: [],
        headers: Headers.empty,
      });

      expect(second.joinUrl).toBe(first.joinUrl);
      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({ wizardStep: "extras" });
      expect(
        (yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: ada.id } })).inviteDecision,
      ).toBe("skip");
    }).pipe(asAdmin),
  );
});

describe("confirmDiscordPeople member matches", () => {
  it.effect("matches the people the admin picked and hands their posts over", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;
      const jobs = yield* BackgroundJobsTest;

      bulkInviteCalls.length = 0;

      const chatImport = yield* seedDiscordImport({ source: "export", wizardStep: "people" });
      const importId = chatImport.id;
      const actor = yield* db.actor.create({ data: { kind: "imported", displayName: "Fabia" } });
      const fabia = yield* seedPerson({
        importId,
        sourceUserId: "D1",
        actorId: actor.id,
        inviteDecision: "invite",
      });
      const ada = yield* seedPerson({ importId, sourceUserId: "D2" });
      const post = yield* db.teamMessageBoardPost.create({
        data: {
          title: textDocument("Launch"),
          content: textDocument("Kickoff"),
          teamId: ALL_HANDS_TEAM_ID,
          authorId: actor.id,
        },
      });
      const confirm = confirmDiscordPeople({
        importId,
        allowPersonIds: [fabia.id, ada.id],
        emails: [{ personId: fabia.id, email: "fabia@acme.test" }],
        memberMatches: [{ personId: fabia.id, memberId: FABIA_MEMBER_ID }],
        dismissedSuggestionPersonIds: [],
        headers: Headers.empty,
      });

      expect(yield* confirm).toMatchObject({
        allowed: 1,
        invited: 0,
        alreadyMembers: 1,
        failures: [],
      });
      expect(bulkInviteCalls).toStrictEqual([]);
      expect(
        yield* db.chatImportPerson.findUniqueOrThrow({
          where: { id: fabia.id },
          include: { contact: true },
        }),
      ).toMatchObject({
        matchedMemberId: FABIA_MEMBER_ID,
        matchedUserId: FABIA_USER_ID,
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
        contact: null,
      });
      expect(yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: ada.id } })).toMatchObject(
        { matchedMemberId: null, inviteDecision: "invite" },
      );
      expect(
        (yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: post.id } })).authorId,
      ).toBe(FABIA_MEMBER_ID);
      expect(
        Array.filter(
          yield* jobs.getScheduledJobs,
          ({ jobId }) => jobId === "index-chat-import-conversations",
        ),
      ).toMatchObject([{ payload: { postIds: [post.id] } }]);

      expect(yield* confirm).toMatchObject({ allowed: 1, alreadyMembers: 1 });

      const captured = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_people_invited",
      );

      expect(captured[0]?.properties).toMatchObject({
        import_id: importId,
        invited: 1,
        matched_existing: 1,
        matched_by_admin: 1,
      });
    }).pipe(asAdmin),
  );

  it.effect("refuses a match the admin cannot make and changes nothing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* seedDiscordImport({ wizardStep: "people" });
      const importId = chatImport.id;
      const ada = yield* seedPerson({ importId, sourceUserId: "D1" });
      const grace = yield* seedPerson({ importId, sourceUserId: "D2" });
      const matched = yield* seedPerson({
        importId,
        sourceUserId: "D3",
        matchedMemberId: AUSTIN_MEMBER_ID,
        inviteDecision: "existing",
      });
      const bot = yield* seedPerson({
        importId,
        sourceUserId: "B1",
        isBot: true,
        inviteDecision: "excluded",
      });
      const outsider = yield* seedOutsideMember;
      const attempts = [
        [{ personId: bot.id, memberId: FABIA_MEMBER_ID }],
        [{ personId: matched.id, memberId: FABIA_MEMBER_ID }],
        [{ personId: "missing", memberId: FABIA_MEMBER_ID }],
        [{ personId: ada.id, memberId: outsider.id }],
        [{ personId: ada.id, memberId: AUSTIN_MEMBER_ID }],
        [
          { personId: ada.id, memberId: FABIA_MEMBER_ID },
          { personId: grace.id, memberId: FABIA_MEMBER_ID },
        ],
        [
          { personId: ada.id, memberId: FABIA_MEMBER_ID },
          { personId: bot.id, memberId: BRUNO_MEMBER_ID },
        ],
      ];

      const exits = yield* Effect.forEach(attempts, (memberMatches) =>
        Effect.exit(
          confirmDiscordPeople({
            importId,
            allowPersonIds: [],
            emails: [],
            memberMatches,
            dismissedSuggestionPersonIds: [],
            headers: Headers.empty,
          }),
        ),
      );

      expect(exits).toStrictEqual(
        Array.map(attempts, () =>
          Exit.fail(new ChatImportStateError({ expected: "matchable person" })),
        ),
      );
      expect(
        yield* db.chatImportPerson.count({
          where: { importId, id: { in: [ada.id, grace.id] }, matchedMemberId: { not: null } },
        }),
      ).toBe(0);
      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).peopleConfirmedAt,
      ).toBeNull();
    }).pipe(asAdmin),
  );
});

describe("confirmDiscordPeople suggested matches", () => {
  it.effect("links accepted suggestions, clears dismissed ones and keeps pending ones", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      bulkInviteCalls.length = 0;

      const chatImport = yield* seedDiscordImport({ wizardStep: "people" });
      const importId = chatImport.id;
      const maya = yield* seedPerson({
        importId,
        sourceUserId: "D1",
        suggestedMemberId: FABIA_MEMBER_ID,
      });
      const zed = yield* seedPerson({
        importId,
        sourceUserId: "D2",
        suggestedMemberId: BRUNO_MEMBER_ID,
      });
      const ada = yield* seedPerson({
        importId,
        sourceUserId: "D3",
        suggestedMemberId: AUSTIN_MEMBER_ID,
      });

      const result = yield* confirmDiscordPeople({
        importId,
        allowPersonIds: [maya.id, zed.id, ada.id],
        emails: [],
        memberMatches: [{ personId: maya.id, memberId: FABIA_MEMBER_ID }],
        dismissedSuggestionPersonIds: [zed.id, zed.id],
        headers: Headers.empty,
      });
      const rows = yield* db.chatImportPerson.findMany({ where: { importId } });
      const byId = new Map(rows.map((row) => [row.id, row]));

      expect(result).toMatchObject({ allowed: 2, invited: 0, alreadyMembers: 1 });
      expect(bulkInviteCalls).toStrictEqual([]);
      expect(byId.get(maya.id)).toMatchObject({
        matchedMemberId: FABIA_MEMBER_ID,
        matchedUserId: FABIA_USER_ID,
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
      });
      expect(byId.get(zed.id)).toMatchObject({
        suggestedMemberId: null,
        matchedMemberId: null,
        inviteDecision: "invite",
      });
      expect(byId.get(ada.id)).toMatchObject({
        suggestedMemberId: AUSTIN_MEMBER_ID,
        matchedMemberId: null,
        inviteDecision: "invite",
      });

      const captured = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_people_invited",
      );

      expect(captured.map(({ properties }) => properties)).toMatchObject([
        {
          import_id: importId,
          provider: "discord",
          matched_by_admin: 1,
          suggested_matches: 3,
          suggestions_accepted: 1,
          suggestions_dismissed: 1,
        },
      ]);
    }).pipe(asAdmin),
  );

  it.effect("refuses to dismiss someone outside the import and changes nothing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* seedDiscordImport({ wizardStep: "people" });
      const importId = chatImport.id;
      const maya = yield* seedPerson({
        importId,
        sourceUserId: "D1",
        suggestedMemberId: FABIA_MEMBER_ID,
      });
      const zed = yield* seedPerson({
        importId,
        sourceUserId: "D2",
        suggestedMemberId: BRUNO_MEMBER_ID,
      });

      const exit = yield* Effect.exit(
        confirmDiscordPeople({
          importId,
          allowPersonIds: [],
          emails: [],
          memberMatches: [{ personId: maya.id, memberId: FABIA_MEMBER_ID }],
          dismissedSuggestionPersonIds: [zed.id, "missing"],
          headers: Headers.empty,
        }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(new ChatImportStateError({ expected: "suggested person" })),
      );
      expect(yield* db.chatImportPerson.findMany({ where: { importId } })).toMatchObject(
        expect.arrayContaining([
          expect.objectContaining({ id: maya.id, matchedMemberId: null }),
          expect.objectContaining({ id: zed.id, suggestedMemberId: BRUNO_MEMBER_ID }),
        ]),
      );
      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).peopleConfirmedAt,
      ).toBeNull();
    }).pipe(asAdmin),
  );
});

describe("allowDiscordPeople", () => {
  it.effect("lets more people join a finished import without touching bots or members", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* seedDiscordImport({
        status: "completed",
        activeOrganizationId: null,
        wizardStep: "done",
      });
      const late = yield* seedPerson({ importId: chatImport.id, sourceUserId: "D1" });
      const bot = yield* seedPerson({
        importId: chatImport.id,
        sourceUserId: "B1",
        isBot: true,
        inviteDecision: "excluded",
      });

      const result = yield* allowDiscordPeople({
        importId: chatImport.id,
        personIds: [late.id, bot.id],
      });
      const refreshed = yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } });

      expect(result).toStrictEqual({
        allowed: 1,
        joinUrl: discordJoinUrl(refreshed.joinToken ?? ""),
      });
      expect(
        (yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: late.id } })).inviteDecision,
      ).toBe("invite");
      expect(
        (yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: bot.id } })).inviteDecision,
      ).toBe("excluded");
    }).pipe(asAdmin),
  );
});
