import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { readDoIts } from "@reintersect/effect/calls";
import { LiveKit, RedisClientService } from "@reintersect/effect/services";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Exit, Layer } from "effect";
import { createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { aiServerMutators } from "#mutations/server/ai/index";
import { seedCall } from "#routes/calls/callTestFixtures";

const sentToRoom: Array<unknown> = [];

const RecapTestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  Layer.succeed(LiveKit, {
    sendData: (options: unknown) => Effect.sync(() => sentToRoom.push(options)),
  } as unknown as LiveKit),
);

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const TASK = "Send the partner brief";

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Launch moves to Thursday",
  overview: { text: "The team agreed to launch on Thursday.", cites: ["s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [
    { owner: "m1", text: "Send the partner brief.", due: null, cites: ["s0"] },
    { owner: "m2", text: "Book the venue.", due: null, cites: ["s0"] },
    { owner: null, text: "Draft the press note.", due: null, cites: ["s0"] },
  ],
  topics: [
    {
      title: "Launch date",
      purpose: "decide",
      items: [{ _tag: "agreement", text: "Launch on Thursday.", cites: ["s0"] }],
    },
  ],
};

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedRecapCallOptions {
  readonly status?: "live" | "ended";
  readonly summary?: CallSummary | null;
}

const seedRecapCall = Effect.fn("test.seedRecapCall")(function* ({
  status = "ended",
  summary = SUMMARY,
}: SeedRecapCallOptions = {}) {
  const db = yield* PrismaService;

  const call = yield* seedCall({ callId: createId(), status, startedAt: new Date(0) });

  yield* db.call.update({
    where: { id: call.id },
    data: { summary: summary ?? undefined, endedAt: status === "ended" ? new Date() : null },
  });
  yield* Effect.forEach(
    [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
    (memberId, index) =>
      db.callParticipant.create({
        data: {
          callId: call.id,
          kind: "member",
          identity: `member:${memberId}`,
          memberId,
          firstJoinedAt: new Date(index * 1000),
        },
      }),
    { discard: true },
  );

  return call;
});

interface RecapArgsOptions {
  readonly call: { readonly id: string; readonly postId: string };
  readonly nextStepIndex: number;
  readonly fromMs?: number;
}

const recapArgs = ({ call, nextStepIndex, fromMs = 60_000 }: RecapArgsOptions) => {
  const now = Date.now();

  return {
    postId: call.postId,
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
    note: paragraph(TASK),
    call: { callId: call.id, source: "recap" as const, nextStepIndex, fromMs, toMs: 180_000 },
  };
};

type ExecuteOptions = Parameters<typeof aiServerMutators.executePost.effect>[0];

const executeFromRecap = (args: ExecuteOptions["args"]) =>
  runInServerTransaction(aiServerMutators.executePost.effect({ args, ctx: brunoContext })).pipe(
    Effect.exit,
  );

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

const notAllowed = (message: string) => Exit.fail(new NotAllowedException({ message }));

const invalidCall = (message: string) =>
  Exit.fail(new InvalidArgumentException({ argumentName: "call", message }));

describe("[zero.server] ai.executePost from a recap next step", () => {
  it.effect(
    "starts the run on an ended call without claiming or relaying it to the room",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const call = yield* seedRecapCall();
        const args = recapArgs({ call, nextStepIndex: 0 });

        sentToRoom.length = 0;

        const result = yield* executeFromRecap(args);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const event = yield* db.memberAgentConversationSystemEvent.findFirstOrThrow({
          where: { conversationId: args.conversationId },
        });

        expect(event.data).toMatchObject({ kind: "execute", call: args.call });
        expect(yield* readDoIts(call.id)).toStrictEqual([]);
        expect(sentToRoom).toHaveLength(0);

        yield* unlockGeneration(args.conversationId);
      },
      Effect.provide(RecapTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "hands over a next step nobody owns",
    Effect.fn(
      function* () {
        const call = yield* seedRecapCall();
        const args = recapArgs({ call, nextStepIndex: 2 });

        expect(yield* executeFromRecap(args)).toStrictEqual(Exit.succeed(undefined));

        yield* unlockGeneration(args.conversationId);
      },
      Effect.provide(RecapTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a next step someone else owns, like the live path",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const call = yield* seedRecapCall();
        const args = recapArgs({ call, nextStepIndex: 1 });

        expect(yield* executeFromRecap(args)).toStrictEqual(
          notAllowed("Only the owner of this item can hand it to their agent."),
        );
        expect(
          yield* db.memberAgentConversation.findUnique({ where: { id: args.conversationId } }),
        ).toBeNull();
      },
      Effect.provide(RecapTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a live call, a call without a recap, a missing next step, and a long window",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const live = yield* seedRecapCall({ status: "live", summary: null });
        const unsummarized = yield* seedRecapCall({ summary: null });
        const ended = yield* seedRecapCall();

        const stillLive = yield* executeFromRecap(recapArgs({ call: live, nextStepIndex: 0 }));
        const noRecap = yield* executeFromRecap(
          recapArgs({ call: unsummarized, nextStepIndex: 0 }),
        );
        const missingArgs = recapArgs({ call: ended, nextStepIndex: 4 });
        const missing = yield* executeFromRecap(missingArgs);
        const long = yield* executeFromRecap(
          recapArgs({ call: ended, nextStepIndex: 0, fromMs: 0 }),
        );

        expect(stillLive).toStrictEqual(notAllowed("This call hasn't ended yet."));
        expect(noRecap).toStrictEqual(notAllowed("This call doesn't have a recap yet."));
        expect(missing).toStrictEqual(invalidCall("This next step isn't in the recap."));
        expect(long).toStrictEqual(invalidCall("The call window can be at most 150 seconds."));
        expect(
          yield* db.memberAgentConversation.findUnique({
            where: { id: missingArgs.conversationId },
          }),
        ).toBeNull();
      },
      Effect.provide(RecapTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
