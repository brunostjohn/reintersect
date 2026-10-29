import type { MemoryScope, ScopeProfile } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { Effect, Fiber, Layer, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { loadMemoryContext } from "./memoryContext";

const flags = vi.hoisted(() => ({ memoryExtras: vi.fn() }));

vi.mock("#memory/extrasFlag", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#memory/extrasFlag")>()),
  memoryExtrasEnabled: flags.memoryExtras,
}));

beforeEach(() => {
  flags.memoryExtras.mockReturnValue(Effect.succeed(true));
});

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const CONVERSATION_ID = "conversation-1";

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: USER.orgId,
  memberId: USER.memberId,
};
const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: USER.orgId };

const circleScope = (teamId: string): MemoryScope => ({
  kind: "circle",
  organizationId: USER.orgId,
  teamId,
});

const repositoryScope = (repositoryId: string, repositoryFullName: string | null): MemoryScope => ({
  kind: "repository",
  organizationId: USER.orgId,
  repositoryId,
  repositoryFullName,
});

const profile = (scope: MemoryScope, displayName: string, updatedAt: string): ScopeProfile => ({
  scope,
  displayName,
  summary: `${displayName} summary`,
  summaryKind: "model",
  knowHow: "",
  knowHowGeneratedAt: null,
  knowHowModel: null,
  knowHowVersion: null,
  factsRevision: 2,
  summarizedRevision: 2,
  updatedAt: new Date(updatedAt),
});

const sandboxRepository = (repositoryId: string, owner: string, name: string) => ({
  githubRepositoryId: repositoryId,
  owner,
  name,
});

interface CircleRow {
  readonly id: string;
  readonly name: string;
}

const EMPTY_UPCOMING = { due: [], expiring: [] };

interface StubOptions {
  readonly scopes?: ReadonlyArray<MemoryScope>;
  readonly profiles?: ReadonlyArray<ScopeProfile>;
  readonly conversation?: unknown;
  readonly circles?: ReadonlyArray<CircleRow>;
  readonly scopesFail?: boolean;
  readonly scopesHang?: boolean;
  readonly peersFail?: boolean;
  readonly timeZone?: string | null;
  readonly connectedTeamIds?: ReadonlyArray<string>;
  readonly upcoming?: {
    readonly due: ReadonlyArray<unknown>;
    readonly expiring: ReadonlyArray<unknown>;
  };
  readonly styleRules?: ReadonlyArray<{ readonly id: string; readonly text: string }>;
}

const makeStubs = ({
  scopes = [],
  profiles = [],
  conversation = null,
  circles = [],
  scopesFail = false,
  scopesHang = false,
  peersFail = false,
  timeZone = null,
  connectedTeamIds = [],
  upcoming = EMPTY_UPCOMING,
  styleRules = [],
}: StubOptions) => {
  const allowedScopesForConversation = vi.fn(() => {
    if (scopesHang) return Effect.never;

    return scopesFail ? Effect.die(new Error("access down")) : Effect.succeed(scopes);
  });
  const get = vi.fn(() => Effect.succeed(profiles));
  const findUnique = vi.fn(() => Effect.succeed(conversation));
  const findMany = vi.fn(() => Effect.succeed(circles));
  const memberFindUnique = vi.fn(() => Effect.succeed({ timeZone, user: { firstName: "Bruno" } }));
  const listAnswerStyle = vi.fn(() => Effect.succeed(styleRules));
  const upcomingMemories = vi.fn(() => Effect.succeed(upcoming));
  const peerFindMany = vi.fn(() =>
    peersFail
      ? Effect.die(new Error("peers down"))
      : Effect.succeed(
          connectedTeamIds.map((teamId) => ({
            id: `peer-${teamId}`,
            teamId,
            connection: { peers: [{ id: `peer-${teamId}` }, { id: "peer-slack" }] },
          })),
        ),
  );
  const layer = Layer.mergeAll(
    Layer.succeed(AgentMemory, {
      access: { allowedScopesForConversation },
      answerStyle: { list: listAnswerStyle },
      profile: { get },
      timeline: { upcoming: upcomingMemories },
    } as never),
    Layer.succeed(PrismaService, {
      member: { findUnique: memberFindUnique },
      memberAgentConversation: { findUnique },
      team: { findMany },
      teamConnectionPeer: { findMany: peerFindMany },
    } as never),
    MemoryRepositoryAccessAllowAll,
    PosthogTestLayer,
  );

  return {
    allowedScopesForConversation,
    findMany,
    get,
    layer,
    listAnswerStyle,
    peerFindMany,
    upcomingMemories,
  };
};

