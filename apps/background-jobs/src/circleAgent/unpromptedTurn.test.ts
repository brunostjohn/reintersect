import type { CircleAgentContext } from "./contextTypes";
import type { CircleAgentModelResolution, CircleAgentModelRoute } from "./loopTypes";
import type { LoadUnpromptedContextOptions } from "./unpromptedContext";
import type { CommitUnpromptedChoiceOptions } from "./unpromptedFinish";
import type { CircleAgentUnpromptedTurnPayload, UnpromptedCommitted } from "./unpromptedTypes";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { MutexLockAlreadyHeldError } from "@reintersect/effect/errors";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, Ref } from "effect";
import { seedVoiceConversation, VOICE_POST_ID } from "#circleChat/voice/testFixtures";
import { CircleAgentModelUnavailableError } from "./loopTypes";
import { CircleAgentChoice } from "./outcomeTools";
import { circleAgentThreadLockId, circleAgentUnpromptedLockId } from "./threadLock";
import { CircleAgentTurnSteps } from "./turnRunTypes";
import { unpromptedTurnIds } from "./unpromptedState";
import { CircleAgentUnpromptedSteps } from "./unpromptedSteps";
import { runCircleAgentUnpromptedTurn } from "./unpromptedTurn";
import { committed, UnpromptedAnchor, unpromptedJobKey } from "./unpromptedTypes";

const TEST_TIMEOUT = { timeout: 60_000 };

const DETECTION_ID = "detection-1";

const DETECTED_AT = new Date("2026-10-22T12:00:00.000Z");

const POST_ID = VOICE_POST_ID;

const PAYLOAD: CircleAgentUnpromptedTurnPayload = {
  organizationId: REINTERSECT_ORG_ID,
  circleId: ALL_HANDS_TEAM_ID,
  sourceKey: DETECTION_ID,
  anchor: UnpromptedAnchor.Thread({ postId: POST_ID, anchorMessageId: Option.none() }),
  origin: {
    _tag: "Proactive",
    lane: "ambient",
    scene: "who_knows",
    detectionId: DETECTION_ID,
    anchorMessageId: null,
    connectionMemberId: null,
  },
  connectionMemberId: Option.none(),
};

const TURN_ID = unpromptedTurnIds(unpromptedJobKey(PAYLOAD)).turnId;

const RESOLUTION: CircleAgentModelResolution = {
  primary: {
    kind: "subscription",
    modelProvider: ModelProvider.AnthropicClaudeCode,
    model: { id: "claude-opus-5-5", inputModalities: ["text"] },
    modelOwner: "workspace",
    accountId: Option.some("account-1"),
  } as unknown as CircleAgentModelRoute,
  fallback: Option.none(),
  poolFallbackReason: Option.none(),
};

const CONTEXT = { reader: { orgId: REINTERSECT_ORG_ID } } as unknown as CircleAgentContext;

type Step = "resolveModel" | "loadContext" | "runModel" | "commit";

interface HarnessOptions {
  readonly model?: "available" | "unavailable";
  readonly heldLocks?: ReadonlyArray<string>;
  readonly agentOn?: boolean;
  readonly resolution?: CircleAgentModelResolution;
  readonly commitAs?: UnpromptedCommitted;
}

const seedDetection = (output: unknown) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.circleTaskLog.create({
      data: {
        id: DETECTION_ID,
        teamId: ALL_HANDS_TEAM_ID,
        task: "ambient",
        role: "primary",
        pass: "ambient",
        requestKey: DETECTION_ID,
        provider: "rules",
        pipeline: "proactive",
        promptName: "proactive_detection",
        promptVersion: "test",
        rulesVersion: "test",
        contractVersion: "test",
        privacy: false,
        output,
        outcome: "logged",
        createdAt: DETECTED_AT,
      },
    });
  });

const DETECTION = {
  verdict: "scheduled",
  brief: "Theo covered the rollback on the Tuesday call.",
  candidateMemberIds: [BRUNO_MEMBER_ID],
  citations: ["https://app.test/circles/all-hands/conversations/post-1"],
};

interface PersonTurnOptions {
  readonly id: string;
  readonly status: "pending" | "completed";
  readonly createdAt: Date;
}

