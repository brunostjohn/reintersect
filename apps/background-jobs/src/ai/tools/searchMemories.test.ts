import type { MemoryRelation, MemoryScope, RetrievedMemory } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { GenericError } from "@reintersect/effect/errors";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, JSONSchema, Layer, Option, Ref, Schema } from "effect";
import { vi } from "vitest";
import {
  AgentConversationContext,
  EMPTY_AGENT_TURN_MEMORY_RECORD,
} from "#ai/tools/conversationContext";
import { GithubCoding } from "#services/githubCoding";
import { Audience, ChatReaders, ToolAudience } from "./audience";
import { MEMORY_POLICY_GUIDANCE } from "./memoryLib";
import { SearchMemories, SearchMemoriesLive } from "./searchMemories";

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
  retrieved = [fact],
  scopes = [WORKSPACE_SCOPE, CIRCLE_SCOPE],
  sensitiveValues = [],
  privateConversation = true,
}: {
  fact?: RetrievedMemory;
  forMemories?: ReturnType<typeof vi.fn>;
  privateConversation?: boolean;
  retrieved?: ReadonlyArray<RetrievedMemory>;
  scopes?: ReadonlyArray<MemoryScope>;
  sensitiveValues?: ReadonlyArray<string>;
} = {}) =>
  Effect.gen(function* () {
    const retrieve = vi.fn(() => Effect.succeed(retrieved));
    const allowedScopes = yield* Ref.make(scopes);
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
          privateConversation,
          participantMemberIds: [USER.memberId],
          assistantMessageId,
          attributionMemberId,
          record,
          sensitiveValues,
          connectedCircle: false,
          codingEnabled: false,
          repositories: [],
        },
      }),
    );

    return { allowedScopes, forMemories, layer, record, retrieve };
  });

describe("SearchMemories in a shared agent chat", () => {
  it.effect("refuses personal memory, searches the shared grant and hides sources", () =>
    Effect.gen(function* () {
      const { layer, retrieve } = yield* makeStubs({ privateConversation: false });
      const inSharedChat = Effect.provideService(
        ChatReaders,
        Option.some({
          conversationId: CONVERSATION_ID,
          organizationId: USER.orgId,
          memberIds: [USER.memberId, "member-2"],
          circleIds: ["circle-1"],
        }),
      );

      const personal = yield* SearchMemoriesLive({
        query: "what am I allergic to",
        scope: "personal",
      }).pipe(Effect.flip, inSharedChat, Effect.provide(layer));

      expect(personal.guidance).toBe(MEMORY_POLICY_GUIDANCE.personalInShared);
      expect(retrieve).not.toHaveBeenCalled();

      const shared = yield* SearchMemoriesLive({ query: "how do deploys work" }).pipe(
        inSharedChat,
        Effect.provide(layer),
      );

      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({ scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE] }),
      );
      expect(shared.facts[0]?.learnedIn).toBeUndefined();
      expect(shared.facts[0]?.url).toBeUndefined();
    }),
  );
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

      expect(forMemories).toHaveBeenCalledWith({
        memoryIds: ["memory-1"],
        subject: USER,
        scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE],
      });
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

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: USER.orgId,
  memberId: USER.memberId,
};
const REPOSITORY_SCOPE: MemoryScope = {
  kind: "repository",
  organizationId: USER.orgId,
  repositoryId: "904812",
  repositoryFullName: "reintersect/reintersect",
};
const OTHER_CIRCLE_SCOPE: MemoryScope = { ...CIRCLE_SCOPE, teamId: "circle-2" };

const IN_CIRCLE = Effect.provideService(
  ToolAudience,
  Audience.Circle({
    allowedCircleIds: ["circle-1"],
    circleId: "circle-1",
    sourcePostId: "post-1",
    sourceReplyId: Option.none(),
  }),
);

const EVERY_SCOPE = [
  WORKSPACE_SCOPE,
  CIRCLE_SCOPE,
  OTHER_CIRCLE_SCOPE,
  MEMBER_SCOPE,
  REPOSITORY_SCOPE,
];

const factIn = (id: string, scope: MemoryScope) => ({ ...FACT, id, scope });

const PUBLIC_CIRCLE_SCOPE: MemoryScope = { ...CIRCLE_SCOPE, teamId: "circle-public" };

const IN_CIRCLE_WITH_PUBLIC = Effect.provideService(
  ToolAudience,
  Audience.Circle({
    allowedCircleIds: ["circle-1"],
    circleId: "circle-1",
    sourcePostId: "post-1",
    sourceReplyId: Option.none(),
    publicMemoryScopes: [{ kind: "circle", organizationId: USER.orgId, teamId: "circle-public" }],
  }),
);

describe("SearchMemories parameters", () => {
  it("does not offer the pair scope to a caller outside a direct conversation", () => {
    const decode = Schema.decodeUnknownEither(SearchMemories.parametersSchema);

    expect(decode({ query: "what did we agree", scope: "pair" })._tag).toBe("Left");
    expect(decode({ query: "what did we agree", scope: "circle" })._tag).toBe("Right");
    expect(JSON.stringify(JSONSchema.make(SearchMemories.parametersSchema))).not.toContain(
      '"pair"',
    );
  });
});