describe("loadMemoryContext", () => {
  it.effect("keeps the personal scope only in a private conversation", () =>
    Effect.gen(function* () {
      const shared = makeStubs({ scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE] });
      const isPrivate = makeStubs({ scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE] });

      const sharedContext = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: false,
        codingEnabled: false,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(shared.layer));
      const privateContext = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: true,
        codingEnabled: false,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(isPrivate.layer));

      expect(sharedContext.allowedScopes).toStrictEqual([WORKSPACE_SCOPE]);
      expect(privateContext.allowedScopes).toContainEqual(MEMBER_SCOPE);
    }),
  );

  it.effect(
    "drops personal facts in a shared conversation but keeps the asker's answer style",
    () =>
      Effect.gen(function* () {
        const rules = [{ id: "memory-style", text: "Bruno wants answers under five lines." }];
        const stubs = makeStubs({
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
          styleRules: rules,
        });

        const context = yield* loadMemoryContext({
          conversationId: CONVERSATION_ID,
          privateConversation: false,
          codingEnabled: false,
          continuationRepositoryIds: [],
          user: USER,
        }).pipe(Effect.provide(stubs.layer));

        expect(context.allowedScopes).toStrictEqual([WORKSPACE_SCOPE]);
        expect(stubs.get).toHaveBeenCalledWith({ scopes: [WORKSPACE_SCOPE] });
        expect(stubs.listAnswerStyle).toHaveBeenCalledWith({ subject: USER });
        expect(context.answerStyle).toStrictEqual({
          firstName: "Bruno",
          rules: ["Bruno wants answers under five lines."],
        });
      }),
  );

  it.effect(
    "drops repository scopes when coding is off and seeds every continuation when it is on",
    () =>
      Effect.gen(function* () {
        const off = makeStubs({ scopes: [WORKSPACE_SCOPE, repositoryScope("904812", null)] });
        const on = makeStubs({ scopes: [WORKSPACE_SCOPE, repositoryScope("904812", null)] });
        const many = makeStubs({ scopes: [WORKSPACE_SCOPE, repositoryScope("904812", null)] });

        const withoutCoding = yield* loadMemoryContext({
          conversationId: CONVERSATION_ID,
          privateConversation: true,
          codingEnabled: false,
          continuationRepositoryIds: ["551100"],
          user: USER,
        }).pipe(Effect.provide(off.layer));

        yield* loadMemoryContext({
          conversationId: CONVERSATION_ID,
          privateConversation: true,
          codingEnabled: true,
          continuationRepositoryIds: ["551100"],
          user: USER,
        }).pipe(Effect.provide(on.layer));

        yield* loadMemoryContext({
          conversationId: CONVERSATION_ID,
          privateConversation: true,
          codingEnabled: true,
          continuationRepositoryIds: ["551100", "904812"],
          user: USER,
        }).pipe(Effect.provide(many.layer));

        expect(withoutCoding.allowedScopes).toStrictEqual([WORKSPACE_SCOPE]);
        expect(off.allowedScopesForConversation).toHaveBeenCalledWith(
          expect.objectContaining({ extraRepositoryIds: [] }),
        );
        expect(on.allowedScopesForConversation).toHaveBeenCalledWith(
          expect.objectContaining({ extraRepositoryIds: ["551100"] }),
        );
        expect(many.allowedScopesForConversation).toHaveBeenCalledWith(
          expect.objectContaining({ extraRepositoryIds: ["551100", "904812"] }),
        );
      }),
  );

  it.effect("caps the circle profiles and keeps only the most recently touched repository", () =>
    Effect.gen(function* () {
      const scopes = [
        WORKSPACE_SCOPE,
        circleScope("circle-1"),
        circleScope("circle-2"),
        circleScope("circle-3"),
        circleScope("circle-4"),
        circleScope("circle-5"),
        repositoryScope("904812", "reintersect/reintersect"),
        repositoryScope("551100", "reintersect/docs"),
      ];
      const { layer } = makeStubs({
        scopes,
        profiles: [
          profile(WORKSPACE_SCOPE, "Reintersect", "2026-09-01T10:00:00Z"),
          profile(circleScope("circle-1"), "One", "2026-09-01T10:00:00Z"),
          profile(circleScope("circle-2"), "Two", "2026-09-02T10:00:00Z"),
          profile(circleScope("circle-3"), "Three", "2026-09-03T10:00:00Z"),
          profile(circleScope("circle-4"), "Four", "2026-09-04T10:00:00Z"),
          profile(circleScope("circle-5"), "Five", "2026-09-05T10:00:00Z"),
          profile(
            repositoryScope("904812", "reintersect/reintersect"),
            "reintersect/reintersect",
            "2026-09-01T10:00:00Z",
          ),
          profile(
            repositoryScope("551100", "reintersect/docs"),
            "reintersect/docs",
            "2026-09-02T10:00:00Z",
          ),
        ],
        conversation: {
          memberId: USER.memberId,
          participants: [{ memberId: "member-2" }],
          sharedWithMembers: [{ memberId: "member-2" }, { memberId: "member-3" }],
          codingSandbox: {
            repositories: [
              sandboxRepository("904812", "reintersect", "reintersect"),
              sandboxRepository("551100", "reintersect", "docs"),
            ],
          },
        },
      });

      const context = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: true,
        codingEnabled: true,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(layer));

      expect(context.profiles.circles).toHaveLength(4);
      expect(context.profiles.circles[0]?.name).toBe("Five");
      expect(context.profiles.workspace?.name).toBe("Reintersect");
      expect(context.profiles.repositories.map(({ name }) => name)).toStrictEqual([
        "reintersect/reintersect",
      ]);
      expect(context.participantMemberIds).toStrictEqual([USER.memberId, "member-2", "member-3"]);
      expect(context.repositories).toStrictEqual([
        { repositoryId: "904812", label: "reintersect/reintersect" },
        { repositoryId: "551100", label: "reintersect/docs" },
      ]);
    }),
  );

  it.effect("carries the workspace know-how only while the workspace holds a narrative", () =>
    Effect.gen(function* () {
      const workspaceProfile = profile(WORKSPACE_SCOPE, "Reintersect", "2026-09-01T10:00:00Z");
      const withNarrative = makeStubs({
        scopes: [WORKSPACE_SCOPE],
        profiles: [{ ...workspaceProfile, knowHow: "The team ships from the release branch." }],
      });
      const withoutNarrative = makeStubs({
        scopes: [WORKSPACE_SCOPE],
        profiles: [workspaceProfile],
      });

      const known = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: false,
        codingEnabled: false,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(withNarrative.layer));
      const unknown = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: false,
        codingEnabled: false,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(withoutNarrative.layer));

      expect(known.profiles.knowHow).toStrictEqual({
        name: "Reintersect",
        summary: "The team ships from the release branch.",
      });
      expect(unknown.profiles.knowHow).toBeUndefined();
    }),
  );

  it.effect("holds the dated memories for the turn only while the extras are on", () =>
    Effect.gen(function* () {
      const due = [
        {
          id: "memory-1",
          text: "Bruno St John ships the memory rewrite on 18 September 2026.",
          kind: "commitment",
          date: "2026-09-18",
        },
      ];
      const on = makeStubs({
        scopes: [WORKSPACE_SCOPE],
        timeZone: "Europe/Lisbon",
        upcoming: { due, expiring: [] },
      });
      const off = makeStubs({ scopes: [WORKSPACE_SCOPE], upcoming: { due, expiring: [] } });

      const withExtras = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: true,
        codingEnabled: false,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(on.layer));

      flags.memoryExtras.mockReturnValue(Effect.succeed(false));

      const withoutExtras = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: true,
        codingEnabled: false,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(off.layer));

      expect(withExtras.today?.due).toStrictEqual(due);
      expect(withExtras.today?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
      expect(on.upcomingMemories).toHaveBeenCalledWith(
        expect.objectContaining({ scopes: [WORKSPACE_SCOPE], timeZone: "Europe/Lisbon" }),
      );
      expect(withoutExtras.today).toBeUndefined();
      expect(off.upcomingMemories).not.toHaveBeenCalled();
    }),
  );

  it.effect("labels the allowed circle scopes by name and asks for no others", () =>
    Effect.gen(function* () {
      const { findMany, layer } = makeStubs({
        scopes: [WORKSPACE_SCOPE, circleScope("circle-1"), circleScope("circle-2")],
        circles: [{ id: "circle-1", name: "Platform" }],
      });

      const context = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: true,
        codingEnabled: false,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(layer));

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ["circle-1", "circle-2"] } } }),
      );
      expect(context.circleLabels.get("circle-1")).toBe("Platform");
      expect(context.circleLabels.has("circle-2")).toBe(false);
    }),
  );

  it.effect("serves the empty context when the memory read fails", () =>
    Effect.gen(function* () {
      const { layer } = makeStubs({ scopesFail: true });

      const context = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: true,
        codingEnabled: true,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(layer));

      expect(context.allowedScopes).toStrictEqual([]);
      expect(context.repositories).toStrictEqual([]);
      expect(context.profiles.circles).toStrictEqual([]);
      expect(context.circleLabels.size).toBe(0);
      expect(context.connectedCircle).toBe(false);
    }),
  );
});

