import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { brunoContext, createAllDbsLayer, fabiaContext, runZQL } from "#__test__/index";
import { chatImportQueries } from "#queries/chatImports";

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

interface SeedImportOptions {
  organizationId: string;
  createdAt: Date;
  provider?: "slack" | "discord";
  status?: "active" | "completed" | "cancelled" | "failed";
  dismissedAt?: Date;
}

const seedImport = ({
  organizationId,
  createdAt,
  provider = "slack",
  status = "active",
  dismissedAt,
}: SeedImportOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.chatImport.create({
      data: {
        organizationId,
        activeOrganizationId: status === "active" ? organizationId : null,
        provider,
        source: "oauth",
        status,
        createdAt,
        dismissedAt,
      },
    });
  });

describe("chatImportQueries.current", () => {
  it.effect("returns the newest undismissed import with ordered groups and channels", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date("2026-09-01T00:00:00Z"),
        status: "completed",
      });
      yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date("2026-09-10T00:00:00Z"),
        status: "cancelled",
      });
      yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date("2026-09-11T00:00:00Z"),
        status: "failed",
        dismissedAt: new Date("2026-09-12T00:00:00Z"),
      });
      const current = yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date("2026-09-05T00:00:00Z"),
      });
      const elsewhere = yield* seedImport({
        organizationId: SANDBOX_ORG_ID,
        createdAt: new Date("2026-09-20T00:00:00Z"),
      });
      const second = yield* db.chatImportGroup.create({
        data: { importId: current.id, name: "Second", emoji: "🌱", position: 1 },
      });
      const first = yield* db.chatImportGroup.create({
        data: { importId: current.id, name: "First", emoji: "🌊", position: 0 },
      });
      yield* db.chatImportChannel.createMany({
        data: [
          {
            importId: current.id,
            sourceChannelId: "C2",
            name: "beta",
            groupId: first.id,
            sharedWithTeamIds: ["TPARTNER"],
            reconnectAfterImport: true,
            connectInvitePostedAt: new Date("2026-09-06T00:00:00Z"),
          },
          { importId: current.id, sourceChannelId: "C1", name: "alpha", groupId: first.id },
          {
            importId: current.id,
            sourceChannelId: "C3",
            name: "random",
            decision: "skip",
            skipReason: "private",
          },
        ],
      });
      yield* db.chatImportExportPart.create({
        data: {
          importId: current.id,
          objectKey: `slack-import/${current.id}/part-1.zip`,
          fileName: "export.zip",
          sizeBytes: 1024,
        },
      });
      yield* db.chatImportSharedTeam.createMany({
        data: [
          { importId: current.id, sourceWorkspaceId: "TPARTNER", name: "Partner", iconUrl: null },
          { importId: current.id, sourceWorkspaceId: "TAGENCY", name: null, iconUrl: null },
          { importId: elsewhere.id, sourceWorkspaceId: "TOTHER", name: "Other", iconUrl: null },
        ],
      });

      const result = yield* runZQL(chatImportQueries.current.fn({ args: {}, ctx: austinContext }));

      expect(result?.id).toBe(current.id);
      expect(result?.groups.map(({ id }) => id)).toEqual([first.id, second.id]);
      expect(result?.groups[0]?.channels.map(({ name }) => name)).toEqual(["alpha", "beta"]);
      expect(result?.channels.map(({ name }) => name)).toEqual(["alpha", "beta", "random"]);
      expect(result?.exportParts).toHaveLength(1);
      expect(
        result?.sharedTeams.map(({ sourceWorkspaceId, name, iconUrl }) => ({
          sourceWorkspaceId,
          name,
          iconUrl,
        })),
      ).toStrictEqual([
        { sourceWorkspaceId: "TAGENCY", name: null, iconUrl: null },
        { sourceWorkspaceId: "TPARTNER", name: "Partner", iconUrl: null },
      ]);
      expect(result?.groups[0]?.channels[1]).toMatchObject({
        name: "beta",
        sharedWithTeamIds: ["TPARTNER"],
        reconnectAfterImport: true,
        connectInvitePostedAt: Date.parse("2026-09-06T00:00:00Z"),
      });

      const ownerResult = yield* runZQL(
        chatImportQueries.current.fn({ args: {}, ctx: brunoContext }),
      );

      expect(ownerResult?.id).toBe(current.id);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns the Discord import fields with channel and person details", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const discordImport = yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date(),
        provider: "discord",
      });
      yield* db.chatImport.update({
        where: { id: discordImport.id },
        data: {
          joinToken: "join-token",
          joinedCount: 2,
          historyChannelsTotal: 5,
          historyChannelsDone: 3,
          announcementPermalink: "https://discord.com/channels/1/2/3",
        },
      });
      yield* db.chatImportChannel.create({
        data: {
          importId: discordImport.id,
          sourceChannelId: "100",
          name: "help",
          kind: "forum",
          categoryName: "Support",
          sourceParentId: "10",
          postCount: 12,
        },
      });
      yield* db.chatImportPerson.create({
        data: {
          importId: discordImport.id,
          sourceUserId: "200",
          displayName: "Ada",
          username: "ada",
          inviteDecision: "invite",
        },
      });

      const result = yield* runZQL(chatImportQueries.current.fn({ args: {}, ctx: austinContext }));
      const people = yield* runZQL(
        chatImportQueries.people.fn({ args: { importId: discordImport.id }, ctx: austinContext }),
      );

      expect(result).toMatchObject({
        provider: "discord",
        joinToken: "join-token",
        joinLinkDisabledAt: null,
        joinedCount: 2,
        botLeftAt: null,
        historyChannelsTotal: 5,
        historyChannelsDone: 3,
        announcementPermalink: "https://discord.com/channels/1/2/3",
      });
      expect(result?.channels[0]).toMatchObject({
        kind: "forum",
        categoryName: "Support",
        sourceParentId: "10",
        postCount: 12,
      });
      expect(people.map(({ username }) => username)).toEqual(["ada"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides imports from ordinary and deactivated members", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      yield* seedImport({ organizationId: REINTERSECT_ORG_ID, createdAt: new Date() });

      const ordinary = yield* runZQL(chatImportQueries.current.fn({ args: {}, ctx: fabiaContext }));

      yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

      const deactivated = yield* runZQL(
        chatImportQueries.current.fn({ args: {}, ctx: austinContext }),
      );

      expect(ordinary).toBeUndefined();
      expect(deactivated).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("chatImportQueries.latest", () => {
  it.effect("returns the newest import even when it was dismissed or cancelled", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date("2026-09-01T00:00:00Z"),
        status: "completed",
      });
      const latest = yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date("2026-09-10T00:00:00Z"),
        status: "cancelled",
        dismissedAt: new Date("2026-09-11T00:00:00Z"),
      });
      yield* seedImport({
        organizationId: SANDBOX_ORG_ID,
        createdAt: new Date("2026-09-20T00:00:00Z"),
      });
      yield* db.chatImportGroup.create({
        data: {
          importId: latest.id,
          name: "All hands",
          emoji: "👋",
          position: 0,
          confirmed: true,
          teamId: ALL_HANDS_TEAM_ID,
        },
      });

      const result = yield* runZQL(chatImportQueries.latest.fn({ args: {}, ctx: austinContext }));
      const ordinary = yield* runZQL(chatImportQueries.latest.fn({ args: {}, ctx: fabiaContext }));

      expect(result?.id).toBe(latest.id);
      expect(result?.groups[0]?.team?.id).toBe(ALL_HANDS_TEAM_ID);
      expect(ordinary).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("chatImportQueries.history", () => {
  it.effect("lists every import newest first with parts and circle groups", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const older = yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date("2026-09-01T00:00:00Z"),
        status: "completed",
        dismissedAt: new Date("2026-09-02T00:00:00Z"),
      });
      const newer = yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date("2026-09-10T00:00:00Z"),
        status: "cancelled",
      });
      yield* seedImport({
        organizationId: SANDBOX_ORG_ID,
        createdAt: new Date("2026-09-20T00:00:00Z"),
      });
      yield* db.chatImportGroup.createMany({
        data: [
          {
            importId: older.id,
            name: "All hands",
            emoji: "👋",
            position: 0,
            confirmed: true,
            teamId: ALL_HANDS_TEAM_ID,
          },
          { importId: older.id, name: "Unconfirmed", emoji: "🌱", position: 1 },
        ],
      });
      yield* db.chatImportExportPart.createMany({
        data: [
          {
            importId: older.id,
            objectKey: `slack-import/${older.id}/part-2.zip`,
            fileName: "second.zip",
            sizeBytes: 20,
            createdAt: new Date("2026-09-01T00:02:00Z"),
          },
          {
            importId: older.id,
            objectKey: `slack-import/${older.id}/part-1.zip`,
            fileName: "first.zip",
            sizeBytes: 10,
            createdAt: new Date("2026-09-01T00:01:00Z"),
          },
        ],
      });

      const history = yield* runZQL(chatImportQueries.history.fn({ args: {}, ctx: austinContext }));
      const ordinary = yield* runZQL(chatImportQueries.history.fn({ args: {}, ctx: fabiaContext }));

      expect(history.map(({ id }) => id)).toEqual([newer.id, older.id]);
      expect(history[1]?.exportParts.map(({ fileName }) => fileName)).toEqual([
        "first.zip",
        "second.zip",
      ]);
      expect(history[1]?.groups.map(({ team }) => team?.id)).toEqual([ALL_HANDS_TEAM_ID]);
      expect(ordinary).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("chatImportQueries.people", () => {
  it.effect("lists human people with contact and matched member for admins", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const chatImport = yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date(),
      });
      const zoe = yield* db.chatImportPerson.create({
        data: {
          importId: chatImport.id,
          sourceUserId: "U3",
          displayName: "Zoe",
          inviteDecision: "invite",
        },
      });
      const bruno = yield* db.chatImportPerson.create({
        data: {
          importId: chatImport.id,
          sourceUserId: "U1",
          displayName: "Bruno",
          matchedMemberId: BRUNO_MEMBER_ID,
          inviteDecision: "existing",
        },
      });
      yield* db.chatImportPerson.createMany({
        data: [
          {
            importId: chatImport.id,
            sourceUserId: "B1",
            displayName: "Deploy bot",
            isBot: true,
            inviteDecision: "excluded",
          },
          {
            importId: chatImport.id,
            sourceUserId: "U2",
            displayName: "Gone",
            isDeleted: true,
            inviteDecision: "excluded",
          },
        ],
      });
      yield* db.chatImportPersonContact.create({
        data: { personId: zoe.id, email: "zoe@example.com" },
      });

      const people = yield* runZQL(
        chatImportQueries.people.fn({ args: { importId: chatImport.id }, ctx: austinContext }),
      );

      expect(people.map(({ id }) => id)).toEqual([bruno.id, zoe.id]);
      expect(people[0]?.matchedMember?.id).toBe(BRUNO_MEMBER_ID);
      expect(people[0]?.matchedMember?.user?.id).toBe(brunoContext.userId);
      expect(people[1]?.contact?.email).toBe("zoe@example.com");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides people from ordinary members and other workspaces", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const chatImport = yield* seedImport({
        organizationId: SANDBOX_ORG_ID,
        createdAt: new Date(),
      });
      yield* db.chatImportPerson.create({
        data: {
          importId: chatImport.id,
          sourceUserId: "U1",
          displayName: "Someone",
          inviteDecision: "invite",
        },
      });
      const ownImport = yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date(),
      });
      yield* db.chatImportPerson.create({
        data: {
          importId: ownImport.id,
          sourceUserId: "U1",
          displayName: "Someone",
          matchedMemberId: FABIA_MEMBER_ID,
          inviteDecision: "existing",
        },
      });

      const crossWorkspace = yield* runZQL(
        chatImportQueries.people.fn({ args: { importId: chatImport.id }, ctx: austinContext }),
      );
      const ordinary = yield* runZQL(
        chatImportQueries.people.fn({ args: { importId: ownImport.id }, ctx: fabiaContext }),
      );

      expect(crossWorkspace).toEqual([]);
      expect(ordinary).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("carries the suggested member with their user while that member is active", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const chatImport = yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date(),
        provider: "discord",
      });
      const maya = yield* db.chatImportPerson.create({
        data: {
          importId: chatImport.id,
          sourceUserId: "D1",
          displayName: "𝓜𝓪𝔂𝓪",
          suggestedMemberId: FABIA_MEMBER_ID,
          inviteDecision: "invite",
        },
      });
      const gone = yield* db.chatImportPerson.create({
        data: {
          importId: chatImport.id,
          sourceUserId: "D2",
          displayName: "Zed",
          suggestedMemberId: BRUNO_MEMBER_ID,
          inviteDecision: "invite",
        },
      });
      const plain = yield* db.chatImportPerson.create({
        data: {
          importId: chatImport.id,
          sourceUserId: "D3",
          displayName: "Ada",
          inviteDecision: "invite",
        },
      });

      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

      const fabia = yield* db.member.findUniqueOrThrow({
        where: { id: FABIA_MEMBER_ID },
        include: { user: true },
      });
      const people = yield* runZQL(
        chatImportQueries.people.fn({ args: { importId: chatImport.id }, ctx: austinContext }),
      );
      const byId = new Map(people.map((person) => [person.id, person]));

      expect(byId.get(maya.id)).toMatchObject({
        suggestedMemberId: FABIA_MEMBER_ID,
        suggestedMember: {
          id: FABIA_MEMBER_ID,
          user: { id: fabia.userId, name: fabia.user.name, email: fabia.user.email },
        },
      });
      expect(byId.get(gone.id)?.suggestedMemberId).toBe(BRUNO_MEMBER_ID);
      expect(byId.get(gone.id)?.suggestedMember ?? null).toBeNull();
      expect(byId.get(plain.id)?.suggestedMemberId).toBeNull();
      expect(byId.get(plain.id)?.suggestedMember ?? null).toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("chatImportQueries.discordChannelsForAnnounce", () => {
  it.effect(
    "lists text and announcement channels, private ones too, general first, for admins",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const discordImport = yield* seedImport({
          organizationId: REINTERSECT_ORG_ID,
          createdAt: new Date(),
          provider: "discord",
        });
        yield* db.chatImportChannel.createMany({
          data: [
            { importId: discordImport.id, sourceChannelId: "1", name: "alpha" },
            {
              importId: discordImport.id,
              sourceChannelId: "2",
              name: "news",
              kind: "announcement",
              categoryName: "Info",
            },
            {
              importId: discordImport.id,
              sourceChannelId: "3",
              name: "town-square",
              isGeneral: true,
            },
            { importId: discordImport.id, sourceChannelId: "4", name: "admins", isPrivate: true },
            { importId: discordImport.id, sourceChannelId: "5", name: "help", kind: "forum" },
            { importId: discordImport.id, sourceChannelId: "6", name: "hangout", kind: "voice" },
          ],
        });

        const channels = yield* runZQL(
          chatImportQueries.discordChannelsForAnnounce.fn({
            args: { importId: discordImport.id },
            ctx: austinContext,
          }),
        );
        const ordinary = yield* runZQL(
          chatImportQueries.discordChannelsForAnnounce.fn({
            args: { importId: discordImport.id },
            ctx: fabiaContext,
          }),
        );

        expect(channels.map(({ name }) => name)).toEqual([
          "town-square",
          "admins",
          "alpha",
          "news",
        ]);
        expect(channels[3]).toMatchObject({ sourceChannelId: "2", categoryName: "Info" });
        expect(ordinary).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns nothing for Slack imports and other workspaces", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const slackImport = yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date(),
      });
      const otherWorkspace = yield* seedImport({
        organizationId: SANDBOX_ORG_ID,
        createdAt: new Date(),
        provider: "discord",
      });
      yield* db.chatImportChannel.createMany({
        data: [
          { importId: slackImport.id, sourceChannelId: "C1", name: "general", isGeneral: true },
          { importId: otherWorkspace.id, sourceChannelId: "1", name: "general", isGeneral: true },
        ],
      });

      const slack = yield* runZQL(
        chatImportQueries.discordChannelsForAnnounce.fn({
          args: { importId: slackImport.id },
          ctx: austinContext,
        }),
      );
      const crossWorkspace = yield* runZQL(
        chatImportQueries.discordChannelsForAnnounce.fn({
          args: { importId: otherWorkspace.id },
          ctx: austinContext,
        }),
      );

      expect(slack).toEqual([]);
      expect(crossWorkspace).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