describe("SearchMemories under a circle audience", () => {
  it.effect("searches only the circle and the workspace and hands back no sources", () =>
    Effect.gen(function* () {
      const { layer, record, retrieve } = yield* makeStubs({
        retrieved: [
          factIn("memory-circle", CIRCLE_SCOPE),
          factIn("memory-workspace", WORKSPACE_SCOPE),
          factIn("memory-own", MEMBER_SCOPE),
          factIn("memory-other-circle", OTHER_CIRCLE_SCOPE),
          factIn("memory-repository", REPOSITORY_SCOPE),
        ],
        scopes: EVERY_SCOPE,
      });

      const result = yield* SearchMemoriesLive({ query: "how do deploys work" }).pipe(
        IN_CIRCLE,
        Effect.provide(layer),
      );

      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({ scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE] }),
      );
      expect(result.facts.map(({ memoryId }) => memoryId)).toStrictEqual([
        "memory-circle",
        "memory-workspace",
      ]);
      expect(result.facts.map(({ learnedIn, url }) => ({ learnedIn, url }))).toStrictEqual([
        { learnedIn: undefined, url: undefined },
        { learnedIn: undefined, url: undefined },
      ]);
      expect(JSON.stringify(result)).not.toContain("Deploy runbook");
      expect((yield* Ref.get(record)).searchedIds).toStrictEqual([
        "memory-circle",
        "memory-workspace",
      ]);
    }),
  );

  it.effect("refuses personal, repository and another circle's memory without searching", () =>
    Effect.gen(function* () {
      const { layer, retrieve } = yield* makeStubs({ scopes: EVERY_SCOPE });
      const refusal = (args: Parameters<typeof SearchMemoriesLive>[0]) =>
        SearchMemoriesLive(args).pipe(Effect.flip, IN_CIRCLE, Effect.provide(layer));

      const personal = yield* refusal({ query: "what do I like", scope: "personal" });
      const repository = yield* refusal({
        query: "how is it built",
        scope: "repository",
        repositoryId: "904812",
      });
      const otherCircle = yield* refusal({
        query: "what did they settle",
        scope: "circle",
        circleId: "circle-2",
      });

      expect(personal.guidance).toBe(MEMORY_POLICY_GUIDANCE.personalInCircle);
      expect(repository.guidance).toBe(MEMORY_POLICY_GUIDANCE.repositoryInCircle);
      expect(otherCircle.guidance).toBe(MEMORY_POLICY_GUIDANCE.circleOutsideCircle);
      expect(retrieve).not.toHaveBeenCalled();
    }),
  );

  it.effect("ignores a repository the model names without a scope", () =>
    Effect.gen(function* () {
      const { layer, retrieve } = yield* makeStubs({ scopes: EVERY_SCOPE });

      yield* SearchMemoriesLive({ query: "how is it built", repositoryId: "904812" }).pipe(
        IN_CIRCLE,
        Effect.provide(layer),
      );

      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({ scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE] }),
      );
    }),
  );
});

describe("SearchMemories under a circle audience with public circles", () => {
  it.effect("also searches the public circles it was handed, and grants none of them", () =>
    Effect.gen(function* () {
      const { allowedScopes, layer, retrieve } = yield* makeStubs({
        retrieved: [
          factIn("memory-circle", CIRCLE_SCOPE),
          factIn("memory-public", PUBLIC_CIRCLE_SCOPE),
          factIn("memory-other-circle", OTHER_CIRCLE_SCOPE),
        ],
      });

      const result = yield* SearchMemoriesLive({ query: "how do deploys work" }).pipe(
        IN_CIRCLE_WITH_PUBLIC,
        Effect.provide(layer),
      );

      expect(retrieve).toHaveBeenCalledTimes(2);
      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({ scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE] }),
      );
      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({ scopes: [PUBLIC_CIRCLE_SCOPE] }),
      );
      expect(result.facts.map(({ memoryId, circleId }) => ({ memoryId, circleId }))).toStrictEqual([
        { memoryId: "memory-circle", circleId: "circle-1" },
        { memoryId: "memory-public", circleId: "circle-public" },
      ]);
      expect(result.facts.every(({ learnedIn, url }) => !(learnedIn || url))).toBe(true);
      expect(yield* Ref.get(allowedScopes)).toStrictEqual([WORKSPACE_SCOPE, CIRCLE_SCOPE]);
    }),
  );

  it.effect("searches a public circle it is asked for by name without granting it", () =>
    Effect.gen(function* () {
      const { allowedScopes, layer, retrieve } = yield* makeStubs({
        retrieved: [factIn("memory-public", PUBLIC_CIRCLE_SCOPE)],
      });

      const result = yield* SearchMemoriesLive({
        query: "what did design settle",
        scope: "circle",
        circleId: "circle-public",
      }).pipe(IN_CIRCLE_WITH_PUBLIC, Effect.provide(layer));

      expect(retrieve).toHaveBeenCalledTimes(1);
      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({ scopes: [PUBLIC_CIRCLE_SCOPE] }),
      );
      expect(result.facts.map(({ memoryId }) => memoryId)).toStrictEqual(["memory-public"]);
      expect(yield* Ref.get(allowedScopes)).toStrictEqual([WORKSPACE_SCOPE, CIRCLE_SCOPE]);
    }),
  );

  it.effect("still refuses a circle that is neither its own nor public", () =>
    Effect.gen(function* () {
      const { layer, retrieve } = yield* makeStubs();

      const refused = yield* SearchMemoriesLive({
        query: "what did they settle",
        scope: "circle",
        circleId: "circle-2",
      }).pipe(Effect.flip, IN_CIRCLE_WITH_PUBLIC, Effect.provide(layer));

      expect(refused.guidance).toBe(MEMORY_POLICY_GUIDANCE.circleOutsideCircle);
      expect(retrieve).not.toHaveBeenCalled();
    }),
  );
});
