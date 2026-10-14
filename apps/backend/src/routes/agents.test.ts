import type { UnauthorizedError } from "#errors/index";
import { KeyValueStore } from "@effect/platform";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { GithubCoding } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  MeilisearchService,
  PosthogService,
  RecentActivity,
  RedisClientService,
  writeCodingRepositories,
} from "@reintersect/effect/services";
import { RecentActivityTestLayer } from "@reintersect/effect/test";
import { Array, type Context, Effect, Layer, Ref, Schema } from "effect";
import { vi } from "vitest";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { AgentsRPCLive } from "#routes/agents";
import { AgentsRPC } from "#rpc";

const state = vi.hoisted(() => ({
  extrasEnabled: true,
  factsWhere: null as unknown,
}));

vi.mock("#memoryExtrasFlag", async () => {
  const effect = await import("effect");

  return { memoryExtrasEnabled: () => effect.Effect.succeed(state.extrasEnabled) };
});

class CodingGithubUnavailableError extends Schema.TaggedError<CodingGithubUnavailableError>()(
  "CodingGithubUnavailableError",
  {
    operation: Schema.String,
    message: Schema.String,
  },
) {}

const MEMBER_ID = "member_owner";
const OTHER_MEMBER_ID = "member_intruder";

const paidFor = (memberId: string, role = "owner") =>
  new Paid({
    paid: true,
    org: { id: "org_1", name: "Reintersect" },
    member: {
      id: memberId,
      role,
      userId: "user_1",
      organizationId: "org_1",
      createdAt: new Date(0),
    },
    session: { userId: "user_1", activeOrganizationId: "org_1" },
    user: { id: "user_1", email: "owner@example.com" },
  });

interface RepositoryStub {
  readonly repositoryId: string;
  readonly owner: string;
  readonly name: string;
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly private: boolean;
}

const repository: RepositoryStub = {
  repositoryId: "1",
  owner: "reintersect",
  name: "app",
  fullName: "reintersect/app",
  defaultBranch: "main",
  private: true,
};

const githubCodingStub = (
  listRepositories: (
    orgId: string,
  ) => Effect.Effect<
    ReadonlyArray<RepositoryStub>,
    CodingGithubUnavailableError,
    KeyValueStore.KeyValueStore | RedisClientService
  >,
) =>
  Layer.succeed(GithubCoding, {
    listRepositories,
    listRepositoriesCached: listRepositories,
  } as unknown as Context.Tag.Service<typeof GithubCoding>);

interface MemorySeed {
  readonly facts: ReadonlyArray<unknown>;
  readonly lastChange: unknown;
  readonly profiles: ReadonlyArray<unknown>;
}

const EMPTY_MEMORY_SEED: MemorySeed = { facts: [], lastChange: null, profiles: [] };

const prismaStub = (seed: MemorySeed) =>
  Layer.succeed(PrismaService, {
    agentMemoryScopeProfile: { findMany: () => Effect.succeed(seed.profiles) },
    agentMemory: {
      findMany: ({ where }: { readonly where: unknown }) => {
        state.factsWhere = where;

        return Effect.succeed(seed.facts);
      },
      findFirst: () => Effect.succeed(seed.lastChange),
    },
  } as unknown as Context.Tag.Service<typeof PrismaService>);

const agentsStubs = (github: Layer.Layer<GithubCoding>, prisma: Layer.Layer<PrismaService>) =>
  Layer.mergeAll(
    RecentActivityTestLayer,
    github,
    prisma,
    Layer.succeed(MeilisearchService, {} as Context.Tag.Service<typeof MeilisearchService>),
    Layer.succeed(PosthogService, {
      isFeatureEnabled: () => Effect.succeed(false),
    } as unknown as Context.Tag.Service<typeof PosthogService>),
    KeyValueStore.layerMemory,
    Layer.succeed(RedisClientService, {
      expire: () => Effect.void,
    } as unknown as RedisClientService),
  );

const agentsLayer = (
  github: Layer.Layer<GithubCoding>,
  prisma: Layer.Layer<PrismaService> = prismaStub(EMPTY_MEMORY_SEED),
) => AgentsRPCLive.pipe(Layer.provideMerge(agentsStubs(github, prisma)));

interface RecentActivityResult {
  readonly now: number;
  readonly entries: ReadonlyArray<{ readonly kind: string; readonly postId?: string }>;
}

