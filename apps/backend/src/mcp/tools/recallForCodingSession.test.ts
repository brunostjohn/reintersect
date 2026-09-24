import type { MemoryScope, RetrievedMemory } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { AgentConversationContext } from "@reintersect/background-jobs/ai/tools";
import { MemoryScheduling } from "@reintersect/background-jobs/services";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { RecallForCodingSessionLive } from "#mcp/tools/recallForCodingSession";
import { mcpConversationContext } from "#mcp/utils/memoryToolContext";

const USER = { userId: "user_1", memberId: "member_1", orgId: "org_1" };
const MEMBER_SCOPE: MemoryScope = { kind: "member", organizationId: "org_1", memberId: "member_1" };
const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: "org_1" };

const FACT: RetrievedMemory = {
  id: "memory_1",
  text: "The worker is deployed from a Docker image.",
  kind: "knowledge",
  salience: "useful",
  entities: [],
  scope: WORKSPACE_SCOPE,
  aboutMemberId: null,
  createdAt: new Date("2026-05-12T10:00:00.000Z"),
  validUntil: null,
  dueAt: null,
  tag: null,
  score: 1,
  hop: 0,
  sources: [],
};

interface StubOptions {
  granted: ReadonlyArray<MemoryScope>;
  repositoryId: Option.Option<string>;
  retrieve: ReturnType<typeof vi.fn>;
}

const makeStubs = ({
  granted = [MEMBER_SCOPE, WORKSPACE_SCOPE],
  repositoryId = Option.none<string>(),
  retrieve = vi.fn(() => Effect.succeed([FACT])),
}: Partial<StubOptions> = {}) =>
  Effect.gen(function* () {
    const capture = vi.fn(() => Effect.void);
    const scheduleMemoryReinforcement = vi.fn(() => Effect.void);
    const getProfiles = vi.fn(() => Effect.succeed([]));
    const agentMemory = Layer.succeed(AgentMemory, {
      access: { allowedScopesForMember: () => Effect.succeed(granted) },
      retrieve,
      profile: { get: getProfiles },
    } as unknown as AgentMemory);
    const repositoryAccess = Layer.succeed(MemoryRepositoryAccess, {
      accessibleRepositoryIds: () =>
        Effect.succeed({ verified: new Set<string>(), degraded: false }),
      repositoryIdByFullName: () => Effect.succeed(repositoryId),
    });
    const context = yield* mcpConversationContext({
      currentUser: USER,
      toolName: "RecallForCodingSession",
    }).pipe(Effect.provide(Layer.merge(agentMemory, repositoryAccess)));

    const layer = Layer.mergeAll(
      agentMemory,
      repositoryAccess,
      Layer.succeed(CurrentUser, USER),
      Layer.succeed(AnalyticsService, {
        forSubject: () => ({ capture }),
      } as unknown as AnalyticsService),
      Layer.succeed(MemoryScheduling, {
        scheduleMemoryReinforcement,
      } as unknown as MemoryScheduling["Type"]),
      Layer.succeed(AgentConversationContext, context),
    );

    return {
      capture,
      getProfiles,
      layer,
      record: context.memory.record,
      retrieve,
      scheduleMemoryReinforcement,
    };
  });

describe("RecallForCodingSession", () => {
  it.effect(
    "searches the member's scopes plus the named repository and records the injection",
    () =>
      Effect.gen(function* () {
        const { capture, getProfiles, layer, record, retrieve, scheduleMemoryReinforcement } =
          yield* makeStubs({ repositoryId: Option.some("904812") });

        const result = yield* RecallForCodingSessionLive({
          prompt: "starting a session in reintersect/reintersect on branch dev",
          repository: "reintersect/reintersect",
          branch: "dev",
          host: "claudeCode",
        }).pipe(Effect.provide(layer));

        expect(result.memoryIds).toStrictEqual(["memory_1"]);
        expect(result.context).toContain("The worker is deployed from a Docker image.");
        expect(retrieve).toHaveBeenCalledWith(
          expect.objectContaining({
            hops: 1,
            limit: 8,
            scopes: [
              MEMBER_SCOPE,
              WORKSPACE_SCOPE,
              {
                kind: "repository",
                organizationId: "org_1",
                repositoryId: "904812",
                repositoryFullName: "reintersect/reintersect",
              },
            ],
          }),
        );
        expect(getProfiles).toHaveBeenCalledWith({
          scopes: [
            MEMBER_SCOPE,
            {
              kind: "repository",
              organizationId: "org_1",
              repositoryId: "904812",
              repositoryFullName: "reintersect/reintersect",
            },
          ],
        });
        expect((yield* Ref.get(record)).injectedIds).toStrictEqual(["memory_1"]);
        expect(scheduleMemoryReinforcement).toHaveBeenCalledWith(
          expect.objectContaining({
            memoryIds: ["memory_1"],
            organizationId: "org_1",
            reason: "injected",
          }),
        );
        expect(capture).toHaveBeenCalledWith("coding_session_recalled", {
          host: "claudeCode",
          memory_count: 1,
          profile_count: 0,
          repository_id: "904812",
          has_branch: true,
        });
      }),
  );

  it.effect("recalls nothing when the member holds no scopes", () =>
    Effect.gen(function* () {
      const { layer, retrieve } = yield* makeStubs({ granted: [] });

      const result = yield* RecallForCodingSessionLive({ prompt: "anything at all here" }).pipe(
        Effect.provide(layer),
      );

      expect(result).toStrictEqual({ context: "", memoryIds: [] });
      expect(retrieve).not.toHaveBeenCalled();
    }),
  );

  it.effect("answers with an empty block instead of failing when retrieval breaks", () =>
    Effect.gen(function* () {
      const { capture, layer } = yield* makeStubs({
        retrieve: vi.fn(() => Effect.die("meilisearch down")),
      });

      const result = yield* RecallForCodingSessionLive({ prompt: "anything at all here" }).pipe(
        Effect.provide(layer),
      );

      expect(result).toStrictEqual({ context: "", memoryIds: [] });
      expect(capture).toHaveBeenCalledWith(
        "coding_session_recalled",
        expect.objectContaining({ host: "other", memory_count: 0 }),
      );
    }),
  );
});
