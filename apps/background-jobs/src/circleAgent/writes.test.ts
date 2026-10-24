import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer, validParagraphContent } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, Ref } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { CircleAgentScheduling, type CircleAgentSchedulingService } from "#circleAgent/scheduling";
import { postAgentReply, startCircleDecision } from "#circleAgent/writes";
import { AgentWriteAccessLostError, type AgentWriteTurn } from "#circleAgent/writeTypes";
import { AddJobError } from "#exports/errors/index";

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

type SchedulingMethod = keyof CircleAgentSchedulingService;

interface SchedulingCall {
  readonly method: SchedulingMethod;
  readonly options: unknown;
}

interface SchedulingStubOptions {
  readonly calls: Ref.Ref<ReadonlyArray<SchedulingCall>>;
  readonly failing?: ReadonlyArray<SchedulingMethod>;
}

const schedulingStub = ({ calls, failing = [] }: SchedulingStubOptions) => {
  const record = (method: SchedulingMethod) => (options: unknown) =>
    Ref.update(calls, Array.append({ method, options })).pipe(
      Effect.andThen(
        Effect.when(
          Effect.fail(new AddJobError({ jobId: method, originalError: Option.none() })),
          () => Array.contains(failing, method),
        ),
      ),
      Effect.asVoid,
    );

  return Layer.succeed(CircleAgentScheduling, {
    scheduleRunGeneration: record("scheduleRunGeneration"),
    scheduleDecisionGathering: record("scheduleDecisionGathering"),
    scheduleReplyFollowUps: record("scheduleReplyFollowUps"),
    scheduleBindPostResources: record("scheduleBindPostResources"),
    scheduleTurnAfterBusyThread: record("scheduleTurnAfterBusyThread"),
  });
};

const disconnectAllHandsCopy = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: {
          kind: "reintersect",
          role: "peer",
          status: "disconnected",
          teamId: ALL_HANDS_TEAM_ID,
          displayName: "Acme",
        },
      },
    },
  });
});

const turnFor = (overrides?: Partial<AgentWriteTurn>): AgentWriteTurn => ({
  agentReplyId: createId(),
  decisionRunId: createId(),
  postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
  resultDecisionId: createId(),
  runConversationId: createId(),
  sourceReplyId: null,
  threadRootId: null,
  ...overrides,
});

const REFERENCE_BLOCK_REPLY = {
  type: "doc",
  content: [
    {
      type: "referenceBlock",
      attrs: {
        provider: "linear",
        identifier: "ENG-42",
        title: "ENG-42",
        url: "https://linear.app/acme/issue/ENG-42/fix-login",
      },
    },
  ],
};

const seedTopLevelReply = Effect.gen(function* () {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: validParagraphContent,
    },
  });

  return reply.id;
});

const seedChatMessage = Effect.fn("test.seedChatMessage")(function* (authorId: string) {
  const db = yield* PrismaService;

  const createdAt = new Date();
  const message = yield* db.teamMessageBoardPostComment.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      authorId,
      content: validParagraphContent,
      createdAt,
    },
  });

  yield* db.circleStreamEntry.create({
    data: {
      id: createUlid(createdAt.getTime()),
      teamId: ALL_HANDS_TEAM_ID,
      kind: "message",
      messageId: message.id,
      createdAt,
    },
  });

  return message.id;
});

const writtenAnswer = Effect.fn("test.writtenAnswer")(function* (replyId: string) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id: replyId },
  });
  const event = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({ where: { replyId } });

  return { reply, event };
});

const capturedNamed = (event: string) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    return Array.filter(yield* posthog.getCapturedEvents, (message) => message.event === event);
  });

const TestLayer = createAllDbsLayer({ seed: true });