interface CodingRepositoriesResult {
  readonly enabled: boolean;
  readonly connected: boolean;
  readonly repositories: ReadonlyArray<RepositoryStub>;
}

const listRecentActivity = AgentsRPC.accessHandler("ListRecentActivity").pipe(
  Effect.flatMap((handler) => (handler as unknown as () => Effect.Effect<RecentActivityResult>)()),
);

const listCodingRepositories = AgentsRPC.accessHandler("ListCodingRepositories").pipe(
  Effect.flatMap((handler) =>
    (handler as unknown as () => Effect.Effect<CodingRepositoriesResult>)(),
  ),
);

const workspaceCodingMemory = AgentsRPC.accessHandler("WorkspaceCodingMemory").pipe(
  Effect.flatMap((handler) => (handler as unknown as () => Effect.Effect<unknown>)()),
);

const repositoryMemoryCard = (repositoryId: string) =>
  AgentsRPC.accessHandler("RepositoryMemoryCard").pipe(
    Effect.flatMap((handler) =>
      (
        handler as unknown as (payload: {
          readonly repositoryId: string;
        }) => Effect.Effect<unknown, UnauthorizedError>
      )({ repositoryId }),
    ),
  );

describe("AgentsRPC.ListRecentActivity", () => {
  it.effect(
    "returns only the caller's entries newest first, capped at 50",
    Effect.fn(function* () {
      const result = yield* Effect.gen(function* () {
        const activity = yield* RecentActivity;

        yield* Effect.forEach(Array.range(1, 55), (index) =>
          activity.record(MEMBER_ID, { kind: "postViewed", postId: `post_${index}` }),
        );
        yield* Effect.forEach(Array.range(1, 2), (index) =>
          activity.record(OTHER_MEMBER_ID, { kind: "postViewed", postId: `intruder_${index}` }),
        );

        return yield* listRecentActivity;
      }).pipe(
        Effect.provide(agentsLayer(githubCodingStub(() => Effect.succeed([])))),
        Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)),
      );

      expect(result.entries).toHaveLength(50);
      expect(result.entries.every(({ kind }) => kind === "postViewed")).toBe(true);
      expect(result.entries[0]?.postId).toBe("post_55");
      expect(result.entries.at(-1)?.postId).toBe("post_6");
      expect(result.entries.some(({ postId }) => postId?.startsWith("intruder") === true)).toBe(
        false,
      );
    }),
  );

  it.effect(
    "returns only the kinds the suggestions read, filtered before the cap",
    Effect.fn(function* () {
      const result = yield* Effect.gen(function* () {
        const activity = yield* RecentActivity;

        yield* activity.record(MEMBER_ID, {
          kind: "replyCreated",
          replyId: "reply_1",
          postId: "post_reply",
        });
        yield* Effect.forEach(Array.range(1, 49), (index) =>
          activity.record(MEMBER_ID, { kind: "postViewed", postId: `post_${index}` }),
        );
        yield* Effect.forEach(Array.range(1, 30), () =>
          activity.record(MEMBER_ID, { kind: "circleViewed", teamId: "team_1", view: "board" }),
        );
        yield* Effect.forEach(Array.range(1, 30), (index) =>
          activity.record(MEMBER_ID, {
            kind: "chatMessageSent",
            messageId: `message_${index}`,
            teamId: "team_1",
            postId: null,
          }),
        );
        yield* activity.record(MEMBER_ID, {
          kind: "agentConversationViewed",
          conversationId: "conversation_1",
        });
        yield* activity.record(MEMBER_ID, { kind: "dmViewed", memberId: OTHER_MEMBER_ID });

        return yield* listRecentActivity;
      }).pipe(
        Effect.provide(agentsLayer(githubCodingStub(() => Effect.succeed([])))),
        Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)),
      );

      expect(result.entries).toHaveLength(50);
      expect(Array.dedupe(result.entries.map(({ kind }) => kind))).toStrictEqual([
        "postViewed",
        "replyCreated",
      ]);
      expect(result.entries[0]?.postId).toBe("post_49");
      expect(result.entries.at(-1)).toMatchObject({ kind: "replyCreated", postId: "post_reply" });
    }),
  );
});

