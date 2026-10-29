import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { callLiveDoItKey, readDoIts } from "@reintersect/effect/calls";
import { LiveKit, RedisClientService } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { observeRedisPublications } from "@reintersect/effect/test/redis";
import { SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import { ExecutePostNotFoundError } from "@reintersect/zero/mutations";
import { Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  createServerTestLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { STORY_ACCESS_CHANNEL } from "#collab/auth/publish";
import { aiServerMutators } from "#mutations/server/ai/index";
import { seedCall, seedGuest } from "#routes/calls/callTestFixtures";

const liveKit = vi.hoisted(() => ({ sent: [] as Array<unknown> }));

vi.mock("#callsLiveFlag", async () => {
  const effect = await import("effect");

  return { callsLiveEnabled: () => effect.Effect.succeed(true) };
});

const ExecuteTestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  Layer.succeed(LiveKit, {
    sendData: (options: unknown) => Effect.sync(() => liveKit.sent.push(options)),
  } as unknown as LiveKit),
);

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const executeArgs = (postId: string = DECISION_DEMO_POST_ID) => {
  const now = Date.now();

  return {
    postId,
    conversationId: createId(),
    participantId: createId(),
    shareId: createId(),
    systemEventId: createId(),
    eventId: createUlid(now),
    assistantMessageId: createId(),
    assistantEventId: createUlid(now + 1),
    streamId: createId(),
    startedAt: now + 2500,
    modelProvider: "OpenAICodex" as const,
    modelId: "gpt-5.5",
    posthogSessionId: "posthog-session-1",
  };
};

describe("[zero.server] ai.executePost", () => {
  it.effect(
    "creates the shared conversation, locks the mutex, and schedules a message-less run",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const args = { ...executeArgs(), note: paragraph("Start with Linear.") };

        const result = yield* runMutator(aiServerMutators.executePost, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: args.conversationId },
          include: { sharedWithCircles: true, systemEvents: true, state: true },
        });

        expect(conversation).toMatchObject({
          memberId: BRUNO_MEMBER_ID,
          purpose: "execute",
          initiatedFromPostId: DECISION_DEMO_POST_ID,
          state: { ongoingStreamId: null, eventCount: 2, messageCount: 1 },
        });
        expect(conversation.state?.generationRequestedAt).not.toBeNull();
        expect(conversation.sharedWithCircles.map(({ teamId }) => teamId)).toStrictEqual([
          ALL_HANDS_TEAM_ID,
        ]);
        expect(conversation.systemEvents[0]?.data).toStrictEqual({
          kind: "execute",
          postId: DECISION_DEMO_POST_ID,
          note: args.note,
          model: {
            conversationType: "reintersect",
            modelProvider: "OpenAICodex",
            modelId: "gpt-5.5",
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const generationJobs = jobs.filter((job) => job.jobId === "run-generation");

        expect(generationJobs).toHaveLength(1);
        expect(generationJobs[0]?.idempotencyKey).toBe(args.streamId);
        expect(generationJobs[0]?.payload).toMatchObject({
          chatId: args.conversationId,
          conversationType: "reintersect",
          streamId: args.streamId,
          assistantMessageId: args.assistantMessageId,
          assistantEventId: args.assistantEventId,
          memberId: BRUNO_MEMBER_ID,
          posthogSessionId: args.posthogSessionId,
        });
        expect(generationJobs[0]?.payload).not.toHaveProperty("newUiMessage");
        expect(generationJobs[0]?.payload).not.toHaveProperty("eventId");

        const { unlockId } = (generationJobs[0]?.payload ?? {}) as { unlockId: string };

        expect(unlockId).toBeTruthy();
        expect(yield* redis.synchronizedMutex(args.conversationId).isLocked).toBe(true);

        yield* redis.synchronizedMutex(args.conversationId, { unlockId }).unlock;
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a note carrying the system metadata sentinel",
    Effect.fn(
      function* () {
        const result = yield* runMutator(aiServerMutators.executePost, {
          args: { ...executeArgs(), note: paragraph(SYSTEM_METADATA_OPEN_TAG) },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expectParseError(result, "Content contains a reserved system character");
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "counts the readable, undismissed ledger on the started event",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const connectorResource = (externalRef: string) => ({
          organizationId: REINTERSECT_ORG_ID,
          provider: "Linear" as const,
          externalRef,
          url: `https://linear.app/reintersect/issue/${externalRef}`,
          title: externalRef,
          description: "Onboarding drops members on step three.",
          details: {},
        });

        yield* db.connectorResource.createMany({
          data: [connectorResource("linear:issue:REI-1"), connectorResource("linear:issue:REI-2")],
        });
        yield* db.postResource.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              postId: DECISION_DEMO_POST_ID,
              provider: "Linear",
              externalRef: "linear:issue:REI-1",
              boundBy: "post",
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              postId: DECISION_DEMO_POST_ID,
              provider: "Linear",
              externalRef: "linear:issue:REI-2",
              boundBy: "dismissed",
              dismissedAt: new Date(),
            },
          ],
        });
        yield* db.postLink.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              fromPostId: DECISION_DEMO_POST_ID,
              toPostId: ALL_HANDS_DISCUSSION_POST_ID,
              kind: "mention",
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              fromPostId: DECISION_DEMO_POST_ID,
              toPostId: ALL_HANDS_DISCUSSION_POST_ID,
              kind: "similar",
              score: 0.9,
            },
          ],
        });

        const args = executeArgs();

        yield* runMutator(aiServerMutators.executePost, { args, ctx: brunoContext });

        const captures = yield* posthog.getCapturedEvents;
        const started = captures.find(({ event }) => event === "agent_execute_started");

        expect(started?.properties).toMatchObject({
          conversation_id: args.conversationId,
          post_id: DECISION_DEMO_POST_ID,
          target_circle_id: ALL_HANDS_TEAM_ID,
          resource_count: 1,
          linked_post_count: 1,
          agent_kind: "reintersect",
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const { unlockId } = (jobs.find(({ jobId }) => jobId === "run-generation")?.payload ??
          {}) as { unlockId: string };

        yield* redis.synchronizedMutex(args.conversationId, { unlockId }).unlock;
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a conversation id owned by another member without writing anything",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const args = executeArgs();

        yield* db.memberAgentConversation.create({
          data: {
            id: args.conversationId,
            memberId: FABIA_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "New Chat",
          },
        });

        const result = yield* runMutator(aiServerMutators.executePost, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "This conversation belongs to another member." }),
          ),
        );

        const shares = yield* db.sharedCircleToMemberAgentConversation.findMany({
          where: { conversationId: args.conversationId },
        });
        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: args.conversationId },
        });

        expect(shares).toHaveLength(0);
        expect(events).toHaveLength(0);
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const TASK = "Get the Q2 numbers";

