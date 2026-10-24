import type { CircleAgentTurnSummary } from "./turnRunTypes";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Clock, Effect, Exit, Layer, Option, Ref, TestClock } from "effect";
import { ensureAgentActor } from "./actor";
import { recordCircleAgentTurnAnalytics, toolkitSlug } from "./turnAnalytics";
import {
  circleAgentSourceKey,
  claimTurn,
  recordActionFinished,
  recordActionStarted,
} from "./turnState";

const TEST_TIMEOUT = { timeout: 30_000 };

const testLayer = createAllDbsLayer({ seed: true });

interface Capture {
  readonly event: string;
  readonly subject: Record<string, unknown>;
  readonly properties: Record<string, unknown>;
}

const SUMMARY: CircleAgentTurnSummary = {
  outcome: "answer",
  failureReason: Option.none(),
  run: Option.none(),
  model: Option.some({
    provider: ModelProvider.OpenAICodex,
    steps: 4,
    toolCalls: 3,
    owner: "member" as const,
    poolFallbackReason: Option.none(),
  }),
  connectionsAvailable: true,
};

const analyticsStub = (captures: Ref.Ref<ReadonlyArray<Capture>>, fails: boolean) =>
  Layer.succeed(AnalyticsService, {
    forSubject: (subject: Record<string, unknown>) => ({
      capture: (event: string, properties: Record<string, unknown>) =>
        fails
          ? Effect.die(new Error("PostHog is unreachable"))
          : Ref.update(captures, Array.append<Capture>({ event, subject, properties })),
    }),
  } as never);

const seedTurn = Effect.gen(function* () {
  const turn = yield* claimTurn({
    sourceKey: circleAgentSourceKey({ kind: "reply", replyId: "reply-1" }),
    organizationId: REINTERSECT_ORG_ID,
    postId: testPostId(0),
    sourceReplyId: "reply-1",
    threadRootId: "root-1",
    triggeredByMemberId: BRUNO_MEMBER_ID,
    trigger: "implicit",
  });

  const created = yield* recordActionStarted({
    turnId: turn.id,
    kind: "connection",
    effect: "write",
    toolkit: "linear",
    toolName: "LINEAR_CREATE_ISSUE",
  });
  yield* TestClock.adjust("1 millis");
  const listed = yield* recordActionStarted({
    turnId: turn.id,
    kind: "connection",
    effect: "read",
    toolkit: "github",
    toolName: "GITHUB_LIST_ISSUES",
  });
  yield* TestClock.adjust("1 millis");
  const remembered = yield* recordActionStarted({
    turnId: turn.id,
    kind: "remember",
    effect: "write",
    toolkit: null,
    toolName: "Remember",
  });

  yield* recordActionFinished({
    actionId: created,
    status: "succeeded",
    targetUrl: Option.some("https://linear.app/acme/issue/ENG-1"),
    targetRef: Option.some("ENG-1"),
    failureCategory: Option.none(),
  });
  yield* recordActionFinished({
    actionId: listed,
    status: "failed",
    targetUrl: Option.none(),
    targetRef: Option.none(),
    failureCategory: Option.some("no_permission"),
  });

  return { turn, actionIds: [created, listed, remembered] };
});

