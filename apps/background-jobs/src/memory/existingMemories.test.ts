import type {
  MemoryDedupCandidate,
  MemoryDedupGroup,
  MemoryScope,
} from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { Effect, HashMap, Layer, Ref } from "effect";
import { existingMemorySources, subjectRoleFactCandidates } from "#memory/existingMemories";

const ORGANIZATION_ID = "existing-memories-organization";
const DEVIN_MEMBER_ID = "existing-memories-devin";
const TEAM_ID = "existing-memories-team";
const REPOSITORY_ID = "904812";
const CREATED_AT = new Date("2026-09-01T09:00:00.000Z");

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: ORGANIZATION_ID,
  memberId: DEVIN_MEMBER_ID,
};

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: ORGANIZATION_ID,
  teamId: TEAM_ID,
};

const REPOSITORY_SCOPE: MemoryScope = {
  kind: "repository",
  organizationId: ORGANIZATION_ID,
  repositoryId: REPOSITORY_ID,
  repositoryFullName: "reintersect/reintersect",
};

const HANDLES = {
  circleHandles: HashMap.make([TEAM_ID, "c1"]),
  memberHandles: HashMap.make([DEVIN_MEMBER_ID, "m2"]),
  repositoryHandles: HashMap.make([REPOSITORY_ID, "r1"]),
};

const candidate = (
  id: string,
  text: string,
  scope: MemoryScope,
  kind: MemoryDedupCandidate["kind"] = "knowledge",
): MemoryDedupCandidate => ({
  id,
  text,
  kind,
  scope,
  status: "current",
  contentHash: `hash-${id}`,
  createdAt: CREATED_AT,
  score: 1,
});

const CIRCLE_CANDIDATE = candidate(
  "memory-circle",
  "The Platform circle rebuilds its search indexes nightly.",
  CIRCLE_SCOPE,
);

const ROLE_FACT = candidate(
  "memory-role",
  "Devin Alvarez owns the billing service.",
  MEMBER_SCOPE,
  "profile",
);

const GROUPS: ReadonlyArray<MemoryDedupGroup> = [{ factIndex: 0, candidates: [CIRCLE_CANDIDATE] }];

const stubLayer = (calls: Ref.Ref<ReadonlyArray<unknown>>) =>
  Layer.succeed(AgentMemory, {
    findSubjectRoleFacts: (options: unknown) =>
      Ref.update(calls, (recorded) => [...recorded, options]).pipe(Effect.as([ROLE_FACT])),
  } as never);

describe("existingMemorySources", () => {
  it("renders a member scope role fact beside the dedup candidates", () => {
    const { existingMemories, memoryIds } = existingMemorySources(GROUPS, HANDLES, [ROLE_FACT]);

    expect(existingMemories).toStrictEqual([
      {
        handle: "e1",
        text: CIRCLE_CANDIDATE.text,
        kind: "knowledge",
        scope: { kind: "circle", circleHandle: "c1" },
        status: "current",
        recordedOn: CREATED_AT.toISOString(),
      },
      {
        handle: "e2",
        text: ROLE_FACT.text,
        kind: "profile",
        scope: { kind: "member", memberHandle: "m2" },
        status: "current",
        recordedOn: CREATED_AT.toISOString(),
      },
    ]);
    expect(memoryIds).toStrictEqual([
      { handle: "e1", memoryId: CIRCLE_CANDIDATE.id },
      { handle: "e2", memoryId: ROLE_FACT.id },
    ]);
  });

  it("keeps one entry for a role fact the dedup candidates already carry", () => {
    const { existingMemories } = existingMemorySources(
      [{ factIndex: 0, candidates: [ROLE_FACT] }],
      HANDLES,
      [ROLE_FACT],
    );

    expect(existingMemories).toHaveLength(1);
    expect(existingMemories[0]?.handle).toBe("e1");
  });

  it("drops a role fact whose member has no handle in this source", () => {
    const { existingMemories } = existingMemorySources(
      GROUPS,
      { ...HANDLES, memberHandles: HashMap.empty() },
      [ROLE_FACT],
    );

    expect(existingMemories).toHaveLength(1);
    expect(existingMemories[0]?.scope).toStrictEqual({ kind: "circle", circleHandle: "c1" });
  });
});

describe("subjectRoleFactCandidates", () => {
  it.effect("reads the role facts of the people in a circle target", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<unknown>>([]);

      const facts = yield* subjectRoleFactCandidates({
        memberIds: [DEVIN_MEMBER_ID],
        organizationId: ORGANIZATION_ID,
        scopes: [CIRCLE_SCOPE],
      }).pipe(Effect.provide(stubLayer(calls)));

      expect(facts).toStrictEqual([ROLE_FACT]);
      expect(yield* Ref.get(calls)).toStrictEqual([
        { limit: 12, memberIds: [DEVIN_MEMBER_ID], organizationId: ORGANIZATION_ID },
      ]);
    }),
  );

  it.effect("reads nothing for a repository target", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<unknown>>([]);

      const facts = yield* subjectRoleFactCandidates({
        memberIds: [DEVIN_MEMBER_ID],
        organizationId: ORGANIZATION_ID,
        scopes: [REPOSITORY_SCOPE],
      }).pipe(Effect.provide(stubLayer(calls)));

      expect(facts).toStrictEqual([]);
      expect(yield* Ref.get(calls)).toStrictEqual([]);
    }),
  );

  it.effect("reads nothing when the source names no people", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<unknown>>([]);

      const facts = yield* subjectRoleFactCandidates({
        memberIds: [],
        organizationId: ORGANIZATION_ID,
        scopes: [CIRCLE_SCOPE],
      }).pipe(Effect.provide(stubLayer(calls)));

      expect(facts).toStrictEqual([]);
      expect(yield* Ref.get(calls)).toStrictEqual([]);
    }),
  );
});
