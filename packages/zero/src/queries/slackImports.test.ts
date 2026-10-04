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
import { slackImportQueries } from "#queries/slackImports";

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

interface SeedImportOptions {
  organizationId: string;
  createdAt: Date;
  status?: "active" | "completed" | "cancelled" | "failed";
  dismissedAt?: Date;
}

const seedImport = ({
  organizationId,
  createdAt,
  status = "active",
  dismissedAt,
}: SeedImportOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.slackImport.create({
      data: {
        organizationId,
        activeOrganizationId: status === "active" ? organizationId : null,
        source: "oauth",
        status,
        createdAt,
        dismissedAt,
      },
    });
  });

describe("slackImportQueries.current", () => {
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
      const second = yield* db.slackImportGroup.create({
        data: { importId: current.id, name: "Second", emoji: "🌱", position: 1 },
      });
      const first = yield* db.slackImportGroup.create({
        data: { importId: current.id, name: "First", emoji: "🌊", position: 0 },
      });
      yield* db.slackImportChannel.createMany({
        data: [
          {
            importId: current.id,
            slackChannelId: "C2",
            name: "beta",
            groupId: first.id,
            sharedWithTeamIds: ["TPARTNER"],
            reconnectAfterImport: true,
            connectInvitePostedAt: new Date("2026-09-06T00:00:00Z"),
          },
          { importId: current.id, slackChannelId: "C1", name: "alpha", groupId: first.id },
          {
            importId: current.id,
            slackChannelId: "C3",
            name: "random",
            decision: "skip",
            skipReason: "private",
          },
        ],
      });
      yield* db.slackImportExportPart.create({
        data: {
          importId: current.id,
          objectKey: `slack-import/${current.id}/part-1.zip`,
          fileName: "export.zip",
          sizeBytes: 1024,
        },
      });
      yield* db.slackImportSharedTeam.createMany({
        data: [
          { importId: current.id, slackTeamId: "TPARTNER", name: "Partner", iconUrl: null },
          { importId: current.id, slackTeamId: "TAGENCY", name: null, iconUrl: null },
          { importId: elsewhere.id, slackTeamId: "TOTHER", name: "Other", iconUrl: null },
        ],
      });

      const result = yield* runZQL(slackImportQueries.current.fn({ args: {}, ctx: austinContext }));

      expect(result?.id).toBe(current.id);
      expect(result?.groups.map(({ id }) => id)).toEqual([first.id, second.id]);
      expect(result?.groups[0]?.channels.map(({ name }) => name)).toEqual(["alpha", "beta"]);
      expect(result?.channels.map(({ name }) => name)).toEqual(["alpha", "beta", "random"]);
      expect(result?.exportParts).toHaveLength(1);
      expect(
        result?.sharedTeams.map(({ slackTeamId, name, iconUrl }) => ({
          slackTeamId,
          name,
          iconUrl,
        })),
      ).toStrictEqual([
        { slackTeamId: "TAGENCY", name: null, iconUrl: null },
        { slackTeamId: "TPARTNER", name: "Partner", iconUrl: null },
      ]);
      expect(result?.groups[0]?.channels[1]).toMatchObject({
        name: "beta",
        sharedWithTeamIds: ["TPARTNER"],
        reconnectAfterImport: true,
        connectInvitePostedAt: Date.parse("2026-09-06T00:00:00Z"),
      });

      const ownerResult = yield* runZQL(
        slackImportQueries.current.fn({ args: {}, ctx: brunoContext }),
      );

      expect(ownerResult?.id).toBe(current.id);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides imports from ordinary and deactivated members", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      yield* seedImport({ organizationId: REINTERSECT_ORG_ID, createdAt: new Date() });

      const ordinary = yield* runZQL(
        slackImportQueries.current.fn({ args: {}, ctx: fabiaContext }),
      );

      yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

      const deactivated = yield* runZQL(
        slackImportQueries.current.fn({ args: {}, ctx: austinContext }),
      );

      expect(ordinary).toBeUndefined();
      expect(deactivated).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("slackImportQueries.latest", () => {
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
      yield* db.slackImportGroup.create({
        data: {
          importId: latest.id,
          name: "All hands",
          emoji: "👋",
          position: 0,
          confirmed: true,
          teamId: ALL_HANDS_TEAM_ID,
        },
      });

      const result = yield* runZQL(slackImportQueries.latest.fn({ args: {}, ctx: austinContext }));
      const ordinary = yield* runZQL(slackImportQueries.latest.fn({ args: {}, ctx: fabiaContext }));

      expect(result?.id).toBe(latest.id);
      expect(result?.groups[0]?.team?.id).toBe(ALL_HANDS_TEAM_ID);
      expect(ordinary).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("slackImportQueries.history", () => {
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
      yield* db.slackImportGroup.createMany({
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
      yield* db.slackImportExportPart.createMany({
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

      const history = yield* runZQL(
        slackImportQueries.history.fn({ args: {}, ctx: austinContext }),
      );
      const ordinary = yield* runZQL(
        slackImportQueries.history.fn({ args: {}, ctx: fabiaContext }),
      );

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

describe("slackImportQueries.people", () => {
  it.effect("lists human people with contact and matched member for admins", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const slackImport = yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date(),
      });
      const zoe = yield* db.slackImportPerson.create({
        data: {
          importId: slackImport.id,
          slackUserId: "U3",
          displayName: "Zoe",
          inviteDecision: "invite",
        },
      });
      const bruno = yield* db.slackImportPerson.create({
        data: {
          importId: slackImport.id,
          slackUserId: "U1",
          displayName: "Bruno",
          matchedMemberId: BRUNO_MEMBER_ID,
          inviteDecision: "existing",
        },
      });
      yield* db.slackImportPerson.createMany({
        data: [
          {
            importId: slackImport.id,
            slackUserId: "B1",
            displayName: "Deploy bot",
            isBot: true,
            inviteDecision: "excluded",
          },
          {
            importId: slackImport.id,
            slackUserId: "U2",
            displayName: "Gone",
            isDeleted: true,
            inviteDecision: "excluded",
          },
        ],
      });
      yield* db.slackImportPersonContact.create({
        data: { personId: zoe.id, email: "zoe@example.com" },
      });

      const people = yield* runZQL(
        slackImportQueries.people.fn({ args: { importId: slackImport.id }, ctx: austinContext }),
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
      const slackImport = yield* seedImport({
        organizationId: SANDBOX_ORG_ID,
        createdAt: new Date(),
      });
      yield* db.slackImportPerson.create({
        data: {
          importId: slackImport.id,
          slackUserId: "U1",
          displayName: "Someone",
          inviteDecision: "invite",
        },
      });
      const ownImport = yield* seedImport({
        organizationId: REINTERSECT_ORG_ID,
        createdAt: new Date(),
      });
      yield* db.slackImportPerson.create({
        data: {
          importId: ownImport.id,
          slackUserId: "U1",
          displayName: "Someone",
          matchedMemberId: FABIA_MEMBER_ID,
          inviteDecision: "existing",
        },
      });

      const crossWorkspace = yield* runZQL(
        slackImportQueries.people.fn({ args: { importId: slackImport.id }, ctx: austinContext }),
      );
      const ordinary = yield* runZQL(
        slackImportQueries.people.fn({ args: { importId: ownImport.id }, ctx: fabiaContext }),
      );

      expect(crossWorkspace).toEqual([]);
      expect(ordinary).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
