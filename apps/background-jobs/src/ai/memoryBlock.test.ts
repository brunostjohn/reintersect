import type { MemoryRelation, MemoryScope, RetrievedMemory } from "@reintersect/agent-memory";
import type { ModelMessage } from "ai";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { AnalyticsService, PosthogService } from "@reintersect/effect/services";
import {
  SYSTEM_MESSAGE_TAG,
  SYSTEM_METADATA_CLOSE_TAG,
  SYSTEM_METADATA_OPEN_TAG,
} from "@reintersect/effect/utils";
import { Effect, Fiber, Layer, Option, Ref, TestClock } from "effect";
import { vi } from "vitest";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { CodingWorkspace } from "#services/codingWorkspace";
import { makeMemoryBlockState, maybeMemoryBlock, maybeRepositoryTopUp } from "./memoryBlock";
import { memoryRetrievalQuery, withMemoryBlock } from "./memoryBlockQuery";

const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const CONVERSATION_ID = "conversation-1";

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: SUBJECT.orgId };

const repositoryScope = (repositoryId: string, repositoryFullName: string | null): MemoryScope => ({
  kind: "repository",
  organizationId: SUBJECT.orgId,
  repositoryId,
  repositoryFullName,
});

const circleScope = (teamId: string): MemoryScope => ({
  kind: "circle",
  organizationId: SUBJECT.orgId,
  teamId,
});

const CIRCLE_LABELS: ReadonlyMap<string, string> = new Map([["team-1", "Platform & Infra"]]);

const fact = (overrides: Partial<RetrievedMemory> = {}): RetrievedMemory => ({
  id: "memory-1",
  text: "Bruno reviews pull requests on Fridays.",
  kind: "preference",
  salience: "useful",
  entities: [],
  scope: WORKSPACE_SCOPE,
  aboutMemberId: null,
  createdAt: new Date("2026-09-01T10:00:00Z"),
  validUntil: null,
  dueAt: null,
  tag: null,
  score: 1,
  hop: 0,
  sources: [],
  ...overrides,
});

const userMessage = (text: string): ModelMessage => ({
  role: "user",
  content: [{ type: "text", text }],
});

const toolCallMessage = (toolCallId: string): ModelMessage => ({
  role: "assistant",
  content: [{ type: "tool-call", toolCallId, toolName: "ReadFile", input: { path: "src/app.ts" } }],
});

const toolResultMessage = (toolCallId: string): ModelMessage => ({
  role: "tool",
  content: [
    {
      type: "tool-result",
      toolCallId,
      toolName: "ReadFile",
      output: { type: "text", value: "ok" },
    },
  ],
});

const MID_TURN_MESSAGES: ReadonlyArray<ModelMessage> = [
  userMessage("Why does the suite fail here?"),
  toolCallMessage("call-1"),
  toolResultMessage("call-1"),
];