describe("AgentsRPC.ListCodingRepositories", () => {
  it.effect(
    "lists repositories and serves the second call from the cache",
    Effect.fn(function* () {
      const calls = yield* Ref.make(0);

      const [first, second] = yield* Effect.all([
        listCodingRepositories,
        listCodingRepositories,
      ]).pipe(
        Effect.provide(
          agentsLayer(
            githubCodingStub((orgId) =>
              Ref.update(calls, (count) => count + 1).pipe(
                Effect.zipRight(writeCodingRepositories(orgId, [repository])),
                Effect.as([repository]),
              ),
            ),
          ),
        ),
        Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)),
      );

      expect(first).toStrictEqual({ enabled: true, connected: true, repositories: [repository] });
      expect(second).toStrictEqual(first);
      expect(yield* Ref.get(calls)).toBe(1);
    }),
  );

  it.effect(
    "reports a disconnected GitHub installation",
    Effect.fn(function* () {
      const result = yield* listCodingRepositories.pipe(
        Effect.provide(
          agentsLayer(
            githubCodingStub(() =>
              Effect.fail(
                new CodingGithubUnavailableError({
                  operation: "list installation repositories",
                  message: "unavailable",
                }),
              ),
            ),
          ),
        ),
        Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)),
      );

      expect(result).toStrictEqual({ enabled: true, connected: false, repositories: [] });
    }),
  );
});

const FACT_RECORDED_AT = new Date("2026-09-15T09:00:00.000Z");
const LAST_CHANGE_RECORDED_AT = new Date("2026-09-16T11:30:00.000Z");
const NARRATIVE = "The app repository ships the dashboard and the backend together.";
const PULL_REQUEST_URL = "https://github.com/reintersect/app/pull/12";
const LAST_CHANGE_URL = "https://github.com/reintersect/app/pull/31";

const connectorProvenance = (externalUrl: string) => ({
  sourceKind: "connector",
  externalRef: "github:pr:reintersect/app#12",
  externalUrl,
  conversation: null,
  post: null,
  reply: null,
});

const memorySeed: MemorySeed = {
  profiles: [
    {
      organizationId: "org_1",
      scopeKey: "repository:1",
      repositoryFullName: "reintersect/app",
      summary: NARRATIVE,
      summaryKind: "model",
      knowHow: null,
      knowHowGeneratedAt: null,
      knowHowModel: null,
      knowHowVersion: null,
      factsRevision: 4,
      summarizedRevision: 4,
      updatedAt: FACT_RECORDED_AT,
      member: null,
      team: null,
      organization: { name: "Reintersect" },
    },
  ],
  facts: [
    {
      id: "mem_core",
      text: "Deploys run from the dev branch.",
      kind: "knowledge",
      createdAt: FACT_RECORDED_AT,
      provenance: [connectorProvenance(PULL_REQUEST_URL)],
    },
    {
      id: "mem_decision",
      text: "The card reads the repository scope only.",
      kind: "decision",
      createdAt: FACT_RECORDED_AT,
      provenance: [
        {
          sourceKind: "agentConversation",
          externalRef: null,
          externalUrl: null,
          conversation: { id: "conv_1", title: "Repository card" },
          post: null,
          reply: null,
        },
      ],
    },
    {
      id: "mem_work_state",
      text: "The migration replay is still pending.",
      kind: "work_state",
      createdAt: FACT_RECORDED_AT,
      provenance: [],
    },
  ],
  lastChange: {
    text: "The pull request that renames the link columns is open.",
    createdAt: LAST_CHANGE_RECORDED_AT,
    provenance: [connectorProvenance(LAST_CHANGE_URL)],
  },
};

const cardFor = (repositoryId: string, seed: MemorySeed = EMPTY_MEMORY_SEED) =>
  repositoryMemoryCard(repositoryId).pipe(
    Effect.provide(
      agentsLayer(
        githubCodingStub(() => Effect.succeed([repository])),
        prismaStub(seed),
      ),
    ),
    Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)),
  );