interface SeedLiveCallOptions {
  readonly status?: "live" | "ended";
  readonly present?: ReadonlyArray<string>;
}

const seedLiveCall = Effect.fn("test.seedLiveCall")(function* ({
  status = "live",
  present = [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
}: SeedLiveCallOptions = {}) {
  const db = yield* PrismaService;
  const callId = createId();

  const call = yield* seedCall({ callId, status, startedAt: new Date(0) });

  yield* Effect.forEach(present, (memberId) =>
    db.callParticipant.create({
      data: { callId, kind: "member", identity: `member:${memberId}`, memberId, present: true },
    }),
  );
  yield* seedGuest({ callId, present: true });

  return call;
});

const callArgs = (call: { readonly id: string; readonly postId: string }, echoId: string) => ({
  ...executeArgs(call.postId),
  note: paragraph(TASK),
  call: { callId: call.id, echoId, fromMs: 60_000, toMs: 180_000 },
});

interface SeedCallItemOptions {
  readonly call: { readonly id: string };
  readonly kind: "note" | "action" | "ask" | "agreement";
  readonly seq: number;
  readonly ownerMemberId?: string;
  readonly dismissed?: boolean;
}

const seedCallItem = Effect.fn("test.seedCallItem")(function* ({
  call,
  kind,
  seq,
  ownerMemberId,
  dismissed = false,
}: SeedCallItemOptions) {
  const db = yield* PrismaService;

  const speaker = yield* db.callParticipant.findFirstOrThrow({
    where: { callId: call.id, memberId: FABIA_MEMBER_ID },
  });
  const owner = yield* Effect.transposeMapOption(Option.fromNullable(ownerMemberId), (memberId) =>
    db.callParticipant.findFirstOrThrow({ where: { callId: call.id, memberId } }),
  );

  return yield* db.callLiveItem.create({
    data: {
      id: `${call.id}_${kind}_${seq}`,
      callId: call.id,
      kind,
      status: dismissed ? "dismissed" : "open",
      text: TASK,
      quote: "Can someone get the Q2 numbers?",
      speakerParticipantId: speaker.id,
      ownerParticipantId: Option.getOrNull(Option.map(owner, ({ id }) => id)),
      transcriptVersion: 0,
      segmentSeq: seq,
      atMs: seq * 1000,
    },
  });
});

const unlockGeneration = Effect.fn("test.unlockGeneration")(function* (conversationId: string) {
  const redis = yield* RedisClientService;
  const bgJobs = yield* BackgroundJobsTest;

  const jobs = yield* bgJobs.getScheduledJobs;
  const { unlockId } = (jobs.find(
    ({ jobId, payload }) =>
      jobId === "run-generation" && (payload as { chatId: string }).chatId === conversationId,
  )?.payload ?? {}) as { unlockId: string };

  yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
});

type ExecuteFromCallOptions = Parameters<typeof aiServerMutators.executePost.effect>[0];

const executeFromCall = (options: ExecuteFromCallOptions) =>
  runInServerTransaction(aiServerMutators.executePost.effect(options)).pipe(Effect.exit);

describe("[zero.server] ai.executePost from a call", () => {
  it.effect(
    "starts the run, claims the request, and tells present members it is running",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const call = yield* seedLiveCall();
        const args = callArgs(call, "echo_request_1");

        liveKit.sent.length = 0;

        const result = yield* executeFromCall({ args, ctx: brunoContext });

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const event = yield* db.memberAgentConversationSystemEvent.findFirstOrThrow({
          where: { conversationId: args.conversationId },
        });

        expect(event.data).toMatchObject({ kind: "execute", call: args.call });

        const captures = yield* posthog.getCapturedEvents;
        const started = captures.find((capture) => capture.event === "agent_execute_started");

        expect(started?.properties).toMatchObject({ call_id: call.id });

        const doIts = yield* readDoIts(call.id);

        expect(doIts).toMatchObject([
          {
            echoId: "echo_request_1",
            memberId: BRUNO_MEMBER_ID,
            conversationId: args.conversationId,
            task: TASK,
            state: "running",
            summary: null,
            finishedAt: null,
          },
        ]);
        expect(liveKit.sent).toHaveLength(1);
        expect(liveKit.sent[0]).toMatchObject({
          room: call.roomName,
          topic: "call.doit",
          payload: { echoId: "echo_request_1", state: "running", task: TASK },
        });
        const { destinationIdentities } = liveKit.sent[0] as { destinationIdentities: string[] };

        expect([...destinationIdentities].sort()).toStrictEqual(
          [`member:${BRUNO_MEMBER_ID}`, `member:${FABIA_MEMBER_ID}`].sort(),
        );

        yield* unlockGeneration(args.conversationId);
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "lets the first tap win and refuses the second without writing it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;

        const call = yield* seedLiveCall();
        const first = callArgs(call, "echo_request_2");
        const second = callArgs(call, "echo_request_2");

        const accepted = yield* executeFromCall({ args: first, ctx: brunoContext });
        const result = yield* executeFromCall({ args: second, ctx: fabiaContext });

        expect(accepted).toStrictEqual(Exit.succeed(undefined));

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Someone's agent is already on it." })),
        );
        expect(
          yield* db.memberAgentConversation.findUnique({ where: { id: second.conversationId } }),
        ).toBeNull();
        expect(
          yield* redis.get(callLiveDoItKey({ callId: call.id, echoId: "echo_request_2" })),
        ).toBe(BRUNO_MEMBER_ID);
        expect(yield* readDoIts(call.id)).toHaveLength(1);

        yield* unlockGeneration(first.conversationId);
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "answers a member outside the circle as a missing post before looking at the call",
    Effect.fn(
      function* () {
        const live = yield* seedCall({
          callId: createId(),
          status: "live",
          teamId: AUSTIN_TEAM_ID,
          startedAt: new Date(0),
        });
        const ended = yield* seedCall({
          callId: createId(),
          status: "ended",
          teamId: AUSTIN_TEAM_ID,
          startedAt: new Date(0),
        });

        for (const call of [live, ended]) {
          const result = yield* executeFromCall({
            args: callArgs(call, `echo_outside_${call.id}`),
            ctx: brunoContext,
          });

          expect(result).toStrictEqual(
            Exit.fail(new ExecutePostNotFoundError({ postId: call.postId })),
          );
        }
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a caller who is not in the room, an ended call, another conversation's call, and a long window",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;

        const absent = yield* seedLiveCall({ present: [FABIA_MEMBER_ID] });
        const ended = yield* seedLiveCall({ status: "ended" });
        const live = yield* seedLiveCall();

        const attempt = (args: ReturnType<typeof callArgs>) =>
          executeFromCall({ args, ctx: brunoContext });

        const absentArgs = callArgs(absent, "echo_a");
        const notPresent = yield* attempt(absentArgs);
        const over = yield* attempt(callArgs(ended, "echo_b"));
        const elsewhere = yield* attempt({
          ...callArgs(live, "echo_c"),
          postId: DECISION_DEMO_POST_ID,
        });
        const longArgs = callArgs(live, "echo_d");
        const long = yield* attempt({ ...longArgs, call: { ...longArgs.call, fromMs: 0 } });

        expect(notPresent).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Join the call to hand this to your agent." }),
          ),
        );
        expect(over).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "This call has ended." })),
        );
        expect(elsewhere).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "This call isn't on this conversation." })),
        );
        expect(long).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              argumentName: "call",
              message: "The call window can be at most 150 seconds.",
            }),
          ),
        );
        expect(
          yield* db.memberAgentConversation.findUnique({
            where: { id: absentArgs.conversationId },
          }),
        ).toBeNull();
        expect(yield* redis.get(callLiveDoItKey({ callId: live.id, echoId: "echo_d" }))).toBeNull();
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "hands an owned action only to its owner and an ask to anyone present",
    Effect.fn(
      function* () {
        const call = yield* seedLiveCall();
        const owned = yield* seedCallItem({
          call,
          kind: "action",
          seq: 4,
          ownerMemberId: FABIA_MEMBER_ID,
        });
        const ask = yield* seedCallItem({ call, kind: "ask", seq: 5 });

        const byOther = yield* executeFromCall({
          args: callArgs(call, owned.id),
          ctx: brunoContext,
        });
        const ownerArgs = callArgs(call, owned.id);
        const byOwner = yield* executeFromCall({ args: ownerArgs, ctx: fabiaContext });
        const askArgs = callArgs(call, ask.id);
        const byAnyone = yield* executeFromCall({ args: askArgs, ctx: brunoContext });

        expect(byOther).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Only the owner of this item can hand it to their agent.",
            }),
          ),
        );
        expect(byOwner).toStrictEqual(Exit.succeed(undefined));
        expect(byAnyone).toStrictEqual(Exit.succeed(undefined));
        expect(yield* readDoIts(call.id)).toMatchObject([
          { echoId: owned.id, memberId: FABIA_MEMBER_ID },
          { echoId: ask.id, memberId: BRUNO_MEMBER_ID },
        ]);

        yield* unlockGeneration(ownerArgs.conversationId);
        yield* unlockGeneration(askArgs.conversationId);
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "lets anyone present take an unowned action but nobody a dismissed item",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;

        const call = yield* seedLiveCall();
        const unowned = yield* seedCallItem({ call, kind: "action", seq: 6 });
        const dismissed = yield* seedCallItem({ call, kind: "ask", seq: 7, dismissed: true });

        const unownedArgs = callArgs(call, unowned.id);
        const taken = yield* executeFromCall({ args: unownedArgs, ctx: fabiaContext });
        const dismissedArgs = callArgs(call, dismissed.id);
        const refused = yield* executeFromCall({ args: dismissedArgs, ctx: brunoContext });

        expect(taken).toStrictEqual(Exit.succeed(undefined));
        expect(refused).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "This item was dismissed." })),
        );
        expect(
          yield* db.memberAgentConversation.findUnique({
            where: { id: dismissedArgs.conversationId },
          }),
        ).toBeNull();
        expect(
          yield* redis.get(callLiveDoItKey({ callId: call.id, echoId: dismissed.id })),
        ).toBeNull();

        yield* unlockGeneration(unownedArgs.conversationId);
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "hands neither a note nor an agreement to an agent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;

        const call = yield* seedLiveCall();
        const note = yield* seedCallItem({ call, kind: "note", seq: 8 });
        const agreement = yield* seedCallItem({ call, kind: "agreement", seq: 9 });

        for (const item of [note, agreement]) {
          const args = callArgs(call, item.id);
          const refused = yield* executeFromCall({ args, ctx: brunoContext });

          expect(refused).toStrictEqual(
            Exit.fail(
              new NotAllowedException({ message: "Only asks and actions can go to your agent." }),
            ),
          );
          expect(
            yield* db.memberAgentConversation.findUnique({ where: { id: args.conversationId } }),
          ).toBeNull();
          expect(
            yield* redis.get(callLiveDoItKey({ callId: call.id, echoId: item.id })),
          ).toBeNull();
        }
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] ai.executePost story access", () => {
  it.effect(
    "publishes a story access change for the conversation it shares with the circle",
    Effect.fn(
      function* () {
        const args = executeArgs();

        const { publications } = yield* observeRedisPublications({
          operation: runMutator(aiServerMutators.executePost, { args, ctx: brunoContext }),
        });

        expect(
          publications
            .filter(({ channel }) => channel === STORY_ACCESS_CHANNEL)
            .map(({ message }) => JSON.parse(message)),
        ).toStrictEqual([{ _tag: "agentChat", agentConversationId: args.conversationId }]);

        yield* unlockGeneration(args.conversationId);
      },
      Effect.provide(ExecuteTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
