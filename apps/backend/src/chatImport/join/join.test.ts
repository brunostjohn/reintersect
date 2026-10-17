import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import {
  DiscordJoinLinkOffError,
  DiscordJoinNotFoundError,
  DiscordJoinNotOnListError,
} from "#chatImport/discord/errors";
import { CurrentSessionAndUser, SessionAndUser } from "#middleware/auth/definition";
import { BetterAuth } from "#services/index";
import { claimDiscordJoin } from "./claim";
import { getDiscordJoin } from "./info";
import { getDiscordJoinPreview } from "./preview";

vi.mock("#services/index", async () => {
  const { Context } = await import("effect");

  return {
    BetterAuth: Context.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

const TOKEN = "discord-join-token";

const TRIAL_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

interface AddMemberOptions {
  readonly userId: string;
  readonly organizationId: string;
  readonly role: "member" | "admin" | "owner";
}

const BetterAuthTestLayer = Layer.effect(
  BetterAuth,
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return {
      organisation: {
        addMember: ({ organizationId, role, userId }: AddMemberOptions) =>
          db.member.create({ data: { id: createId(), organizationId, role, userId } }),
        setActive: () => Effect.void,
      },
    } as unknown as BetterAuth;
  }),
);

const createJoinTestLayer = () => {
  const base = createServerTestLayer({ seed: false });

  return Layer.mergeAll(
    base,
    RedisKeyValueStoreLayer.pipe(Layer.provide(base)),
    BetterAuthTestLayer.pipe(Layer.provide(base)),
  );
};

const textDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const signedIn = (userId: string, email: string) =>
  Effect.provideService(
    CurrentSessionAndUser,
    new SessionAndUser({
      session: { userId, activeOrganizationId: null },
      user: { id: userId, email },
    }),
  );

const seedTeam = Effect.fn("test.seedTeam")(function* (
  organizationId: string,
  visibility: "public" | "private",
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.team.create({
    data: {
      id,
      name: `Team ${id}`,
      emoji: "wave",
      slug: `team-${id}`,
      orgId: organizationId,
      visibility,
    },
  });

  return id;
});

const seedJoin = Effect.fn("test.seedJoin")(function* () {
  const db = yield* PrismaService;

  const organizationId = createId();
  const adminUserId = createId();
  const adminMemberId = createId();
  const joinerUserId = createId();

  yield* db.organization.create({
    data: { id: organizationId, name: "Acme", slug: "acme", logo: "orgProfiles/acme/logo.png" },
  });
  yield* db.subscription.create({
    data: {
      id: createId(),
      plan: "team",
      referenceId: organizationId,
      status: "trialing",
      trialEnd: new Date(Date.now() + TRIAL_WINDOW_MS),
    },
  });
  yield* db.user.create({
    data: {
      id: adminUserId,
      name: "Bruno",
      email: `${adminUserId}@acme.test`,
      emailVerified: true,
    },
  });
  yield* db.member.create({
    data: { id: adminMemberId, organizationId, role: "owner", userId: adminUserId },
  });
  yield* db.user.create({
    data: { id: joinerUserId, name: "Ada", email: `${joinerUserId}@ada.test`, emailVerified: true },
  });
  yield* db.account.create({
    data: { id: createId(), userId: joinerUserId, providerId: "discord", accountId: "D1" },
  });

  const generalTeamId = yield* seedTeam(organizationId, "public");
  const designTeamId = yield* seedTeam(organizationId, "private");
  const opsTeamId = yield* seedTeam(organizationId, "private");
  const randomTeamId = yield* seedTeam(organizationId, "public");
  const quietTeamId = yield* seedTeam(organizationId, "public");

  const chatImport = yield* db.chatImport.create({
    data: {
      organizationId,
      activeOrganizationId: organizationId,
      createdByMemberId: adminMemberId,
      provider: "discord",
      source: "oauth",
      joinToken: TOKEN,
      sourceWorkspaceId: "G1",
      sourceWorkspaceName: "Acme Discord",
      sourceWorkspaceIconUrl: "https://cdn.discordapp.com/icons/G1/icon.png",
    },
  });
  const importId = chatImport.id;

  yield* db.chatImportGroup.create({
    data: {
      importId,
      name: "General",
      emoji: "speech_balloon",
      isGeneral: true,
      position: 0,
      confirmed: true,
      teamId: generalTeamId,
    },
  });
  yield* db.chatImportGroup.create({
    data: {
      importId,
      name: "Design",
      emoji: "art",
      position: 1,
      confirmed: true,
      teamId: designTeamId,
      createSlug: "design",
      channels: {
        create: {
          importId,
          sourceChannelId: "C2",
          name: "design",
          isPrivate: true,
          memberSourceIds: ["D1"],
        },
      },
    },
  });
  yield* db.chatImportGroup.create({
    data: {
      importId,
      name: "Ops",
      emoji: "gear",
      position: 2,
      confirmed: true,
      teamId: opsTeamId,
      createSlug: "ops",
      channels: {
        create: { importId, sourceChannelId: "C3", name: "ops", memberSourceIds: ["D9"] },
      },
    },
  });
  yield* db.chatImportGroup.create({
    data: {
      importId,
      name: "Random",
      emoji: "dice",
      position: 3,
      confirmed: true,
      teamId: randomTeamId,
      createSlug: "random",
      channels: {
        create: { importId, sourceChannelId: "C4", name: "random", memberSourceIds: ["D9"] },
      },
    },
  });

  const actor = yield* db.actor.create({ data: { kind: "imported", displayName: "Ada" } });
  const ada = yield* db.chatImportPerson.create({
    data: {
      importId,
      sourceUserId: "D1",
      displayName: "Ada Lovelace",
      username: "ada",
      avatarUrl: "https://cdn.discordapp.com/avatars/D1/a.png",
      inviteDecision: "invite",
      actorId: actor.id,
    },
  });
  const post = yield* db.teamMessageBoardPost.create({
    data: {
      title: textDocument("Launch"),
      content: textDocument("Kickoff"),
      teamId: generalTeamId,
      authorId: actor.id,
    },
  });

  yield* db.chatArchiveMessage.createMany({
    data: ["M1", "M2"].map((sourceMessageId) => ({
      id: createId(),
      organizationId,
      importId,
      provider: "discord" as const,
      teamId: designTeamId,
      sourceChannelId: "C2",
      sourceChannelName: "design",
      sourceMessageId,
      kind: "message" as const,
      authorId: ada.id,
      authorSourceUserId: "D1",
      plainText: "hello",
      createdAt: new Date("2026-09-01T10:00:00.000Z"),
    })),
  });

  return {
    organizationId,
    importId,
    adminUserId,
    joinerUserId,
    joinerEmail: `${joinerUserId}@ada.test`,
    personId: ada.id,
    postId: post.id,
    generalTeamId,
    designTeamId,
    opsTeamId,
    randomTeamId,
    quietTeamId,
  };
});

const joinedByTeam = Effect.fn("test.joinedByTeam")(function* (memberId: string) {
  const db = yield* PrismaService;

  const teamMembers = yield* db.teamMember.findMany({
    where: { memberId },
    select: { teamId: true, joinedAt: true },
  });

  return Object.fromEntries(
    Array.map(teamMembers, ({ teamId, joinedAt }) => [teamId, joinedAt !== null]),
  );
});

describe("getDiscordJoin", () => {
  it.effect(
    "shows the workspace, the server and who moved it without naming anyone else",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedJoin();

      expect(yield* getDiscordJoin(TOKEN)).toStrictEqual({
        active: true,
        workspace: {
          name: "Acme",
          logoUrl: Option.some("https://apollo.cdn.reintersect.com/orgProfiles/acme/logo.png"),
        },
        server: {
          name: "Acme Discord",
          iconUrl: Option.some("https://cdn.discordapp.com/icons/G1/icon.png"),
        },
        admin: { name: "Bruno", imageUrl: Option.none() },
      });

      yield* db.chatImport.update({
        where: { id: seeded.importId },
        data: { joinLinkDisabledAt: new Date() },
      });

      expect((yield* getDiscordJoin(TOKEN)).active).toBe(false);
      expect(yield* Effect.exit(getDiscordJoin("unknown"))).toStrictEqual(
        Exit.fail(new DiscordJoinNotFoundError()),
      );
    }, Effect.provide(createJoinTestLayer())),
    { timeout: 30_000 },
  );
});

