import type { JSONContent } from "@tiptap/core";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AddJobError,
  BackgroundJobs,
  DM_AGENT_TURN_JOB,
  DM_REFERENCES_JOB,
  DmExtrasSchedulingLive,
} from "@reintersect/background-jobs";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { PosthogTest, runRedisCommand } from "@reintersect/effect/test";
import {
  documentNode,
  paragraphNode,
  reintersectMentionNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { dmPairKey, messageClientMutators } from "@reintersect/zero/mutations";
import { Array, Effect, Option } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { messageServerMutators } from "#mutations/server/message";

const flag = vi.hoisted(() => ({ enabled: true }));

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(flag.enabled) };
});

const SEARCH_SYNC_JOB = "sync-direct-message-to-meilisearch";
const STRUCTURE_JOB = "structure-dm-pair";
const PAIR_MEMORY_JOB = "extract-dm-pair-memory";
const PAIR_KEY = dmPairKey(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);

const MENTION_CONTENT = documentNode([
  paragraphNode([reintersectMentionNode(), textNode(" what did we agree on?")]),
]);

const LINK_CONTENT = documentNode([
  paragraphNode([
    textNode("The brief is at "),
    textNode("example.com/brief", [{ type: "link", attrs: { href: "https://example.com/brief" } }]),
  ]),
]);

const windowJob = expect.objectContaining({
  payload: { pairKey: PAIR_KEY, deadlineAt: expect.any(Number) },
});

const capturedEvents = Effect.fn("test.capturedEvents")(function* (event: string) {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return events.filter((captured) => captured.event === event);
});

const jobsNamed = Effect.fn("test.jobsNamed")(function* (jobId: string) {
  const bgJobs = yield* BackgroundJobsTest;

  const jobs = yield* bgJobs.getScheduledJobs;

  return jobs.filter((job) => job.jobId === jobId);
});

const quietWindowCount = (windowJobId: string) =>
  runRedisCommand((redis) =>
    redis.exists(`reintersect::quiet-windows::{${windowJobId}:${PAIR_KEY}}::window`),
  );

interface SendOptions {
  readonly toMemberId: string;
  readonly content: JSONContent;
  readonly replyToMessageId?: string;
}