describe("postAgentReply", () => {
  it.effect(
    "writes a top-level agent reply triggered by the member and schedules its follow-ups",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();

        yield* postAgentReply({ turn, member: fabia, content: validParagraphContent }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );

        const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: turn.agentReplyId },
        });

        expect(reply.authorId).toBe(CIRCLE_AGENT_ACTOR_ID);
        expect(reply.triggeredByMemberId).toBe(FABIA_MEMBER_ID);
        expect(reply.repliesToId).toBeNull();
        expect(yield* Ref.get(calls)).toStrictEqual([
          {
            method: "scheduleReplyFollowUps",
            options: { commentId: turn.agentReplyId, repliesToId: null, mentionedMemberIds: [] },
          },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "answers inside the thread of a top-level reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const threadRootId = yield* seedTopLevelReply;
        const turn = turnFor({ threadRootId, sourceReplyId: threadRootId });

        yield* postAgentReply({ turn, member: fabia, content: validParagraphContent }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );

        const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: turn.agentReplyId },
        });

        expect(reply.repliesToId).toBe(threadRootId);
        expect(reply.replyToMessageId).toBeNull();
        expect(yield* Ref.get(calls)).toStrictEqual([
          {
            method: "scheduleReplyFollowUps",
            options: {
              commentId: turn.agentReplyId,
              repliesToId: threadRootId,
              mentionedMemberIds: [],
            },
          },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "changes nothing on a repeat and still schedules the follow-ups",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();
        const write = postAgentReply({ turn, member: fabia, content: validParagraphContent }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );

        yield* write;
        const first = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { replyId: turn.agentReplyId },
        });
        yield* write;

        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { replyId: turn.agentReplyId },
        });
        const methods = Array.map(yield* Ref.get(calls), ({ method }) => method);

        expect(events).toStrictEqual([first]);
        expect(methods).toStrictEqual(["scheduleReplyFollowUps", "scheduleReplyFollowUps"]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "schedules resource binding when the reply holds a reference block",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();

        yield* postAgentReply({ turn, member: fabia, content: REFERENCE_BLOCK_REPLY }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );

        expect(yield* Ref.get(calls)).toStrictEqual([
          {
            method: "scheduleReplyFollowUps",
            options: { commentId: turn.agentReplyId, repliesToId: null, mentionedMemberIds: [] },
          },
          {
            method: "scheduleBindPostResources",
            options: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "hands the people the reply mentions to the notification follow-up",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();
        const content = documentNode([
          paragraphNode([
            personMentionNode(FABIA_MEMBER_ID, "Fabia"),
            textNode(" can confirm the freeze window. "),
            personMentionNode(FABIA_MEMBER_ID, "Fabia"),
          ]),
        ]);

        yield* postAgentReply({ turn, member: fabia, content }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );

        expect(yield* Ref.get(calls)).toStrictEqual([
          {
            method: "scheduleReplyFollowUps",
            options: {
              commentId: turn.agentReplyId,
              repliesToId: null,
              mentionedMemberIds: [FABIA_MEMBER_ID],
            },
          },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves the asker out of the mention follow-up on a private reply pointer",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();
        const content = documentNode([
          paragraphNode([
            textNode("I sent you what I found, "),
            personMentionNode(FABIA_MEMBER_ID, "Fabia"),
            textNode(". "),
            personMentionNode(AUSTIN_MEMBER_ID, "Austin"),
            textNode(" was in that thread too."),
          ]),
        ]);

        yield* postAgentReply({
          turn,
          member: fabia,
          content,
          excludedMentionIds: [FABIA_MEMBER_ID],
        }).pipe(Effect.provide(schedulingStub({ calls })));

        expect(yield* Ref.get(calls)).toStrictEqual([
          {
            method: "scheduleReplyFollowUps",
            options: {
              commentId: turn.agentReplyId,
              repliesToId: null,
              mentionedMemberIds: [AUSTIN_MEMBER_ID],
            },
          },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "fails with access lost when the member can no longer see the conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        const result = yield* postAgentReply({
          turn,
          member: fabia,
          content: validParagraphContent,
        }).pipe(Effect.provide(schedulingStub({ calls })), Effect.exit);
        const reply = yield* db.teamMessageBoardPostComment.findUnique({
          where: { id: turn.agentReplyId },
        });

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentWriteAccessLostError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              memberId: FABIA_MEMBER_ID,
            }),
          ),
        );
        expect(reply).toBeNull();
        expect(yield* Ref.get(calls)).toStrictEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "fails with access lost in a read-only connected copy",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();

        yield* disconnectAllHandsCopy;

        const result = yield* postAgentReply({
          turn,
          member: fabia,
          content: validParagraphContent,
        }).pipe(Effect.provide(schedulingStub({ calls })), Effect.exit);
        const reply = yield* db.teamMessageBoardPostComment.findUnique({
          where: { id: turn.agentReplyId },
        });

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentWriteAccessLostError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              memberId: FABIA_MEMBER_ID,
            }),
          ),
        );
        expect(reply).toBeNull();
        expect(yield* Ref.get(calls)).toStrictEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );
});