describe("getDiscordJoinPreview", () => {
  it.effect(
    "recognises the person and lists their messages and circles",
    Effect.fn(function* () {
      const { joinerUserId, joinerEmail } = yield* seedJoin();

      const preview = yield* getDiscordJoinPreview(TOKEN).pipe(signedIn(joinerUserId, joinerEmail));

      expect(preview).toStrictEqual({
        _tag: "match",
        person: {
          displayName: "Ada Lovelace",
          avatarUrl: Option.some("https://cdn.discordapp.com/avatars/D1/a.png"),
        },
        messageCount: 2,
        circles: [
          { name: expect.stringMatching(/^Team /), emoji: "wave" },
          { name: expect.stringMatching(/^Team /), emoji: "wave" },
        ],
      });
    }, Effect.provide(createJoinTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "explains why someone cannot join yet",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { adminUserId, importId, joinerUserId, joinerEmail, personId } = yield* seedJoin();
      const stranger = createId();

      yield* db.user.create({
        data: { id: stranger, name: "Stranger", email: `${stranger}@x.test`, emailVerified: true },
      });

      expect(
        yield* getDiscordJoinPreview(TOKEN).pipe(signedIn(stranger, `${stranger}@x.test`)),
      ).toStrictEqual({ _tag: "noDiscordAccount" });
      expect(
        (yield* getDiscordJoinPreview(TOKEN).pipe(signedIn(adminUserId, "admin@acme.test")))._tag,
      ).toBe("memberNoDiscord");

      yield* db.chatImportPerson.update({
        where: { id: personId },
        data: { inviteDecision: "skip" },
      });

      expect(
        yield* getDiscordJoinPreview(TOKEN).pipe(signedIn(joinerUserId, joinerEmail)),
      ).toStrictEqual({ _tag: "notOnList", adminName: "Bruno" });

      yield* db.chatImport.update({
        where: { id: importId },
        data: { status: "cancelled", activeOrganizationId: null },
      });

      expect(
        yield* getDiscordJoinPreview(TOKEN).pipe(signedIn(joinerUserId, joinerEmail)),
      ).toStrictEqual({ _tag: "linkOff" });
    }, Effect.provide(createJoinTestLayer())),
    { timeout: 30_000 },
  );
});

