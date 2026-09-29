import type { MemoryScope, RetrievedMemory } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import {
  AgentMemory,
  MemoryRepositoryAccess,
  scopeKey as memoryScopeKey,
  RepositoryAccessUnavailable,
} from "@reintersect/agent-memory";
import { AgentConversationContext } from "@reintersect/background-jobs/ai/tools";
import { MemoryScheduling } from "@reintersect/background-jobs/services";
import { agentMemoryAccessibleBy, PrismaService } from "@reintersect/database";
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
  getProfiles: ReturnType<typeof vi.fn>;
  findCurrent: ReturnType<typeof vi.fn>;
  capture: ReturnType<typeof vi.fn>;
  repositoryResolutionFailure: boolean;
}

const makeStubs = ({
  granted = [MEMBER_SCOPE, WORKSPACE_SCOPE],
  repositoryId = Option.none<string>(),
  retrieve = vi.fn(() => Effect.succeed([FACT])),
  getProfiles = vi.fn(() => Effect.succeed([])),
  findCurrent = vi.fn(() => Effect.succeed([])),
  capture = vi.fn(() => Effect.void),
  repositoryResolutionFailure = false,
}: Partial<StubOptions> = {}) =>
  Effect.gen(function* () {
    const scheduleMemoryReinforcement = vi.fn(() => Effect.void);
    const agentMemory = Layer.succeed(AgentMemory, {
      access: { allowedScopesForMember: () => Effect.succeed(granted) },
      retrieve,
      profile: { get: getProfiles },
    } as unknown as AgentMemory);
    const repositoryAccess = Layer.succeed(MemoryRepositoryAccess, {
      accessibleRepositoryIds: () =>
        Effect.succeed({ verified: new Set<string>(), degraded: false }),
      repositoryIdByFullName: () =>
        repositoryResolutionFailure
          ? Effect.fail(
              new RepositoryAccessUnavailable({ message: "Repository access is unavailable." }),
            )
          : Effect.succeed(repositoryId),
    });
    const prisma = Layer.succeed(PrismaService, {
      agentMemory: { findMany: findCurrent },
    } as unknown as PrismaService);
    const context = yield* mcpConversationContext({
      currentUser: USER,
      toolName: "RecallForCodingSession",
    }).pipe(Effect.provide(Layer.merge(agentMemory, repositoryAccess)));

    const layer = Layer.mergeAll(
      agentMemory,
      repositoryAccess,
      prisma,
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
      findCurrent,
      layer,
      record: context.memory.record,
      retrieve,
      scheduleMemoryReinforcement,
    };
  });