const makeContext = (overrides: Partial<AgentMemoryToolContextValue> = {}) =>
  Effect.gen(function* () {
    const allowedScopes = yield* Ref.make<ReadonlyArray<MemoryScope>>([WORKSPACE_SCOPE]);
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

const relation = (overrides: Partial<MemoryRelation> = {}): MemoryRelation => ({
  subject: "Bruno St John",
  relation: "reviews",
  object: "pull requests",
  memoryId: "memory-1",
  scope: WORKSPACE_SCOPE,
  ...overrides,
});

const EXTRAS_SERVICES = Layer.mergeAll(
  Layer.succeed(PrismaService, {} as never),
  Layer.succeed(PosthogService, {} as never),
  Layer.succeed(AnalyticsService, {} as never),
);

const memoryLayer = (
  retrieve: ReturnType<typeof vi.fn>,
  forMemories: ReturnType<typeof vi.fn> = vi.fn(() => Effect.succeed([])),
) =>
  Layer.mergeAll(
    Layer.succeed(AgentMemory, {
      retrieve,
      aliases: { forEntities: vi.fn(() => Effect.succeed([])) },
      relations: { forMemories },
      contradictions: { take: vi.fn(() => Effect.succeed(Option.none())) },
      people: { facts: vi.fn(() => Effect.succeed([])) },
      latestWorkState: vi.fn(() => Effect.succeed(Option.none())),
    } as never),
    EXTRAS_SERVICES,
  );

describe("memoryRetrievalQuery", () => {
  it("drops the sender block and system event spans from the trailing user run", () => {
    const query = memoryRetrievalQuery(
      [
        { role: "assistant", content: "Earlier answer" },
        userMessage(
          `${SYSTEM_METADATA_OPEN_TAG}\nsender: Ada Lovelace\n${SYSTEM_METADATA_CLOSE_TAG}\n\nWhat did we settle about deploys?`,
        ),
        userMessage(
          `<${SYSTEM_MESSAGE_TAG} kind="task">\nA task finished\n</${SYSTEM_MESSAGE_TAG}>\n\nAnd the runbook?`,
        ),
      ],
      { repositoryLabels: [] },
    );

    expect(Option.getOrNull(query)).toBe("What did we settle about deploys? And the runbook?");
  });

  it("reaches back past the assistant and tool messages a mid-turn step appended", () => {
    const query = memoryRetrievalQuery(MID_TURN_MESSAGES, { repositoryLabels: [] });

    expect(Option.getOrNull(query)).toBe("Why does the suite fail here?");
  });

  it("serves nothing when the person wrote almost nothing, labels or not", () => {
    expect(memoryRetrievalQuery([userMessage("ok")], { repositoryLabels: ["a/b"] })).toStrictEqual(
      Option.none(),
    );
  });

  it("appends at most three repository labels", () => {
    const query = memoryRetrievalQuery([userMessage("Why does the test fail?")], {
      repositoryLabels: ["a/b", "c/d", "e/f", "g/h"],
    });

    expect(Option.getOrNull(query)).toBe("Why does the test fail?\n\nRepositories: a/b, c/d, e/f");
  });
});

describe("withMemoryBlock", () => {
  it("prepends the block to the last user message without touching the originals", () => {
    const messages = [
      userMessage("first"),
      { role: "assistant", content: "hi" } as ModelMessage,
      userMessage("second"),
    ];
    const snapshot = structuredClone(messages);

    const prepared = withMemoryBlock(messages, "BLOCK");

    expect(prepared[2]).toStrictEqual(userMessage("BLOCK\n\nsecond"));
    expect(messages).toStrictEqual(snapshot);
  });

  it("prepends to string content too", () => {
    const prepared = withMemoryBlock([{ role: "user", content: "second" }], "BLOCK");

    expect(prepared[0]?.content).toBe("BLOCK\n\nsecond");
  });

  it("leaves a transcript without a user message alone", () => {
    const messages: ReadonlyArray<ModelMessage> = [{ role: "assistant", content: "hi" }];

    expect(withMemoryBlock(messages, "BLOCK")).toStrictEqual(messages);
  });
});

describe("maybeMemoryBlock", () => {
  it.effect(
    "retrieves once at step 0, replays the same block on a retry, and records the ids",
    () =>
      Effect.gen(function* () {
        const retrieve = vi.fn(() => Effect.succeed([fact({ scope: circleScope("team-1") })]));
        const context = yield* makeContext();
        const state = yield* makeMemoryBlockState;
        const options = {
          circleLabels: CIRCLE_LABELS,
          context,
          conversationId: CONVERSATION_ID,
          messages: [userMessage("What did we settle about deploys?")],
          repositoryLabels: [],
          state,
          stepNumber: 0,
          subject: SUBJECT,
        };

        const first = yield* maybeMemoryBlock(options).pipe(Effect.provide(memoryLayer(retrieve)));
        const replayed = yield* maybeMemoryBlock(options).pipe(
          Effect.provide(memoryLayer(retrieve)),
        );

        expect(Option.getOrNull(first)).toContain("Circle: Platform &amp; Infra");
        expect(replayed).toStrictEqual(first);
        expect(retrieve).toHaveBeenCalledTimes(1);
        expect((yield* Ref.get(context.record)).injectedIds).toStrictEqual(["memory-1"]);
      }),
  );

  it.effect("asks for relations only when a returned fact carries entities", () =>
    Effect.gen(function* () {
      const withEntities = vi.fn(() => Effect.succeed([fact({ entities: ["zero"] })]));
      const withoutEntities = vi.fn(() => Effect.succeed([fact()]));
      const forMemories = vi.fn(() => Effect.succeed([relation()]));
      const options = {
        conversationId: CONVERSATION_ID,
        messages: [userMessage("What did we settle about deploys?")],
        repositoryLabels: [],
        stepNumber: 0,
        subject: SUBJECT,
      };

      const related = yield* maybeMemoryBlock({
        ...options,
        context: yield* makeContext(),
        state: yield* makeMemoryBlockState,
      }).pipe(Effect.provide(memoryLayer(withEntities, forMemories)));
      const plain = yield* maybeMemoryBlock({
        ...options,
        context: yield* makeContext(),
        state: yield* makeMemoryBlockState,
      }).pipe(Effect.provide(memoryLayer(withoutEntities, forMemories)));

      expect(Option.getOrNull(related)).toContain("relations:\n- Bruno St John reviews pull");
      expect(forMemories).toHaveBeenCalledTimes(1);
      expect(forMemories).toHaveBeenCalledWith(
        expect.objectContaining({ memoryIds: ["memory-1"] }),
      );
      expect(Option.getOrNull(plain)).not.toContain("relations:");
    }),
  );

  it.effect("keeps the facts when the relations read fails", () =>
    Effect.gen(function* () {
      const retrieve = vi.fn(() => Effect.succeed([fact({ entities: ["zero"] })]));
      const forMemories = vi.fn(() =>
        Effect.fail(new GenericError({ message: "relations are unreachable" })),
      );
      const context = yield* makeContext();

      const block = yield* maybeMemoryBlock({
        circleLabels: CIRCLE_LABELS,
        context,
        conversationId: CONVERSATION_ID,
        messages: [userMessage("What did we settle about deploys?")],
        repositoryLabels: [],
        state: yield* makeMemoryBlockState,
        stepNumber: 0,
        subject: SUBJECT,
      }).pipe(Effect.provide(memoryLayer(retrieve, forMemories)));

      expect(Option.getOrNull(block)).toContain("Bruno reviews pull requests on Fridays.");
      expect(Option.getOrNull(block)).not.toContain("relations:");
    }),
  );

  it.effect("keeps the facts when relations hang past the one retrieval budget", () =>
    Effect.gen(function* () {
      const retrieve = vi.fn(() =>
        Effect.sleep("1500 millis").pipe(Effect.as([fact({ entities: ["zero"] })])),
      );
      const forMemories = vi.fn(() => Effect.never);
      const context = yield* makeContext();
      const state = yield* makeMemoryBlockState;

      const running = yield* Effect.fork(
        maybeMemoryBlock({
          circleLabels: CIRCLE_LABELS,
          context,
          conversationId: CONVERSATION_ID,
          messages: [userMessage("What did we settle about deploys?")],
          repositoryLabels: [],
          state,
          stepNumber: 0,
          subject: SUBJECT,
        }).pipe(Effect.provide(memoryLayer(retrieve, forMemories))),
      );

      yield* TestClock.adjust("1500 millis");
      yield* TestClock.adjust("500 millis");

      const block = yield* Fiber.join(running);

      expect(Option.getOrNull(block)).toContain("Bruno reviews pull requests on Fridays.");
      expect(Option.getOrNull(block)).not.toContain("relations:");
      expect((yield* Ref.get(context.record)).injectedIds).toStrictEqual(["memory-1"]);
    }),
  );

  it.effect("never injects after the first step", () =>
    Effect.gen(function* () {
      const retrieve = vi.fn(() => Effect.succeed([fact()]));
      const context = yield* makeContext();
      const state = yield* makeMemoryBlockState;

      const block = yield* maybeMemoryBlock({
        context,
        conversationId: CONVERSATION_ID,
        messages: [userMessage("What did we settle about deploys?")],
        repositoryLabels: [],
        state,
        stepNumber: 2,
        subject: SUBJECT,
      }).pipe(Effect.provide(memoryLayer(retrieve)));

      expect(block).toStrictEqual(Option.none());
      expect(retrieve).not.toHaveBeenCalled();
    }),
  );
});

describe("maybeRepositoryTopUp", () => {
  const topUpLayer = (retrieve: ReturnType<typeof vi.fn>, touched: ReadonlyArray<string>) =>
    Layer.mergeAll(
      memoryLayer(retrieve),
      Layer.succeed(MemoryRepositoryAccess, {
        repositoryIdByFullName: () => Effect.succeedNone,
        accessibleRepositoryIds: () =>
          Effect.succeed({ verified: new Set(touched), degraded: false }),
      }),
      Layer.succeed(CodingWorkspace, {
        touchedRepositoryIds: () => Effect.succeed([...touched]),
      } as never),
    );

  it.effect("injects facts for a repository opened mid turn and widens the grant", () =>
    Effect.gen(function* () {
      const retrieve = vi.fn(() =>
        Effect.succeed([
          fact({ id: "memory-9", scope: repositoryScope("904812", "reintersect/reintersect") }),
        ]),
      );
      const context = yield* makeContext({
        codingEnabled: true,
        repositories: [{ repositoryId: "904812", label: "reintersect/reintersect" }],
      });

      const message = yield* maybeRepositoryTopUp({
        context,
        conversationId: CONVERSATION_ID,
        messages: MID_TURN_MESSAGES,
        stepNumber: 3,
        subject: SUBJECT,
      }).pipe(Effect.provide(topUpLayer(retrieve, ["904812"])));

      expect(Option.isSome(message)).toBe(true);
      expect(yield* Ref.get(context.allowedScopes)).toContainEqual(
        repositoryScope("904812", "reintersect/reintersect"),
      );
      expect((yield* Ref.get(context.record)).injectedIds).toStrictEqual(["memory-9"]);
    }),
  );

  it.effect("opens no repository memory in a connected circle's conversation", () =>
    Effect.gen(function* () {
      const retrieve = vi.fn(() => Effect.succeed([fact()]));
      const context = yield* makeContext({ codingEnabled: true, connectedCircle: true });
      const before = yield* Ref.get(context.allowedScopes);

      const message = yield* maybeRepositoryTopUp({
        context,
        conversationId: CONVERSATION_ID,
        messages: MID_TURN_MESSAGES,
        stepNumber: 3,
        subject: SUBJECT,
      }).pipe(Effect.provide(topUpLayer(retrieve, ["904812"])));

      expect(message).toStrictEqual(Option.none());
      expect(yield* Ref.get(context.allowedScopes)).toStrictEqual(before);
      expect(retrieve).not.toHaveBeenCalled();
    }),
  );

  it.effect("renders facts only, never a relations list", () =>
    Effect.gen(function* () {
      const retrieve = vi.fn(() =>
        Effect.succeed([
          fact({
            id: "memory-9",
            entities: ["zero"],
            scope: repositoryScope("904812", "reintersect/reintersect"),
          }),
        ]),
      );
      const forMemories = vi.fn(() => Effect.succeed([relation()]));
      const context = yield* makeContext({ codingEnabled: true });

      const message = yield* maybeRepositoryTopUp({
        context,
        conversationId: CONVERSATION_ID,
        messages: MID_TURN_MESSAGES,
        stepNumber: 3,
        subject: SUBJECT,
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            memoryLayer(retrieve, forMemories),
            Layer.succeed(MemoryRepositoryAccess, {
              repositoryIdByFullName: () => Effect.succeedNone,
              accessibleRepositoryIds: () =>
                Effect.succeed({ verified: new Set(["904812"]), degraded: false }),
            }),
            Layer.succeed(CodingWorkspace, {
              touchedRepositoryIds: () => Effect.succeed(["904812"]),
            } as never),
          ),
        ),
      );

      expect(forMemories).not.toHaveBeenCalled();
      expect(JSON.stringify(Option.getOrNull(message))).not.toContain("relations:");
    }),
  );

  it.effect("stays quiet at step 0 and for a repository already in the grant", () =>
    Effect.gen(function* () {
      const retrieve = vi.fn(() => Effect.succeed([fact()]));
      const context = yield* makeContext({ codingEnabled: true });
      const options = {
        context,
        conversationId: CONVERSATION_ID,
        messages: MID_TURN_MESSAGES,
        state: yield* makeMemoryBlockState,
        subject: SUBJECT,
      };

      const atStepZero = yield* maybeRepositoryTopUp({ ...options, stepNumber: 0 }).pipe(
        Effect.provide(topUpLayer(retrieve, ["904812"])),
      );

      yield* Ref.update(context.allowedScopes, (current) => [
        ...current,
        repositoryScope("904812", null),
      ]);

      const alreadyKnown = yield* maybeRepositoryTopUp({ ...options, stepNumber: 4 }).pipe(
        Effect.provide(topUpLayer(retrieve, ["904812"])),
      );

      expect(atStepZero).toStrictEqual(Option.none());
      expect(alreadyKnown).toStrictEqual(Option.none());
      expect(retrieve).not.toHaveBeenCalled();
    }),
  );
});
