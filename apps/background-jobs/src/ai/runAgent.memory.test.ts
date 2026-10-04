import type { LanguageModelV4CallOptions, LanguageModelV4Prompt } from "@ai-sdk/provider";
import type { MemoryScope, RetrievedMemory } from "@reintersect/agent-memory";
import type { ModelMessage } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { streamText } from "@reintersect/effect/ai";
import { AnalyticsService, PosthogService } from "@reintersect/effect/services";
import {
  SYSTEM_METADATA_CLOSE_TAG,
  SYSTEM_METADATA_OPEN_TAG,
  SYSTEM_METADATA_SENTINEL,
} from "@reintersect/effect/utils";
import { MockLanguageModelV4 } from "ai/test";
import { Effect, Layer, Option, Ref, Runtime } from "effect";
import { createFixtureAdapter } from "#ai/fixtureModel";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { makeMemoryBlockState, maybeMemoryBlock } from "./memoryBlock";
import { withMemoryBlock } from "./memoryBlockQuery";

const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const CONVERSATION_ID = "conversation-1";
const QUESTION = "What did we settle about deploys?";
const SEEDED_TEXT = "The deploy runs from dev, never main.";

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: SUBJECT.orgId };

const SEEDED_MEMORY: RetrievedMemory = {
  id: "memory-1",
  text: SEEDED_TEXT,
  kind: "knowledge",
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
};

const memoryLayer = Layer.mergeAll(
  Layer.succeed(AgentMemory, {
    retrieve: () => Effect.succeed([SEEDED_MEMORY]),
    contradictions: { take: () => Effect.succeed(Option.none()) },
    people: { facts: () => Effect.succeed([]) },
    latestWorkState: () => Effect.succeed(Option.none()),
  } as never),
  Layer.succeed(PrismaService, {} as never),
  Layer.succeed(PosthogService, {} as never),
  Layer.succeed(AnalyticsService, {} as never),
);

type MemoryTurnServices = AgentMemory | AnalyticsService | PosthogService | PrismaService;

const recordingFixture = (prompts: LanguageModelV4Prompt[]) => {
  const fixture = createFixtureAdapter()("fixture:echo");

  return new MockLanguageModelV4({
    provider: "reintersect.fixture",
    modelId: "fixture:echo",
    doStream: (options: LanguageModelV4CallOptions) => {
      prompts.push(options.prompt);

      return fixture.doStream(options);
    },
  });
};

const promptText = (prompt: LanguageModelV4Prompt) =>
  prompt
    .flatMap((message) =>
      typeof message.content === "string"
        ? [message.content]
        : message.content.map((part) => (part.type === "text" ? part.text : "")),
    )
    .join("\n");

describe("runAgent memory injection", () => {
  it.live(
    "hands the model the memory block and persists a reply that never carries it",
    () =>
      Effect.gen(function* () {
        const runtime = yield* Effect.runtime<MemoryTurnServices>();
        const allowedScopes = yield* Ref.make<ReadonlyArray<MemoryScope>>([WORKSPACE_SCOPE]);
        const record = yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD);
        const assistantMessageId = yield* Ref.make("assistant-1");
        const attributionMemberId = yield* Ref.make<string | undefined>(undefined);

        const state = yield* makeMemoryBlockState;
        const prompts: LanguageModelV4Prompt[] = [];
        const context = {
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
        };
        const messages: ModelMessage[] = [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `${SYSTEM_METADATA_OPEN_TAG}\nsender: Ada Lovelace\n${SYSTEM_METADATA_CLOSE_TAG}\n\n${QUESTION}`,
              },
            ],
          },
        ];
        const persistedInput = structuredClone(messages);

        const result = yield* streamText({
          model: recordingFixture(prompts),
          messages,
          prepareStep: async ({ messages: current, steps }) => {
            const block = await maybeMemoryBlock({
              context,
              conversationId: CONVERSATION_ID,
              messages: current,
              repositoryLabels: [],
              state,
              stepNumber: steps.length,
              subject: SUBJECT,
            }).pipe(Runtime.runPromise(runtime));

            return Option.match(block, {
              onNone: () => ({}),
              onSome: (value) => ({ messages: [...withMemoryBlock(current, value)] }),
            });
          },
        });
        const reply = yield* result.text;
        const sent = promptText(prompts[0] ?? []);

        expect(sent).toContain("memory:");
        expect(sent).toContain(SEEDED_TEXT);
        expect(sent.indexOf("memory:")).toBeLessThan(sent.indexOf("sender: Ada Lovelace"));
        expect(reply).toContain(QUESTION);
        expect(reply).not.toContain("memory:");
        expect(reply).not.toContain(SEEDED_TEXT);
        expect(reply).not.toContain(SYSTEM_METADATA_SENTINEL);
        expect(messages).toStrictEqual(persistedInput);
        expect((yield* Ref.get(record)).injectedIds).toStrictEqual(["memory-1"]);
      }).pipe(Effect.scoped, Effect.provide(memoryLayer)),
    { timeout: 30_000 },
  );
});
