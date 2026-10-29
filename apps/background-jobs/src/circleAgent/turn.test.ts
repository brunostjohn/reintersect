import type { ScheduleCircleAgentCheckBackAfterBusyThreadOptions } from "./checkBackTypes";
import type { CircleAgentContextTurn } from "./contextTypes";
import type { CircleAgentModelResolution, CircleAgentModelRoute } from "./loopTypes";
import type { ScheduleCircleAgentTurnAfterBusyThreadOptions } from "./scheduling";
import type { CircleAgentWritesService } from "./turnOutcomeTypes";
import type {
  CircleAgentLoadedContext,
  CircleAgentModelRun,
  CircleAgentTurnPayload,
  CircleAgentWorkspace,
  RunCircleAgentModelOptions,
} from "./turnRunTypes";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { MutexLockAlreadyHeldError } from "@reintersect/effect/errors";
import { CIRCLE_AGENT_ACTOR_ID, typingRedisKey } from "@reintersect/effect/schema";
import { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import { BRUNO_CTX, createAllDbsLayer } from "@reintersect/zero/test";
import {
  Array,
  Deferred,
  Effect,
  Exit,
  Fiber,
  HashSet,
  Layer,
  Option,
  Queue,
  Ref,
  TestClock,
} from "effect";
import { Audience } from "#ai/tools/audience";
import { fileStatusRequest } from "#circleAgent/conversationStatus/filing";
import { fileInto, sendIn } from "#circleAgent/conversationStatus/testFixtures";
import { ReplyDelivery } from "#circleAgent/dmReach/index";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { CircleAgentCheckBackScheduling, circleAgentCheckBackSourceKey } from "./checkBackTypes";
import { CircleAgentAccessLostError } from "./context";
import { loadCircleAgentSource } from "./contextSource";
import { CircleAgentHandoff } from "./contextTypes";
import { CHAT_POINTER_LINE, CHAT_REQUESTED_LINE, FAILED_REPLY, PAUSED_REPLY } from "./copy";
import {
  CircleAgentModelFailedError,
  CircleAgentModelUnavailableError,
  CircleAgentPoolAccountFailedError,
} from "./loopTypes";
import { CircleAgentChoice } from "./outcomeTools";
import { CircleAgentScheduling } from "./scheduling";
import { CIRCLE_AGENT_THREAD_WAIT_LIMIT, CIRCLE_AGENT_THREAD_WAITER_LIVENESS } from "./threadLock";
import { runCircleAgentCheckBackTurn, runCircleAgentTurn } from "./turn";
import { CircleAgentWrites } from "./turnOutcomeTypes";
import { CircleAgentTurnSteps } from "./turnRunTypes";
import {
  circleAgentSourceKey,
  claimTurn,
  completeTurn,
  listActions,
  persistPlan,
  recordActionFinished,
  recordActionStarted,
} from "./turnState";

const TEST_TIMEOUT = { timeout: 30_000 };

const SLOW_MODEL_TURN = "10 minutes";

const testLayer = createAllDbsLayer({ seed: true });

const CIRCLE_ID = "circle-1";
const USER_ID = "user-1";
const REQUEST = "What did we agree about the billing migration?";
const ANSWER = "Theo owns the rollback plan.";

const ROUTE = {
  kind: "subscription",
  modelProvider: ModelProvider.OpenAICodex,
  model: { id: "gpt-5.6-luna", inputModalities: ["text"] },
  modelOwner: "member",
  accountId: Option.none(),
} as unknown as CircleAgentModelRoute;

const RESOLUTION: CircleAgentModelResolution = {
  primary: ROUTE,
  fallback: Option.none(),
  poolFallbackReason: Option.none(),
};

const REPLY_RUN: CircleAgentModelRun = {
  loop: { steps: 3, toolCalls: 2, exhausted: false, modelProvider: ModelProvider.OpenAICodex },
  choice: Option.some(CircleAgentChoice.Reply({ message: ANSWER })),
};

const MEMBER = {
  memberId: BRUNO_MEMBER_ID,
  userId: USER_ID,
  orgId: REINTERSECT_ORG_ID,
  name: "Bruno",
  timeZone: null,
};

const CONTEXT: CircleAgentLoadedContext = {
  member: MEMBER,
  speaker: Option.some(MEMBER),
  reader: { memberId: BRUNO_MEMBER_ID, userId: USER_ID, orgId: REINTERSECT_ORG_ID },
  unprompted: Option.none(),
  notepad: { notes: [], omittedNotes: 0, recentlyDone: [], routines: [], watches: [] },
  conversation: {
    postId: testPostId(0),
    title: "Billing migration",
    circle: {
      id: CIRCLE_ID,
      name: "Billing",
      slug: "billing",
      visibility: "private",
      external: false,
    },
  },
  source: { replyId: Option.some("reply-1"), text: REQUEST },
  brief: "The team is planning the billing migration.",
  thread: Option.none(),
  memories: [],
  stories: [],
  audience: Audience.Circle({
    circleId: CIRCLE_ID,
    allowedCircleIds: [CIRCLE_ID],
    sourcePostId: testPostId(0),
    sourceReplyId: Option.some("reply-1"),
  }),
  toolConversation: {
    memory: { connectedCircle: false },
  } as CircleAgentLoadedContext["toolConversation"],
  capabilities: { memory: true, memoryExtras: false, decisions: true, pin: false },
  emoji: { cap: 0, usable: [], legend: "" },
  roster: { members: [], overflow: 0 },
  handoff: CircleAgentHandoff.None(),
  threadBrief: "The team is choosing the billing migration window.",
  requestImages: [],
  checkBack: Option.none(),
  run: Option.none(),
  liveRun: Option.none(),
  agentReply: { replyId: "agent-reply-1", threadRootId: null },
  asOf: new Date(0),
};

type StepName =
  | "findWorkspace"
  | "loadContext"
  | "resolveModel"
  | "nextRoute"
  | "loadConnections"
  | "runModel";

type ModelFailure =
  | CircleAgentModelFailedError
  | CircleAgentModelUnavailableError
  | CircleAgentPoolAccountFailedError;

interface HarnessOptions {
  readonly workspace?: Option.Option<CircleAgentWorkspace>;
  readonly context?: Partial<CircleAgentLoadedContext>;
  readonly paused?: boolean;
  readonly accessLost?: boolean;
  readonly loadContext?: Effect.Effect<CircleAgentLoadedContext, CircleAgentAccessLostError>;
  readonly contextFor?: (
    turn: CircleAgentContextTurn,
  ) => Effect.Effect<CircleAgentLoadedContext, CircleAgentAccessLostError>;
  readonly fileRequest?: CircleAgentWritesService["fileRequest"];
  readonly resolveModel?: Effect.Effect<
    CircleAgentModelResolution,
    CircleAgentModelUnavailableError
  >;
  readonly nextRoute?: Option.Option<CircleAgentModelRoute>;
  readonly runModel?: (
    options: RunCircleAgentModelOptions,
  ) => Effect.Effect<CircleAgentModelRun, ModelFailure>;
  readonly analyticsFails?: boolean;
  readonly failOnce?: WriteCall["method"];
}

interface WriteCall {
  readonly method: "postReply" | "startRun" | "startDecision" | "react" | "startChat";
  readonly text: string;
  readonly replyId: string;
}

interface Capture {
  readonly event: string;
  readonly properties: Record<string, unknown>;
}

interface Placement {
  readonly step: "loadContext" | "postReply";
  readonly postId: string;
  readonly threadRootId: string | null;
}

type ScheduledWait =
  | { readonly job: "turn"; readonly waitKey: string; readonly payload: CircleAgentTurnPayload }
  | { readonly job: "checkBack"; readonly waitKey: string; readonly checkBackId: string };

interface FakeRedisOptions {
  readonly held: Ref.Ref<HashSet.HashSet<string>>;
  readonly contended: Queue.Queue<string>;
  readonly typing: string[];
  readonly typingKeys: string[];
  readonly typingMembers: string[];
}

const fakeRedis = ({ held, contended, typing, typingKeys, typingMembers }: FakeRedisOptions) => {
  const pipeline = {
    zadd: (key: string, _score: number, member: string) => {
      typing.push("show");
      typingKeys.push(key);
      typingMembers.push(member);

      return pipeline;
    },
    expire: () => pipeline,
    publish: () => pipeline,
    zrem: (_key: string, member: string) => {
      typing.push("clear");
      typingMembers.push(member);

      return pipeline;
    },
    exec: () => Promise.resolve([]),
  };

  return Layer.succeed(RedisClientService, {
    getConnection: { multi: () => pipeline },
    synchronizedMutex: (id: string) => ({
      lock: Effect.acquireRelease(
        Ref.modify(held, (keys) =>
          HashSet.has(keys, id)
            ? ([false, keys] as const)
            : ([true, HashSet.add(keys, id)] as const),
        ).pipe(
          Effect.flatMap((acquired) =>
            Effect.unless(
              Queue.offer(contended, id).pipe(
                Effect.andThen(Effect.fail(new MutexLockAlreadyHeldError({ id, message: "held" }))),
              ),
              () => acquired,
            ),
          ),
        ),
        () => Ref.update(held, HashSet.remove(id)),
      ),
    }),
  } as never);
};

const harness = (options: HarnessOptions = {}) =>
  Effect.gen(function* () {
    const steps = yield* Ref.make<ReadonlyArray<StepName>>([]);
    const writes = yield* Ref.make<ReadonlyArray<WriteCall>>([]);
    const captures = yield* Ref.make<ReadonlyArray<Capture>>([]);
    const held = yield* Ref.make(HashSet.empty<string>());
    const contended = yield* Queue.unbounded<string>();
    const failed = yield* Ref.make(false);
    const routeRequests = yield* Ref.make<ReadonlyArray<unknown>>([]);
    const nextRouteRequests = yield* Ref.make<ReadonlyArray<unknown>>([]);
    const connectionRequests = yield* Ref.make<ReadonlyArray<unknown>>([]);
    const waits = yield* Ref.make<ReadonlyArray<ScheduledWait>>([]);
    const placements = yield* Ref.make<ReadonlyArray<Placement>>([]);

    const typing: string[] = [];
    const typingKeys: string[] = [];
    const typingMembers: string[] = [];
    const record = (step: StepName) => Ref.update(steps, Array.append(step));
    const place = (step: Placement["step"], { postId, threadRootId }: Omit<Placement, "step">) =>
      Ref.update(placements, Array.append<Placement>({ step, postId, threadRootId }));
    const failFirstWrite = (method: WriteCall["method"]) =>
      Effect.when(
        Ref.getAndSet(failed, true).pipe(
          Effect.flatMap((already) =>
            already ? Effect.void : Effect.die(new Error("transient write failure")),
          ),
        ),
        () => method === options.failOnce,
      );
    const recordWrite = (method: WriteCall["method"], value: unknown, replyId: string) =>
      Ref.update(
        writes,
        Array.append<WriteCall>({ method, text: JSON.stringify(value), replyId }),
      ).pipe(Effect.andThen(failFirstWrite(method)), Effect.asVoid);

    const stepsLayer = Layer.succeed(CircleAgentTurnSteps, {
      findWorkspace: () =>
        record("findWorkspace").pipe(
          Effect.as(
            options.workspace ??
              Option.some({ organizationId: REINTERSECT_ORG_ID, circleId: CIRCLE_ID }),
          ),
        ),
      agentsPaused: Effect.succeed(options.paused ?? false),
      loadContext: ({ turn }) =>
        record("loadContext").pipe(
          Effect.andThen(place("loadContext", turn)),
          Effect.andThen(
            options.accessLost
              ? Effect.fail(
                  new CircleAgentAccessLostError({
                    postId: testPostId(0),
                    memberId: BRUNO_MEMBER_ID,
                    reason: "member-inactive",
                  }),
                )
              : (options.contextFor?.(turn) ??
                  options.loadContext ??
                  Effect.succeed({ ...CONTEXT, ...options.context })),
          ),
        ),
      resolveModel: (request) =>
        record("resolveModel").pipe(
          Effect.andThen(Ref.update(routeRequests, Array.append<unknown>(request))),
          Effect.andThen(options.resolveModel ?? Effect.succeed(RESOLUTION)),
        ),
      nextRoute: (request) =>
        record("nextRoute").pipe(
          Effect.andThen(Ref.update(nextRouteRequests, Array.append<unknown>(request))),
          Effect.as(options.nextRoute ?? Option.none()),
        ),
      loadConnections: (request) =>
        record("loadConnections").pipe(
          Effect.andThen(Ref.update(connectionRequests, Array.append<unknown>(request))),
          Effect.as(Option.some({})),
        ),
      runModel: (runOptions) =>
        record("runModel").pipe(
          Effect.andThen(options.runModel?.(runOptions) ?? Effect.succeed(REPLY_RUN)),
        ),
    });
    const writesLayer = Layer.succeed(CircleAgentWrites, {
      postReply: ({ turn, content }) =>
        place("postReply", turn).pipe(
          Effect.andThen(recordWrite("postReply", content, turn.agentReplyId)),
        ),
      startRun: ({ turn, brief, agent }) =>
        recordWrite("startRun", { brief, agent }, turn.agentReplyId),
      startDecision: ({ turn }) =>
        recordWrite("startDecision", null, turn.agentReplyId).pipe(Effect.as(turn.decisionRunId)),
      react: ({ turn, key }) => recordWrite("react", key, turn.agentReplyId),
      startChat: ({ turn, answer }) => recordWrite("startChat", answer, turn.agentReplyId),
      scheduleCall: ({ call }) => Effect.succeed(`https://app.example/call/${call.callId}`),
      fileRequest: options.fileRequest ?? (() => Effect.succeed(Option.none())),
      replyDelivery: () => Effect.succeed(ReplyDelivery.Public()),
      deliverPrivately: () => Effect.die("A public turn never delivers privately"),
    });
    const analyticsLayer = Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: (event: string, properties: Record<string, unknown>) =>
          options.analyticsFails
            ? Effect.die(new Error("PostHog is unreachable"))
            : Ref.update(captures, Array.append<Capture>({ event, properties })),
      }),
    } as never);
    const recordWait = (wait: ScheduledWait) => Ref.update(waits, Array.append(wait));
    const schedulingLayer = Layer.mergeAll(
      Layer.succeed(CircleAgentScheduling, {
        scheduleTurnAfterBusyThread: ({
          payload,
          waitKey,
        }: ScheduleCircleAgentTurnAfterBusyThreadOptions) =>
          recordWait({ job: "turn", waitKey, payload }),
      } as never),
      Layer.succeed(CircleAgentCheckBackScheduling, {
        scheduleCheckBackAfterBusyThread: ({
          checkBackId,
          waitKey,
        }: ScheduleCircleAgentCheckBackAfterBusyThreadOptions) =>
          recordWait({ job: "checkBack", waitKey, checkBackId }),
      } as never),
    );
    const layer = Layer.mergeAll(
      stepsLayer,
      writesLayer,
      analyticsLayer,
      schedulingLayer,
      fakeRedis({ held, contended, typing, typingKeys, typingMembers }),
    );

    return {
      run: (payload: CircleAgentTurnPayload) =>
        runCircleAgentTurn(payload).pipe(Effect.provide(layer)),
      runCheckBack: (checkBackId: string) =>
        runCircleAgentCheckBackTurn({ checkBackId }).pipe(Effect.provide(layer)),
      routeRequests: Ref.get(routeRequests),
      nextRouteRequests: Ref.get(nextRouteRequests),
      connectionRequests: Ref.get(connectionRequests),
      typing: Effect.sync(() => Array.fromIterable(typing)),
      typingKeys: Effect.sync(() => Array.fromIterable(typingKeys)),
      typingMembers: Effect.sync(() => Array.fromIterable(typingMembers)),
      steps: Ref.get(steps),
      writes: Ref.get(writes),
      captures: Ref.get(captures),
      held: Ref.get(held),
      waits: Ref.get(waits),
      placements: Ref.get(placements),
      contended,
    };
  });