const makeMember = Effect.fn("test.makeMember")(function* (organizationId: string, userId: string) {
  const db = yield* PrismaService;

  return yield* db.member.create({
    data: { id: createId(), organizationId, role: "member", userId },
  });
});

const hideFromJoinLink = Effect.fn("test.hideFromJoinLink")(function* (
  importId: string,
  personId: string,
) {
  const db = yield* PrismaService;

  yield* db.chatImportPerson.update({
    where: { id: personId },
    data: { inviteDecision: "skip" },
  });
  yield* db.chatImport.update({
    where: { id: importId },
    data: { joinLinkDisabledAt: new Date() },
  });
});

describe("getDiscordJoinPreview for members", () => {
  it.effect(
    "offers a member their Discord history even when they were not picked and the link is off",
    Effect.fn(function* () {
      const seeded = yield* seedJoin();

      yield* makeMember(seeded.organizationId, seeded.joinerUserId);
      yield* hideFromJoinLink(seeded.importId, seeded.personId);

      expect(
        yield* getDiscordJoinPreview(TOKEN).pipe(signedIn(seeded.joinerUserId, seeded.joinerEmail)),
      ).toStrictEqual({
        _tag: "memberMatch",
        person: {
          displayName: "Ada Lovelace",
          avatarUrl: Option.some("https://cdn.discordapp.com/avatars/D1/a.png"),
        },
        messageCount: 2,
        circles: [
          { name: expect.stringMatching(/^Team /), emoji: "wave" },
          { name: expect.stringMatching(/^Team /), emoji: "wave" },
        ],
        organizationId: seeded.organizationId,
        slug: "acme",
      });
    }, Effect.provide(createJoinTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "asks a member to link Discord, then lands them once their history is matched or absent",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedJoin();
      const member = yield* makeMember(seeded.organizationId, seeded.joinerUserId);
      const preview = getDiscordJoinPreview(TOKEN).pipe(
        signedIn(seeded.joinerUserId, seeded.joinerEmail),
      );
      const workspace = { organizationId: seeded.organizationId, slug: "acme" };

      yield* db.account.deleteMany({ where: { userId: seeded.joinerUserId } });

      expect(yield* preview).toStrictEqual({ _tag: "memberNoDiscord", ...workspace });

      yield* db.account.create({
        data: {
          id: createId(),
          userId: seeded.joinerUserId,
          providerId: "discord",
          accountId: "D7",
        },
      });

      expect(yield* preview).toStrictEqual({ _tag: "alreadyMember", ...workspace });

      yield* db.account.updateMany({
        where: { userId: seeded.joinerUserId },
        data: { accountId: "D1" },
      });
      yield* db.chatImportPerson.update({
        where: { id: seeded.personId },
        data: { matchedMemberId: member.id, matchedUserId: seeded.joinerUserId },
      });

      expect(yield* preview).toStrictEqual({ _tag: "alreadyMember", ...workspace });
    }, Effect.provide(createJoinTestLayer())),
    { timeout: 30_000 },
  );
});

