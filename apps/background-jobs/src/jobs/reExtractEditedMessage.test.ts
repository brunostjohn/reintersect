import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled, RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import {
  MeilisearchTestLayer,
  RedisTestLayer,
  UserModelCredentialsTestLayer,
} from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { ReExtractEditedMessage } from "#jobs/reExtractEditedMessage";
import { MemoryScheduling } from "#memory/scheduling";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";

const CONVERSATION_ID = "re-extract-conversation";
const MESSAGE_ID = "re-extract-message";
const EVENT_ID = "re-extract-event";
const MEMORY_ID = "re-extract-memory";
const EXTRACTED_AT = new Date("2026-09-14T09:00:00.000Z");

vi.mock("#memory/flag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    memoryEnabled: () => EffectRuntime.succeed(false),
    logMemoryOff: () => EffectRuntime.void,
  };
});

const StubsLayer = Layer.mergeAll(
  Layer.succeed(SearchSyncScheduler, {
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
  }),
  Layer.succeed(MemoryScheduling, {
    scheduleConversationExtraction: () => Effect.void,
    rescheduleConversationExtraction: () => Effect.void,
    scheduleProfileRefresh: () => Effect.void,
    scheduleDecisionMirror: () => Effect.void,
    schedulePostExtraction: () => Effect.void,
    scheduleBackfill: () => Effect.void,
    scheduleMemoryReinforcement: () => Effect.void,
  }),
  Layer.succeed(GithubCoding, { listRepositoriesCached: () => Effect.succeed([]) } as never),
  Layer.succeed(CodingEnvironmentVariables, {
    effective: () => Effect.succeed({ sensitiveValues: [] }),
  } as never),
  AiObservabilityDisabled,
  MemoryRepositoryAccessAllowAll,
  UserModelCredentialsTestLayer,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      RedisTestLayer,
      RedisKeyValueStoreLayer.pipe(Layer.provide(RedisTestLayer)),
      StubsLayer,
    ),
  ),
);

const seedEditedConversation = Effect.fn("test.seedEditedConversation")(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "An edited message",
    },
  });
  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
      authorId: BRUNO_MEMBER_ID,
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "I moved to Lisbon." }] }],
      },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: EVENT_ID,
      conversationId: CONVERSATION_ID,
      sortPath: "a1",
      userMessageId: MESSAGE_ID,
    },
  });
  yield* db.agentMemory.create({
    data: {
      id: MEMORY_ID,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
      kind: "knowledge",
      text: "Bruno moved to Lisbon in September 2026.",
      contentHash: "re-extract-fact-hash",
      provenance: {
        create: {
          sourceKind: "agentConversation",
          sourceKey: "agentConversation:re-extract",
          conversationId: CONVERSATION_ID,
          eventId: EVENT_ID,
          observedAt: EXTRACTED_AT,
        },
      },
    },
  });
  yield* db.agentMemoryConversationCursor.create({
    data: {
      conversationId: CONVERSATION_ID,
      lastExtractedEventId: EVENT_ID,
      lastExtractedSortPath: "a1",
      lastExtractedAt: EXTRACTED_AT,
      lastWindowHash: "re-extract-window-hash",
    },
  });
});

describe("ReExtractEditedMessage", () => {
  it.effect("retracts nothing and leaves the cursor alone when memory is turned off", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedEditedConversation();

      yield* ReExtractEditedMessage.run(
        { conversationId: CONVERSATION_ID, userMessageId: MESSAGE_ID },
        Option.none(),
      );

      const memory = yield* db.agentMemory.findUniqueOrThrow({ where: { id: MEMORY_ID } });
      const cursor = yield* db.agentMemoryConversationCursor.findUniqueOrThrow({
        where: { conversationId: CONVERSATION_ID },
      });

      expect(memory.retractedReason).toBeNull();
      expect(memory.supersededAt).toBeNull();
      expect(cursor.lastExtractedSortPath).toBe("a1");
    }).pipe(Effect.provide(testLayer)),
  );
});