const payloadFor = (overrides: Partial<CircleAgentTurnPayload> = {}): CircleAgentTurnPayload => ({
  postId: testPostId(0),
  sourceReplyId: "reply-1",
  triggeredByMemberId: BRUNO_MEMBER_ID,
  mode: "explicit",
  repliesToId: null,
  ...overrides,
});

const sourceKeyFor = ({ postId, sourceReplyId }: CircleAgentTurnPayload) =>
  circleAgentSourceKey(
    sourceReplyId === null ? { kind: "post", postId } : { kind: "reply", replyId: sourceReplyId },
  );

const claimFor = (payload: CircleAgentTurnPayload) =>
  claimTurn({
    sourceKey: sourceKeyFor(payload),
    organizationId: REINTERSECT_ORG_ID,
    postId: payload.postId,
    sourceReplyId: payload.sourceReplyId,
    threadRootId: payload.repliesToId,
    triggeredByMemberId: payload.triggeredByMemberId,
    trigger: payload.mode,
  });

const turnRow = Effect.fn("test.turnRow")(function* (payload: CircleAgentTurnPayload) {
  const db = yield* PrismaService;

  return yield* db.circleAgentTurn.findUniqueOrThrow({
    where: { sourceKey: sourceKeyFor(payload) },
  });
});

