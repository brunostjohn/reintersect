import type { MemoryRelation, MemoryScope, RetrievedMemory } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { GenericError } from "@reintersect/effect/errors";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer, Ref } from "effect";
import { vi } from "vitest";
import {
  AgentConversationContext,
  EMPTY_AGENT_TURN_MEMORY_RECORD,
} from "#ai/tools/conversationContext";
import { GithubCoding } from "#services/githubCoding";
import { MEMORY_POLICY_GUIDANCE } from "./memoryLib";
import { SearchMemoriesLive } from "./searchMemories";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const CONVERSATION_ID = "conversation-1";

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: USER.orgId };
const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: USER.orgId,
  teamId: "circle-1",
};

const FACT: RetrievedMemory = {
  id: "memory-1",
  text: "The deploy runs from dev, never main.",
  kind: "knowledge",
  salience: "useful",
  entities: [],
  scope: CIRCLE_SCOPE,
  aboutMemberId: null,
  createdAt: new Date("2026-09-01T10:00:00Z"),
  validUntil: null,
  dueAt: null,
  tag: null,
  score: 1,
  hop: 0,
  sources: [{ kind: "conversation", label: "Deploy runbook", permalink: "https://app/agents/c1" }],
};

const RELATION: MemoryRelation = {
  subject: "Reintersect",
  relation: "deploys_from",
  object: "dev",
  memoryId: "memory-1",
  scope: CIRCLE_SCOPE,
};

const makeStubs = ({
  fact = FACT,
  forMemories = vi.fn(() => Effect.succeed([RELATION])),
  sensitiveValues = [],
}: {
  fact?: RetrievedMemory;
  forMemories?: ReturnType<typeof vi.fn>;
  sensitiveValues?: ReadonlyArray<string>;
} = {}) =>
  Effect.gen(function* () {
    const retrieve = vi.fn(() => Effect.succeed([fact]));
    const allowedScopes = yield* Ref.make<ReadonlyArray<MemoryScope>>([
      WORKSPACE_SCOPE,
      CIRCLE_SCOPE,
    ]);
    const record = yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD);
    const assistantMessageId = yield* Ref.make("assistant-1");
    const attributionMemberId = yield* Ref.make<string | undefined>(undefined);

    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, USER),
      Layer.succeed(AgentMemory, { retrieve, relations: { forMemories } } as never),
      Layer.succeed(MemoryRepositoryAccess, {
        repositoryIdByFullName: () => Effect.succeedNone,
        accessibleRepositoryIds: () =>
          Effect.succeed({ verified: new Set<string>(), degraded: false }),
      }),
      Layer.succeed(GithubCoding, {} as never),
      Layer.succeed(AgentConversationContext, {
        conversationId: CONVERSATION_ID,
        todoSemaphore: yield* Effect.makeSemaphore(1),
        memory: {
          allowedScopes,
          privateConversation: true,
          participantMemberIds: [USER.memberId],
          assistantMessageId,
          attributionMemberId,
          record,
          sensitiveValues,
          codingEnabled: false,
          repositories: [],
        },
      }),
    );

    return { forMemories, layer, record, retrieve };
  });

describe("SearchMemories", () => {
  it.effect("searches the whole grant and records what it read", () =>
    Effect.gen(function* () {
      const { layer, record, retrieve } = yield* makeStubs();

      const result = yield* SearchMemoriesLive({ query: "how do deploys work" }).pipe(
        Effect.provide(layer),
      );

      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({ scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE], limit: 10 }),
      );
      expect(result.facts[0]).toMatchObject({
        memoryId: "memory-1",
        scope: "circle",
        circleId: "circle-1",
        learnedIn: "Deploy runbook",
        url: "https://app/agents/c1",
      });
      expect((yield* Ref.get(record)).searchedIds).toStrictEqual(["memory-1"]);
    }),
  );

  it.effect("hands back the connections between the names in what it found", () =>
    Effect.gen(function* () {
      const { forMemories, layer } = yield* makeStubs();

      const result = yield* SearchMemoriesLive({ query: "how do deploys work" }).pipe(
        Effect.provide(layer),
      );

      expect(forMemories).toHaveBeenCalledWith({ memoryIds: ["memory-1"], subject: USER });
      expect(result.relations).toStrictEqual([
        {
          subject: "Reintersect",
          relation: "deploys_from",
          object: "dev",
          memoryId: "memory-1",
          scope: "circle",
        },
      ]);
    }),
  );

  it.effect("still hands back the facts when the relations read fails", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeStubs({
        forMemories: vi.fn(() =>
          Effect.fail(new GenericError({ message: "relations are unreachable" })),
        ),
      });

      const result = yield* SearchMemoriesLive({ query: "how do deploys work" }).pipe(
        Effect.provide(layer),
      );

      expect(result.facts.map(({ memoryId }) => memoryId)).toStrictEqual(["memory-1"]);
      expect(result.relations).toStrictEqual([]);
    }),
  );

  it.effect("passes an entity filter straight through to retrieval", () =>
    Effect.gen(function* () {
      const { layer, retrieve } = yield* makeStubs();

      yield* SearchMemoriesLive({ query: "who owns this", entity: "Meilisearch" }).pipe(
        Effect.provide(layer),
      );

      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({ entity: "Meilisearch", query: "who owns this" }),
      );
    }),
  );

  it.effect("reads a placeholder the model filled a property with as nothing at all", () =>
    Effect.gen(function* () {
      const { layer, retrieve } = yield* makeStubs();

      yield* SearchMemoriesLive({
        query: "who owns this",
        entity: "none",
        circleId: "",
        repositoryId: "unknown",
      }).pipe(Effect.provide(layer));

      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({
          entity: undefined,
          scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE],
        }),
      );
    }),
  );

  it.effect("narrows to the named circle", () =>
    Effect.gen(function* () {
      const { layer, retrieve } = yield* makeStubs();

      yield* SearchMemoriesLive({
        query: "how do deploys work",
        scope: "circle",
        circleId: "circle-1",
        limit: 3,
      }).pipe(Effect.provide(layer));

      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({ scopes: [CIRCLE_SCOPE], limit: 3 }),
      );
    }),
  );

  it.effect("answers a repository it cannot see with that exact guidance", () =>
    Effect.gen(function* () {
      const { layer, retrieve } = yield* makeStubs();

      const failure = yield* SearchMemoriesLive({
        query: "how do deploys work",
        scope: "repository",
        repositoryId: "904812",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(failure.guidance).toBe(MEMORY_POLICY_GUIDANCE.repositoryUnavailable);
      expect(retrieve).not.toHaveBeenCalled();
    }),
  );

  it.effect("keeps a secret value the turn carries out of the fact it hands back", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeStubs({
        fact: { ...FACT, text: "The deploy runs with hunter2 in the environment." },
        sensitiveValues: ["hunter2"],
      });

      const result = yield* SearchMemoriesLive({ query: "how do deploys work" }).pipe(
        Effect.provide(layer),
      );

      expect(result.facts[0]?.text).toBe("The deploy runs with [Redacted] in the environment.");
    }),
  );
});