describe("loadMemoryContext in a connected circle", () => {
  const conversationFromPost = {
    memberId: USER.memberId,
    participants: [],
    sharedWithMembers: [],
    sharedWithCircles: [],
    initiatedFromPost: { teamId: "circle-1" },
    codingSandbox: null,
  };
  const grantedScopes = [
    MEMBER_SCOPE,
    WORKSPACE_SCOPE,
    circleScope("circle-1"),
    circleScope("circle-2"),
    repositoryScope("904812", "reintersect/reintersect"),
  ];
  const due = [
    {
      id: "memory-1",
      text: "Bruno St John ships the memory rewrite on 18 September 2026.",
      kind: "commitment",
      date: "2026-09-18",
    },
  ];

  it.effect("keeps only the connected circle's scope and skips know-how and today", () =>
    Effect.gen(function* () {
      const stubs = makeStubs({
        scopes: grantedScopes,
        conversation: conversationFromPost,
        connectedTeamIds: ["circle-1"],
        upcoming: { due, expiring: [] },
      });

      const context = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: true,
        codingEnabled: true,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(stubs.layer));

      expect(stubs.peerFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { teamId: { in: ["circle-1"] }, status: { in: ["active", "paused"] } },
        }),
      );
      expect(context.connectedCircle).toBe(true);
      expect(context.allowedScopes).toStrictEqual([circleScope("circle-1")]);
      expect(stubs.get).toHaveBeenCalledWith({ scopes: [circleScope("circle-1")] });
      expect(context.profiles.knowHow).toBeUndefined();
      expect(context.today).toBeUndefined();
      expect(context.answerStyle).toBeUndefined();
      expect(context.repositories).toStrictEqual([]);
      expect(stubs.upcomingMemories).not.toHaveBeenCalled();
    }),
  );

  it.effect("keeps the full scope when the conversation's circle has no live connection", () =>
    Effect.gen(function* () {
      const stubs = makeStubs({
        scopes: grantedScopes,
        conversation: conversationFromPost,
        upcoming: { due, expiring: [] },
      });

      const context = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: true,
        codingEnabled: true,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(stubs.layer));

      expect(context.connectedCircle).toBe(false);
      expect(context.allowedScopes).toStrictEqual(grantedScopes);
      expect(context.today?.due).toStrictEqual(due);
    }),
  );

  it.effect("stays held to the circle when the memory read times out", () =>
    Effect.gen(function* () {
      const stubs = makeStubs({
        scopes: grantedScopes,
        scopesHang: true,
        conversation: conversationFromPost,
        connectedTeamIds: ["circle-1"],
      });

      const fiber = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: true,
        codingEnabled: true,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(stubs.layer), Effect.fork);

      yield* TestClock.adjust("3 seconds");

      const context = yield* Fiber.join(fiber);

      expect(context.connectedCircle).toBe(true);
      expect(context.allowedScopes).toStrictEqual([]);
      expect(context.repositories).toStrictEqual([]);
    }),
  );

  it.effect("stays held to the circle when the memory read fails", () =>
    Effect.gen(function* () {
      const stubs = makeStubs({
        scopes: grantedScopes,
        scopesFail: true,
        conversation: conversationFromPost,
        connectedTeamIds: ["circle-1"],
      });

      const context = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: true,
        codingEnabled: true,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(stubs.layer));

      expect(context.connectedCircle).toBe(true);
      expect(context.allowedScopes).toStrictEqual([]);
    }),
  );

  it.effect("treats the turn as connected when the connection check fails", () =>
    Effect.gen(function* () {
      const stubs = makeStubs({
        scopes: grantedScopes,
        peersFail: true,
        conversation: conversationFromPost,
      });

      const context = yield* loadMemoryContext({
        conversationId: CONVERSATION_ID,
        privateConversation: true,
        codingEnabled: true,
        continuationRepositoryIds: [],
        user: USER,
      }).pipe(Effect.provide(stubs.layer));

      expect(context.connectedCircle).toBe(true);
      expect(context.allowedScopes).toStrictEqual([]);
      expect(stubs.allowedScopesForConversation).not.toHaveBeenCalled();
    }),
  );
});
