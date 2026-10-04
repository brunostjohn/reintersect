import type { MemoryScope, PeopleFactsOptions, PersonMemoryFacts } from "@reintersect/agent-memory";
import type { ModelMessage } from "ai";
import type { LoadMemoryBlockExtrasOptions } from "#ai/memoryBlockExtras";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Array, Effect, Layer, Option, Ref } from "effect";
import {
  loadMemoryBlockExtras,
  MEMORY_EXTRAS_PEOPLE_LIMIT,
  memoryExtrasPeopleLines,
  memoryExtrasRecord,
  NO_MEMORY_BLOCK_EXTRAS,
} from "#ai/memoryBlockExtras";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";

const CONVERSATION_ID = "extras-conversation";
const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: SUBJECT.orgId,
  memberId: SUBJECT.memberId,
};

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: SUBJECT.orgId,
  teamId: "team-1",
};

const CONTRADICTION = {
  conversationId: "extras-earlier-conversation",
  id: "contradiction-1",
  latest: {
    createdAt: new Date("2026-09-12T10:00:00Z"),
    id: "memory-new",
    text: "Bruno leads the design system work.",
  },
  previous: {
    createdAt: new Date("2026-09-01T10:00:00Z"),
    id: "memory-old",
    text: "Bruno leads the mobile app work.",
  },
};

const WORK_STATE = {
  createdAt: new Date("2026-09-14T10:00:00Z"),
  entities: ["zero"],
  id: "memory-work",
  text: "Bruno is migrating the queue to Zero.",
};

const person = (memberId: string, factCount: number): PersonMemoryFacts => ({
  memberId,
  name: `Person ${memberId}`,
  facts: Array.makeBy(factCount, (index) => ({
    createdAt: new Date("2026-09-03T10:00:00Z"),
    id: `${memberId}-fact-${index}`,
    kind: "profile" as const,
    scope: CIRCLE_SCOPE,
    text: `Fact ${index} about ${memberId}.`,
  })),
});

const userMessage = (text: string): ModelMessage => ({
  role: "user",
  content: [{ type: "text", text }],
});

const makeContext = (overrides: Partial<AgentMemoryToolContextValue> = {}) =>
  Effect.gen(function* () {
    const allowedScopes = yield* Ref.make<ReadonlyArray<MemoryScope>>([MEMBER_SCOPE]);
    const record = yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD);
    const assistantMessageId = yield* Ref.make("assistant-1");
    const attributionMemberId = yield* Ref.make<string | undefined>(undefined);

    return {
      allowedScopes,
      privateConversation: true,
      participantMemberIds: [SUBJECT.memberId],
      assistantMessageId,
      attributionMemberId,
      record,
      sensitiveValues: [],
      connectedCircle: false,
      codingEnabled: false,
      repositories: [],
      ...overrides,
    } satisfies AgentMemoryToolContextValue;
  });

interface MemoryStubs {
  readonly contradiction?: typeof CONTRADICTION;
  readonly people?: ReadonlyArray<PersonMemoryFacts>;
  readonly peopleCalls?: Array<PeopleFactsOptions>;
  readonly workState?: typeof WORK_STATE;
}

const testLayer = ({ contradiction, people = [], peopleCalls = [], workState }: MemoryStubs) =>
  Layer.mergeAll(
    AnalyticsTestLayer,
    Layer.succeed(PrismaService, {} as never),
    Layer.succeed(AgentMemory, {
      contradictions: {
        take: () => Effect.succeed(Option.fromNullable(contradiction)),
      },
      latestWorkState: () => Effect.succeed(Option.fromNullable(workState)),
      people: {
        facts: (options: PeopleFactsOptions) =>
          Effect.sync(() => {
            peopleCalls.push(options);

            return people;
          }),
      },
    } as never),
  );

const loadExtras = (
  context: AgentMemoryToolContextValue,
  messages: ReadonlyArray<ModelMessage>,
  overrides: Partial<LoadMemoryBlockExtrasOptions> = {},
) =>
  loadMemoryBlockExtras({
    context,
    conversationId: CONVERSATION_ID,
    messages,
    query: "What did we settle about Zero?",
    scopes: [MEMBER_SCOPE, CIRCLE_SCOPE],
    subject: SUBJECT,
    ...overrides,
  });

describe("memoryExtrasPeopleLines", () => {
  it("counts one line per name plus one per fact", () => {
    expect(
      memoryExtrasPeopleLines({
        ...NO_MEMORY_BLOCK_EXTRAS,
        people: [person("member-2", 2), person("member-3", 1)],
      }),
    ).toBe(5);
    expect(memoryExtrasPeopleLines(NO_MEMORY_BLOCK_EXTRAS)).toBe(0);
  });
});