describe("recordCircleAgentTurnAnalytics", () => {
  it.effect(
    "reports a turn that scheduled a call with the call outcome",
    () =>
      Effect.gen(function* () {
        const captures = yield* Ref.make<ReadonlyArray<Capture>>([]);

        const { turn } = yield* seedTurn;
        const startedAt = yield* Clock.currentTimeMillis;

        yield* recordCircleAgentTurnAnalytics({
          turn,
          circleId: "circle-1",
          summary: { ...SUMMARY, outcome: "call" },
          startedAt,
        }).pipe(Effect.provide(analyticsStub(captures, false)));

        const [completed] = yield* Ref.get(captures);

        expect(completed?.properties).toMatchObject({ outcome: "call" });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "tells a run on a named agent that could not start apart from a turn with no model",
    () =>
      Effect.gen(function* () {
        const captures = yield* Ref.make<ReadonlyArray<Capture>>([]);

        const { turn } = yield* seedTurn;
        const record = (summary: CircleAgentTurnSummary) =>
          recordCircleAgentTurnAnalytics({
            turn,
            circleId: "circle-1",
            summary,
            startedAt: 0,
          }).pipe(Effect.provide(analyticsStub(captures, false)));

        yield* record({
          ...SUMMARY,
          outcome: "no_model",
          failureReason: Option.some("agent_unavailable"),
          run: Option.some({ agent: "claudeCode", unavailable: Option.some("not_connected") }),
          model: Option.none(),
        });
        yield* record({
          ...SUMMARY,
          outcome: "no_model",
          run: Option.some({ agent: "reintersect", unavailable: Option.none() }),
          model: Option.none(),
        });
        yield* record({ ...SUMMARY, outcome: "no_model", model: Option.none() });
        yield* record({
          ...SUMMARY,
          outcome: "run",
          run: Option.some({ agent: "codex", unavailable: Option.none() }),
        });

        const completed = Array.filterMap(yield* Ref.get(captures), ({ event, properties }) =>
          event === "circle_agent_turn_completed"
            ? Option.some({
                outcome: properties.outcome,
                failure_reason: properties.failure_reason,
                agent_kind: properties.agent_kind,
                agent_unavailable_reason: properties.agent_unavailable_reason,
              })
            : Option.none(),
        );

        expect(completed).toStrictEqual([
          {
            outcome: "no_model",
            failure_reason: "agent_unavailable",
            agent_kind: "claudeCode",
            agent_unavailable_reason: "not_connected",
          },
          {
            outcome: "no_model",
            failure_reason: undefined,
            agent_kind: "reintersect",
            agent_unavailable_reason: undefined,
          },
          {
            outcome: "no_model",
            failure_reason: undefined,
            agent_kind: undefined,
            agent_unavailable_reason: undefined,
          },
          {
            outcome: "run",
            failure_reason: undefined,
            agent_kind: "codex",
            agent_unavailable_reason: undefined,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "captures the turn once and each ledger row with ids derived from the rows",
    () =>
      Effect.gen(function* () {
        const captures = yield* Ref.make<ReadonlyArray<Capture>>([]);

        const { turn, actionIds } = yield* seedTurn;
        const startedAt = yield* Clock.currentTimeMillis;

        yield* TestClock.adjust("1500 millis");
        yield* recordCircleAgentTurnAnalytics({
          turn,
          circleId: "circle-1",
          summary: SUMMARY,
          startedAt,
        }).pipe(Effect.provide(analyticsStub(captures, false)));

        const [completed, ...actions] = yield* Ref.get(captures);

        expect(completed?.event).toBe("circle_agent_turn_completed");
        expect(completed?.subject).toMatchObject({
          circleId: "circle-1",
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
        });
        expect(completed?.properties).toEqual({
          turn_id: turn.id,
          post_id: testPostId(0),
          source: "reply",
          trigger: "implicit",
          outcome: "answer",
          failure_reason: undefined,
          model_provider: ModelProvider.OpenAICodex,
          model_owner: "member",
          step_count: 4,
          tool_call_count: 3,
          connection_action_count: 1,
          memory_write_count: 1,
          mention_count: 0,
          duration_ms: 1500,
          connections_available: true,
          $insert_id: `circle-agent-turn-${turn.id}`,
        });
        expect(actions.map(({ event, properties }) => ({ event, properties }))).toEqual([
          {
            event: "circle_agent_action_taken",
            properties: {
              turn_id: turn.id,
              post_id: testPostId(0),
              trigger: "implicit",
              toolkit_slug: "linear",
              effect: "write",
              status: "succeeded",
              $insert_id: `circle-agent-action-${actionIds[0]}`,
            },
          },
          {
            event: "circle_agent_action_taken",
            properties: {
              turn_id: turn.id,
              post_id: testPostId(0),
              trigger: "implicit",
              toolkit_slug: "github",
              effect: "read",
              status: "failed",
              $insert_id: `circle-agent-action-${actionIds[1]}`,
            },
          },
          {
            event: "circle_agent_action_taken",
            properties: {
              turn_id: turn.id,
              post_id: testPostId(0),
              trigger: "implicit",
              toolkit_slug: "memory",
              effect: "write",
              status: "unknown",
              $insert_id: `circle-agent-action-${actionIds[2]}`,
            },
          },
        ]);
        expect(JSON.stringify(yield* Ref.get(captures))).not.toContain("linear.app");
        expect(JSON.stringify(yield* Ref.get(captures))).not.toContain("ENG-1");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reports a turn woken by an inline reply to Reintersect as an inline reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const captures = yield* Ref.make<ReadonlyArray<Capture>>([]);
        const replyId = createId();

        yield* ensureAgentActor;

        const answer = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(0),
            authorId: CIRCLE_AGENT_ACTOR_ID,
            content: documentNode([paragraphNode([textNode("The deploy is green.")])]),
          },
          select: { id: true },
        });

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: replyId,
            postId: testPostId(0),
            authorId: BRUNO_MEMBER_ID,
            replyToMessageId: answer.id,
            content: documentNode([paragraphNode([textNode("Which build?")])]),
          },
        });

        const turn = yield* claimTurn({
          sourceKey: circleAgentSourceKey({ kind: "reply", replyId }),
          organizationId: REINTERSECT_ORG_ID,
          postId: testPostId(0),
          sourceReplyId: replyId,
          threadRootId: null,
          triggeredByMemberId: BRUNO_MEMBER_ID,
          trigger: "explicit",
        });

        yield* recordCircleAgentTurnAnalytics({
          turn,
          circleId: "circle-1",
          summary: SUMMARY,
          startedAt: 0,
        }).pipe(Effect.provide(analyticsStub(captures, false)));

        const [completed] = yield* Ref.get(captures);

        expect(completed?.properties).toMatchObject({
          source: "inline_reply",
          trigger: "explicit",
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "counts the people the posted reply mentions",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const captures = yield* Ref.make<ReadonlyArray<Capture>>([]);
        const { turn } = yield* seedTurn;

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: turn.agentReplyId,
            postId: testPostId(0),
            authorId: BRUNO_MEMBER_ID,
            content: documentNode([
              paragraphNode([
                personMentionNode(AUSTIN_MEMBER_ID, "Austin"),
                textNode(" and "),
                personMentionNode(BRUNO_MEMBER_ID, "Bruno"),
                textNode(" own this, "),
                personMentionNode(AUSTIN_MEMBER_ID, "Austin"),
              ]),
            ]),
          },
        });
        yield* recordCircleAgentTurnAnalytics({
          turn,
          circleId: "circle-1",
          summary: SUMMARY,
          startedAt: 0,
        }).pipe(Effect.provide(analyticsStub(captures, false)));

        const [completed] = yield* Ref.get(captures);

        expect(completed?.properties).toMatchObject({ mention_count: 2 });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "names pins and check backs by their own slugs",
    () =>
      Effect.gen(function* () {
        const captures = yield* Ref.make<ReadonlyArray<Capture>>([]);
        const turn = yield* claimTurn({
          sourceKey: circleAgentSourceKey({ kind: "reply", replyId: "reply-slugs" }),
          organizationId: REINTERSECT_ORG_ID,
          postId: testPostId(0),
          sourceReplyId: "reply-slugs",
          threadRootId: null,
          triggeredByMemberId: BRUNO_MEMBER_ID,
          trigger: "explicit",
        });

        yield* recordActionStarted({
          turnId: turn.id,
          kind: "bookmark",
          effect: "write",
          toolkit: null,
          toolName: "PinToCircle",
        });
        yield* TestClock.adjust("1 millis");
        yield* recordActionStarted({
          turnId: turn.id,
          kind: "checkBack",
          effect: "write",
          toolkit: null,
          toolName: "ScheduleCheckBack",
        });
        yield* recordCircleAgentTurnAnalytics({
          turn,
          circleId: "circle-1",
          summary: SUMMARY,
          startedAt: 0,
        }).pipe(Effect.provide(analyticsStub(captures, false)));

        const [completed, ...actions] = yield* Ref.get(captures);

        expect(completed?.properties).toMatchObject({ memory_write_count: 0 });
        expect(actions.map(({ properties }) => properties.toolkit_slug)).toEqual([
          "bookmarks",
          "check_back",
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reports who owns the subscription that answered and why the pool was skipped",
    () =>
      Effect.gen(function* () {
        const captures = yield* Ref.make<ReadonlyArray<Capture>>([]);

        const { turn } = yield* seedTurn;

        yield* recordCircleAgentTurnAnalytics({
          turn,
          circleId: "circle-1",
          summary: {
            ...SUMMARY,
            model: Option.some({
              provider: ModelProvider.AnthropicClaudeCode,
              steps: 2,
              toolCalls: 1,
              owner: "workspace" as const,
              poolFallbackReason: Option.some("pool_limited" as const),
            }),
          },
          startedAt: 0,
        }).pipe(Effect.provide(analyticsStub(captures, false)));

        const [completed] = yield* Ref.get(captures);

        expect(completed?.properties).toMatchObject({
          trigger: "implicit",
          model_owner: "workspace",
          pool_fallback_reason: "pool_limited",
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "captures nothing for a turn whose asker is gone",
    () =>
      Effect.gen(function* () {
        const captures = yield* Ref.make<ReadonlyArray<Capture>>([]);

        const { turn } = yield* seedTurn;

        yield* recordCircleAgentTurnAnalytics({
          turn: { ...turn, requester: Option.none() },
          circleId: "circle-1",
          summary: SUMMARY,
          startedAt: 0,
        }).pipe(Effect.provide(analyticsStub(captures, false)));

        expect(yield* Ref.get(captures)).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "never fails when capture fails",
    () =>
      Effect.gen(function* () {
        const captures = yield* Ref.make<ReadonlyArray<Capture>>([]);

        const { turn } = yield* seedTurn;

        const exit = yield* recordCircleAgentTurnAnalytics({
          turn,
          circleId: "circle-1",
          summary: SUMMARY,
          startedAt: 0,
        }).pipe(Effect.provide(analyticsStub(captures, true)), Effect.exit);

        expect(exit).toStrictEqual(Exit.void);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("toolkitSlug", () => {
  it("names notepad, routine and watch writes by their own slugs", () => {
    const action = (kind: "note" | "routine" | "watch") => ({
      id: `action-${kind}`,
      kind,
      effect: "write" as const,
      toolkit: Option.none(),
      toolName: kind,
      status: "succeeded" as const,
      targetUrl: Option.none(),
      targetRef: Option.none(),
      failureCategory: Option.none(),
      createdAt: new Date(0),
      completedAt: Option.none(),
    });

    expect(
      Array.map(["note", "routine", "watch"] as const, (kind) => toolkitSlug(action(kind))),
    ).toEqual(["notes", "routines", "watches"]);
  });

  it("names a direct message read by its own slug", () => {
    expect(
      toolkitSlug({
        id: "action-dm-read",
        kind: "dmRead",
        effect: "read",
        toolkit: Option.none(),
        toolName: "ReadMyDirectMessages",
        status: "succeeded",
        targetUrl: Option.none(),
        targetRef: Option.none(),
        failureCategory: Option.none(),
        createdAt: new Date(0),
        completedAt: Option.none(),
      }),
    ).toBe("direct_messages");
  });
});