describe("claimDiscordJoin", () => {
  it.effect(
    "joins the person to General and their circles, peeks the other public ones and hands over their messages",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const seeded = yield* seedJoin();
      const claim = claimDiscordJoin({ token: TOKEN }).pipe(
        signedIn(seeded.joinerUserId, seeded.joinerEmail),
      );

      expect(yield* claim).toStrictEqual({ organizationId: seeded.organizationId, slug: "acme" });

      const members = yield* db.member.findMany({
        where: { organizationId: seeded.organizationId, userId: seeded.joinerUserId },
        select: { id: true },
      });
      const memberId = members[0]?.id ?? "";

      expect(members).toHaveLength(1);
      expect(yield* joinedByTeam(memberId)).toStrictEqual({
        [seeded.generalTeamId]: true,
        [seeded.designTeamId]: true,
        [seeded.randomTeamId]: false,
        [seeded.quietTeamId]: false,
      });
      expect(
        yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: seeded.personId } }),
      ).toMatchObject({
        matchedMemberId: memberId,
        matchedUserId: seeded.joinerUserId,
        inviteStatus: "joined",
      });
      expect(
        (yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: seeded.postId } }))
          .authorId,
      ).toBe(memberId);
      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: seeded.importId } })).joinedCount,
      ).toBe(1);

      expect(yield* claim).toStrictEqual({ organizationId: seeded.organizationId, slug: "acme" });
      expect(
        yield* db.member.count({
          where: { organizationId: seeded.organizationId, userId: seeded.joinerUserId },
        }),
      ).toBe(1);
      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: seeded.importId } })).joinedCount,
      ).toBe(1);

      const claimed = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_join_claimed",
      );

      expect(claimed[0]?.properties).toMatchObject({
        import_id: seeded.importId,
        provider: "discord",
        circles: 2,
        messages: 2,
        already_member: false,
      });
    }, Effect.provide(createJoinTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "adds the person to a private circle only when they could see every private source in it",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedJoin();
      const leadsTeamId = yield* seedTeam(seeded.organizationId, "private");
      const offsiteTeamId = yield* seedTeam(seeded.organizationId, "private");

      yield* db.chatImportGroup.create({
        data: {
          importId: seeded.importId,
          name: "Leads",
          emoji: "lock",
          position: 4,
          confirmed: true,
          teamId: leadsTeamId,
          createSlug: "leads",
          channels: {
            create: [
              {
                importId: seeded.importId,
                sourceChannelId: "C5",
                name: "lobby",
                memberSourceIds: ["D1"],
              },
              {
                importId: seeded.importId,
                sourceChannelId: "C6",
                name: "leads",
                isPrivate: true,
                memberSourceIds: ["D9"],
              },
            ],
          },
        },
      });
      yield* db.chatImportGroup.create({
        data: {
          importId: seeded.importId,
          name: "Offsite",
          emoji: "lock",
          position: 5,
          confirmed: true,
          teamId: offsiteTeamId,
          createSlug: "offsite",
          channels: {
            create: {
              importId: seeded.importId,
              sourceChannelId: "T1",
              name: "offsite",
              kind: "privateThread",
              isPrivate: true,
              sourceParentId: "C5",
              memberSourceIds: ["D1"],
            },
          },
        },
      });

      yield* claimDiscordJoin({ token: TOKEN }).pipe(
        signedIn(seeded.joinerUserId, seeded.joinerEmail),
      );

      const member = yield* db.member.findFirstOrThrow({
        where: { organizationId: seeded.organizationId, userId: seeded.joinerUserId },
        select: { id: true },
      });

      expect(yield* joinedByTeam(member.id)).toStrictEqual({
        [seeded.generalTeamId]: true,
        [seeded.designTeamId]: true,
        [offsiteTeamId]: true,
        [seeded.randomTeamId]: false,
        [seeded.quietTeamId]: false,
      });
    }, Effect.provide(createJoinTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses someone who is not on the list or arrives after the link was turned off",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedJoin();
      const claim = claimDiscordJoin({ token: TOKEN }).pipe(
        signedIn(seeded.joinerUserId, seeded.joinerEmail),
      );

      yield* db.chatImportPerson.update({
        where: { id: seeded.personId },
        data: { inviteDecision: "skip" },
      });

      expect(yield* Effect.exit(claim)).toStrictEqual(
        Exit.fail(new DiscordJoinNotOnListError({ adminName: "Bruno" })),
      );

      yield* db.chatImportPerson.update({
        where: { id: seeded.personId },
        data: { inviteDecision: "invite" },
      });
      yield* db.chatImport.update({
        where: { id: seeded.importId },
        data: { joinLinkDisabledAt: new Date() },
      });

      expect(yield* Effect.exit(claim)).toStrictEqual(Exit.fail(new DiscordJoinLinkOffError()));
      expect(
        yield* db.member.count({
          where: { organizationId: seeded.organizationId, userId: seeded.joinerUserId },
        }),
      ).toBe(0);
    }, Effect.provide(createJoinTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "never adds a joiner to an existing private circle and only peeks a General group holding a private channel",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedJoin();
      const secretTeamId = yield* seedTeam(seeded.organizationId, "private");
      const general = yield* db.chatImportGroup.findFirstOrThrow({
        where: { importId: seeded.importId, isGeneral: true },
        select: { id: true },
      });

      yield* db.chatImportGroup.create({
        data: {
          importId: seeded.importId,
          name: "Secret",
          emoji: "lock",
          position: 6,
          confirmed: true,
          teamId: secretTeamId,
          channels: {
            create: {
              importId: seeded.importId,
              sourceChannelId: "C7",
              name: "lobby-copy",
              memberSourceIds: ["D1"],
            },
          },
        },
      });
      yield* db.chatImportChannel.create({
        data: {
          importId: seeded.importId,
          sourceChannelId: "C8",
          name: "mods",
          isPrivate: true,
          memberSourceIds: ["D9"],
          groupId: general.id,
        },
      });

      yield* claimDiscordJoin({ token: TOKEN }).pipe(
        signedIn(seeded.joinerUserId, seeded.joinerEmail),
      );

      const member = yield* db.member.findFirstOrThrow({
        where: { organizationId: seeded.organizationId, userId: seeded.joinerUserId },
        select: { id: true },
      });

      expect(yield* joinedByTeam(member.id)).toStrictEqual({
        [seeded.designTeamId]: true,
        [seeded.generalTeamId]: false,
        [seeded.randomTeamId]: false,
        [seeded.quietTeamId]: false,
      });
    }, Effect.provide(createJoinTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "hands a member their history and the private circles it entitles them to, even with the link off",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const seeded = yield* seedJoin();
      const member = yield* makeMember(seeded.organizationId, seeded.joinerUserId);
      const claim = claimDiscordJoin({ token: TOKEN }).pipe(
        signedIn(seeded.joinerUserId, seeded.joinerEmail),
      );

      yield* hideFromJoinLink(seeded.importId, seeded.personId);

      expect(yield* claim).toStrictEqual({ organizationId: seeded.organizationId, slug: "acme" });
      expect(
        yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: seeded.personId } }),
      ).toMatchObject({
        matchedMemberId: member.id,
        matchedUserId: seeded.joinerUserId,
        inviteStatus: "alreadyMember",
        inviteDecision: "skip",
      });
      expect(
        (yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: seeded.postId } }))
          .authorId,
      ).toBe(member.id);
      expect(
        Array.map(
          yield* db.teamMember.findMany({
            where: { memberId: member.id },
            select: { teamId: true },
          }),
          ({ teamId }) => teamId,
        ),
      ).toStrictEqual([seeded.designTeamId]);
      expect(
        yield* db.member.count({
          where: { organizationId: seeded.organizationId, userId: seeded.joinerUserId },
        }),
      ).toBe(1);
      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: seeded.importId } })).joinedCount,
      ).toBe(0);

      expect(yield* claim).toStrictEqual({ organizationId: seeded.organizationId, slug: "acme" });

      const claimed = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_join_claimed",
      );

      expect(Array.map(claimed, ({ properties }) => properties)).toMatchObject([
        {
          import_id: seeded.importId,
          provider: "discord",
          circles: 2,
          messages: 2,
          already_member: true,
        },
      ]);
    }, Effect.provide(createJoinTestLayer())),
    { timeout: 30_000 },
  );
});