const seedPersonTurn = ({ id, status, createdAt }: PersonTurnOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.circleAgentTurn.create({
      data: {
        id,
        sourceKey: `circle-agent-reply-${id}`,
        organizationId: REINTERSECT_ORG_ID,
        postId: POST_ID,
        triggeredByMemberId: BRUNO_MEMBER_ID,
        trigger: "explicit",
        status,
        agentReplyId: `${id}-reply`,
        runConversationId: `${id}-run`,
        chatConversationId: `${id}-chat`,
        decisionRunId: `${id}-decision`,
        resultDecisionId: `${id}-result`,
        createdAt,
      },
    });
  });

const harness = ({
  model = "available",
  heldLocks = [],
  agentOn = true,
  resolution = RESOLUTION,
  commitAs = committed("answer"),
}: HarnessOptions = {}) =>
  Effect.gen(function* () {
    const steps = yield* Ref.make<ReadonlyArray<Step>>([]);
    const requests = yield* Ref.make<ReadonlyArray<unknown>>([]);
    const commits = yield* Ref.make<ReadonlyArray<CommitUnpromptedChoiceOptions>>([]);
    const contexts = yield* Ref.make<ReadonlyArray<LoadUnpromptedContextOptions>>([]);
    const locks = yield* Ref.make<ReadonlyArray<string>>([]);

    const record = (step: Step) => Ref.update(steps, Array.append(step));

    const layer = Layer.mergeAll(
      Layer.succeed(CircleAgentTurnSteps, {
        findWorkspace: () => Effect.die("unused"),
        agentsPaused: Effect.succeed(false),
        loadContext: () => Effect.die("unused"),
        resolveModel: (request) =>
          record("resolveModel").pipe(
            Effect.andThen(Ref.update(requests, Array.append<unknown>(request))),
            Effect.andThen(
              model === "available"
                ? Effect.succeed(resolution)
                : Effect.fail(new CircleAgentModelUnavailableError({ reason: "pool_unavailable" })),
            ),
          ),
        nextRoute: () => Effect.succeed(Option.none()),
        loadConnections: () => Effect.die("unused"),
        runModel: () =>
          record("runModel").pipe(
            Effect.as({
              loop: {
                steps: 2,
                toolCalls: 1,
                exhausted: false,
                modelProvider: ModelProvider.AnthropicClaudeCode,
              },
              choice: Option.some(CircleAgentChoice.Reply({ message: "Theo has this one." })),
            }),
          ),
      }),
      Layer.succeed(CircleAgentUnpromptedSteps, {
        agentEnabled: () => Effect.succeed(agentOn),
        loadContext: (options) =>
          record("loadContext").pipe(
            Effect.andThen(Ref.update(contexts, Array.append(options))),
            Effect.as(Option.some(CONTEXT)),
          ),
        loadConnections: () =>
          Effect.succeed({
            connections: Option.none(),
            actor: { memberId: "reintersect", orgId: REINTERSECT_ORG_ID, readOnly: true },
          }),
        commit: (options) =>
          record("commit").pipe(
            Effect.andThen(Ref.update(commits, Array.append(options))),
            Effect.as(commitAs),
          ),
      }),
      Layer.succeed(RedisClientService, {
        synchronizedMutex: (id: string) => ({
          lock: Ref.update(locks, Array.append(id)).pipe(
            Effect.zipRight(
              Array.contains(heldLocks, id)
                ? Effect.fail(new MutexLockAlreadyHeldError({ id, message: "held" }))
                : Effect.void,
            ),
          ),
          awaitLock: Effect.void,
        }),
      } as never),
    );

    return {
      layer,
      steps: Ref.get(steps),
      requests: Ref.get(requests),
      commits: Ref.get(commits),
      contexts: Ref.get(contexts),
      locks: Ref.get(locks),
    };
  });

const completedEvents = Effect.flatMap(PosthogTest, ({ getCapturedEvents }) =>
  Effect.map(getCapturedEvents, (events) =>
    Array.filter(events, ({ event }) => event === "circle_agent_turn_completed"),
  ),
);

