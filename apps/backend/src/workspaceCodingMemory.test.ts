import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, type Context, Effect, Layer } from "effect";
import { workspaceCodingMemory } from "#workspaceCodingMemory";

const ORG_ID = "org_1";

interface Seed {
  readonly hosts: ReadonlyArray<unknown>;
  readonly branches: ReadonlyArray<unknown>;
  readonly contributors: ReadonlyArray<unknown>;
  readonly members: ReadonlyArray<unknown>;
  readonly authors: ReadonlyArray<unknown>;
}

const EMPTY: Seed = { hosts: [], branches: [], contributors: [], members: [], authors: [] };

const prismaStub = (seed: Seed) =>
  Layer.succeed(PrismaService, {
    agentCodingSession: {
      groupBy: ({ by }: { readonly by: ReadonlyArray<string> }) => {
        if (by.includes("host")) return Effect.succeed(seed.hosts);
        if (by.includes("branch")) return Effect.succeed(seed.branches);
        if (by.includes("repositoryId")) return Effect.succeed(seed.contributors);

        return Effect.succeed(seed.members);
      },
    },
    agentMemoryProvenance: { groupBy: () => Effect.succeed(seed.authors) },
  } as unknown as Context.Tag.Service<typeof PrismaService>);

const overview = (seed: Partial<Seed>) =>
  workspaceCodingMemory(ORG_ID).pipe(Effect.provide(prismaStub({ ...EMPTY, ...seed })));

const hostRow = (
  repositoryId: string,
  repositoryFullName: string | null,
  host: string,
  sessions: number,
  lastEventAt: string,
) => ({
  repositoryId,
  repositoryFullName,
  host,
  _count: { _all: sessions },
  _max: { lastEventAt: new Date(lastEventAt) },
});

const APP_NEWEST = "2026-09-20T12:00:00.000Z";
const SDK_NEWEST = "2026-09-21T08:00:00.000Z";

const TWO_REPOSITORIES: Partial<Seed> = {
  hosts: [
    hostRow("1", "reintersect/app", "claudeCode", 7, APP_NEWEST),
    hostRow("1", "reintersect/app", "cursor", 2, "2026-09-18T09:00:00.000Z"),
    hostRow("2", "reintersect/sdk", "codex", 3, SDK_NEWEST),
  ],
  branches: [
    { repositoryId: "1", branch: "dev" },
    { repositoryId: "1", branch: "rei-memory-extras" },
    { repositoryId: "1", branch: "rei-coding-time" },
    { repositoryId: "2", branch: "dev" },
  ],
  contributors: [
    { repositoryId: "1", memberId: "member_bruno" },
    { repositoryId: "1", memberId: "member_austin" },
    { repositoryId: "2", memberId: "member_bruno" },
  ],
  members: [
    { memberId: "member_bruno", _count: { _all: 9 } },
    { memberId: "member_austin", _count: { _all: 3 } },
  ],
  authors: [{ authorMemberId: "member_bruno" }, { authorMemberId: "member_kate" }],
};

describe("workspaceCodingMemory", () => {
  it.effect(
    "counts branches, hosts and contributors per repository, newest repository first",
    Effect.fn(function* () {
      const result = yield* overview(TWO_REPOSITORIES);

      expect(result.enabled).toBe(true);
      expect(result.repositories).toStrictEqual([
        {
          repositoryId: "2",
          fullName: "reintersect/sdk",
          branchCount: 1,
          sessionCount: 3,
          contributorCount: 1,
          lastActivityAt: new Date(SDK_NEWEST).getTime(),
          hosts: [{ host: "codex", sessionCount: 3 }],
        },
        {
          repositoryId: "1",
          fullName: "reintersect/app",
          branchCount: 3,
          sessionCount: 9,
          contributorCount: 2,
          lastActivityAt: new Date(APP_NEWEST).getTime(),
          hosts: [
            { host: "claudeCode", sessionCount: 7 },
            { host: "cursor", sessionCount: 2 },
          ],
        },
      ]);
    }),
  );

  it.effect(
    "counts every member with a session or an authored memory exactly once",
    Effect.fn(function* () {
      const result = yield* overview(TWO_REPOSITORIES);

      expect(result.totals).toStrictEqual({
        contributorCount: 3,
        repositoryCount: 2,
        sessionCount: 12,
      });
    }),
  );

  it.effect(
    "keeps the newest name of a renamed repository and merges its host counts",
    Effect.fn(function* () {
      const result = yield* overview({
        hosts: [
          hostRow("1", "reintersect/old-app", "claudeCode", 4, "2026-09-10T09:00:00.000Z"),
          hostRow("1", "reintersect/app", "claudeCode", 2, APP_NEWEST),
        ],
      });

      expect(result.repositories).toStrictEqual([
        {
          repositoryId: "1",
          fullName: "reintersect/app",
          branchCount: 0,
          sessionCount: 6,
          contributorCount: 0,
          lastActivityAt: new Date(APP_NEWEST).getTime(),
          hosts: [{ host: "claudeCode", sessionCount: 6 }],
        },
      ]);
    }),
  );

  it.effect(
    "leaves out a repository that never recorded a name",
    Effect.fn(function* () {
      const result = yield* overview({
        hosts: [hostRow("3", null, "codex", 5, APP_NEWEST)],
        members: [{ memberId: "member_bruno", _count: { _all: 5 } }],
      });

      expect(result.repositories).toStrictEqual([]);
      expect(result.totals).toStrictEqual({
        contributorCount: 1,
        repositoryCount: 0,
        sessionCount: 5,
      });
    }),
  );

  it.effect(
    "returns at most twenty repositories while reporting the real count",
    Effect.fn(function* () {
      const result = yield* overview({
        hosts: Array.map(Array.range(1, 26), (index) =>
          hostRow(
            `repo_${index}`,
            `reintersect/repo-${index}`,
            "codex",
            1,
            `2026-09-${String(index).padStart(2, "0")}T09:00:00.000Z`,
          ),
        ),
      });

      expect(result.repositories).toHaveLength(20);
      expect(result.repositories[0]?.fullName).toBe("reintersect/repo-26");
      expect(result.totals.repositoryCount).toBe(26);
    }),
  );

  it.effect(
    "returns empty totals for a workspace that has never run a coding agent",
    Effect.fn(function* () {
      const result = yield* overview({});

      expect(result.repositories).toStrictEqual([]);
      expect(result.totals).toStrictEqual({
        contributorCount: 0,
        repositoryCount: 0,
        sessionCount: 0,
      });
    }),
  );
});