describe("postAgentReply in circle chat", () => {
  it.effect(
    "answers a message the mention job filed with an inline reply to it",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const askedId = yield* seedChatMessage(FABIA_MEMBER_ID);
        const turn = turnFor({ sourceReplyId: askedId, threadRootId: null });

        yield* postAgentReply({ turn, member: fabia, content: validParagraphContent }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );

        const { reply, event } = yield* writtenAnswer(turn.agentReplyId);

        expect(reply.postId).toBe(ALL_HANDS_LAUNCH_RETRO_POST_ID);
        expect(reply.replyToMessageId).toBe(askedId);
        expect(reply.repliesToId).toBeNull();
        expect(event.parentId).toBeNull();
        expect(yield* Ref.get(calls)).toStrictEqual([
          {
            method: "scheduleReplyFollowUps",
            options: { commentId: turn.agentReplyId, repliesToId: null, mentionedMemberIds: [] },
          },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "answers a pane message inline at the top level instead of nesting under it",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const askedId = yield* seedChatMessage(FABIA_MEMBER_ID);
        const turn = turnFor({ sourceReplyId: askedId, threadRootId: askedId });

        yield* postAgentReply({ turn, member: fabia, content: validParagraphContent }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );

        const { reply, event } = yield* writtenAnswer(turn.agentReplyId);

        expect(reply.postId).toBe(ALL_HANDS_LAUNCH_RETRO_POST_ID);
        expect(reply.replyToMessageId).toBe(askedId);
        expect(reply.repliesToId).toBeNull();
        expect(event.parentId).toBeNull();
        expect(event.sortPath).toBe(event.id);
        expect(yield* Ref.get(calls)).toStrictEqual([
          {
            method: "scheduleReplyFollowUps",
            options: { commentId: turn.agentReplyId, repliesToId: null, mentionedMemberIds: [] },
          },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a check back in its thread instead of answering its own promise inline",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);

        yield* ensureAgentActor;

        const promiseId = yield* seedChatMessage(CIRCLE_AGENT_ACTOR_ID);
        const turn = turnFor({ sourceReplyId: promiseId, threadRootId: promiseId });

        yield* postAgentReply({ turn, member: fabia, content: validParagraphContent }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );

        const { reply } = yield* writtenAnswer(turn.agentReplyId);

        expect(reply.replyToMessageId).toBeNull();
        expect(reply.repliesToId).toBe(promiseId);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );
});

describe("startCircleDecision", () => {
  it.effect(
    "starts a run requested by the member, schedules gathering and captures once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();

        const runId = yield* startCircleDecision({ turn, member: fabia }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );
        const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: turn.decisionRunId },
        });
        const requested = yield* capturedNamed("decision_requested");
        const created = yield* capturedNamed("decision_created");

        expect(runId).toBe(turn.decisionRunId);
        expect(run.requestedByMemberId).toBe(FABIA_MEMBER_ID);
        expect(run.status).toBe("queued");
        expect(yield* Ref.get(calls)).toStrictEqual([
          {
            method: "scheduleDecisionGathering",
            options: { decisionRunId: turn.decisionRunId },
          },
        ]);
        expect(requested).toHaveLength(1);
        expect(requested[0]?.distinctId).toBe(FABIA_USER_ID);
        expect(requested[0]?.properties).toMatchObject({
          post_id: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          decision_run_id: turn.decisionRunId,
          origin: "circle_agent",
        });
        expect(created).toHaveLength(1);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "returns the active run it reused without scheduling or capturing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const activeRunId = createId();
        const turn = turnFor();

        yield* db.teamMessageBoardPostDecisionRun.create({
          data: { id: activeRunId, postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, status: "queued" },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          data: { latestDecisionRunId: activeRunId },
        });

        const runId = yield* startCircleDecision({ turn, member: fabia }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );

        expect(runId).toBe(activeRunId);
        expect(yield* Ref.get(calls)).toStrictEqual([]);
        expect(yield* capturedNamed("decision_requested")).toStrictEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "returns the same run on a repeat and dedupes its capture",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();
        const start = startCircleDecision({ turn, member: fabia }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );

        const first = yield* start;
        const second = yield* start;
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });
        const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: turn.decisionRunId },
        });
        const requested = yield* capturedNamed("decision_requested");

        expect(first).toBe(turn.decisionRunId);
        expect(second).toBe(turn.decisionRunId);
        expect(post.latestDecisionRunId).toBe(turn.decisionRunId);
        expect(run.status).toBe("queued");
        expect(Array.dedupe(Array.map(requested, ({ uuid }) => uuid))).toHaveLength(1);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "fails the unscheduled run when gathering cannot be scheduled",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();

        const runId = yield* startCircleDecision({ turn, member: fabia }).pipe(
          Effect.provide(schedulingStub({ calls, failing: ["scheduleDecisionGathering"] })),
        );
        const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: turn.decisionRunId },
        });

        expect(runId).toBe(turn.decisionRunId);
        expect(run.status).toBe("failed");
        expect(yield* capturedNamed("decision_created")).toStrictEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "starts the decision when analytics capture fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();

        yield* posthog.failCaptures;

        const runId = yield* startCircleDecision({ turn, member: fabia }).pipe(
          Effect.provide(schedulingStub({ calls })),
        );
        const run = yield* db.teamMessageBoardPostDecisionRun.findUnique({
          where: { id: turn.decisionRunId },
        });

        expect(runId).toBe(turn.decisionRunId);
        expect(run?.status).toBe("queued");
        expect(Array.map(yield* Ref.get(calls), ({ method }) => method)).toStrictEqual([
          "scheduleDecisionGathering",
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "fails with access lost when the member can no longer see the conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        const result = yield* startCircleDecision({ turn, member: fabia }).pipe(
          Effect.provide(schedulingStub({ calls })),
          Effect.exit,
        );
        const run = yield* db.teamMessageBoardPostDecisionRun.findUnique({
          where: { id: turn.decisionRunId },
        });

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentWriteAccessLostError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              memberId: FABIA_MEMBER_ID,
            }),
          ),
        );
        expect(run).toBeNull();
        expect(yield* Ref.get(calls)).toStrictEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "fails with access lost in a read-only connected copy",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const calls = yield* Ref.make<ReadonlyArray<SchedulingCall>>([]);
        const turn = turnFor();

        yield* disconnectAllHandsCopy;

        const result = yield* startCircleDecision({ turn, member: fabia }).pipe(
          Effect.provide(schedulingStub({ calls })),
          Effect.exit,
        );
        const run = yield* db.teamMessageBoardPostDecisionRun.findUnique({
          where: { id: turn.decisionRunId },
        });

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentWriteAccessLostError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              memberId: FABIA_MEMBER_ID,
            }),
          ),
        );
        expect(run).toBeNull();
        expect(yield* Ref.get(calls)).toStrictEqual([]);
        expect(yield* capturedNamed("decision_requested")).toStrictEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );
});