const methodsOf = (writes: ReadonlyArray<WriteCall>) => Array.map(writes, ({ method }) => method);

const countOf = (steps: ReadonlyArray<StepName>, step: StepName) =>
  Array.length(Array.filter(steps, (current) => current === step));

describe("runCircleAgentTurn early typing", () => {
  it.effect.each([
    { phase: "resolveModel", finish: "success" },
    { phase: "loadContext", finish: "success" },
    { phase: "resolveModel", finish: "interruption" },
    { phase: "loadContext", finish: "interruption" },
    { phase: "resolveModel", finish: "defect" },
    { phase: "loadContext", finish: "defect" },
  ] as const)(
    "shows typing during $phase and clears after $finish",
    ({ phase, finish }) =>
      Effect.gen(function* () {
        const started = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();

        const blocked = Deferred.succeed(started, undefined).pipe(
          Effect.andThen(Deferred.await(release)),
          Effect.andThen(
            finish === "defect" ? Effect.die(new Error("startup failed")) : Effect.void,
          ),
        );
        const agent = yield* harness({
          resolveModel: phase === "resolveModel" ? blocked.pipe(Effect.as(RESOLUTION)) : undefined,
          loadContext: phase === "loadContext" ? blocked.pipe(Effect.as(CONTEXT)) : undefined,
        });
        const payload = payloadFor();
        const fiber = yield* agent.run(payload).pipe(Effect.fork);
        yield* Deferred.await(started);

        expect(yield* agent.typing).toEqual(["show"]);
        expect(yield* agent.typingKeys).toEqual([
          typingRedisKey({ kind: "post", postId: payload.postId }, CIRCLE_AGENT_ACTOR_ID),
        ]);
        expect(yield* turnRow(payload)).toMatchObject({ status: "pending" });
        expect(HashSet.size(yield* agent.held)).toBe(1);
        expect(countOf(yield* agent.steps, "runModel")).toBe(0);

        if (finish === "interruption") {
          yield* Fiber.interrupt(fiber);
        } else {
          yield* Deferred.succeed(release, undefined);
          const exit = yield* Fiber.await(fiber);
          expect(Exit.isSuccess(exit)).toBe(finish === "success");
        }

        expect(yield* agent.typing).toEqual(["show", "clear"]);
        expect(HashSet.size(yield* agent.held)).toBe(0);
        expect(yield* turnRow(payload)).toMatchObject({
          status: finish === "success" ? "completed" : "pending",
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect.each([null, "root-1"])(
    "shows circle chat and conversation/thread typing before startup with root %s",
    (threadRootId) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: testPostId(0) },
          select: { teamId: true },
        });
        yield* db.teamMessageBoardPostComment.create({
          data: { id: "reply-1", postId: testPostId(0), authorId: BRUNO_MEMBER_ID, content: {} },
        });
        yield* db.circleStreamEntry.create({
          data: { id: "chat-entry-1", teamId: post.teamId, messageId: "reply-1", kind: "message" },
        });
        const started = yield* Deferred.make<void>();
        const agent = yield* harness({
          resolveModel: Deferred.succeed(started, undefined).pipe(Effect.andThen(Effect.never)),
        });
        const fiber = yield* agent.run(payloadFor({ repliesToId: threadRootId })).pipe(Effect.fork);
        yield* Deferred.await(started);

        expect(yield* agent.typingKeys).toEqual([
          typingRedisKey({ kind: "circle", teamId: post.teamId }, CIRCLE_AGENT_ACTOR_ID),
          typingRedisKey(
            threadRootId === null
              ? { kind: "post", postId: testPostId(0) }
              : { kind: "reply", postId: testPostId(0), commentId: threadRootId },
            CIRCLE_AGENT_ACTOR_ID,
          ),
        ]);

        yield* Fiber.interrupt(fiber);

        expect(yield* agent.typing).toEqual(["show", "show", "clear", "clear"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect.each([
    "wrong-post",
    "wrong-circle",
    "wrong-organization",
    "disabled-membership",
    "deactivated-member",
  ] as const)(
    "does not show circle chat typing for %s",
    (scenario) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: testPostId(0) },
          select: { teamId: true },
        });
        const streamTeam = yield* Effect.if(
          scenario === "wrong-circle" || scenario === "wrong-organization",
          {
            onTrue: () =>
              db.team.create({
                data: {
                  name: "Other circle",
                  slug: "other-circle",
                  emoji: "💬",
                  orgId: scenario === "wrong-organization" ? SANDBOX_ORG_ID : REINTERSECT_ORG_ID,
                  teamMembers: { create: { memberId: BRUNO_MEMBER_ID, role: "member" } },
                  head: { create: { createdAt: new Date() } },
                },
                select: { id: true },
              }),
            onFalse: () => Effect.succeed({ id: post.teamId }),
          },
        );
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: "reply-1",
            postId: scenario === "wrong-post" ? testPostId(1) : testPostId(0),
            authorId: BRUNO_MEMBER_ID,
            content: {},
          },
        });
        yield* db.circleStreamEntry.create({
          data: {
            id: "chat-entry-1",
            teamId: streamTeam.id,
            messageId: "reply-1",
            kind: "message",
          },
        });
        yield* Effect.when(
          db.teamMember.updateMany({
            where: { teamId: post.teamId, memberId: BRUNO_MEMBER_ID },
            data: { disabled: true },
          }),
          () => scenario === "disabled-membership",
        );
        yield* Effect.when(
          db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } }),
          () => scenario === "deactivated-member",
        );
        const agent = yield* harness({
          accessLost: scenario === "disabled-membership" || scenario === "deactivated-member",
        });

        yield* agent.run(payloadFor());

        expect(yield* agent.typingKeys).toEqual([
          typingRedisKey({ kind: "post", postId: testPostId(0) }, CIRCLE_AGENT_ACTOR_ID),
        ]);
        expect(yield* agent.typing).toEqual(["show", "clear"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "types under its source message, so its clear also removes the mention's early entry",
    () =>
      Effect.gen(function* () {
        const agent = yield* harness();

        yield* agent.run(payloadFor());

        expect(yield* agent.typingMembers).toEqual(["reintersect:reply-1", "reintersect:reply-1"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("runCircleAgentTurn endings", () => {
  it.effect(
    "posts the chosen answer and completes the turn as answered",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const payload = payloadFor();

        yield* h.run(payload);

        const turn = yield* turnRow(payload);
        const writes = yield* h.writes;

        expect(turn).toMatchObject({ status: "completed", outcome: "answer" });
        expect(methodsOf(writes)).toEqual(["postReply"]);
        expect(writes[0]?.text).toContain(ANSWER);
        expect(yield* h.steps).toEqual([
          "findWorkspace",
          "resolveModel",
          "loadContext",
          "loadConnections",
          "runModel",
        ]);
        expect(HashSet.size(yield* h.held)).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "hands a direct mention that ran out of steps to a run",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          runModel: () =>
            Effect.succeed({
              loop: { ...REPLY_RUN.loop, exhausted: true },
              choice: Option.none(),
            }),
        });
        const payload = payloadFor();

        yield* h.run(payload);

        expect(yield* turnRow(payload)).toMatchObject({ outcome: "handoff" });
        expect(methodsOf(yield* h.writes)).toEqual(["startRun", "postReply"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "stays quiet on a follow-up that ended without a choice",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          runModel: () => Effect.succeed({ loop: REPLY_RUN.loop, choice: Option.none() }),
        });
        const payload = payloadFor({ mode: "implicit", repliesToId: "root-1" });

        yield* h.run(payload);

        expect(yield* turnRow(payload)).toMatchObject({ status: "completed", outcome: "quiet" });
        expect(yield* h.writes).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "posts the failure reply when the model fails on a direct mention",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          runModel: () =>
            Effect.fail(
              new CircleAgentModelFailedError({
                reason: "model_failed",
                provider: ModelProvider.OpenAICodex,
                steps: 2,
                toolCalls: 1,
              }),
            ),
        });
        const payload = payloadFor();

        yield* h.run(payload);

        const writes = yield* h.writes;

        expect(yield* turnRow(payload)).toMatchObject({ outcome: "failed" });
        expect(methodsOf(writes)).toEqual(["postReply"]);
        expect(writes[0]?.text).toContain(FAILED_REPLY);
        expect((yield* h.captures)[0]?.properties).toMatchObject({
          failure_reason: "model_failed",
          model_provider: ModelProvider.OpenAICodex,
          step_count: 2,
          tool_call_count: 1,
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "asks a direct mention without a model to connect one and never runs the loop",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          resolveModel: Effect.fail(new CircleAgentModelUnavailableError({ reason: "none" })),
        });
        const payload = payloadFor();

        yield* h.run(payload);

        expect(yield* turnRow(payload)).toMatchObject({ outcome: "no_model" });
        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);
        expect(countOf(yield* h.steps, "runModel")).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "posts nothing for a follow-up whose model credentials were rejected by the loop",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          runModel: () => Effect.fail(new CircleAgentModelUnavailableError({ reason: "stale" })),
        });
        const payload = payloadFor({ mode: "implicit", repliesToId: "root-1" });

        yield* h.run(payload);

        expect(yield* turnRow(payload)).toMatchObject({ outcome: "no_model" });
        expect(yield* h.writes).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "replies with the paused copy on a direct mention without running the model",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({ paused: true });
        const payload = payloadFor();

        yield* h.run(payload);

        const writes = yield* h.writes;

        expect(yield* turnRow(payload)).toMatchObject({ outcome: "failed" });
        expect(writes[0]?.text).toContain(PAUSED_REPLY);
        expect(countOf(yield* h.steps, "runModel")).toBe(0);
        expect(yield* h.typing).toEqual([]);
        expect((yield* h.captures)[0]?.properties).toMatchObject({
          failure_reason: "agents_paused",
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "completes as failed with access_lost and posts nothing when the member lost access",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({ accessLost: true });
        const payload = payloadFor();

        yield* h.run(payload);

        expect(yield* turnRow(payload)).toMatchObject({ status: "completed", outcome: "failed" });
        expect(yield* h.writes).toEqual([]);
        expect(countOf(yield* h.steps, "runModel")).toBe(0);
        expect((yield* h.captures)[0]?.properties).toMatchObject({
          outcome: "failed",
          failure_reason: "access_lost",
        });
        expect(yield* h.typing).toEqual(["show", "clear"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "does nothing when the conversation no longer exists",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const h = yield* harness({ workspace: Option.none() });

        yield* h.run(payloadFor());

        expect(yield* db.circleAgentTurn.count({})).toBe(0);
        expect(yield* h.steps).toEqual(["findWorkspace"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("runCircleAgentTurn repeat safety", () => {
  it.effect(
    "reports from the ledger without running the model when a change was recorded",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const payload = payloadFor();
        const claimed = yield* claimFor(payload);
        const actionId = yield* recordActionStarted({
          turnId: claimed.id,
          kind: "connection",
          effect: "write",
          toolkit: "linear",
          toolName: "LINEAR_CREATE_ISSUE",
        });

        yield* recordActionFinished({
          actionId,
          status: "succeeded",
          targetUrl: Option.some("https://linear.app/acme/issue/ENG-1"),
          targetRef: Option.some("ENG-1"),
          failureCategory: Option.none(),
        });
        yield* h.run(payload);

        const captures = yield* h.captures;

        expect(yield* turnRow(payload)).toMatchObject({ status: "completed", outcome: "report" });
        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);
        expect(countOf(yield* h.steps, "runModel")).toBe(0);
        expect(countOf(yield* h.steps, "resolveModel")).toBe(0);
        expect(yield* h.typing).toEqual([]);
        expect(captures.map(({ event }) => event)).toEqual([
          "circle_agent_turn_completed",
          "circle_agent_action_taken",
        ]);
        expect(captures[0]?.properties).toMatchObject({ connection_action_count: 1 });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "does nothing at all for a turn that is already completed",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const payload = payloadFor();
        const claimed = yield* claimFor(payload);

        yield* completeTurn({ turnId: claimed.id, outcome: "answer" });
        yield* h.run(payload);

        expect(yield* h.steps).toEqual(["findWorkspace"]);
        expect(yield* h.writes).toEqual([]);
        expect(yield* h.captures).toEqual([]);
        expect(yield* h.typing).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "posts one reply when the same payload is delivered twice",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const payload = payloadFor();

        yield* h.run(payload);
        yield* h.run(payload);

        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);
        expect(countOf(yield* h.steps, "runModel")).toBe(1);
        expect((yield* turnRow(payload)).attempts).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "supersedes a follow-up with a newer turn in the same thread and posts nothing",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const payload = payloadFor({ mode: "implicit", repliesToId: "root-1" });

        yield* claimFor(payload);
        yield* TestClock.adjust("1 second");
        yield* claimFor(
          payloadFor({ sourceReplyId: "reply-2", mode: "implicit", repliesToId: "root-1" }),
        );
        yield* h.run(payload);

        expect(yield* turnRow(payload)).toMatchObject({
          status: "completed",
          outcome: "superseded",
        });
        expect(yield* h.writes).toEqual([]);
        expect(countOf(yield* h.steps, "loadContext")).toBe(0);
        expect((yield* h.captures)[0]?.properties).toMatchObject({ outcome: "superseded" });
        expect(yield* h.typing).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "never supersedes a direct mention",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const payload = payloadFor({ repliesToId: "root-1" });

        yield* claimFor(payload);
        yield* TestClock.adjust("1 second");
        yield* claimFor(
          payloadFor({ sourceReplyId: "reply-2", mode: "implicit", repliesToId: "root-1" }),
        );
        yield* h.run(payload);

        expect(yield* turnRow(payload)).toMatchObject({ outcome: "answer" });
        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "lets an unexpected failure escape, leaves the turn open and releases the lock",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({ runModel: () => Effect.die(new Error("unexpected")) });
        const payload = payloadFor();

        const exit = yield* h.run(payload).pipe(Effect.exit);

        expect(Exit.isFailure(exit)).toBe(true);
        expect((yield* turnRow(payload)).status).toBe("pending");
        expect(yield* h.writes).toEqual([]);
        expect(HashSet.size(yield* h.held)).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

const choosing = (choice: CircleAgentChoice) => () =>
  Effect.succeed<CircleAgentModelRun>({ loop: REPLY_RUN.loop, choice: Option.some(choice) });

describe("runCircleAgentTurn replays a persisted plan", () => {
  it.effect(
    "posts the run reply with its block on retry after the run committed, without the model",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          failOnce: "postReply",
          runModel: choosing(
            CircleAgentChoice.StartRun({
              acknowledgement: "Starting a run to draft the timeline.",
              brief: "Draft the incident timeline from this thread.",
              agent: "codex",
            }),
          ),
        });
        const payload = payloadFor();

        const first = yield* h.run(payload).pipe(Effect.exit);
        const afterFirst = yield* turnRow(payload);

        expect(Exit.isFailure(first)).toBe(true);
        expect(afterFirst.status).toBe("acting");
        expect(afterFirst.plan).toEqual({
          kind: "run",
          acknowledgement: "Starting a run to draft the timeline.",
          brief: "Draft the incident timeline from this thread.",
          agent: "codex",
        });

        yield* h.run(payload);

        const turn = yield* turnRow(payload);
        const writes = yield* h.writes;

        expect(turn).toMatchObject({ status: "completed", outcome: "run" });
        expect(countOf(yield* h.steps, "runModel")).toBe(1);
        expect(methodsOf(writes)).toEqual(["startRun", "postReply", "startRun", "postReply"]);
        expect(writes[2]?.text).toBe(
          JSON.stringify({
            brief: "Draft the incident timeline from this thread.",
            agent: "codex",
          }),
        );
        expect(writes[3]?.text).toContain("agentBlock");
        expect(writes[3]?.text).toContain(turn.runConversationId);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "posts the decision reply on retry after the decision started, without the model",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          failOnce: "postReply",
          runModel: choosing(CircleAgentChoice.StartDecision()),
        });
        const payload = payloadFor();

        const first = yield* h.run(payload).pipe(Effect.exit);

        expect(Exit.isFailure(first)).toBe(true);
        expect((yield* turnRow(payload)).plan).toEqual({ kind: "decision" });

        yield* h.run(payload);

        const turn = yield* turnRow(payload);
        const writes = yield* h.writes;

        expect(turn).toMatchObject({ status: "completed", outcome: "decision" });
        expect(countOf(yield* h.steps, "runModel")).toBe(1);
        expect(methodsOf(writes)).toEqual([
          "startDecision",
          "postReply",
          "startDecision",
          "postReply",
        ]);
        expect(writes[3]?.text).toContain(turn.decisionRunId);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "completes with the same reply on retry after the reply committed and a follow-up failed",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({ failOnce: "postReply" });
        const payload = payloadFor();

        const first = yield* h.run(payload).pipe(Effect.exit);

        expect(Exit.isFailure(first)).toBe(true);
        expect((yield* turnRow(payload)).plan).toEqual({ kind: "answer", message: ANSWER });

        yield* h.run(payload);

        const turn = yield* turnRow(payload);
        const writes = yield* h.writes;

        expect(turn).toMatchObject({ status: "completed", outcome: "answer" });
        expect(countOf(yield* h.steps, "runModel")).toBe(1);
        expect(methodsOf(writes)).toEqual(["postReply", "postReply"]);
        expect(writes.map(({ replyId }) => replyId)).toEqual([
          turn.agentReplyId,
          turn.agentReplyId,
        ]);
        expect(writes[1]?.text).toBe(writes[0]?.text);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "stores no plan when a follow-up stays quiet",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({ runModel: choosing(CircleAgentChoice.StayQuiet()) });
        const payload = payloadFor({ mode: "implicit", repliesToId: "root-1" });

        yield* h.run(payload);

        expect(yield* turnRow(payload)).toMatchObject({
          status: "completed",
          outcome: "quiet",
          plan: null,
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

const FILING_CONTEXT: CircleAgentLoadedContext = {
  ...CONTEXT,
  member: { ...MEMBER, userId: BRUNO_CTX.userId },
  conversation: {
    ...CONTEXT.conversation,
    circle: { ...CONTEXT.conversation.circle, id: ALL_HANDS_TEAM_ID },
  },
};

const FILING_FOLLOW_UPS = Layer.succeed(StructuringScheduling, {
  advanceCards: () => Effect.void,
  syncMessages: () => Effect.void,
  syncPosts: () => Effect.void,
  bindConversations: () => Effect.void,
  extractConversations: () => Effect.void,
} as never);

const contextWhereTheSourceIs = (turn: CircleAgentContextTurn) =>
  loadCircleAgentSource({ turn, postContent: null }).pipe(
    Effect.orDie,
    Effect.flatMap(
      Option.match({
        onNone: () =>
          Effect.fail(
            new CircleAgentAccessLostError({
              postId: turn.postId,
              memberId: BRUNO_MEMBER_ID,
              reason: "source-missing",
            }),
          ),
        onSome: () => Effect.succeed(FILING_CONTEXT),
      }),
    ),
  );

describe("runCircleAgentTurn replays a turn that filed its request", () => {
  it.effect(
    "loads the request where it was filed and posts the reply there",
    () =>
      Effect.gen(function* () {
        const services =
          yield* Effect.context<
            Exclude<
              Effect.Effect.Context<ReturnType<typeof fileStatusRequest>>,
              StructuringScheduling
            >
          >();

        const now = Date.now();
        const request = yield* sendIn({ text: "@Reintersect move pricing to doing", at: now });
        const pricing = yield* sendIn({ text: "pricing page copy", at: now - 60_000 });
        const here = yield* fileInto({ messageIds: [request], title: "Launch checklist" });
        const elsewhere = yield* fileInto({ messageIds: [pricing], title: "Pricing page" });
        const file: CircleAgentWritesService["fileRequest"] = (options) =>
          fileStatusRequest(options).pipe(
            Effect.provide(FILING_FOLLOW_UPS),
            Effect.provide(services),
          );
        const h = yield* harness({
          contextFor: (turn) => contextWhereTheSourceIs(turn).pipe(Effect.provide(services)),
          fileRequest: file,
        });
        const payload = payloadFor({ postId: here, sourceReplyId: request });
        const claimed = yield* claimFor(payload);
        const actionId = yield* recordActionStarted({
          turnId: claimed.id,
          kind: "status",
          effect: "write",
          toolkit: null,
          toolName: "SetConversationStatus",
        });

        yield* recordActionFinished({
          actionId,
          status: "succeeded",
          targetUrl: Option.none(),
          targetRef: Option.some(elsewhere),
          failureCategory: Option.none(),
        });
        yield* persistPlan({ turnId: claimed.id, plan: { kind: "answer", message: ANSWER } });
        yield* file({
          turn: claimed,
          member: BRUNO_CTX,
          circleId: ALL_HANDS_TEAM_ID,
          actions: yield* listActions(claimed.id),
        });
        yield* h.run(payload);

        expect(yield* turnRow(payload)).toMatchObject({ status: "completed", outcome: "answer" });
        expect(countOf(yield* h.steps, "runModel")).toBe(0);
        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);
        expect(yield* h.placements).toEqual([
          { step: "loadContext", postId: elsewhere, threadRootId: request },
          { step: "postReply", postId: elsewhere, threadRootId: request },
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("runCircleAgentTurn follow-ups from different members", () => {
  it.effect(
    "answers both members in order instead of superseding the earlier one",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const first = payloadFor({ mode: "implicit", repliesToId: "root-1" });
        const second = payloadFor({
          sourceReplyId: "reply-2",
          mode: "implicit",
          repliesToId: "root-1",
          triggeredByMemberId: AUSTIN_MEMBER_ID,
        });

        yield* claimFor(first);
        yield* TestClock.adjust("2 seconds");
        yield* claimFor(second);
        yield* h.run(first);
        yield* h.run(second);

        const firstTurn = yield* turnRow(first);
        const secondTurn = yield* turnRow(second);

        expect(firstTurn).toMatchObject({ status: "completed", outcome: "answer" });
        expect(secondTurn).toMatchObject({ status: "completed", outcome: "answer" });
        expect((yield* h.writes).map(({ replyId }) => replyId)).toEqual([
          firstTurn.agentReplyId,
          secondTurn.agentReplyId,
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

interface BlockedModel {
  readonly started: Deferred.Deferred<void>;
  readonly release: Deferred.Deferred<void>;
  readonly runModel: HarnessOptions["runModel"];
}

const blockFirstModelCall = Effect.gen(function* () {
  const started = yield* Deferred.make<void>();
  const release = yield* Deferred.make<void>();
  const calls = yield* Ref.make(0);

  return {
    started,
    release,
    runModel: () =>
      Ref.getAndUpdate(calls, (count) => count + 1).pipe(
        Effect.flatMap((count) =>
          count === 0
            ? Deferred.succeed(started, undefined).pipe(
                Effect.andThen(Deferred.await(release)),
                Effect.as(REPLY_RUN),
              )
            : Effect.succeed(REPLY_RUN),
        ),
      ),
  } satisfies BlockedModel;
});

describe("runCircleAgentTurn thread lock", () => {
  it.effect(
    "reschedules a turn that finds its thread busy and answers it once the thread is free",
    () =>
      Effect.gen(function* () {
        const blocked = yield* blockFirstModelCall;
        const h = yield* harness({ runModel: blocked.runModel });
        const second = payloadFor({ sourceReplyId: "reply-2", repliesToId: "root-1" });

        const first = yield* h.run(payloadFor({ repliesToId: "root-1" })).pipe(Effect.fork);
        yield* Deferred.await(blocked.started);
        yield* h.run(second);
        yield* Queue.take(h.contended);
        yield* h.run(second);

        expect(yield* h.waits).toEqual([
          { job: "turn", waitKey: "circle-agent-reply-reply-2-wait-0", payload: second },
          { job: "turn", waitKey: "circle-agent-reply-reply-2-wait-1", payload: second },
        ]);
        expect((yield* turnRow(second)).status).toBe("pending");
        expect(countOf(yield* h.steps, "runModel")).toBe(1);
        expect(yield* h.typing).toEqual(["show"]);

        yield* Deferred.succeed(blocked.release, undefined);
        yield* Fiber.join(first);
        yield* h.run(second);

        expect(yield* turnRow(second)).toMatchObject({ status: "completed", outcome: "answer" });
        expect(countOf(yield* h.steps, "runModel")).toBe(2);
        expect(methodsOf(yield* h.writes)).toEqual(["postReply", "postReply"]);
        expect(yield* h.waits).toHaveLength(2);
        expect(HashSet.size(yield* h.held)).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "answers queued turns in the order they were asked",
    () =>
      Effect.gen(function* () {
        const blocked = yield* blockFirstModelCall;
        const h = yield* harness({ runModel: blocked.runModel });
        const first = payloadFor({ repliesToId: "root-1" });
        const second = payloadFor({ sourceReplyId: "reply-2", repliesToId: "root-1" });
        const third = payloadFor({ sourceReplyId: "reply-3", repliesToId: "root-1" });

        const running = yield* h.run(first).pipe(Effect.fork);
        yield* Deferred.await(blocked.started);
        yield* TestClock.adjust("1 second");
        yield* h.run(second);
        yield* TestClock.adjust("1 second");
        yield* h.run(third);
        yield* Deferred.succeed(blocked.release, undefined);
        yield* Fiber.join(running);
        yield* h.run(third);

        expect((yield* turnRow(third)).status).toBe("pending");

        yield* h.run(second);
        yield* h.run(third);

        const agentReplies = yield* Effect.forEach([first, second, third], (payload) =>
          Effect.map(turnRow(payload), ({ agentReplyId }) => agentReplyId),
        );

        expect((yield* h.writes).map(({ replyId }) => replyId)).toEqual(agentReplies);
        expect((yield* h.waits).map(({ waitKey }) => waitKey)).toEqual([
          "circle-agent-reply-reply-2-wait-0",
          "circle-agent-reply-reply-3-wait-0",
          "circle-agent-reply-reply-3-wait-1",
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "stops keeping a place for an earlier turn that went quiet",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const second = payloadFor({ sourceReplyId: "reply-2", repliesToId: "root-1" });

        yield* claimFor(payloadFor({ repliesToId: "root-1" }));
        yield* TestClock.adjust("1 second");
        yield* h.run(second);

        expect(yield* h.waits).toHaveLength(1);
        expect(yield* h.writes).toEqual([]);

        yield* TestClock.adjust(CIRCLE_AGENT_THREAD_WAITER_LIVENESS);
        yield* h.run(second);

        expect(yield* turnRow(second)).toMatchObject({ status: "completed", outcome: "answer" });
        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);
        expect(yield* h.waits).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "gives up on a thread that stays busy too long and says so on a mention",
    () =>
      Effect.gen(function* () {
        const blocked = yield* blockFirstModelCall;
        const h = yield* harness({ runModel: blocked.runModel });
        const second = payloadFor({ sourceReplyId: "reply-2", repliesToId: "root-1" });

        const running = yield* h.run(payloadFor({ repliesToId: "root-1" })).pipe(Effect.fork);
        yield* Deferred.await(blocked.started);
        yield* h.run(second);
        yield* TestClock.adjust(CIRCLE_AGENT_THREAD_WAIT_LIMIT);
        yield* h.run(second);

        const writes = yield* h.writes;
        const captures = yield* h.captures;

        expect(yield* turnRow(second)).toMatchObject({ status: "completed", outcome: "failed" });
        expect(methodsOf(writes)).toEqual(["postReply"]);
        expect(writes[0]?.text).toContain(FAILED_REPLY);
        expect(writes[0]?.replyId).toBe((yield* turnRow(second)).agentReplyId);
        expect(yield* h.waits).toHaveLength(1);
        expect(countOf(yield* h.steps, "runModel")).toBe(1);
        expect(captures.map(({ properties }) => properties.outcome)).toEqual(["failed"]);
        expect(captures[0]?.properties).toMatchObject({ failure_reason: "thread_busy" });

        yield* Deferred.succeed(blocked.release, undefined);
        yield* Fiber.join(running);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "gives up on a follow-up in a thread that stays busy too long without posting",
    () =>
      Effect.gen(function* () {
        const blocked = yield* blockFirstModelCall;
        const h = yield* harness({ runModel: blocked.runModel });
        const second = payloadFor({
          sourceReplyId: "reply-2",
          mode: "implicit",
          repliesToId: "root-1",
          triggeredByMemberId: AUSTIN_MEMBER_ID,
        });

        const running = yield* h.run(payloadFor({ repliesToId: "root-1" })).pipe(Effect.fork);
        yield* Deferred.await(blocked.started);
        yield* h.run(second);
        yield* TestClock.adjust(CIRCLE_AGENT_THREAD_WAIT_LIMIT);
        yield* h.run(second);

        expect(yield* turnRow(second)).toMatchObject({ status: "completed", outcome: "failed" });
        expect(yield* h.writes).toEqual([]);
        expect((yield* h.captures)[0]?.properties).toMatchObject({
          outcome: "failed",
          failure_reason: "thread_busy",
        });

        yield* Deferred.succeed(blocked.release, undefined);
        yield* Fiber.join(running);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "lets turns in different threads of one conversation run at once",
    () =>
      Effect.gen(function* () {
        const blocked = yield* blockFirstModelCall;
        const h = yield* harness({ runModel: blocked.runModel });

        const first = yield* h.run(payloadFor({ repliesToId: "root-1" })).pipe(Effect.fork);
        yield* Deferred.await(blocked.started);
        yield* h.run(payloadFor({ sourceReplyId: "reply-2", repliesToId: "root-2" }));

        expect(yield* Queue.size(h.contended)).toBe(0);
        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);

        yield* Deferred.succeed(blocked.release, undefined);
        yield* Fiber.join(first);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "releases the lock and leaves the turn open when the turn is interrupted",
    () =>
      Effect.gen(function* () {
        const blocked = yield* blockFirstModelCall;
        const h = yield* harness({ runModel: blocked.runModel });
        const payload = payloadFor();

        const fiber = yield* h.run(payload).pipe(Effect.fork);
        yield* Deferred.await(blocked.started);

        expect(HashSet.size(yield* h.held)).toBe(1);

        yield* Fiber.interrupt(fiber);

        expect(HashSet.size(yield* h.held)).toBe(0);
        expect((yield* turnRow(payload)).status).toBe("pending");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "waits for a slow model turn and still posts the answer",
    () =>
      Effect.gen(function* () {
        const started = yield* Deferred.make<void>();
        const h = yield* harness({
          runModel: () =>
            Deferred.succeed(started, undefined).pipe(
              Effect.andThen(Effect.sleep(SLOW_MODEL_TURN)),
              Effect.as(REPLY_RUN),
            ),
        });
        const payload = payloadFor();

        const fiber = yield* h.run(payload).pipe(Effect.fork);
        yield* Deferred.await(started);
        yield* TestClock.adjust(SLOW_MODEL_TURN);
        yield* Fiber.join(fiber);

        const typing = yield* h.typing;

        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);
        expect(yield* turnRow(payload)).toMatchObject({ status: "completed", outcome: "answer" });
        expect(HashSet.size(yield* h.held)).toBe(0);
        expect(Array.last(typing)).toEqual(Option.some("clear"));
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("runCircleAgentTurn analytics", () => {
  it.effect(
    "captures the completed turn with ids, counts and closed values only",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const payload = payloadFor();

        yield* h.run(payload);

        const turn = yield* turnRow(payload);
        const captures = yield* h.captures;
        const completed = captures[0]?.properties ?? {};

        expect(captures.map(({ event }) => event)).toEqual(["circle_agent_turn_completed"]);
        expect(completed).toEqual({
          turn_id: turn.id,
          post_id: payload.postId,
          source: "reply",
          trigger: "explicit",
          outcome: "answer",
          failure_reason: undefined,
          agent_kind: undefined,
          agent_unavailable_reason: undefined,
          model_provider: ModelProvider.OpenAICodex,
          model_owner: "member",
          pool_fallback_reason: undefined,
          step_count: 3,
          tool_call_count: 2,
          connection_action_count: 0,
          memory_write_count: 0,
          mention_count: 0,
          duration_ms: expect.any(Number),
          connections_available: true,
          $insert_id: `circle-agent-turn-${turn.id}`,
        });
        expect(JSON.stringify(completed)).not.toContain(ANSWER);
        expect(JSON.stringify(completed)).not.toContain(REQUEST);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves the turn completed when analytics capture fails",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({ analyticsFails: true });
        const payload = payloadFor();

        const exit = yield* h.run(payload).pipe(Effect.exit);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(yield* turnRow(payload)).toMatchObject({ status: "completed", outcome: "answer" });
        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

const seedCheckBack = Effect.fn("test.seedCheckBack")(function* (threadRootId: string | null) {
  const db = yield* PrismaService;

  return yield* db.circleAgentCheckBack.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId: testPostId(0),
      threadRootId,
      requestedByMemberId: BRUNO_MEMBER_ID,
      promiseReplyId: "promise-reply-1",
      about: "Whether Theo picked the EU freeze window",
      dueAt: new Date(0),
    },
  });
});

describe("runCircleAgentTurn model selection", () => {
  it.effect(
    "resolves the model for the asker's member and workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const h = yield* harness();
        const member = yield* db.member.findUniqueOrThrow({
          where: { id: BRUNO_MEMBER_ID },
          select: { userId: true },
        });

        yield* h.run(payloadFor());

        expect(yield* h.routeRequests).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            requester: Option.some({ memberId: BRUNO_MEMBER_ID, userId: member.userId }),
            pool: "first",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

const POOL_ROUTE = {
  ...ROUTE,
  modelProvider: ModelProvider.AnthropicClaudeCode,
  modelOwner: "workspace",
  accountId: Option.some("pool-account-1"),
} as unknown as CircleAgentModelRoute;

const NEXT_POOL_ROUTE = {
  ...POOL_ROUTE,
  accountId: Option.some("pool-account-2"),
} as unknown as CircleAgentModelRoute;

const POOL_RESOLUTION: CircleAgentModelResolution = {
  primary: POOL_ROUTE,
  fallback: Option.some(ROUTE),
  poolFallbackReason: Option.none(),
};

const poolAccountFailed = (accountId: string) =>
  new CircleAgentPoolAccountFailedError({
    reason: "usage_limit",
    provider: ModelProvider.AnthropicClaudeCode,
    accountId,
    steps: 1,
  });

const failFirstRun =
  (attempts: Ref.Ref<ReadonlyArray<CircleAgentModelRoute>>) =>
  ({ route }: RunCircleAgentModelOptions) =>
    Ref.getAndUpdate(attempts, Array.append(route)).pipe(
      Effect.flatMap((earlier) =>
        Array.isEmptyReadonlyArray(earlier)
          ? Effect.fail(poolAccountFailed("pool-account-1"))
          : Effect.succeed(REPLY_RUN),
      ),
    );

describe("runCircleAgentTurn pool retry", () => {
  it.effect(
    "retries once on the next pool account when the pinned one hits its limit",
    () =>
      Effect.gen(function* () {
        const attempts = yield* Ref.make<ReadonlyArray<CircleAgentModelRoute>>([]);
        const h = yield* harness({
          resolveModel: Effect.succeed(POOL_RESOLUTION),
          nextRoute: Option.some(NEXT_POOL_ROUTE),
          runModel: failFirstRun(attempts),
        });
        const payload = payloadFor();

        yield* h.run(payload);

        expect(yield* Ref.get(attempts)).toEqual([POOL_ROUTE, NEXT_POOL_ROUTE]);
        expect(yield* h.nextRouteRequests).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            failedAccountId: "pool-account-1",
            fallback: Option.some(ROUTE),
          },
        ]);
        expect(yield* turnRow(payload)).toMatchObject({ outcome: "answer" });
        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reports pool_failed and the owner of the pool account the retry ran on",
    () =>
      Effect.gen(function* () {
        const attempts = yield* Ref.make<ReadonlyArray<CircleAgentModelRoute>>([]);
        const shared: CircleAgentModelRoute = { ...NEXT_POOL_ROUTE, modelOwner: "shared" };
        const h = yield* harness({
          resolveModel: Effect.succeed(POOL_RESOLUTION),
          nextRoute: Option.some(shared),
          runModel: failFirstRun(attempts),
        });

        yield* h.run(payloadFor());

        expect(yield* Ref.get(attempts)).toEqual([POOL_ROUTE, shared]);
        expect((yield* h.captures)[0]?.properties).toMatchObject({
          outcome: "answer",
          model_owner: "shared",
          pool_fallback_reason: "pool_failed",
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reports pool_failed when the retried pool account fails too",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          resolveModel: Effect.succeed(POOL_RESOLUTION),
          nextRoute: Option.some(NEXT_POOL_ROUTE),
          runModel: () => Effect.fail(poolAccountFailed("pool-account-2")),
        });

        yield* h.run(payloadFor());

        expect((yield* h.captures)[0]?.properties).toMatchObject({
          outcome: "failed",
          model_owner: "workspace",
          pool_fallback_reason: "pool_failed",
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reports no pool fallback when the pinned account fails without a retry",
    () =>
      Effect.gen(function* () {
        const attempts = yield* Ref.make<ReadonlyArray<CircleAgentModelRoute>>([]);
        const h = yield* harness({
          resolveModel: Effect.succeed(POOL_RESOLUTION),
          runModel: failFirstRun(attempts),
        });

        yield* h.run(payloadFor());

        expect((yield* h.captures)[0]?.properties).toMatchObject({
          outcome: "failed",
          model_owner: "workspace",
        });
        expect((yield* h.captures)[0]?.properties.pool_fallback_reason).toBeUndefined();
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "moves to the member's own subscription when the pool has nothing left",
    () =>
      Effect.gen(function* () {
        const attempts = yield* Ref.make<ReadonlyArray<CircleAgentModelRoute>>([]);
        const h = yield* harness({
          resolveModel: Effect.succeed(POOL_RESOLUTION),
          nextRoute: Option.some(ROUTE),
          runModel: failFirstRun(attempts),
        });

        yield* h.run(payloadFor());

        expect(yield* Ref.get(attempts)).toEqual([POOL_ROUTE, ROUTE]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "retries only once and then fails the turn",
    () =>
      Effect.gen(function* () {
        const attempts = yield* Ref.make<ReadonlyArray<CircleAgentModelRoute>>([]);
        const h = yield* harness({
          resolveModel: Effect.succeed(POOL_RESOLUTION),
          nextRoute: Option.some(NEXT_POOL_ROUTE),
          runModel: ({ route }) =>
            Ref.update(attempts, Array.append(route)).pipe(
              Effect.andThen(Effect.fail(poolAccountFailed("pool-account-2"))),
            ),
        });
        const payload = payloadFor();

        yield* h.run(payload);

        expect(yield* Ref.get(attempts)).toHaveLength(2);
        expect(countOf(yield* h.steps, "nextRoute")).toBe(1);
        expect(yield* turnRow(payload)).toMatchObject({ outcome: "failed" });
        expect((yield* h.writes)[0]?.text).toContain(FAILED_REPLY);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails the turn without a retry when nothing else can run it",
    () =>
      Effect.gen(function* () {
        const attempts = yield* Ref.make<ReadonlyArray<CircleAgentModelRoute>>([]);
        const h = yield* harness({
          resolveModel: Effect.succeed(POOL_RESOLUTION),
          runModel: failFirstRun(attempts),
        });
        const payload = payloadFor();

        yield* h.run(payload);

        expect(yield* Ref.get(attempts)).toEqual([POOL_ROUTE]);
        expect(yield* turnRow(payload)).toMatchObject({ outcome: "failed" });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "never retries once the model has called a tool",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          resolveModel: Effect.succeed(POOL_RESOLUTION),
          nextRoute: Option.some(NEXT_POOL_ROUTE),
          runModel: () =>
            Effect.fail(
              new CircleAgentModelFailedError({
                reason: "model_failed",
                provider: ModelProvider.AnthropicClaudeCode,
                steps: 2,
                toolCalls: 1,
              }),
            ),
        });

        yield* h.run(payloadFor());

        expect(countOf(yield* h.steps, "runModel")).toBe(1);
        expect(countOf(yield* h.steps, "nextRoute")).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("runCircleAgentTurn analytics", () => {
  it.effect(
    "captures the turn for the asker with the trigger, model owner and pool fallback reason",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          resolveModel: Effect.succeed({
            ...RESOLUTION,
            poolFallbackReason: Option.some("pool_empty" as const),
          }),
        });

        yield* h.run(payloadFor({ mode: "implicit", repliesToId: "root-1" }));

        expect(yield* h.captures).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "circle_agent_turn_completed",
              properties: expect.objectContaining({
                trigger: "implicit",
                model_owner: "member",
                pool_fallback_reason: "pool_empty",
              }),
            }),
          ]),
        );
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reports the owner of the subscription that answered after a pool retry",
    () =>
      Effect.gen(function* () {
        const attempts = yield* Ref.make<ReadonlyArray<CircleAgentModelRoute>>([]);
        const h = yield* harness({
          resolveModel: Effect.succeed(POOL_RESOLUTION),
          nextRoute: Option.some(ROUTE),
          runModel: failFirstRun(attempts),
        });

        yield* h.run(payloadFor());

        expect((yield* h.captures)[0]?.properties).toMatchObject({
          trigger: "explicit",
          model_owner: "member",
          pool_fallback_reason: "pool_failed",
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("runCircleAgentTurn connections", () => {
  const connectionsFor = Effect.fn("test.connectionsFor")(function* (connectedCircle: boolean) {
    const h = yield* harness({
      context: {
        toolConversation: {
          memory: { connectedCircle },
        } as CircleAgentLoadedContext["toolConversation"],
      },
    });

    yield* h.run(payloadFor());

    return yield* h.connectionRequests;
  });

  const user = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: USER_ID };

  it.effect(
    "asks for the asker's own connections in a normal circle",
    () =>
      Effect.gen(function* () {
        expect(yield* connectionsFor(false)).toEqual([{ user, connectedCircle: false }]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "asks for workspace connections only in a Connect circle",
    () =>
      Effect.gen(function* () {
        expect(yield* connectionsFor(true)).toEqual([{ user, connectedCircle: true }]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("runCircleAgentTurn reactions and chats", () => {
  it.effect(
    "reacts and clears the typing indicator without posting a reply",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({ runModel: choosing(CircleAgentChoice.React({ key: "👍" })) });
        const payload = payloadFor();

        yield* h.run(payload);

        const typing = yield* h.typing;

        expect(yield* turnRow(payload)).toMatchObject({
          outcome: "reaction",
          plan: { kind: "react", key: "👍" },
        });
        expect(methodsOf(yield* h.writes)).toEqual(["react"]);
        expect(typing[0]).toBe("show");
        expect(Array.last(typing)).toEqual(Option.some("clear"));
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "replays a chat that committed before its reply, without the model",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          failOnce: "postReply",
          runModel: choosing(CircleAgentChoice.StartChat({ message: ANSWER, origin: "requested" })),
          context: { agentReply: { replyId: "agent-reply-1", threadRootId: "root-1" } },
        });
        const payload = payloadFor({ repliesToId: "root-1" });

        const first = yield* h.run(payload).pipe(Effect.exit);

        expect(Exit.isFailure(first)).toBe(true);
        expect((yield* turnRow(payload)).plan).toEqual({
          kind: "chat",
          message: ANSWER,
          origin: "requested",
        });

        yield* h.run(payload);

        const turn = yield* turnRow(payload);
        const writes = yield* h.writes;

        expect(turn).toMatchObject({ status: "completed", outcome: "chat" });
        expect(countOf(yield* h.steps, "runModel")).toBe(1);
        expect(methodsOf(writes)).toEqual(["startChat", "postReply", "startChat", "postReply"]);
        expect(writes[1]?.text).toContain(CHAT_REQUESTED_LINE);
        expect(writes[3]?.text).toContain(CHAT_REQUESTED_LINE);
        expect(writes[3]?.text).toContain(turn.chatConversationId);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "points a mention in a moved thread at the chat without the model and clears startup typing",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          context: { handoff: CircleAgentHandoff.Moved({ chatId: "chat-moved-1" }) },
        });
        const payload = payloadFor({ repliesToId: "root-1" });

        yield* h.run(payload);

        const writes = yield* h.writes;

        expect(yield* turnRow(payload)).toMatchObject({
          outcome: "pointer",
          plan: { kind: "pointer", chatId: "chat-moved-1" },
        });
        expect(methodsOf(writes)).toEqual(["postReply"]);
        expect(writes[0]?.text).toContain(CHAT_POINTER_LINE);
        expect(writes[0]?.text).toContain("chat-moved-1");
        expect(countOf(yield* h.steps, "runModel")).toBe(0);
        expect(countOf(yield* h.steps, "loadConnections")).toBe(0);
        expect(yield* h.typing).toEqual(["show", "clear"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "stays quiet on a follow-up in a moved thread",
    () =>
      Effect.gen(function* () {
        const h = yield* harness({
          context: { handoff: CircleAgentHandoff.Moved({ chatId: "chat-moved-1" }) },
        });
        const payload = payloadFor({ mode: "implicit", repliesToId: "root-1" });

        yield* h.run(payload);

        expect(yield* turnRow(payload)).toMatchObject({ outcome: "quiet" });
        expect(yield* h.writes).toEqual([]);
        expect(countOf(yield* h.steps, "runModel")).toBe(0);
        expect(yield* h.typing).toEqual(["show", "clear"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("runCircleAgentCheckBackTurn", () => {
  it.effect(
    "runs a check-back turn for the requester on the promise",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const modes = yield* Ref.make<ReadonlyArray<string>>([]);
        const h = yield* harness({
          runModel: ({ mode }) =>
            Ref.update(modes, Array.append<string>(mode)).pipe(Effect.as(REPLY_RUN)),
        });
        const checkBack = yield* seedCheckBack("root-1");

        yield* h.runCheckBack(checkBack.id);

        const turn = yield* db.circleAgentTurn.findUniqueOrThrow({
          where: { sourceKey: circleAgentCheckBackSourceKey(checkBack.id) },
        });

        expect(turn).toMatchObject({
          trigger: "checkBack",
          status: "completed",
          outcome: "answer",
          postId: testPostId(0),
          sourceReplyId: "promise-reply-1",
          threadRootId: "root-1",
          triggeredByMemberId: BRUNO_MEMBER_ID,
        });
        expect(yield* Ref.get(modes)).toEqual(["checkBack"]);
        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);
        expect((yield* h.captures)[0]?.properties).toMatchObject({ trigger: "checkBack" });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "does nothing for a check back that no longer exists",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const h = yield* harness();

        yield* h.runCheckBack("missing-check-back");

        expect(yield* db.circleAgentTurn.count({})).toBe(0);
        expect(yield* h.steps).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reschedules a check back whose thread is busy and reports it as waiting",
    () =>
      Effect.gen(function* () {
        const blocked = yield* blockFirstModelCall;
        const h = yield* harness({ runModel: blocked.runModel });
        const checkBack = yield* seedCheckBack("root-1");

        const running = yield* h.run(payloadFor({ repliesToId: "root-1" })).pipe(Effect.fork);
        yield* Deferred.await(blocked.started);
        const whileBusy = yield* h.runCheckBack(checkBack.id);

        expect(whileBusy).toBe("waiting");
        expect(yield* h.typing).toEqual(["show"]);
        expect(yield* h.waits).toEqual([
          {
            job: "checkBack",
            checkBackId: checkBack.id,
            waitKey: `${circleAgentCheckBackSourceKey(checkBack.id)}-wait-0`,
          },
        ]);

        yield* Deferred.succeed(blocked.release, undefined);
        yield* Fiber.join(running);
        const afterwards = yield* h.runCheckBack(checkBack.id);

        expect(afterwards).toBe("settled");
        expect(methodsOf(yield* h.writes)).toEqual(["postReply", "postReply"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "runs a delivered check back only once",
    () =>
      Effect.gen(function* () {
        const h = yield* harness();
        const checkBack = yield* seedCheckBack(null);

        yield* h.runCheckBack(checkBack.id);
        yield* h.runCheckBack(checkBack.id);

        expect(countOf(yield* h.steps, "runModel")).toBe(1);
        expect(methodsOf(yield* h.writes)).toEqual(["postReply"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});
