import { Command, FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Ref } from "effect";
import { vi } from "vitest";
import { CodingConversationContext } from "#ai/tools/coding/context";
import {
  AGENT_GIT_NAME,
  attributedCommitCommand,
  resolveCommitAttribution,
} from "./codingCommitAttribution";
import { GithubCoding } from "./githubCoding";

const ORGANIZATION_ID = "org-1";
const CONVERSATION_ID = "conversation-1";
const OWNER_ID = "member-owner";
const DIRECT_ID = "member-direct";
const CIRCLE_ID = "member-circle";
const REMOVED_ID = "member-removed";
const BOT_EMAIL = "123+reintersect-dev[bot]@users.noreply.github.com";

interface MemberFixture {
  readonly id: string;
  readonly userId: string;
  readonly user: { readonly name: string; readonly email: string; readonly image?: string | null };
  readonly integrationConnections: ReadonlyArray<{
    readonly accountExternalId: string | null;
    readonly accountLabel: string | null;
  }>;
}

interface AccessGrant {
  readonly memberId?: string;
  readonly sharedWithMembers?: {
    readonly some?: { readonly memberId?: string };
  };
  readonly sharedWithCircles?: unknown;
}

interface ConversationQuery {
  readonly where: {
    readonly id?: string;
    readonly organizationId?: string;
    readonly OR?: ReadonlyArray<AccessGrant>;
  };
  readonly select?: { readonly memberId?: boolean; readonly id?: boolean };
}

const members: ReadonlyArray<MemberFixture> = [
  {
    id: OWNER_ID,
    userId: "user-owner",
    user: { name: "Session Owner", email: "owner@example.com", image: "avatars/owner.png" },
    integrationConnections: [],
  },
  {
    id: DIRECT_ID,
    userId: "user-direct",
    user: { name: "Direct Member", email: "direct@example.com" },
    integrationConnections: [{ accountExternalId: "42", accountLabel: "direct-github" }],
  },
  {
    id: CIRCLE_ID,
    userId: "user-circle",
    user: { name: "Circle Member", email: "circle@example.com" },
    integrationConnections: [],
  },
  {
    id: REMOVED_ID,
    userId: "user-removed",
    user: { name: "Removed Member", email: "removed@example.com" },
    integrationConnections: [],
  },
];

interface FixtureOptions {
  readonly members?: ReadonlyArray<MemberFixture>;
  readonly accessibleMemberIds?: ReadonlySet<string>;
  readonly attributionMemberId?: Ref.Ref<string | undefined>;
}

const makeFixture = (options: FixtureOptions = {}) => {
  const fixtureMembers = options.members ?? members;
  const accessibleMemberIds =
    options.accessibleMemberIds ?? new Set([OWNER_ID, DIRECT_ID, CIRCLE_ID]);
  const accessQueries: Array<ConversationQuery> = [];
  const memberAgentConversationFindFirst = vi.fn((query: ConversationQuery) => {
    if (query.select?.memberId === true) return Effect.succeed({ memberId: OWNER_ID });

    accessQueries.push(query);
    const member = fixtureMembers.find(({ id }) => JSON.stringify(query.where).includes(id));

    return Effect.succeed(
      member !== undefined && accessibleMemberIds.has(member.id) ? { id: CONVERSATION_ID } : null,
    );
  });
  const memberFindMany = vi.fn(() => Effect.succeed(fixtureMembers));

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversation: { findFirst: memberAgentConversationFindFirst },
      member: { findMany: memberFindMany },
    } as never),
    Layer.succeed(CurrentUser, {
      memberId: OWNER_ID,
      orgId: ORGANIZATION_ID,
      userId: "user-owner",
    }),
    Layer.succeed(CodingConversationContext, {
      conversationId: CONVERSATION_ID,
      attributionMemberId: options.attributionMemberId,
    }),
    Layer.succeed(GithubCoding, {
      agentIdentity: () => Effect.succeed({ name: AGENT_GIT_NAME, email: BOT_EMAIL }),
    } as never),
    S3TestLayer,
  );

  return { accessQueries, layer, memberAgentConversationFindFirst, memberFindMany };
};

