import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { GithubCoding } from "@reintersect/background-jobs";
import {
  PosthogService,
  RecentActivity,
  RedisClientService,
  writeCodingRepositories,
} from "@reintersect/effect/services";
import { RecentActivityTestLayer } from "@reintersect/effect/test";
import { Array, type Context, Effect, Layer, Ref, Schema } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { AgentsRPCLive } from "#routes/agents";
import { AgentsRPC } from "#rpc";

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
  Layer.succeed(GithubCoding, { listRepositories } as unknown as Context.Tag.Service<
    typeof GithubCoding
  >);

const agentsStubs = (github: Layer.Layer<GithubCoding>) =>
  Layer.mergeAll(
    RecentActivityTestLayer,
    github,
    Layer.succeed(PosthogService, {
      isFeatureEnabled: () => Effect.succeed(false),
    } as unknown as Context.Tag.Service<typeof PosthogService>),
    KeyValueStore.layerMemory,
    Layer.succeed(RedisClientService, {
      expire: () => Effect.void,
    } as unknown as RedisClientService),
  );

const agentsLayer = (github: Layer.Layer<GithubCoding>) =>
  AgentsRPCLive.pipe(Layer.provideMerge(agentsStubs(github)));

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