describe("AgentsRPC.RepositoryMemoryCard", () => {
  beforeEach(() => {
    state.extrasEnabled = true;
    state.factsWhere = null;
  });

  it.effect(
    "returns the narrative, the newest facts and the last connector change",
    Effect.fn(function* () {
      const card = yield* cardFor(repository.repositoryId, memorySeed);

      expect(card).toStrictEqual({
        enabled: true,
        narrative: NARRATIVE,
        facts: [
          {
            memoryId: "mem_core",
            text: "Deploys run from the dev branch.",
            kind: "knowledge",
            recordedOn: FACT_RECORDED_AT.getTime(),
            permalink: PULL_REQUEST_URL,
          },
          {
            memoryId: "mem_decision",
            text: "The card reads the repository scope only.",
            kind: "decision",
            recordedOn: FACT_RECORDED_AT.getTime(),
            permalink: expect.stringContaining("/agents/conv_1"),
          },
          {
            memoryId: "mem_work_state",
            text: "The migration replay is still pending.",
            kind: "work_state",
            recordedOn: FACT_RECORDED_AT.getTime(),
            permalink: null,
          },
        ],
        lastChange: {
          text: "The pull request that renames the link columns is open.",
          permalink: LAST_CHANGE_URL,
        },
      });
      expect(state.factsWhere).toMatchObject({
        organizationId: "org_1",
        scopeKey: "repository:1",
        kind: { in: ["knowledge", "work_state", "decision"] },
      });
    }),
  );

  it.effect(
    "refuses a repository the workspace installation does not cover",
    Effect.fn(function* () {
      const error = yield* cardFor("999", memorySeed).pipe(Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(state.factsWhere).toBeNull();
    }),
  );

  it.effect(
    "returns the disabled card when the memory extras are off",
    Effect.fn(function* () {
      state.extrasEnabled = false;

      const card = yield* cardFor(repository.repositoryId, memorySeed);

      expect(card).toStrictEqual({
        enabled: false,
        narrative: null,
        facts: [],
        lastChange: null,
      });
    }),
  );
});

const CODING_LAST_EVENT_AT = new Date("2026-09-20T12:00:00.000Z");

const codingPrismaStub = Layer.succeed(PrismaService, {
  agentCodingSession: {
    groupBy: ({ by }: { readonly by: ReadonlyArray<string> }) => {
      if (by.includes("host")) {
        return Effect.succeed([
          {
            repositoryId: "1",
            repositoryFullName: "reintersect/app",
            host: "claudeCode",
            _count: { _all: 4 },
            _max: { lastEventAt: CODING_LAST_EVENT_AT },
          },
        ]);
      }

      if (by.includes("branch")) {
        return Effect.succeed([
          { repositoryId: "1", branch: "dev" },
          { repositoryId: "1", branch: "rei-memory-extras" },
        ]);
      }

      if (by.includes("repositoryId")) {
        return Effect.succeed([{ repositoryId: "1", memberId: MEMBER_ID }]);
      }

      return Effect.succeed([{ memberId: MEMBER_ID, _count: { _all: 4 } }]);
    },
  },
  agentMemoryProvenance: { groupBy: () => Effect.succeed([{ authorMemberId: OTHER_MEMBER_ID }]) },
} as unknown as Context.Tag.Service<typeof PrismaService>);

const codingOverviewFor = (memberId: string) =>
  workspaceCodingMemory.pipe(
    Effect.provide(
      agentsLayer(
        githubCodingStub(() => Effect.succeed([repository])),
        codingPrismaStub,
      ),
    ),
    Effect.provideService(CurrentPaid, paidFor(memberId, "member")),
  );

describe("AgentsRPC.WorkspaceCodingMemory", () => {
  beforeEach(() => {
    state.extrasEnabled = true;
  });

  it.effect(
    "gives a plain member the workspace counts without naming a branch",
    Effect.fn(function* () {
      const overview = yield* codingOverviewFor(OTHER_MEMBER_ID);

      expect(overview).toStrictEqual({
        enabled: true,
        repositories: [
          {
            repositoryId: "1",
            fullName: "reintersect/app",
            branchCount: 2,
            sessionCount: 4,
            contributorCount: 1,
            lastActivityAt: CODING_LAST_EVENT_AT.getTime(),
            hosts: [{ host: "claudeCode", sessionCount: 4 }],
          },
        ],
        totals: { contributorCount: 2, repositoryCount: 1, sessionCount: 4 },
      });
      expect(JSON.stringify(overview)).not.toContain("rei-memory-extras");
    }),
  );

  it.effect(
    "returns the disabled overview when the memory extras are off",
    Effect.fn(function* () {
      state.extrasEnabled = false;

      const overview = yield* codingOverviewFor(MEMBER_ID);

      expect(overview).toStrictEqual({
        enabled: false,
        repositories: [],
        totals: { contributorCount: 0, repositoryCount: 0, sessionCount: 0 },
      });
    }),
  );
});
