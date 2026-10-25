import type { SteerBoundarySignal } from "#ai/splitSteerSegments";
import { describe, expect, it } from "@effect/vitest";
import { COMPACTION_SYSTEM_EVENT_KIND, ModelProvider, PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option, Ref } from "effect";
import { prepareReplyMessage } from "#ai/replyMessage";
import { makeHarnessLiveCompaction } from "./harnessLiveCompaction";
import { appendUserMessage, seedHarnessConversation } from "./harnessTestFixtures";

const CONVERSATION_ID = "harness-live-compaction-conversation";
const USER = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const SUMMARY = "The member is fixing the parser.";

const COMPACTING = { type: "system", subtype: "status", status: "compacting" };
const COMPACT_SUCCEEDED = {
  type: "system",
  subtype: "status",
  status: null,
  compact_result: "success",
};
const COMPACT_FAILED = {
  type: "system",
  subtype: "status",
  status: null,
  compact_result: "failed",
};

const setup = Effect.gen(function* () {
  yield* seedHarnessConversation({
    conversationId: CONVERSATION_ID,
    conversationType: "claudeCode",
    modelProvider: ModelProvider.AnthropicClaudeCode,
    modelId: "claude-opus-5-5",
  });

  const asked = yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Go on" });
  const reply = yield* prepareReplyMessage({
    chatId: CONVERSATION_ID,
    memberId: BRUNO_MEMBER_ID,
    uiMessages: [],
    modelProvider: ModelProvider.AnthropicClaudeCode,
    modelId: "claude-opus-5-5",
  });
  const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());
  const compaction = yield* makeHarnessLiveCompaction({
    boundary,
    conversationId: CONVERSATION_ID,
    kind: "claudeCode",
    user: USER,
    replyMessageId: yield* Ref.make(reply.replyMessageId),
    commitInitiator: yield* Ref.make<string | undefined>(undefined),
  });

  return { asked, reply, boundary, compaction };
});

const rootEvents = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationEvent.findMany({
    where: { conversationId: CONVERSATION_ID, parentId: null },
    orderBy: { sortPath: "asc" },
    include: { systemEvent: true },
  });
});

const rootKinds = Effect.map(rootEvents, (events) =>
  events.map(({ systemEvent }) => systemEvent?.kind ?? null),
);

const compactionCaptures = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captured = yield* posthog.getCapturedEvents;

  return captured.filter(({ event }) => event === "agent_conversation_compacted");
});

describe("makeHarnessLiveCompaction", () => {
  it.live("places a compaction that arrives unannounced before the reply", () =>
    Effect.gen(function* () {
      const { asked, compaction } = yield* setup;

      yield* compaction.onCompaction({ trigger: "auto", summary: SUMMARY, tokensBefore: 90_000 });

      const events = yield* rootEvents;

      expect(yield* rootKinds).toStrictEqual([null, COMPACTION_SYSTEM_EVENT_KIND, null]);
      expect(events[0]?.sortPath).toBe(asked);
      expect(events[1]?.systemEvent?.data).toMatchObject({
        status: "done",
        summary: SUMMARY,
        tokensBefore: 90_000,
      });
      expect(yield* compactionCaptures).toMatchObject([
        {
          properties: {
            agent_kind: "claudeCode",
            outcome: "compacted",
            trigger: "automatic",
            tokens_before: 90_000,
          },
        },
      ]);
    }).pipe(Effect.scoped, Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.live("shows the compaction as pending while Claude Code compacts, then completes it", () =>
    Effect.gen(function* () {
      const { compaction } = yield* setup;

      yield* compaction.onStatus(COMPACTING);
      yield* compaction.onStatus(COMPACTING);

      const pending = yield* rootEvents;
      const pendingRow = pending.find(({ systemEvent }) => systemEvent !== null);

      expect(yield* rootKinds).toStrictEqual([null, COMPACTION_SYSTEM_EVENT_KIND, null]);
      expect(pendingRow?.systemEvent?.data).toStrictEqual({ status: "pending" });

      yield* compaction.onStatus(COMPACT_SUCCEEDED);
      yield* compaction.onCompaction({ trigger: "auto", summary: SUMMARY, tokensBefore: 90_000 });

      const done = yield* rootEvents;

      expect(yield* rootKinds).toStrictEqual([null, COMPACTION_SYSTEM_EVENT_KIND, null]);
      expect(done[1]?.systemEventId).toBe(pendingRow?.systemEventId);
      expect(done[1]?.systemEvent?.data).toMatchObject({
        status: "done",
        summary: SUMMARY,
        durationMs: expect.any(Number),
      });
      expect(yield* compactionCaptures).toMatchObject([
        { properties: { outcome: "compacted", system_event_id: pendingRow?.systemEventId } },
      ]);
    }).pipe(Effect.scoped, Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.live("splits the reply around a compaction that starts after a finished step", () =>
    Effect.gen(function* () {
      const { boundary, compaction } = yield* setup;

      yield* compaction.onStepFinished;
      yield* compaction.onStatus(COMPACTING);

      const armed = yield* Ref.get(boundary);

      expect(yield* rootKinds).toStrictEqual([null, null, COMPACTION_SYSTEM_EVENT_KIND]);
      expect(Option.map(armed, ({ reason, triggeredById }) => ({ reason, triggeredById }))).toEqual(
        Option.some({ reason: "compaction", triggeredById: BRUNO_MEMBER_ID }),
      );
    }).pipe(Effect.scoped, Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.live("removes the pending compaction when Claude Code reports a failure", () =>
    Effect.gen(function* () {
      const { boundary, compaction } = yield* setup;

      yield* compaction.onStepFinished;
      yield* compaction.onStatus(COMPACTING);
      yield* compaction.onStatus(COMPACT_FAILED);

      expect(yield* rootKinds).toStrictEqual([null, null]);
      expect(Option.isNone(yield* Ref.get(boundary))).toBe(true);
      expect(yield* compactionCaptures).toMatchObject([
        { properties: { outcome: "abandoned", reason: "summarizer_failed" } },
      ]);
    }).pipe(Effect.scoped, Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.live("removes a compaction that never reported back once the next step finishes", () =>
    Effect.gen(function* () {
      const { compaction } = yield* setup;

      yield* compaction.onStatus(COMPACTING);
      yield* compaction.onStepFinished;

      expect(yield* rootKinds).toStrictEqual([null, null]);
    }).pipe(Effect.scoped, Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.live("removes the pending compaction when the turn ends mid-compaction", () =>
    Effect.gen(function* () {
      const { compaction } = yield* setup;

      yield* compaction.onStatus(COMPACTING);
      yield* compaction.release;

      expect(yield* rootKinds).toStrictEqual([null, null]);
      expect(yield* compactionCaptures).toMatchObject([
        { properties: { outcome: "abandoned", reason: "interrupted" } },
      ]);
    }).pipe(Effect.scoped, Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