const send = Effect.fn("test.send")(function* ({
  toMemberId,
  content,
  replyToMessageId,
}: SendOptions) {
  const id = createId();

  yield* runMutator(messageServerMutators.create, {
    args: {
      id,
      content,
      toMemberId,
      createdAt: Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
      replyToMessageId,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const seedAgentAnswer = Effect.fn("test.seedAgentAnswer")(function* () {
  const db = yield* PrismaService;

  const answer = yield* db.memberChatMessage.create({
    data: {
      kind: "agent",
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
      content: textDocument("We agreed to ship on Friday."),
    },
    select: { id: true },
  });

  return answer.id;
});

const FOLLOW_UP_CONTENT = textDocument("Which Friday?");

const MENTION_AGAIN = documentNode([
  paragraphNode([reintersectMentionNode(), textNode(" what did we agree on again?")]),
]);

const editMessage = (id: string, content: JSONContent) =>
  runMutator(messageServerMutators.edit, { args: { id, content }, ctx: BRUNO_CTX });

const sendWithoutHooks = Effect.fn("test.sendWithoutHooks")(function* () {
  const id = createId();

  yield* runMutator(messageClientMutators.create, {
    args: {
      id,
      content: validParagraphContent,
      toMemberId: FABIA_MEMBER_ID,
      createdAt: Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

describe("[zero.server] message.create DM extras hooks", () => {
  beforeEach(() => {
    flag.enabled = true;
  });

  it.effect(
    "schedules search sync and structuring without extracting pair memories",
    Effect.fn(
      function* () {
        const messageId = yield* send({
          toMemberId: FABIA_MEMBER_ID,
          content: validParagraphContent,
        });

        expect(yield* jobsNamed(SEARCH_SYNC_JOB)).toEqual([
          expect.objectContaining({ payload: { messageId } }),
        ]);
        expect(yield* jobsNamed(STRUCTURE_JOB)).toEqual([windowJob]);
        expect(yield* jobsNamed(PAIR_MEMORY_JOB)).toEqual([]);
        expect(yield* quietWindowCount(STRUCTURE_JOB)).toBe(1);
        expect(yield* quietWindowCount(PAIR_MEMORY_JOB)).toBe(0);
        expect(yield* jobsNamed(DM_AGENT_TURN_JOB)).toEqual([]);
        expect(yield* jobsNamed(DM_REFERENCES_JOB)).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues reference capture for a message that carries a link",
    Effect.fn(
      function* () {
        const messageId = yield* send({ toMemberId: FABIA_MEMBER_ID, content: LINK_CONTENT });

        expect(yield* jobsNamed(DM_REFERENCES_JOB)).toEqual([
          expect.objectContaining({
            payload: { messageId },
            options: expect.objectContaining({ attempts: 3 }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves a link uncaptured while circle chat is off",
    Effect.fn(
      function* () {
        flag.enabled = false;

        yield* send({ toMemberId: FABIA_MEMBER_ID, content: LINK_CONTENT });

        expect(yield* jobsNamed(DM_REFERENCES_JOB)).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "only syncs search while circle chat is off, even for a Reintersect mention",
    Effect.fn(
      function* () {
        flag.enabled = false;

        const messageId = yield* send({ toMemberId: FABIA_MEMBER_ID, content: MENTION_CONTENT });

        expect(yield* jobsNamed(SEARCH_SYNC_JOB)).toEqual([
          expect.objectContaining({ payload: { messageId } }),
        ]);
        expect(yield* jobsNamed(STRUCTURE_JOB)).toEqual([]);
        expect(yield* jobsNamed(PAIR_MEMORY_JOB)).toEqual([]);
        expect(yield* quietWindowCount(STRUCTURE_JOB)).toBe(0);
        expect(yield* jobsNamed(DM_AGENT_TURN_JOB)).toEqual([]);
        expect(yield* capturedEvents("dm_agent_mentioned")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues a DM agent turn and captures the mention",
    Effect.fn(
      function* () {
        const messageId = yield* send({ toMemberId: FABIA_MEMBER_ID, content: MENTION_CONTENT });

        expect(yield* jobsNamed(DM_AGENT_TURN_JOB)).toEqual([
          expect.objectContaining({
            payload: { messageId },
            idempotencyKey: messageId,
            options: expect.objectContaining({ attempts: 3 }),
          }),
        ]);
        expect(yield* capturedEvents("dm_agent_mentioned")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({ message_id: messageId, trigger: "mention" }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues a DM agent turn for an inline reply to Reintersect without a mention",
    Effect.fn(
      function* () {
        const answerId = yield* seedAgentAnswer();
        const messageId = yield* send({
          toMemberId: FABIA_MEMBER_ID,
          content: FOLLOW_UP_CONTENT,
          replyToMessageId: answerId,
        });

        expect(yield* jobsNamed(DM_AGENT_TURN_JOB)).toEqual([
          expect.objectContaining({ payload: { messageId }, idempotencyKey: messageId }),
        ]);
        expect(yield* capturedEvents("dm_agent_mentioned")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              message_id: messageId,
              trigger: "inline_reply",
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues one DM agent turn for an inline reply to Reintersect that also mentions it",
    Effect.fn(
      function* () {
        const answerId = yield* seedAgentAnswer();
        const messageId = yield* send({
          toMemberId: FABIA_MEMBER_ID,
          content: MENTION_CONTENT,
          replyToMessageId: answerId,
        });

        expect(yield* jobsNamed(DM_AGENT_TURN_JOB)).toEqual([
          expect.objectContaining({ payload: { messageId } }),
        ]);
        expect(yield* capturedEvents("dm_agent_mentioned")).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves an inline reply to a person out of the agent",
    Effect.fn(
      function* () {
        const parentId = yield* sendWithoutHooks();

        yield* send({
          toMemberId: FABIA_MEMBER_ID,
          content: FOLLOW_UP_CONTENT,
          replyToMessageId: parentId,
        });

        expect(yield* jobsNamed(DM_AGENT_TURN_JOB)).toEqual([]);
        expect(yield* capturedEvents("dm_agent_mentioned")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves an inline reply to Reintersect alone while circle chat is off",
    Effect.fn(
      function* () {
        flag.enabled = false;

        const answerId = yield* seedAgentAnswer();

        yield* send({
          toMemberId: FABIA_MEMBER_ID,
          content: FOLLOW_UP_CONTENT,
          replyToMessageId: answerId,
        });

        expect(yield* jobsNamed(DM_AGENT_TURN_JOB)).toEqual([]);
        expect(yield* capturedEvents("dm_agent_mentioned")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves a note to yourself out of structuring and the agent",
    Effect.fn(
      function* () {
        const messageId = yield* send({ toMemberId: BRUNO_MEMBER_ID, content: MENTION_CONTENT });

        expect(yield* jobsNamed(SEARCH_SYNC_JOB)).toEqual([
          expect.objectContaining({ payload: { messageId } }),
        ]);
        expect(yield* jobsNamed(STRUCTURE_JOB)).toEqual([]);
        expect(yield* jobsNamed(PAIR_MEMORY_JOB)).toEqual([]);
        expect(yield* jobsNamed(DM_AGENT_TURN_JOB)).toEqual([]);
        expect(yield* capturedEvents("dm_agent_mentioned")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "commits the DM and keeps going when its jobs can't be scheduled",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const record = (yield* BackgroundJobs) as unknown as (
          jobId: string,
          request: unknown,
        ) => Effect.Effect<unknown, AddJobError>;

        const refuseAllButAgentTurn = ((jobId: string, request: unknown) =>
          jobId === DM_AGENT_TURN_JOB
            ? record(jobId, request)
            : Effect.fail(
                new AddJobError({ jobId, originalError: Option.none() }),
              )) as unknown as BackgroundJobs;
        const messageId = yield* send({
          toMemberId: FABIA_MEMBER_ID,
          content: MENTION_CONTENT,
        }).pipe(
          Effect.provide(DmExtrasSchedulingLive),
          Effect.provideService(BackgroundJobs, refuseAllButAgentTurn),
        );

        expect(yield* db.memberChatMessage.findUnique({ where: { id: messageId } })).not.toBeNull();
        expect(yield* jobsNamed(SEARCH_SYNC_JOB)).toEqual([]);
        expect(yield* jobsNamed(STRUCTURE_JOB)).toEqual([]);
        expect(yield* quietWindowCount(STRUCTURE_JOB)).toBe(1);
        expect(yield* quietWindowCount(PAIR_MEMORY_JOB)).toBe(0);
        expect(yield* jobsNamed(DM_AGENT_TURN_JOB)).toEqual([
          expect.objectContaining({ payload: { messageId } }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] message.edit and message.delete DM extras hooks", () => {
  beforeEach(() => {
    flag.enabled = true;
  });

  it.effect(
    "re-syncs search and advances structuring without extracting pair memories after an edit",
    Effect.fn(
      function* () {
        const messageId = yield* sendWithoutHooks();

        yield* runMutator(messageServerMutators.edit, {
          args: { id: messageId, content: textDocument("Friday, not Thursday") },
          ctx: BRUNO_CTX,
        });

        expect(yield* jobsNamed(SEARCH_SYNC_JOB)).toEqual([
          expect.objectContaining({ payload: { messageId } }),
        ]);
        expect(yield* jobsNamed(STRUCTURE_JOB)).toEqual([windowJob]);
        expect(yield* jobsNamed(PAIR_MEMORY_JOB)).toEqual([]);
        expect(yield* jobsNamed(DM_REFERENCES_JOB)).toEqual([
          expect.objectContaining({ payload: { messageId } }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "wakes Reintersect when an edit adds the mention",
    Effect.fn(
      function* () {
        const messageId = yield* sendWithoutHooks();

        yield* editMessage(messageId, MENTION_CONTENT);

        expect(yield* jobsNamed(DM_AGENT_TURN_JOB)).toEqual([
          expect.objectContaining({ payload: { messageId }, idempotencyKey: messageId }),
        ]);
        expect(yield* capturedEvents("dm_agent_mentioned")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({ message_id: messageId, trigger: "edit" }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "starts nothing new when an edit keeps the mention",
    Effect.fn(
      function* () {
        const messageId = yield* send({ toMemberId: FABIA_MEMBER_ID, content: MENTION_CONTENT });

        yield* editMessage(messageId, MENTION_AGAIN);

        expect(yield* jobsNamed(DM_AGENT_TURN_JOB)).toHaveLength(1);
        expect(yield* capturedEvents("dm_agent_mentioned")).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "reuses the message's own turn key when a removed mention comes back",
    Effect.fn(
      function* () {
        const messageId = yield* send({ toMemberId: FABIA_MEMBER_ID, content: MENTION_CONTENT });

        yield* editMessage(messageId, FOLLOW_UP_CONTENT);
        yield* editMessage(messageId, MENTION_AGAIN);

        const keys = Array.map(yield* jobsNamed(DM_AGENT_TURN_JOB), (job) => job.idempotencyKey);

        expect(Array.dedupe(keys)).toEqual([messageId]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "re-syncs search after a delete",
    Effect.fn(
      function* () {
        const messageId = yield* sendWithoutHooks();

        yield* runMutator(messageServerMutators.delete, {
          args: { id: messageId },
          ctx: BRUNO_CTX,
        });

        expect(yield* jobsNamed(SEARCH_SYNC_JOB)).toEqual([
          expect.objectContaining({ payload: { messageId } }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
