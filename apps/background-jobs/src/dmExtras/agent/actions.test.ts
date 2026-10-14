import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { DM_AGENT_ACTION_STORE, listDmActions } from "./actions.ts";
import { recordDmAgentTurnAnalytics } from "./analytics.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const TURN_ID = "dm-agent-turn-under-test";

const seedTurn = Effect.flatMap(PrismaService, (db) =>
  db.dmAgentTurn.create({
    data: {
      id: TURN_ID,
      sourceKey: "dm-agent:dm-action-source",
      organizationId: REINTERSECT_ORG_ID,
      sourceMessageId: "dm-action-source",
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
      agentMessageId: "dm-action-answer",
      runConversationId: "dm-action-run",
      status: "pending",
      attempts: 1,
    },
  }),
);

const turnStatus = Effect.flatMap(PrismaService, (db) =>
  db.dmAgentTurn
    .findUniqueOrThrow({ where: { id: TURN_ID }, select: { status: true } })
    .pipe(Effect.map(({ status }) => status)),
);

const start = (kind: "connection" | "remember", effect: "read" | "write") =>
  DM_AGENT_ACTION_STORE.recordActionStarted({
    turnId: TURN_ID,
    kind,
    effect,
    toolkit: kind === "connection" ? "linear" : null,
    toolName: kind === "connection" ? "COMPOSIO_MULTI_EXECUTE_TOOL" : "Remember",
  });

const finish = (actionId: Effect.Effect.Success<ReturnType<typeof start>>) =>
  DM_AGENT_ACTION_STORE.recordActionFinished({
    actionId,
    status: "succeeded",
    targetUrl: Option.none(),
    targetRef: Option.some("target-1"),
    failureCategory: Option.none(),
  });

const mentionOf = (memberId: string) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "mention",
          attrs: {
            itemType: "person",
            id: memberId,
            text: "Fabia",
            emoji: null,
            contextLabel: null,
          },
        },
        { type: "text", text: " it is filed." },
      ],
    },
  ],
});

const seededDatabase = () => createAllDbsLayer({ seed: true });

describe("the DM agent action store", () => {
  it.effect(
    "keeps the turn pending through a read and flips it to acting on the first write",
    () =>
      Effect.gen(function* () {
        yield* seedTurn;
        yield* start("connection", "read");

        const afterRead = yield* turnStatus;

        yield* start("connection", "write");

        const afterWrite = yield* turnStatus;

        yield* start("remember", "write");

        expect(afterRead).toBe("pending");
        expect(afterWrite).toBe("acting");
        expect(yield* turnStatus).toBe("acting");
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );

  it.effect(
    "finishes an action once and lists the turn's own actions",
    () =>
      Effect.gen(function* () {
        yield* seedTurn;

        const write = yield* start("connection", "write");
        const first = yield* finish(write);
        const again = yield* finish(write);
        const actions = yield* listDmActions(TURN_ID);
        const elsewhere = yield* DM_AGENT_ACTION_STORE.listActions("another-turn");

        expect(first).toBe(true);
        expect(again).toBe(false);
        expect(actions).toHaveLength(1);
        expect(actions[0]).toMatchObject({
          kind: "connection",
          effect: "write",
          status: "succeeded",
          toolkit: Option.some("linear"),
          targetRef: Option.some("target-1"),
          targetUrl: Option.none(),
        });
        expect(elsewhere).toStrictEqual([]);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

describe("recordDmAgentTurnAnalytics", () => {
  it.effect(
    "captures one completed event for the asker, counting the turn's writes and mentions",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* seedTurn;
        yield* Effect.flatMap(start("connection", "write"), finish);
        yield* Effect.flatMap(start("remember", "write"), finish);
        yield* start("connection", "read");
        yield* recordDmAgentTurnAnalytics({
          turnId: TURN_ID,
          organizationId: REINTERSECT_ORG_ID,
          memberId: BRUNO_MEMBER_ID,
          outcome: "answer",
          content: Option.some(mentionOf(FABIA_MEMBER_ID)),
          model: Option.some({ provider: "anthropic", steps: 3, toolCalls: 4 }),
          connectionsAvailable: true,
          resumedAfterWrite: false,
          startedAt: 0,
        });
        yield* recordDmAgentTurnAnalytics({
          turnId: TURN_ID,
          organizationId: REINTERSECT_ORG_ID,
          memberId: BRUNO_MEMBER_ID,
          outcome: "skipped",
          content: Option.none(),
          model: Option.none(),
          connectionsAvailable: false,
          resumedAfterWrite: false,
          startedAt: 0,
        });

        const captured = Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "dm_agent_turn_completed",
        );

        expect(captured).toHaveLength(1);
        expect(captured[0]?.properties).toMatchObject({
          turn_id: TURN_ID,
          outcome: "answer",
          model_provider: "anthropic",
          step_count: 3,
          tool_call_count: 4,
          connection_action_count: 1,
          memory_write_count: 1,
          mention_count: 1,
          connections_available: true,
          resumed_after_write: false,
        });
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});
