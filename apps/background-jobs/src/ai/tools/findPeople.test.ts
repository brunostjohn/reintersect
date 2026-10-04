import type { MemoryScope, RetrievedMemory } from "@reintersect/agent-memory";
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
import { FindPeopleLive } from "./findPeople";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const CONVERSATION_ID = "conversation-1";
const TOPIC = "the search indexer";

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: USER.orgId };

const FACT: RetrievedMemory = {
  id: "memory-1",
  text: "Devin Park tunes the search cluster every release.",
  kind: "knowledge",
  salience: "useful",
  entities: ["devin park"],
  scope: WORKSPACE_SCOPE,
  aboutMemberId: null,
  createdAt: new Date("2026-09-10T09:00:00.000Z"),
  validUntil: null,
  dueAt: null,
  tag: null,
  score: 1,
  hop: 0,
  sources: [],
};

interface StubOptions {
  readonly fact?: RetrievedMemory;
  readonly scopes?: ReadonlyArray<MemoryScope>;
  readonly sensitiveValues?: ReadonlyArray<string>;
}

const makeStubs = ({
  fact = FACT,
  scopes = [WORKSPACE_SCOPE],
  sensitiveValues = [],
}: StubOptions = {}) =>
  Effect.gen(function* () {
    const findPeople = vi.fn(() =>
      Effect.succeed([
        {
          name: "Devin Park",
          memberId: null,
          member: false,
          facts: [fact],
          relations: [
            {
              subject: "Devin Park",
              relation: "owns",
              object: "the search indexer",
              memoryId: fact.id,
              scope: WORKSPACE_SCOPE,
            },
          ],
        },
      ]),
    );
    const allowedScopes = yield* Ref.make(scopes);
    const record = yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD);
    const assistantMessageId = yield* Ref.make("assistant-1");
    const attributionMemberId = yield* Ref.make<string | undefined>(undefined);

    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, USER),
      Layer.succeed(AgentMemory, { entities: { findPeople } } as never),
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

    return { findPeople, layer, record };
  });

describe("FindPeople", () => {
  it.effect("searches every scope the turn holds and records the ids it surfaced", () =>
    Effect.gen(function* () {
      const { findPeople, layer, record } = yield* makeStubs();

      const result = yield* FindPeopleLive({ topic: TOPIC }).pipe(Effect.provide(layer));

      expect(findPeople).toHaveBeenCalledWith({
        scopes: [WORKSPACE_SCOPE],
        subject: USER,
        topic: TOPIC,
      });
      expect(result.people).toHaveLength(1);
      expect(result.people[0]).toMatchObject({
        name: "Devin Park",
        memberId: undefined,
        member: false,
      });
      expect(result.people[0]?.facts.map(({ memoryId, text }) => [memoryId, text])).toStrictEqual([
        ["memory-1", FACT.text],
      ]);
      expect(result.people[0]?.relations.map(({ object }) => object)).toStrictEqual([
        "the search indexer",
      ]);
      expect(yield* Ref.get(record)).toStrictEqual({
        ...EMPTY_AGENT_TURN_MEMORY_RECORD,
        searchedIds: ["memory-1"],
      });
    }),
  );

  it.effect("asks nothing when the turn holds no scopes", () =>
    Effect.gen(function* () {
      const { findPeople, layer } = yield* makeStubs({ scopes: [] });

      const result = yield* FindPeopleLive({ topic: TOPIC }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({ people: [] });
      expect(findPeople).not.toHaveBeenCalled();
    }),
  );

  it.effect("keeps a secret value the turn carries out of what it hands back", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeStubs({
        fact: { ...FACT, text: "The indexer key is hunter2." },
        sensitiveValues: ["hunter2"],
      });

      const result = yield* FindPeopleLive({ topic: TOPIC }).pipe(Effect.provide(layer));

      expect(result.people[0]?.facts[0]?.text).toContain("[Redacted]");
    }),
  );
});

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: USER.orgId,
  teamId: "circle-1",
};
const OTHER_CIRCLE_SCOPE: MemoryScope = { ...CIRCLE_SCOPE, teamId: "circle-2" };
const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: USER.orgId,
  memberId: USER.memberId,
};

describe("FindPeople under a circle audience", () => {
  it.effect("searches only the circle and the workspace and hands back no sources", () =>
    Effect.gen(function* () {
      const { findPeople, layer } = yield* makeStubs({
        fact: {
          ...FACT,
          sources: [{ kind: "conversation", label: "Bruno's notes", permalink: "https://app/c/1" }],
        },
        scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE, OTHER_CIRCLE_SCOPE, MEMBER_SCOPE],
      });

      const result = yield* FindPeopleLive({ topic: TOPIC }).pipe(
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

      expect(findPeople).toHaveBeenCalledWith({
        scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE],
        subject: USER,
        topic: TOPIC,
      });
      expect(result.people[0]?.facts[0]?.learnedIn).toBeUndefined();
      expect(result.people[0]?.facts[0]?.url).toBeUndefined();
      expect(JSON.stringify(result)).not.toContain("Bruno's notes");
    }),
  );

  it.effect("still hands back where a fact was learned to the caller", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeStubs({
        fact: {
          ...FACT,
          sources: [{ kind: "conversation", label: "Bruno's notes", permalink: "https://app/c/1" }],
        },
      });

      const result = yield* FindPeopleLive({ topic: TOPIC }).pipe(Effect.provide(layer));

      expect(result.people[0]?.facts[0]).toMatchObject({
        learnedIn: "Bruno's notes",
        url: "https://app/c/1",
      });
    }),
  );
});