describe("resolveCommitAttribution", () => {
  it.effect(
    "falls back to the session owner and credits accessible direct and circle members",
    () => {
      const fixture = makeFixture();

      return Effect.gen(function* () {
        const result = yield* resolveCommitAttribution;

        expect(result.author).toStrictEqual({
          name: "Session Owner",
          email: "owner@example.com",
          login: undefined,
          avatarUrl: "https://apollo.cdn.reintersect.com/avatars/owner.png",
        });
        expect(result.coAuthors.map(({ name, email }) => ({ name, email }))).toStrictEqual([
          { name: AGENT_GIT_NAME, email: BOT_EMAIL },
          { name: "direct-github", email: "42+direct-github@users.noreply.github.com" },
          { name: "Circle Member", email: "circle@example.com" },
        ]);
        expect(fixture.memberFindMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: {
              organizationId: ORGANIZATION_ID,
              deactivated: false,
              OR: [
                { id: { in: [OWNER_ID, OWNER_ID] } },
                {
                  memberAgentConversationParticipants: {
                    some: { conversationId: CONVERSATION_ID },
                  },
                },
              ],
            },
            orderBy: { id: "asc" },
          }),
        );
        expect(fixture.accessQueries).toHaveLength(4);
        const ownerAccessQuery = fixture.accessQueries.find((query) =>
          JSON.stringify(query.where).includes(OWNER_ID),
        );
        const directAccessQuery = fixture.accessQueries.find((query) =>
          JSON.stringify(query.where).includes(DIRECT_ID),
        );
        const circleAccessQuery = fixture.accessQueries.find((query) =>
          JSON.stringify(query.where).includes(CIRCLE_ID),
        );
        const removedAccessQuery = fixture.accessQueries.find((query) =>
          JSON.stringify(query.where).includes(REMOVED_ID),
        );
        expect(ownerAccessQuery).toBeDefined();
        expect(directAccessQuery).toBeDefined();
        expect(circleAccessQuery).toBeDefined();
        expect(removedAccessQuery).toBeDefined();
        expect(ownerAccessQuery).toEqual(
          expect.objectContaining({
            where: expect.objectContaining({
              id: CONVERSATION_ID,
              organizationId: ORGANIZATION_ID,
              OR: expect.arrayContaining([{ memberId: OWNER_ID }]),
            }),
          }),
        );
        expect(directAccessQuery).toEqual(
          expect.objectContaining({
            where: expect.objectContaining({
              OR: expect.arrayContaining([
                {
                  sharedWithMembers: {
                    some: { memberId: DIRECT_ID, permission: { in: ["read", "readWrite"] } },
                  },
                },
              ]),
            }),
          }),
        );
        expect(circleAccessQuery?.where.OR).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              sharedWithCircles: expect.objectContaining({
                some: expect.objectContaining({
                  permission: { in: ["read", "readWrite"] },
                  team: expect.objectContaining({
                    orgId: ORGANIZATION_ID,
                    teamMembers: expect.objectContaining({
                      some: expect.objectContaining({ memberId: CIRCLE_ID }),
                    }),
                  }),
                }),
              }),
            }),
          ]),
        );
        expect(removedAccessQuery?.where.OR).toEqual(
          expect.arrayContaining([{ memberId: REMOVED_ID }]),
        );
      }).pipe(Effect.provide(fixture.layer));
    },
  );

  it.effect("uses the latest sender held by the session attribution Ref", () =>
    Effect.gen(function* () {
      const attributionMemberId = yield* Ref.make<string | undefined>(undefined);
      yield* Ref.set(attributionMemberId, DIRECT_ID);
      const fixture = makeFixture({ attributionMemberId });
      const result = yield* resolveCommitAttribution.pipe(Effect.provide(fixture.layer));

      expect(result.author).toStrictEqual({
        name: "direct-github",
        email: "42+direct-github@users.noreply.github.com",
        login: "direct-github",
        avatarUrl: "https://avatars.githubusercontent.com/u/42?v=4",
      });
    }),
  );

  it.effect("leaves the avatar out when the member has no connection and no picture", () => {
    const fixture = makeFixture({
      members: members.map((member) =>
        member.id === OWNER_ID ? { ...member, user: { ...member.user, image: null } } : member,
      ),
    });

    return Effect.gen(function* () {
      const result = yield* resolveCommitAttribution;

      expect(result.author).toStrictEqual({
        name: "Session Owner",
        email: "owner@example.com",
        login: undefined,
        avatarUrl: undefined,
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("rejects an accessible participant with an invalid fallback identity", () => {
    const fixture = makeFixture({
      members: members.map((member) =>
        member.id === CIRCLE_ID
          ? { ...member, user: { ...member.user, email: "not an email" } }
          : member,
      ),
    });

    return Effect.gen(function* () {
      const error = yield* resolveCommitAttribution.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "GIT_IDENTITY_MISSING",
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("deduplicates agent and participant identities case-insensitively", () => {
    const fixture = makeFixture({
      members: members
        .filter(({ id }) => id === OWNER_ID || id === DIRECT_ID)
        .map((member) =>
          member.id === DIRECT_ID
            ? {
                ...member,
                integrationConnections: [],
                user: { name: "Agent Alias", email: BOT_EMAIL.toUpperCase() },
              }
            : member,
        ),
      accessibleMemberIds: new Set([OWNER_ID, DIRECT_ID]),
    });

    return Effect.gen(function* () {
      const result = yield* resolveCommitAttribution;

      expect(result.coAuthors).toStrictEqual([{ name: AGENT_GIT_NAME, email: BOT_EMAIL }]);
    }).pipe(Effect.provide(fixture.layer));
  });
});

describe("attributedCommitCommand", () => {
  it("shell-quotes names, emails, messages, and co-author trailers", () => {
    const command = attributedCommitCommand({
      message: "  fix(agent): preserve 'quoted' input  ",
      attribution: {
        author: { name: "O'Neil", email: "oneil@example.com" },
        committer: { name: AGENT_GIT_NAME, email: BOT_EMAIL },
        coAuthors: [{ name: "A'Co", email: "a.co@example.com" }],
      },
    });

    expect(command).toContain("'\"'\"'");
    expect(command).toContain("fix(agent): preserve '\"'\"'quoted'\"'\"' input");
    expect(command).toContain("Co-authored-by: A'\"'\"'Co <a.co@example.com>");
    expect(command).toContain(`GIT_COMMITTER_NAME='${AGENT_GIT_NAME}'`);
    expect(command).toContain(`GIT_COMMITTER_EMAIL='${BOT_EMAIL}'`);
  });

  it.scoped("executes a shell-quoted attribution command in a temporary Git repository", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      const initialize = yield* Command.exitCode(
        Command.make("git", "init", "-q").pipe(Command.workingDirectory(root)),
      );
      expect(Number(initialize)).toBe(0);
      yield* fileSystem.writeFileString(`${root}/tracked.txt`, "attributed\n");
      const staged = yield* Command.exitCode(
        Command.make("git", "add", "--", "tracked.txt").pipe(Command.workingDirectory(root)),
      );
      expect(Number(staged)).toBe(0);

      const command = attributedCommitCommand({
        message: "fix(agent): preserve 'quoted' input $(printf injected)",
        attribution: {
          author: { name: "O'Neil", email: "oneil@example.com" },
          committer: { name: AGENT_GIT_NAME, email: BOT_EMAIL },
          coAuthors: [{ name: "A'Co", email: "a.co@example.com" }],
        },
      });
      const committed = yield* Command.exitCode(
        Command.make("sh", "-c", command).pipe(Command.workingDirectory(root)),
      );
      expect(Number(committed)).toBe(0);

      const metadata = yield* Command.string(
        Command.make("git", "show", "-s", "--format=%an%n%ae%n%cn%n%ce%n%B", "HEAD").pipe(
          Command.workingDirectory(root),
        ),
      );
      expect(metadata).toContain(`O'Neil\noneil@example.com\nReintersect Agent\n${BOT_EMAIL}`);
      expect(metadata).toContain("fix(agent): preserve 'quoted' input $(printf injected)");
      expect(metadata).toContain("Co-authored-by: A'Co <a.co@example.com>");
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