describe("memoryExtrasRecord", () => {
  it("reports what the turn surfaced", () => {
    expect(
      memoryExtrasRecord({
        contradiction: Option.some(CONTRADICTION),
        lastTime: Option.none(),
        people: [person("member-2", 2)],
      }),
    ).toStrictEqual({ contradiction: true, lastTime: false, peopleCount: 1 });
  });
});

describe("loadMemoryBlockExtras", () => {
  it.effect("takes the contradiction and captures it against this conversation", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const context = yield* makeContext();

      const extras = yield* loadExtras(context, [userMessage("What did we settle about Zero?")]);
      const captured = yield* posthog.getCapturedEvents;

      expect(Option.map(extras.contradiction, ({ id }) => id)).toStrictEqual(
        Option.some("contradiction-1"),
      );
      expect(
        Array.findFirst(
          captured,
          ({ event }) => event === "agent_memory_contradiction_surfaced",
        ).pipe(Option.map(({ properties }) => properties)),
      ).toStrictEqual(
        Option.some(
          expect.objectContaining({
            conversation_id: CONVERSATION_ID,
            previous_memory_id: "memory-old",
            new_memory_id: "memory-new",
          }),
        ),
      );
    }).pipe(Effect.provide(testLayer({ contradiction: CONTRADICTION, workState: WORK_STATE }))),
  );

  it.effect("keeps the last time line on the first turn when it touches the question", () =>
    Effect.gen(function* () {
      const context = yield* makeContext();

      const extras = yield* loadExtras(context, [userMessage("What did we settle about Zero?")]);

      expect(Option.map(extras.lastTime, ({ id }) => id)).toStrictEqual(Option.some("memory-work"));
    }).pipe(Effect.provide(testLayer({ workState: WORK_STATE }))),
  );

  it.effect("drops the last time line once the conversation has an answer in it", () =>
    Effect.gen(function* () {
      const context = yield* makeContext();

      const extras = yield* loadExtras(context, [
        userMessage("What did we settle about Zero?"),
        { role: "assistant", content: "We settled it." },
        userMessage("And the runbook for Zero?"),
      ]);

      expect(Option.isNone(extras.lastTime)).toBe(true);
    }).pipe(Effect.provide(testLayer({ workState: WORK_STATE }))),
  );

  it.effect("drops the last time line when the question names nothing it holds", () =>
    Effect.gen(function* () {
      const context = yield* makeContext();

      const question = "What did we settle about deploys?";

      const extras = yield* loadExtras(context, [userMessage(question)], {
        query: question,
        scopes: [MEMBER_SCOPE],
      });

      expect(Option.isNone(extras.lastTime)).toBe(true);
    }).pipe(Effect.provide(testLayer({ workState: WORK_STATE }))),
  );

  it.effect("reads the people here of a shared conversation and never the private keys", () => {
    const peopleCalls: Array<PeopleFactsOptions> = [];

    return Effect.gen(function* () {
      const context = yield* makeContext({
        privateConversation: false,
        participantMemberIds: [SUBJECT.memberId, "member-2"],
      });

      const extras = yield* loadExtras(context, [userMessage("Ask them")], {
        query: 'Ask <Mention type="person" id="member-3" label="Fabia" /> about Zero.',
        scopes: [CIRCLE_SCOPE],
      });

      expect(extras.people.map(({ memberId }) => memberId)).toStrictEqual(["member-2"]);
      expect(Option.isNone(extras.contradiction)).toBe(true);
      expect(Option.isNone(extras.lastTime)).toBe(true);
      expect(peopleCalls[0]?.memberIds).toStrictEqual([SUBJECT.memberId, "member-2", "member-3"]);
    }).pipe(
      Effect.provide(
        testLayer({
          contradiction: CONTRADICTION,
          people: [person("member-2", 2)],
          peopleCalls,
          workState: WORK_STATE,
        }),
      ),
    );
  });

  it.effect("never asks about more than six people", () => {
    const peopleCalls: Array<PeopleFactsOptions> = [];

    return Effect.gen(function* () {
      const context = yield* makeContext({
        privateConversation: false,
        participantMemberIds: Array.makeBy(9, (index) => `member-${index}`),
      });

      yield* loadExtras(context, [userMessage("Ask them")], {
        query: "Who is on this?",
        scopes: [CIRCLE_SCOPE],
      });

      expect(peopleCalls[0]?.memberIds).toHaveLength(MEMORY_EXTRAS_PEOPLE_LIMIT);
    }).pipe(Effect.provide(testLayer({ peopleCalls })));
  });

  it.effect("surfaces nothing private in a turn held to a connected circle's scope", () =>
    Effect.gen(function* () {
      const context = yield* makeContext();

      const extras = yield* loadExtras(context, [userMessage("What did we settle about Zero?")], {
        scopes: [CIRCLE_SCOPE],
      });

      expect(extras).toStrictEqual(NO_MEMORY_BLOCK_EXTRAS);
    }).pipe(Effect.provide(testLayer({ contradiction: CONTRADICTION, workState: WORK_STATE }))),
  );
});