const detectionOutcome = Effect.gen(function* () {
  const db = yield* PrismaService;

  const row = yield* db.circleTaskLog.findUniqueOrThrow({
    where: { id: DETECTION_ID },
    select: { outcome: true },
  });

  return row.outcome;
});

const turnRow = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.circleAgentTurn.findUnique({
    where: { id: TURN_ID },
    select: {
      status: true,
      outcome: true,
      trigger: true,
      triggeredByMemberId: true,
      postId: true,
      teamId: true,
      origin: true,
    },
  });
});

describe("runCircleAgentUnpromptedTurn", () => {
  it.effect(
    "runs on the workspace pool with no requester and commits the reply",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        expect(yield* h.steps).toStrictEqual(["resolveModel", "loadContext", "runModel", "commit"]);
        expect(yield* h.requests).toStrictEqual([
          { organizationId: REINTERSECT_ORG_ID, requester: Option.none(), pool: "first" },
        ]);
        expect((yield* h.commits)[0]?.choice).toStrictEqual(
          CircleAgentChoice.Reply({ message: "Theo has this one." }),
        );
        expect(
          Option.map(
            Option.flatten(Option.fromNullable((yield* h.contexts)[0]?.detection)),
            (d) => d.detection.brief,
          ),
        ).toStrictEqual(Option.some(DETECTION.brief));
        expect(yield* turnRow).toMatchObject({
          status: "completed",
          outcome: "answer",
          trigger: "proactive",
          triggeredByMemberId: null,
          postId: POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          origin: { _tag: "Proactive", detectionId: DETECTION_ID },
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "yields to a person who asked on the same conversation after the detection",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* seedPersonTurn({
          id: "person-turn",
          status: "completed",
          createdAt: new Date(DETECTED_AT.getTime() + 60_000),
        });
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        expect(yield* h.steps).toStrictEqual([]);
        expect(yield* turnRow).toMatchObject({ status: "completed", outcome: "superseded" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "ends quietly while another turn on the conversation is still open",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* seedPersonTurn({
          id: "waiting-turn",
          status: "pending",
          createdAt: new Date(DETECTED_AT.getTime() - 60_000),
        });
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        expect(yield* h.steps).toStrictEqual([]);
        expect(yield* turnRow).toMatchObject({ status: "completed", outcome: "quiet" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "ends quietly when another unprompted turn holds the conversation",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({ heldLocks: [circleAgentUnpromptedLockId(POST_ID)] });

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        expect(yield* h.steps).toStrictEqual([]);
        expect(yield* turnRow).toMatchObject({ status: "completed", outcome: "quiet" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "takes its own lock and never the person thread lock, so a mention isn't kept waiting",
    () =>
      Effect.gen(function* () {
        const personThread = circleAgentThreadLockId({ postId: POST_ID, threadRootId: null });
        const h = yield* harness({ heldLocks: [personThread] });

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        expect(yield* h.locks).toStrictEqual([circleAgentUnpromptedLockId(POST_ID)]);
        expect(yield* h.steps).toStrictEqual(["resolveModel", "loadContext", "runModel", "commit"]);
        expect(yield* turnRow).toMatchObject({ status: "completed", outcome: "answer" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "posts nothing when no workspace subscription can run it",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({ model: "unavailable" });

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        expect(yield* h.steps).toStrictEqual(["resolveModel"]);
        expect(yield* h.commits).toStrictEqual([]);
        expect(yield* turnRow).toMatchObject({ status: "completed", outcome: "no_model" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "ends quietly when the detection no longer decodes",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();

        yield* seedVoiceConversation;
        yield* seedDetection({ verdict: "look", reason: "nothing to add" });
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        expect(yield* h.steps).toStrictEqual([]);
        expect(yield* turnRow).toMatchObject({ status: "completed", outcome: "quiet" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "does nothing at all while the kill switch is off",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(
          Effect.provide(h.layer),
          Effect.withConfigProvider(
            ConfigProvider.fromMap(new Map([["CIRCLE_AGENT_PROACTIVE", "false"]])),
          ),
        );

        expect(yield* h.steps).toStrictEqual([]);
        expect(yield* turnRow).toBeNull();
        expect(yield* detectionOutcome).toBe("failed");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails its detection when the workspace has the agent turned off",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const h = yield* harness({ agentOn: false });

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* db.circleTaskLog.update({
          where: { id: DETECTION_ID },
          data: { outcome: "applied" },
        });
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        expect(yield* h.steps).toStrictEqual([]);
        expect(yield* turnRow).toBeNull();
        expect(yield* detectionOutcome).toBe("failed");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "ends quiet without running when a new-message anchor points at another circle",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const routine: CircleAgentUnpromptedTurnPayload = {
          ...PAYLOAD,
          sourceKey: "routine-elsewhere",
          anchor: UnpromptedAnchor.NewMessage({ teamId: FRENS_TEAM_ID }),
          origin: { _tag: "Routine", routineId: "routine-1", plannedAt: 0 },
        };

        yield* runCircleAgentUnpromptedTurn(routine).pipe(Effect.provide(h.layer));

        expect(yield* h.steps).toStrictEqual([]);
        expect(yield* h.commits).toStrictEqual([]);
        expect(yield* completedEvents).toMatchObject([
          { properties: { outcome: "quiet", failure_reason: "invalid_anchor" } },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "ends quiet without running when an overlap's home side isn't the turn's circle",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const overlap: CircleAgentUnpromptedTurnPayload = {
          ...PAYLOAD,
          sourceKey: "overlap-elsewhere",
          anchor: UnpromptedAnchor.Overlap({
            homeTeamId: FRENS_TEAM_ID,
            homePostId: POST_ID,
            otherTeamId: ALL_HANDS_TEAM_ID,
            otherPostId: "voice-post-other",
          }),
          origin: {
            _tag: "Overlap",
            detectionId: "detection-overlap",
            homePostId: POST_ID,
            otherPostId: "voice-post-other",
          },
        };

        yield* seedVoiceConversation;
        yield* runCircleAgentUnpromptedTurn(overlap).pipe(Effect.provide(h.layer));

        expect(yield* h.steps).toStrictEqual([]);
        expect(yield* h.locks).toStrictEqual([]);
        expect(yield* completedEvents).toMatchObject([
          { properties: { outcome: "quiet", failure_reason: "invalid_anchor" } },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "captures the completed turn for Reintersect with the trigger, model owner and pool reason",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          resolution: { ...RESOLUTION, poolFallbackReason: Option.some("pool_lapsed" as const) },
        });

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        expect(yield* completedEvents).toMatchObject([
          {
            distinctId: CIRCLE_AGENT_ACTOR_ID,
            properties: {
              turn_id: TURN_ID,
              post_id: POST_ID,
              source: "origin",
              trigger: "proactive",
              outcome: "answer",
              model_provider: ModelProvider.AnthropicClaudeCode,
              model_owner: "workspace",
              pool_fallback_reason: "pool_lapsed",
              step_count: 2,
              tool_call_count: 1,
              $insert_id: `circle-agent-turn-${TURN_ID}`,
            },
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "captures a turn that found no subscription without model details",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({ model: "unavailable" });

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        const [completed] = yield* completedEvents;

        expect(completed).toMatchObject({
          distinctId: CIRCLE_AGENT_ACTOR_ID,
          properties: {
            trigger: "proactive",
            source: "origin",
            outcome: "no_model",
            step_count: 0,
          },
        });
        expect(completed?.properties?.model_owner).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "completes the turn even when the analytics capture fails",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;
        const h = yield* harness();

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* posthog.failCaptures;
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        expect(yield* turnRow).toMatchObject({ status: "completed", outcome: "answer" });
        expect(yield* completedEvents).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

describe("runCircleAgentUnpromptedTurn failure reasons", () => {
  it.effect(
    "ends quiet with the reason the commit gave",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({ commitAs: committed("quiet", Option.some("budget")) });

        yield* seedVoiceConversation;
        yield* seedDetection(DETECTION);
        yield* runCircleAgentUnpromptedTurn(PAYLOAD).pipe(Effect.provide(h.layer));

        expect(yield* turnRow).toMatchObject({ status: "completed", outcome: "quiet" });
        expect(yield* completedEvents).toMatchObject([
          { properties: { outcome: "quiet", failure_reason: "budget" } },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