describe("RecallForCodingSession", () => {
  it.effect(
    "searches granted scopes and the named repository without treating retrieval as use",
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
        expect(
          result.items.filter(({ kind }) => kind === "fact").map(({ memoryId }) => memoryId),
        ).toStrictEqual(result.memoryIds);
        expect(result.items.every(({ text }) => result.context.includes(text))).toBe(true);
        expect(result.scopeKey).toBe("org_1:member_1");
        expect(result.status).toBe("complete");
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
        expect((yield* Ref.get(record)).injectedIds).toStrictEqual([]);
        expect(scheduleMemoryReinforcement).not.toHaveBeenCalled();
        expect(capture).toHaveBeenCalledWith("coding_session_recalled", {
          host: "claudeCode",
          memory_count: 1,
          profile_count: 0,
          repository_id: "904812",
          has_branch: true,
          trigger: "startup",
          outcome: "complete",
          context_chars: result.context.length,
          invalidated_count: 0,
          duration_ms: expect.any(Number),
        });
      }),
  );

  it.effect(
    "preserves known IDs when there are no granted scopes even if the repository resolves",
    () =>
      Effect.gen(function* () {
        const knownMemoryIds = ["personal_memory"];
        const knownProfileKey = `profile:${memoryScopeKey(MEMBER_SCOPE)}`;
        const { layer, getProfiles, retrieve } = yield* makeStubs({
          granted: [],
          repositoryId: Option.some("904812"),
        });

        const result = yield* RecallForCodingSessionLive({
          prompt: "anything at all here",
          repository: "reintersect/reintersect",
          knownMemoryIds,
          knownProfileKeys: [knownProfileKey],
        }).pipe(Effect.provide(layer));

        expect(result).toStrictEqual({
          context: "",
          memoryIds: [],
          items: [],
          invalidatedMemoryIds: [],
          invalidatedProfileKeys: [],
          scopeKey: "org_1:member_1",
          status: "partial",
        });
        expect(retrieve).not.toHaveBeenCalled();
        expect(getProfiles).not.toHaveBeenCalled();
      }),
  );

  it.effect("invalidates known profile keys when a successful profile lookup returns none", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeStubs();
      const knownProfileKey = `profile:${memoryScopeKey(MEMBER_SCOPE)}`;

      const result = yield* RecallForCodingSessionLive({
        prompt: "anything at all here",
        knownProfileKeys: [knownProfileKey],
      }).pipe(Effect.provide(layer));

      expect(result.invalidatedProfileKeys).toStrictEqual([knownProfileKey]);
      expect(result.status).toBe("complete");
    }),
  );

  it.effect(
    "does not invalidate current fact or profile keys when repository resolution degrades",
    () =>
      Effect.gen(function* () {
        const knownMemoryIds = ["repository_fact"];
        const knownProfileKeys = [
          `profile:${memoryScopeKey({
            kind: "repository",
            organizationId: USER.orgId,
            repositoryId: "904812",
            repositoryFullName: "reintersect/reintersect",
          })}`,
        ];
        const { layer, findCurrent, getProfiles } = yield* makeStubs({
          findCurrent: vi.fn(() => Effect.succeed([])),
          getProfiles: vi.fn(() => Effect.succeed([])),
          repositoryResolutionFailure: true,
          retrieve: vi.fn(() => Effect.succeed([])),
        });

        const result = yield* RecallForCodingSessionLive({
          prompt: "anything at all here",
          repository: "reintersect/reintersect",
          knownMemoryIds,
          knownProfileKeys,
        }).pipe(Effect.provide(layer));

        expect(result.invalidatedMemoryIds).toStrictEqual([]);
        expect(result.invalidatedProfileKeys).toStrictEqual([]);
        expect(result.status).toBe("partial");
        expect(findCurrent).toHaveBeenCalledTimes(1);
        expect(getProfiles).toHaveBeenCalledWith({ scopes: [MEMBER_SCOPE] });
      }),
  );

  it.effect("distinguishes a successful empty retrieval from a partial retrieval failure", () =>
    Effect.gen(function* () {
      const empty = yield* makeStubs({
        retrieve: vi.fn(() => Effect.succeed([])),
      });
      const emptyResult = yield* RecallForCodingSessionLive({
        prompt: "anything at all here",
      }).pipe(Effect.provide(empty.layer));

      const partial = yield* makeStubs({
        retrieve: vi.fn(() => Effect.fail("meilisearch down")),
      });
      const partialResult = yield* RecallForCodingSessionLive({
        prompt: "anything at all here",
      }).pipe(Effect.provide(partial.layer));

      expect(emptyResult.context).toBe("");
      expect(emptyResult.status).toBe("complete");
      expect(partialResult.context).toBe("");
      expect(partialResult.status).toBe("partial");
    }),
  );

  it.effect("invalidates IDs outside the currently accessible scopes", () =>
    Effect.gen(function* () {
      const knownMemoryIds = ["memory_current", "memory_outside_scope", "memory_deleted"];
      const findCurrent = vi.fn(() => Effect.succeed([{ id: "memory_current" }]));
      const { layer } = yield* makeStubs({
        granted: [WORKSPACE_SCOPE],
        findCurrent,
      });

      const result = yield* RecallForCodingSessionLive({
        prompt: "anything at all here",
        knownMemoryIds,
      }).pipe(Effect.provide(layer));

      expect(result.invalidatedMemoryIds).toStrictEqual(["memory_outside_scope", "memory_deleted"]);
      expect(findCurrent).toHaveBeenCalledWith({
        where: expect.objectContaining({
          supersededAt: null,
          forgottenAt: null,
          retiredAt: null,
          id: { in: knownMemoryIds },
          scopeKey: { in: [memoryScopeKey(WORKSPACE_SCOPE)] },
          AND: expect.arrayContaining([
            agentMemoryAccessibleBy(USER),
            expect.objectContaining({
              OR: expect.arrayContaining([
                { validUntil: null },
                { validUntil: { gt: expect.any(Date) } },
              ]),
            }),
          ]),
        }),
        select: { id: true },
      });
    }),
  );

  it.effect("keeps recall successful when analytics fails", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeStubs({
        capture: vi.fn(() => Effect.fail("analytics down")),
      });

      const result = yield* RecallForCodingSessionLive({ prompt: "anything at all here" }).pipe(
        Effect.provide(layer),
      );

      expect(result.memoryIds).toStrictEqual(["memory_1"]);
      expect(result.status).toBe("complete");
    }),
  );
});
