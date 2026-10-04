import type { MemoryRelation, MemoryScope } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import {
  AgentConversationContext,
  EMPTY_AGENT_TURN_MEMORY_RECORD,
} from "#ai/tools/conversationContext";
import { Audience, ToolAudience } from "./audience";
import { ExploreRelationsLive } from "./exploreRelations";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const CONVERSATION_ID = "conversation-1";

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: USER.orgId };
const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: USER.orgId,
  teamId: "circle-1",
};

const RELATION: MemoryRelation = {
  subject: "Devin Park",
  relation: "owns",
  object: "Meilisearch",
  memoryId: "memory-1",
  scope: WORKSPACE_SCOPE,
};

const makeStubs = ({
  relation = RELATION,
  walked = [relation],
  scopes = [WORKSPACE_SCOPE, CIRCLE_SCOPE],
  sensitiveValues = [],
}: {
  relation?: MemoryRelation;
  walked?: ReadonlyArray<MemoryRelation>;
  scopes?: ReadonlyArray<MemoryScope>;
  sensitiveValues?: ReadonlyArray<string>;
} = {}) =>
  Effect.gen(function* () {
    const walk = vi.fn(() =>
      Effect.succeed(walked.map((walkedRelation) => ({ ...walkedRelation, hop: 1 as const }))),
    );
    const allowedScopes = yield* Ref.make(scopes);
    const record = yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD);
    const assistantMessageId = yield* Ref.make("assistant-1");
    const attributionMemberId = yield* Ref.make<string | undefined>(undefined);

    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, USER),
      Layer.succeed(AgentMemory, { relations: { walk } } as never),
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
          connectedCircle: false,
          codingEnabled: false,
          repositories: [],
        },
      }),
    );

    return { walk, layer, record };
  });

describe("ExploreRelations", () => {
  it.effect("explores every scope the turn already holds and records nothing", () =>
    Effect.gen(function* () {
      const { walk, layer, record } = yield* makeStubs();

      const result = yield* ExploreRelationsLive({ entity: "Meilisearch" }).pipe(
        Effect.provide(layer),
      );

      expect(walk).toHaveBeenCalledWith({
        depth: 1,
        entity: "Meilisearch",
        limit: 25,
        scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE],
        subject: USER,
      });
      expect(result).toStrictEqual({
        entity: "Meilisearch",
        relations: [
          {
            subject: "Devin Park",
            relation: "owns",
            object: "Meilisearch",
            memoryId: "memory-1",
            scope: "workspace",
            hop: 1,
          },
        ],
      });
      expect(yield* Ref.get(record)).toStrictEqual(EMPTY_AGENT_TURN_MEMORY_RECORD);
    }),
  );

  it.effect("honours the caller's limit", () =>
    Effect.gen(function* () {
      const { walk, layer } = yield* makeStubs();

      yield* ExploreRelationsLive({ entity: "Meilisearch", limit: 5 }).pipe(Effect.provide(layer));

      expect(walk).toHaveBeenCalledWith(expect.objectContaining({ limit: 5 }));
    }),
  );

  it.effect("walks two steps when asked", () =>
    Effect.gen(function* () {
      const { walk, layer } = yield* makeStubs();

      yield* ExploreRelationsLive({ entity: "Meilisearch", depth: 2 }).pipe(Effect.provide(layer));

      expect(walk).toHaveBeenCalledWith(expect.objectContaining({ depth: 2 }));
    }),
  );

  it.effect("asks nothing when the turn holds no scopes", () =>
    Effect.gen(function* () {
      const { walk, layer } = yield* makeStubs({ scopes: [] });

      const result = yield* ExploreRelationsLive({ entity: "Meilisearch" }).pipe(
        Effect.provide(layer),
      );

      expect(result).toStrictEqual({ entity: "Meilisearch", relations: [] });
      expect(walk).not.toHaveBeenCalled();
    }),
  );

  it.effect("keeps a secret value the turn carries out of the names it hands back", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeStubs({
        relation: { ...RELATION, object: "hunter2" },
        sensitiveValues: ["hunter2"],
      });

      const result = yield* ExploreRelationsLive({ entity: "Devin Park" }).pipe(
        Effect.provide(layer),
      );

      expect(result.relations[0]?.object).toBe("[Redacted]");
    }),
  );
});

const OTHER_CIRCLE_SCOPE: MemoryScope = { ...CIRCLE_SCOPE, teamId: "circle-2" };
const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: USER.orgId,
  memberId: USER.memberId,
};
const REPOSITORY_SCOPE: MemoryScope = {
  kind: "repository",
  organizationId: USER.orgId,
  repositoryId: "904812",
  repositoryFullName: null,
};

const relationIn = (memoryId: string, scope: MemoryScope) => ({ ...RELATION, memoryId, scope });

describe("ExploreRelations under a circle audience", () => {
  it.effect("walks only the circle and the workspace and surfaces nothing outside them", () =>
    Effect.gen(function* () {
      const { walk, layer } = yield* makeStubs({
        scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE, OTHER_CIRCLE_SCOPE, MEMBER_SCOPE, REPOSITORY_SCOPE],
        walked: [
          relationIn("memory-workspace", WORKSPACE_SCOPE),
          relationIn("memory-circle", CIRCLE_SCOPE),
          relationIn("memory-own", MEMBER_SCOPE),
          relationIn("memory-other-circle", OTHER_CIRCLE_SCOPE),
          relationIn("memory-repository", REPOSITORY_SCOPE),
        ],
      });

      const result = yield* ExploreRelationsLive({ entity: "Meilisearch", depth: 2 }).pipe(
        Effect.provideService(
          ToolAudience,
          Audience.Circle({
            allowedCircleIds: ["circle-1"],
            circleId: "circle-1",
            sourcePostId: "post-1",
            sourceReplyId: Option.none(),
          }),
        ),
        Effect.provide(layer),
      );

      expect(walk).toHaveBeenCalledWith(
        expect.objectContaining({ depth: 2, scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE] }),
      );
      expect(result.relations.map(({ memoryId }) => memoryId)).toStrictEqual([
        "memory-workspace",
        "memory-circle",
      ]);
    }),
  );
});
