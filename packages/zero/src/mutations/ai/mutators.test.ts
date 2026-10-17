import type { Prisma } from "@reintersect/database";
import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  COMPACTION_SYSTEM_EVENT_KIND,
  type ConversationType,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  TRANSCRIPT_FOOTER_ANCHOR,
  transcriptChildId,
  transcriptChildSortPath,
  transcriptRows,
} from "@reintersect/database/agentTranscript";
import { toPrismaSegmentCreate } from "@reintersect/database/agentTranscript/prisma";
import { buildSortPath, createUlid } from "@reintersect/database/ulid";
import { Array, Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import { GenerationInProgressException, NotAllowedException } from "#effect/errors";
import { aiClientMutators, GENERATION_REQUEST_STALE_MS } from "#mutations/index";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const SEEDED_LAST_MESSAGE_AT = new Date("2026-01-01T00:00:00.000Z");

const seedConversation = Effect.fn("test.seedConversation")(function* (memberId: string) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
      lastMessageAt: SEEDED_LAST_MESSAGE_AT,
      state: { create: {} },
    },
  });

  return id;
});

const readTurnState = Effect.fn("test.readTurnState")(function* (conversationId: string) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationState.findUniqueOrThrow({
    where: { id: conversationId },
  });
});

const setTurnState = Effect.fn("test.setTurnState")(function* (
  conversationId: string,
  data: Prisma.MemberAgentConversationStateUpdateInput,
) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationState.update({ where: { id: conversationId }, data });
});

const seedTurn = Effect.fn("test.seedTurn")(function* (memberId: string) {
  const db = yield* PrismaService;
  const conversationId = createId();
  const userMessageId = createId();
  const assistantMessageId = createId();
  const userEventId = createUlid(Date.now());
  const assistantEventId = createUlid(Date.now() + 1);

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
      state: { create: { eventCount: 2, messageCount: 2 } },
    },
  });

  yield* db.memberAgentConversationUserMessage.create({
    data: { id: userMessageId, conversationId, authorId: memberId, content: validParagraphContent },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: userEventId, conversationId, sortPath: userEventId, userMessageId },
  });

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId,
      message: { id: assistantMessageId, role: "assistant", parts: [] },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: assistantEventId,
      conversationId,
      sortPath: assistantEventId,
      assistantMessageId,
    },
  });

  return { assistantEventId, assistantMessageId, conversationId, userEventId, userMessageId };
});

const TURN_PARTS = [
  { type: "step-start", startedAt: 1000 },
  { type: "reasoning", state: "done", text: "**Checking the inbox**" },
  { type: "text", state: "done", text: "Done." },
] as unknown[] as TranscriptPart[];

interface SeededTurn {
  readonly conversationId: string;
  readonly assistantEventId: string;
  readonly assistantMessageId: string;
}

const seedTurnTranscript = Effect.fn("test.seedTurnTranscript")(function* ({
  conversationId,
  assistantEventId,
  assistantMessageId,
}: SeededTurn) {
  const db = yield* PrismaService;
  const rows = transcriptRows({
    conversationId,
    parentEvent: { id: assistantEventId, sortPath: assistantEventId },
    message: { id: assistantMessageId, parts: TURN_PARTS },
    settled: true,
  });

  yield* db.memberAgentConversationAssistantSegment.createMany({
    data: Array.map(rows.segments, toPrismaSegmentCreate),
  });
  yield* db.memberAgentConversationEvent.createMany({ data: rows.events });
  yield* db.memberAgentConversationAssistantItem.createMany({ data: rows.items });
  yield* db.memberAgentConversationAssistantItemDetail.createMany({ data: rows.details });

  return rows;
});

const transcriptRowCount = Effect.fn("test.transcriptRowCount")(function* ({
  conversationId,
  assistantEventId,
  assistantMessageId,
}: SeededTurn) {
  const db = yield* PrismaService;

  const counts = yield* Effect.all([
    db.memberAgentConversationAssistantSegment.count({ where: { assistantMessageId } }),
    db.memberAgentConversationAssistantItem.count({ where: { assistantMessageId } }),
    db.memberAgentConversationAssistantItemDetail.count({ where: { conversationId } }),
    db.memberAgentConversationEvent.count({ where: { parentId: assistantEventId } }),
  ]);

  return Array.reduce(counts, 0, (total, count) => total + count);
});

interface SeedCompactionOptions {
  readonly conversationId: string;
  readonly sortPath: string;
  readonly data: { status: "pending" } | { status: "done"; summary: string; durationMs: number };
}

const seedCompaction = Effect.fn("test.seedCompaction")(function* ({
  conversationId,
  sortPath,
  data,
}: SeedCompactionOptions) {
  const db = yield* PrismaService;
  const systemEventId = createId();

  yield* db.memberAgentConversationSystemEvent.create({
    data: { id: systemEventId, conversationId, kind: COMPACTION_SYSTEM_EVENT_KIND, data },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: createUlid(Date.now()), conversationId, sortPath, systemEventId },
  });

  return systemEventId;
});

const doneCompaction = { status: "done", summary: "Earlier turns.", durationMs: 1200 } as const;

const compactedAfterFailure = Exit.fail(
  new NotAllowedException({ message: "Context was compacted after this message." }),
);

const startGenerationArgs = (conversationId: string) => ({
  conversationId,
  streamId: createId(),
  eventId: createUlid(Date.now()),
  assistantMessageId: createId(),
  assistantEventId: createUlid(Date.now() + 1),
  startedAt: Date.now() + 2500,
  modelProvider: "OpenAICodex" as const,
  modelId: "gpt-5.5",
  userMessage: { id: createId(), content: validParagraphContent },
});

describe("[zero.client] ai.continueGeneration", () => {
  it.effect(
    "stages a continuation of the trailing reply and clears the error flag",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* setTurnState(turn.conversationId, { hasError: true });

        const result = yield* runMutator(aiClientMutators.continueGeneration, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            streamId: createId(),
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const state = yield* readTurnState(turn.conversationId);

        expect(state.generationRequestedAt).not.toBeNull();
        expect(state.generationRequestedById).toBe(BRUNO_MEMBER_ID);
        expect(state.hasError).toBe(false);

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: turn.conversationId },
        });

        expect(events).toHaveLength(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to continue while a generation is running",
    Effect.fn(
      function* () {
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* setTurnState(turn.conversationId, { ongoingStreamId: "stream-owned-by-the-job" });

        const result = yield* runMutator(aiClientMutators.continueGeneration, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            streamId: createId(),
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new GenerationInProgressException({
              message: "A generation is already running for this conversation.",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to continue a reply that something else already followed",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);
        const laterMessageId = createId();
        const laterEventId = createUlid(Date.now() + 5000);

        yield* db.memberAgentConversationUserMessage.create({
          data: {
            id: laterMessageId,
            conversationId: turn.conversationId,
            authorId: BRUNO_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        yield* db.memberAgentConversationEvent.create({
          data: {
            id: laterEventId,
            conversationId: turn.conversationId,
            sortPath: laterEventId,
            userMessageId: laterMessageId,
          },
        });

        const result = yield* runMutator(aiClientMutators.continueGeneration, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            streamId: createId(),
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Only the latest reply can be continued." }),
          ),
        );

        const state = yield* readTurnState(turn.conversationId);

        expect(state.generationRequestedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "treats the reply as latest even though its own segment events sort after it",
    Effect.fn(
      function* () {
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);
        const rows = yield* seedTurnTranscript(turn);

        expect(Array.every(rows.events, ({ sortPath }) => sortPath > turn.assistantEventId)).toBe(
          true,
        );

        const result = yield* runMutator(aiClientMutators.continueGeneration, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            streamId: createId(),
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] ai turn rewrite mutators", () => {
  it.effect(
    "drops the assistant turn and its transcript rows so the next run regenerates it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* seedTurnTranscript(turn);

        const result = yield* runMutator(aiClientMutators.regenerateAssistantMessage, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: turn.conversationId },
          orderBy: { sortPath: "asc" },
        });

        expect(events.map(({ id }) => id)).toStrictEqual([turn.userEventId]);
        expect(yield* transcriptRowCount(turn)).toBe(0);

        const assistantMessage = yield* db.memberAgentConversationAssistantMessage.findFirst({
          where: { id: turn.assistantMessageId },
        });

        expect(assistantMessage).toBeNull();

        const state = yield* readTurnState(turn.conversationId);

        expect(state.eventCount).toBe(1);
        expect(state.messageCount).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to regenerate while a generation is streaming into the turn",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* setTurnState(turn.conversationId, { ongoingStreamId: "stream-owned-by-the-job" });

        const result = yield* runMutator(aiClientMutators.regenerateAssistantMessage, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new GenerationInProgressException({
              message: "A generation is already running for this conversation.",
            }),
          ),
        );

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: turn.conversationId },
        });

        expect(events).toHaveLength(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to regenerate inside another member's conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.regenerateAssistantMessage, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
          },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: turn.conversationId },
        });

        expect(events).toHaveLength(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to regenerate once a checkpoint has been appended to the tail",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* seedCompaction({
          conversationId: turn.conversationId,
          sortPath: buildSortPath(turn.assistantEventId, createUlid(Date.now())),
          data: doneCompaction,
        });

        const result = yield* runMutator(aiClientMutators.regenerateAssistantMessage, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(compactedAfterFailure);

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: turn.conversationId },
        });

        expect(events).toHaveLength(3);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to regenerate when a checkpoint splits the prompt from its reply",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* seedCompaction({
          conversationId: turn.conversationId,
          sortPath: buildSortPath(turn.userEventId, createUlid(Date.now())),
          data: doneCompaction,
        });

        const result = yield* runMutator(aiClientMutators.regenerateAssistantMessage, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(compactedAfterFailure);

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: turn.conversationId },
        });

        expect(events).toHaveLength(3);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "still regenerates when the only checkpoint never finished",
    Effect.fn(
      function* () {
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* seedCompaction({
          conversationId: turn.conversationId,
          sortPath: buildSortPath(turn.assistantEventId, createUlid(Date.now())),
          data: { status: "pending" },
        });

        const result = yield* runMutator(aiClientMutators.regenerateAssistantMessage, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to edit a prompt that a checkpoint has already summarised past",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* seedCompaction({
          conversationId: turn.conversationId,
          sortPath: buildSortPath(turn.assistantEventId, createUlid(Date.now())),
          data: doneCompaction,
        });

        const result = yield* runMutator(aiClientMutators.editUserMessage, {
          args: {
            conversationId: turn.conversationId,
            userMessageId: turn.userMessageId,
            content: validParagraphContent,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(compactedAfterFailure);

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: turn.conversationId },
        });

        expect(events).toHaveLength(3);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rewrites the user message and drops everything after it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* seedTurnTranscript(turn);

        const content = {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Reworded" }] }],
        };

        const result = yield* runMutator(aiClientMutators.editUserMessage, {
          args: { conversationId: turn.conversationId, userMessageId: turn.userMessageId, content },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const userMessage = yield* db.memberAgentConversationUserMessage
          .findFirst({ where: { id: turn.userMessageId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(userMessage.content).toStrictEqual(content);

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: turn.conversationId },
        });

        expect(events.map(({ id }) => id)).toStrictEqual([turn.userEventId]);
        expect(yield* transcriptRowCount(turn)).toBe(0);

        const assistantMessage = yield* db.memberAgentConversationAssistantMessage.findFirst({
          where: { id: turn.assistantMessageId },
        });

        expect(assistantMessage).toBeNull();

        const state = yield* readTurnState(turn.conversationId);

        expect(state.eventCount).toBe(1);
        expect(state.messageCount).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to edit a message while a generation is streaming into the turn",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* setTurnState(turn.conversationId, { ongoingStreamId: "stream-owned-by-the-job" });

        const result = yield* runMutator(aiClientMutators.editUserMessage, {
          args: {
            conversationId: turn.conversationId,
            userMessageId: turn.userMessageId,
            content: validParagraphContent,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new GenerationInProgressException({
              message: "A generation is already running for this conversation.",
            }),
          ),
        );

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: turn.conversationId },
        });

        expect(events).toHaveLength(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to edit a message in another member's conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.editUserMessage, {
          args: {
            conversationId: turn.conversationId,
            userMessageId: turn.userMessageId,
            content: validParagraphContent,
          },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: turn.conversationId },
        });

        expect(events).toHaveLength(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] ai message feedback mutators", () => {
  it.effect(
    "records a vote and then attaches a reason without losing when it was cast",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);
        const feedbackId = createId();

        yield* runMutator(aiClientMutators.setMessageFeedback, {
          args: {
            id: feedbackId,
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            rating: "Down",
            reason: null,
          },
          ctx: brunoContext,
        });

        const cast = yield* db.memberAgentConversationMessageFeedback
          .findFirst({ where: { id: feedbackId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(cast.rating).toBe("Down");
        expect(cast.reason).toBeNull();
        expect(cast.memberId).toBe(BRUNO_MEMBER_ID);

        yield* runMutator(aiClientMutators.setMessageFeedback, {
          args: {
            id: feedbackId,
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            rating: "Down",
            reason: "It ignored half the question",
          },
          ctx: brunoContext,
        });

        const explained = yield* db.memberAgentConversationMessageFeedback
          .findFirst({ where: { id: feedbackId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(explained.reason).toBe("It ignored half the question");
        expect(explained.createdAt).toStrictEqual(cast.createdAt);

        const all = yield* db.memberAgentConversationMessageFeedback.findMany({
          where: { assistantMessageId: turn.assistantMessageId },
        });

        expect(all).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "revotes from a second device onto the existing feedback row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);
        const firstDeviceFeedbackId = createId();

        yield* runMutator(aiClientMutators.setMessageFeedback, {
          args: {
            id: firstDeviceFeedbackId,
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            rating: "Down",
            reason: null,
          },
          ctx: brunoContext,
        });

        const secondDevice = yield* runMutator(aiClientMutators.setMessageFeedback, {
          args: {
            id: createId(),
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            rating: "Up",
            reason: null,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(secondDevice).toStrictEqual(Exit.succeed(undefined));

        const all = yield* db.memberAgentConversationMessageFeedback.findMany({
          where: { assistantMessageId: turn.assistantMessageId },
        });

        expect(all).toHaveLength(1);
        expect(all[0]?.id).toBe(firstDeviceFeedbackId);
        expect(all[0]?.rating).toBe("Up");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to vote on a message in another member's conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.setMessageFeedback, {
          args: {
            id: createId(),
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            rating: "Up",
            reason: null,
          },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const all = yield* db.memberAgentConversationMessageFeedback.findMany({
          where: { assistantMessageId: turn.assistantMessageId },
        });

        expect(all).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "clears only the caller's own vote",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);
        const feedbackId = createId();

        yield* runMutator(aiClientMutators.setMessageFeedback, {
          args: {
            id: feedbackId,
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            rating: "Up",
            reason: null,
          },
          ctx: brunoContext,
        });

        const stolen = yield* runMutator(aiClientMutators.clearMessageFeedback, {
          args: { id: feedbackId },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(stolen).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const cleared = yield* runMutator(aiClientMutators.clearMessageFeedback, {
          args: { id: feedbackId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(cleared).toStrictEqual(Exit.succeed(undefined));

        const remaining = yield* db.memberAgentConversationMessageFeedback.findFirst({
          where: { id: feedbackId },
        });

        expect(remaining).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "takes the vote with the message when the turn is regenerated",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);
        const feedbackId = createId();

        yield* runMutator(aiClientMutators.setMessageFeedback, {
          args: {
            id: feedbackId,
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            rating: "Down",
            reason: "wrong",
          },
          ctx: brunoContext,
        });

        yield* runMutator(aiClientMutators.regenerateAssistantMessage, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
          },
          ctx: brunoContext,
        });

        const remaining = yield* db.memberAgentConversationMessageFeedback.findFirst({
          where: { id: feedbackId },
        });

        expect(remaining).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] ai conversation mutators", () => {
  it.effect(
    "creates a conversation owned by the caller",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        const result = yield* runMutator(aiClientMutators.createConversation, {
          args: { id, modelProvider: "OpenAICodex", modelId: "gpt-5.5", reasoningEffort: "low" },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.memberId).toBe(BRUNO_MEMBER_ID);
        expect(conversation.title).toBe("New Chat");
        expect(conversation.conversationType).toBe("reintersect");
        expect(conversation.modelProvider).toBe("OpenAICodex");
        expect(conversation.modelId).toBe("gpt-5.5");
        expect(conversation.reasoningEffort).toBe("low");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves an existing conversation untouched on a replayed create",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const args = { id, modelProvider: "OpenAICodex" as const, modelId: "gpt-5.5" };

        yield* runMutator(aiClientMutators.createConversation, { args, ctx: brunoContext });
        yield* db.memberAgentConversation.update({
          where: { id },
          data: { title: "Named by the model" },
        });
        yield* setTurnState(id, { eventCount: 4, messageCount: 4 });

        const replay = yield* runMutator(aiClientMutators.createConversation, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(replay).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id }, include: { state: true } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.title).toBe("Named by the model");
        expect(conversation.state).toMatchObject({ eventCount: 4, messageCount: 4 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "stages uncopied attachments on a first send and preserves their ids on replay",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = createId();
        const args = {
          ...startGenerationArgs(conversationId),
          attachmentIds: [createId(), createId()],
        };
        const files = args.attachmentIds.map((id, position) => ({
          id,
          fileName: `attachment-${position}.png`,
          mimeType: "image/png",
          fileSize: position + 1,
          memberId: BRUNO_MEMBER_ID,
          locationId: args.userMessage.id,
          bucket: "attachments",
          objectUrl: `unfinished/${REINTERSECT_ORG_ID}/${conversationId}/${args.userMessage.id}/${id}.png`,
          status: "Uploaded" as const,
          agentAttachmentSource: "Drop" as const,
        }));
        yield* db.fileUpload.createMany({ data: files });

        yield* runMutator(aiClientMutators.startGeneration, { args, ctx: brunoContext });
        yield* runMutator(aiClientMutators.startGeneration, { args, ctx: brunoContext });

        const relations = yield* db.memberAgentConversationAttachment.findMany({
          where: { userMessageId: args.userMessage.id },
          orderBy: { position: "asc" },
          include: { fileUpload: true },
        });

        expect(
          relations.map(({ id, fileUploadId, position, fileUpload }) => ({
            id,
            fileUploadId,
            position,
            objectUrl: fileUpload.objectUrl,
          })),
        ).toStrictEqual(
          files.map((file, position) => ({
            id: file.id,
            fileUploadId: file.id,
            position,
            objectUrl: file.objectUrl,
          })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "stages the whole optimistic turn including the assistant placeholder",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const args = startGenerationArgs(conversationId);

        const result = yield* runMutator(aiClientMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id: conversationId }, include: { state: true } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.state?.ongoingStreamId).toBeNull();
        expect(conversation.state?.generationRequestedAt).not.toBeNull();
        expect(conversation.state?.hasError).toBe(false);
        expect(conversation.state?.eventCount).toBe(2);
        expect(conversation.state?.messageCount).toBe(2);
        expect(conversation.modelProvider).toBe("OpenAICodex");
        expect(conversation.modelId).toBe("gpt-5.5");
        expect(conversation.lastMessageAt).toStrictEqual(SEEDED_LAST_MESSAGE_AT);

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId, parentId: null },
          orderBy: { sortPath: "asc" },
          include: { userMessage: true, assistantMessage: true },
        });

        expect(events.map(({ id }) => id)).toStrictEqual([args.eventId, args.assistantEventId]);
        expect(events[0]?.userMessageId).toBe(args.userMessage.id);
        expect(events[0]?.userMessage?.content).toStrictEqual(validParagraphContent);
        expect(events[1]?.assistantMessageId).toBe(args.assistantMessageId);
        expect(events[1]?.assistantMessage?.message).toStrictEqual({
          id: args.assistantMessageId,
          role: "assistant",
          parts: [],
          metadata: { timing: { startedAt: args.startedAt, steps: [] } },
        });
        expect(events[1]?.assistantMessage).toMatchObject({
          schemaVersion: 2,
          persistedSteps: 0,
          persistedParts: 0,
          completedAt: null,
          transcriptSummary: { partCount: 0, stepCount: 0, pendingClientTools: [] },
        });

        const segments = yield* db.memberAgentConversationAssistantSegment.findMany({
          where: { assistantMessageId: args.assistantMessageId },
          orderBy: { anchor: "asc" },
          include: { event: true },
        });
        const childOf = (anchor: number) => ({
          id: transcriptChildId({
            parentId: args.assistantEventId,
            messageId: args.assistantMessageId,
            anchor,
          }),
          sortPath: transcriptChildSortPath({
            parentSortPath: args.assistantEventId,
            messageId: args.assistantMessageId,
            anchor,
          }),
        });

        expect(
          segments.map(({ id, anchor, kind, complete, event }) => ({
            id,
            anchor,
            kind,
            complete,
            event: event && {
              id: event.id,
              parentId: event.parentId,
              sortPath: event.sortPath,
              assistantSegmentId: event.assistantSegmentId,
            },
          })),
        ).toStrictEqual([
          {
            id: childOf(0).id,
            anchor: 0,
            kind: "chain",
            complete: false,
            event: {
              ...childOf(0),
              parentId: args.assistantEventId,
              assistantSegmentId: childOf(0).id,
            },
          },
          {
            id: childOf(TRANSCRIPT_FOOTER_ANCHOR).id,
            anchor: TRANSCRIPT_FOOTER_ANCHOR,
            kind: "footer",
            complete: true,
            event: {
              ...childOf(TRANSCRIPT_FOOTER_ANCHOR),
              parentId: args.assistantEventId,
              assistantSegmentId: childOf(TRANSCRIPT_FOOTER_ANCHOR).id,
            },
          },
        ]);
        expect(segments[0]?.summary).toMatchObject({
          complete: false,
          startedAt: args.startedAt,
          itemCount: 0,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "creates the conversation itself for a first send",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = createId();
        const args = startGenerationArgs(conversationId);

        const result = yield* runMutator(aiClientMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id: conversationId }, include: { state: true } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.memberId).toBe(BRUNO_MEMBER_ID);
        expect(conversation.title).toBe("New Chat");
        expect(conversation.conversationType).toBe("reintersect");
        expect(conversation.legacyGenerationRequestedAt).toBeNull();
        expect(conversation.state?.generationRequestedAt).not.toBeNull();
        expect(conversation.state?.generationRequestedById).toBe(BRUNO_MEMBER_ID);
        expect(conversation.state?.eventCount).toBe(2);
        expect(conversation.state?.messageCount).toBe(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "re-applies idempotently over rows the generation job already wrote",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = createId();
        const args = startGenerationArgs(conversationId);

        yield* runMutator(aiClientMutators.startGeneration, {
          args,
          ctx: brunoContext,
        });

        const replay = yield* runMutator(aiClientMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(replay).toStrictEqual(Exit.succeed(undefined));

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId, parentId: null },
          orderBy: { sortPath: "asc" },
        });

        expect(events.map(({ id }) => id)).toStrictEqual([args.eventId, args.assistantEventId]);
        expect(
          yield* db.memberAgentConversationAssistantSegment.count({
            where: { assistantMessageId: args.assistantMessageId },
          }),
        ).toBe(2);

        const state = yield* readTurnState(conversationId);

        expect(state.eventCount).toBe(2);
        expect(state.messageCount).toBe(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a send while a generation is already pending",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* setTurnState(conversationId, { generationRequestedAt: new Date() });

        const result = yield* runMutator(aiClientMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new GenerationInProgressException({
              message: "A generation is already running for this conversation.",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "treats a stale pending generation as dead and sends anyway",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* setTurnState(conversationId, {
          generationRequestedAt: new Date(Date.now() - GENERATION_REQUEST_STALE_MS - 1000),
        });

        const result = yield* runMutator(aiClientMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves the conversation row alone on a send that changes nothing it owns",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const settledAt = new Date("2026-01-02T00:00:00.000Z");

        yield* db.memberAgentConversation.update({
          where: { id: conversationId },
          data: { modelProvider: "OpenAICodex", modelId: "gpt-5.5", updatedAt: settledAt },
        });

        const result = yield* runMutator(aiClientMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
          include: { state: true },
        });

        expect(conversation.updatedAt).toStrictEqual(settledAt);
        expect(conversation.lastMessageAt).toStrictEqual(SEEDED_LAST_MESSAGE_AT);
        expect(conversation.state).toMatchObject({
          generationRequestedById: BRUNO_MEMBER_ID,
          eventCount: 2,
          messageCount: 2,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "brings an archived conversation back on send without moving its sort key",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* db.memberAgentConversation.update({
          where: { id: conversationId },
          data: { modelProvider: "OpenAICodex", modelId: "gpt-5.5", archivedAt: new Date() },
        });

        yield* runMutator(aiClientMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        });

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
        });

        expect(conversation.archivedAt).toBeNull();
        expect(conversation.lastMessageAt).toStrictEqual(SEEDED_LAST_MESSAGE_AT);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "moves a conversation that predates its state row onto one when it sends",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = createId();

        yield* db.memberAgentConversation.create({
          data: {
            id: conversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "Legacy chat",
            lastMessageAt: SEEDED_LAST_MESSAGE_AT,
            legacyEventCount: 6,
            legacyMessageCount: 6,
            legacyHasError: true,
          },
        });

        const result = yield* runMutator(aiClientMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
          include: { state: true },
        });

        expect(conversation.state).toMatchObject({
          generationRequestedById: BRUNO_MEMBER_ID,
          hasError: false,
          eventCount: 8,
          messageCount: 8,
        });
        expect(conversation.legacyHasError).toBe(false);
        expect(conversation.legacyGenerationRequestedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a send while a turn that predates the state row is still streaming",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = createId();

        yield* db.memberAgentConversation.create({
          data: {
            id: conversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "Legacy running chat",
            legacyOngoingStreamId: "stream-owned-by-the-job",
          },
        });

        const result = yield* runMutator(aiClientMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new GenerationInProgressException({
              message: "A generation is already running for this conversation.",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "does not touch or shadow another member's conversation",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "This conversation belongs to another member." }),
          ),
        );

        const state = yield* readTurnState(conversationId);

        expect(state.generationRequestedAt).toBeNull();
        expect(state.ongoingStreamId).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "renames a conversation the caller owns",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.conversationTitle, {
          args: { id, title: "Renamed" },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.title).toBe("Renamed");
        expect(conversation.lastMessageAt).toStrictEqual(SEEDED_LAST_MESSAGE_AT);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to rename a conversation belonging to another member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.conversationTitle, {
          args: { id, title: "Stolen" },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.title).toBe("New Chat");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a read-write grantee set the model on a shared conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* db.sharedMemberToMemberAgentConversation.create({
          data: {
            id: createId(),
            memberId: FABIA_MEMBER_ID,
            conversationId: id,
            permission: "readWrite",
            grantedById: BRUNO_MEMBER_ID,
          },
        });

        yield* runMutator(aiClientMutators.setConversationModel, {
          args: { id, modelProvider: "AnthropicClaudeCode", modelId: "claude-opus-4" },
          ctx: fabiaContext,
        });

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.modelId).toBe("claude-opus-4");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "sets the model and the reasoning effort on an owned conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* runMutator(aiClientMutators.setConversationModel, {
          args: { id, modelProvider: "AnthropicClaudeCode", modelId: "claude-opus-4" },
          ctx: brunoContext,
        });
        yield* runMutator(aiClientMutators.setConversationReasoningEffort, {
          args: { id, reasoningEffort: "high" },
          ctx: brunoContext,
        });

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.modelProvider).toBe("AnthropicClaudeCode");
        expect(conversation.modelId).toBe("claude-opus-4");
        expect(conversation.reasoningEffort).toBe("high");
        expect(conversation.lastMessageAt).toStrictEqual(SEEDED_LAST_MESSAGE_AT);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the model mutation alive when the conversation has not replicated yet",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        const model = yield* runMutator(aiClientMutators.setConversationModel, {
          args: { id, modelProvider: "AnthropicClaudeCode", modelId: "claude-opus-4" },
          ctx: fabiaContext,
        }).pipe(Effect.exit);
        const effort = yield* runMutator(aiClientMutators.setConversationReasoningEffort, {
          args: { id, reasoningEffort: "high" },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(model).toStrictEqual(Exit.succeed(undefined));
        expect(effort).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.memberAgentConversation.findFirst({ where: { id } })).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses the model on a replicated conversation the member cannot write",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.setConversationModel, {
          args: { id, modelProvider: "AnthropicClaudeCode", modelId: "claude-opus-4" },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.modelId).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "stamps markedUnreadAt and keeps the watermark when the owner marks a conversation unread",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const lastReadAt = Date.now();

        yield* runMutator(aiClientMutators.markConversationRead, {
          args: { conversationId, readStateId: createId(), lastReadAt },
          ctx: brunoContext,
        });

        const result = yield* runMutator(aiClientMutators.markConversationUnread, {
          args: { conversationId, readStateId: createId() },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const reads = yield* db.memberAgentConversationRead.findMany({ where: { conversationId } });

        expect(reads).toHaveLength(1);
        expect(reads[0]?.markedUnreadAt).not.toBeNull();
        expect(reads[0]?.lastReadAt).toStrictEqual(new Date(lastReadAt));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "creates a marked-unread read row when none exists",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const readStateId = createId();

        const result = yield* runMutator(aiClientMutators.markConversationUnread, {
          args: { conversationId, readStateId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const reads = yield* db.memberAgentConversationRead.findMany({ where: { conversationId } });

        expect(reads).toHaveLength(1);
        expect(reads[0]?.id).toBe(readStateId);
        expect(reads[0]?.markedUnreadAt).not.toBeNull();
        expect(reads[0]?.lastReadAt).toStrictEqual(new Date(0));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "marking read clears a manual unread even when the watermark is current",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const lastReadAt = Date.now();

        yield* runMutator(aiClientMutators.markConversationRead, {
          args: { conversationId, readStateId: createId(), lastReadAt },
          ctx: brunoContext,
        });
        yield* runMutator(aiClientMutators.markConversationUnread, {
          args: { conversationId, readStateId: createId() },
          ctx: brunoContext,
        });
        yield* runMutator(aiClientMutators.markConversationRead, {
          args: { conversationId, readStateId: createId(), lastReadAt },
          ctx: brunoContext,
        });

        const reads = yield* db.memberAgentConversationRead.findMany({ where: { conversationId } });

        expect(reads).toHaveLength(1);
        expect(reads[0]?.markedUnreadAt).toBeNull();
        expect(reads[0]?.lastReadAt).toStrictEqual(new Date(lastReadAt));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "ignores marking a conversation belonging to another member unread without writing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* runMutator(aiClientMutators.markConversationRead, {
          args: { conversationId, readStateId: createId(), lastReadAt: Date.now() },
          ctx: brunoContext,
        });

        const result = yield* runMutator(aiClientMutators.markConversationUnread, {
          args: { conversationId, readStateId: createId() },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const reads = yield* db.memberAgentConversationRead.findMany({ where: { conversationId } });

        expect(reads).toHaveLength(1);
        expect(reads[0]?.memberId).toBe(BRUNO_MEMBER_ID);
        expect(reads[0]?.markedUnreadAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "ignores a read mark that arrives after the circle share granting access is gone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const shareId = createId();
        const firstReadAt = Date.now();

        yield* db.sharedCircleToMemberAgentConversation.create({
          data: {
            id: shareId,
            teamId: FRENS_TEAM_ID,
            conversationId,
            permission: "read",
            grantedById: BRUNO_MEMBER_ID,
          },
        });
        yield* runMutator(aiClientMutators.markConversationRead, {
          args: { conversationId, readStateId: createId(), lastReadAt: firstReadAt },
          ctx: austinContext,
        });
        yield* db.sharedCircleToMemberAgentConversation.delete({ where: { id: shareId } });

        const result = yield* runMutator(aiClientMutators.markConversationRead, {
          args: { conversationId, readStateId: createId(), lastReadAt: firstReadAt + 1000 },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const reads = yield* db.memberAgentConversationRead.findMany({ where: { conversationId } });

        expect(reads).toHaveLength(1);
        expect(reads[0]?.memberId).toBe(AUSTIN_MEMBER_ID);
        expect(reads[0]?.lastReadAt).toStrictEqual(new Date(firstReadAt));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "ignores read marks for a deleted conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* db.memberAgentConversation.update({
          where: { id: conversationId },
          data: { deletedAt: new Date() },
        });

        const read = yield* runMutator(aiClientMutators.markConversationRead, {
          args: { conversationId, readStateId: createId(), lastReadAt: Date.now() },
          ctx: brunoContext,
        }).pipe(Effect.exit);
        const unread = yield* runMutator(aiClientMutators.markConversationUnread, {
          args: { conversationId, readStateId: createId() },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(read).toStrictEqual(Exit.succeed(undefined));
        expect(unread).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.memberAgentConversationRead.findMany({ where: { conversationId } }),
        ).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] ai mute mutators", () => {
  it.effect(
    "mutes idempotently and unmutes for the owner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* runMutator(aiClientMutators.muteConversation, {
          args: { conversationId, muteId: createId() },
          ctx: brunoContext,
        });
        yield* runMutator(aiClientMutators.muteConversation, {
          args: { conversationId, muteId: createId() },
          ctx: brunoContext,
        });

        const muted = yield* db.memberAgentConversationMute.findMany({
          where: { conversationId },
        });

        expect(muted).toHaveLength(1);
        expect(muted[0]?.memberId).toBe(BRUNO_MEMBER_ID);

        yield* runMutator(aiClientMutators.unmuteConversation, {
          args: { conversationId },
          ctx: brunoContext,
        });
        yield* runMutator(aiClientMutators.unmuteConversation, {
          args: { conversationId },
          ctx: brunoContext,
        });

        const cleared = yield* db.memberAgentConversationMute.findMany({
          where: { conversationId },
        });

        expect(cleared).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a grantee mute a conversation shared with them",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* db.sharedMemberToMemberAgentConversation.create({
          data: {
            id: createId(),
            memberId: FABIA_MEMBER_ID,
            conversationId,
            permission: "read",
            grantedById: BRUNO_MEMBER_ID,
          },
        });

        const result = yield* runMutator(aiClientMutators.muteConversation, {
          args: { conversationId, muteId: createId() },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const muted = yield* db.memberAgentConversationMute.findMany({
          where: { conversationId },
        });

        expect(muted[0]?.memberId).toBe(FABIA_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "ignores muting a conversation the caller cannot access without writing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.muteConversation, {
          args: { conversationId, muteId: createId() },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const muted = yield* db.memberAgentConversationMute.findMany({
          where: { conversationId },
        });

        expect(muted).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "ignores unmuting once the grant to a muted conversation is gone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const shareId = createId();

        yield* db.sharedMemberToMemberAgentConversation.create({
          data: {
            id: shareId,
            memberId: FABIA_MEMBER_ID,
            conversationId,
            permission: "read",
            grantedById: BRUNO_MEMBER_ID,
          },
        });
        yield* runMutator(aiClientMutators.muteConversation, {
          args: { conversationId, muteId: createId() },
          ctx: fabiaContext,
        });
        yield* db.sharedMemberToMemberAgentConversation.delete({ where: { id: shareId } });

        const result = yield* runMutator(aiClientMutators.unmuteConversation, {
          args: { conversationId },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const muted = yield* db.memberAgentConversationMute.findMany({
          where: { conversationId },
        });

        expect(muted).toHaveLength(1);
        expect(muted[0]?.memberId).toBe(FABIA_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("ai.deleteConversation", () => {
  it.effect(
    "soft-deletes a conversation the caller owns",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.deleteConversation, {
          args: { id },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.deletedAt).not.toBeNull();
        expect(conversation.lastMessageAt).toStrictEqual(SEEDED_LAST_MESSAGE_AT);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to delete a conversation belonging to another member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiClientMutators.deleteConversation, {
          args: { id },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.deletedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to delete a conversation that is already deleted",
    Effect.fn(
      function* () {
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* runMutator(aiClientMutators.deleteConversation, {
          args: { id },
          ctx: brunoContext,
        });
        const result = yield* runMutator(aiClientMutators.deleteConversation, {
          args: { id },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const grantShare = Effect.fn("test.grantShare")(function* (options: {
  conversationId: string;
  memberId: string;
  permission?: "read" | "readWrite";
}) {
  const db = yield* PrismaService;

  yield* db.sharedMemberToMemberAgentConversation.create({
    data: {
      id: createId(),
      conversationId: options.conversationId,
      memberId: options.memberId,
      permission: options.permission ?? "readWrite",
      grantedById: BRUNO_MEMBER_ID,
    },
  });
});

const conversationArchivedAt = Effect.fn("test.conversationArchivedAt")(function* (id: string) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation
    .findFirst({ where: { id } })
    .pipe(Effect.andThen(Option.fromNullable));

  return conversation.archivedAt;
});

describe("[zero.client] ai archive mutators", () => {
  it.effect(
    "archives and unarchives a conversation the caller owns",
    Effect.fn(
      function* () {
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* runMutator(aiClientMutators.archiveConversation, {
          args: { id },
          ctx: brunoContext,
        });

        expect(yield* conversationArchivedAt(id)).not.toBeNull();

        yield* runMutator(aiClientMutators.unarchiveConversation, {
          args: { id },
          ctx: brunoContext,
        });

        expect(yield* conversationArchivedAt(id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to archive or unarchive a conversation shared with the caller",
    Effect.fn(
      function* () {
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* grantShare({ conversationId: id, memberId: FABIA_MEMBER_ID });

        const archive = yield* runMutator(aiClientMutators.archiveConversation, {
          args: { id },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        yield* runMutator(aiClientMutators.archiveConversation, {
          args: { id },
          ctx: brunoContext,
        });

        const unarchive = yield* runMutator(aiClientMutators.unarchiveConversation, {
          args: { id },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(archive).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(unarchive).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* conversationArchivedAt(id)).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves unarchiving to the server when the conversation is not replicated locally",
    Effect.fn(
      function* () {
        const result = yield* runMutator(aiClientMutators.unarchiveConversation, {
          args: { id: createId() },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "deletes an archived conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* runMutator(aiClientMutators.archiveConversation, {
          args: { id },
          ctx: brunoContext,
        });
        yield* runMutator(aiClientMutators.deleteConversation, { args: { id }, ctx: brunoContext });

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.deletedAt).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "brings an archived conversation back when anyone sends to it",
    Effect.fn(
      function* () {
        const owned = yield* seedConversation(BRUNO_MEMBER_ID);
        const shared = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* grantShare({ conversationId: shared, memberId: FABIA_MEMBER_ID });
        yield* runMutator(aiClientMutators.archiveConversation, {
          args: { id: owned },
          ctx: brunoContext,
        });
        yield* runMutator(aiClientMutators.archiveConversation, {
          args: { id: shared },
          ctx: brunoContext,
        });

        yield* runMutator(aiClientMutators.startGeneration, {
          args: startGenerationArgs(owned),
          ctx: brunoContext,
        });
        yield* runMutator(aiClientMutators.startGeneration, {
          args: { ...startGenerationArgs(shared), participantId: createId() },
          ctx: fabiaContext,
        });

        expect(yield* conversationArchivedAt(owned)).toBeNull();
        expect(yield* conversationArchivedAt(shared)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const SEEDED_PARTICIPATION_AT = new Date("2026-01-01T00:00:00.000Z");

const seedParticipant = Effect.fn("test.seedParticipant")(function* (options: {
  conversationId: string;
  memberId: string;
  sharedAt?: Date;
  sharedReplyAt?: Date;
}) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationParticipant.create({
    data: {
      id: createId(),
      conversationId: options.conversationId,
      memberId: options.memberId,
      lastParticipatedAt: SEEDED_PARTICIPATION_AT,
      sharedAt: options.sharedAt ?? null,
      sharedReplyAt: options.sharedReplyAt ?? null,
    },
  });
});

const participantRow = Effect.fn("test.participantRow")(function* (options: {
  conversationId: string;
  memberId: string;
}) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationParticipant
    .findFirst({ where: options })
    .pipe(Effect.andThen(Option.fromNullable));
});

const participationAt = Effect.fn("test.participationAt")(function* (options: {
  conversationId: string;
  memberId: string;
}) {
  const participant = yield* participantRow(options);

  return participant.lastParticipatedAt.getTime();
});

describe("[zero.client] shared conversations move up once you have replied", () => {
  it.effect(
    "leaves a silent share-created row alone when another person sends",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* seedParticipant({ conversationId, memberId: BRUNO_MEMBER_ID });
        yield* grantShare({ conversationId, memberId: FABIA_MEMBER_ID });
        yield* seedParticipant({
          conversationId,
          memberId: FABIA_MEMBER_ID,
          sharedAt: SEEDED_PARTICIPATION_AT,
        });
        yield* grantShare({ conversationId, memberId: AUSTIN_MEMBER_ID });
        yield* seedParticipant({
          conversationId,
          memberId: AUSTIN_MEMBER_ID,
          sharedAt: SEEDED_PARTICIPATION_AT,
        });

        yield* runMutator(aiClientMutators.startGeneration, {
          args: { ...startGenerationArgs(conversationId), participantId: createId() },
          ctx: austinContext,
        });

        expect(yield* participationAt({ conversationId, memberId: BRUNO_MEMBER_ID })).toStrictEqual(
          SEEDED_PARTICIPATION_AT.getTime(),
        );
        expect(yield* participationAt({ conversationId, memberId: FABIA_MEMBER_ID })).toStrictEqual(
          SEEDED_PARTICIPATION_AT.getTime(),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "stamps the reply on the sender's own share-created row and raises it",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* seedParticipant({ conversationId, memberId: BRUNO_MEMBER_ID });
        yield* grantShare({ conversationId, memberId: AUSTIN_MEMBER_ID });
        yield* seedParticipant({
          conversationId,
          memberId: AUSTIN_MEMBER_ID,
          sharedAt: SEEDED_PARTICIPATION_AT,
        });

        yield* runMutator(aiClientMutators.startGeneration, {
          args: { ...startGenerationArgs(conversationId), participantId: createId() },
          ctx: austinContext,
        });

        const replier = yield* participantRow({ conversationId, memberId: AUSTIN_MEMBER_ID });

        expect(replier.sharedAt?.getTime()).toStrictEqual(SEEDED_PARTICIPATION_AT.getTime());
        expect(replier.sharedReplyAt?.getTime()).toBeGreaterThan(SEEDED_PARTICIPATION_AT.getTime());
        expect(replier.lastParticipatedAt.getTime()).toStrictEqual(
          replier.sharedReplyAt?.getTime(),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the reply stamp from the first send on a later one",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const repliedAt = new Date("2026-01-02T00:00:00.000Z");

        yield* seedParticipant({ conversationId, memberId: BRUNO_MEMBER_ID });
        yield* grantShare({ conversationId, memberId: AUSTIN_MEMBER_ID });
        yield* seedParticipant({
          conversationId,
          memberId: AUSTIN_MEMBER_ID,
          sharedAt: SEEDED_PARTICIPATION_AT,
          sharedReplyAt: repliedAt,
        });

        yield* runMutator(aiClientMutators.startGeneration, {
          args: { ...startGenerationArgs(conversationId), participantId: createId() },
          ctx: austinContext,
        });

        const replier = yield* participantRow({ conversationId, memberId: AUSTIN_MEMBER_ID });

        expect(replier.sharedReplyAt?.getTime()).toStrictEqual(repliedAt.getTime());
        expect(replier.lastParticipatedAt.getTime()).toBeGreaterThan(repliedAt.getTime());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "raises an opted-in row when another person sends",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* seedParticipant({ conversationId, memberId: BRUNO_MEMBER_ID });
        yield* grantShare({ conversationId, memberId: FABIA_MEMBER_ID });
        yield* seedParticipant({
          conversationId,
          memberId: FABIA_MEMBER_ID,
          sharedAt: SEEDED_PARTICIPATION_AT,
          sharedReplyAt: SEEDED_PARTICIPATION_AT,
        });
        yield* grantShare({ conversationId, memberId: AUSTIN_MEMBER_ID });
        yield* seedParticipant({
          conversationId,
          memberId: AUSTIN_MEMBER_ID,
          sharedAt: SEEDED_PARTICIPATION_AT,
        });

        yield* runMutator(aiClientMutators.startGeneration, {
          args: { ...startGenerationArgs(conversationId), participantId: createId() },
          ctx: austinContext,
        });

        expect(
          yield* participationAt({ conversationId, memberId: FABIA_MEMBER_ID }),
        ).toBeGreaterThan(SEEDED_PARTICIPATION_AT.getTime());
        expect(yield* participationAt({ conversationId, memberId: BRUNO_MEMBER_ID })).toStrictEqual(
          SEEDED_PARTICIPATION_AT.getTime(),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "raises an opted-in row when a person queues a message and leaves a silent one alone",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* seedParticipant({ conversationId, memberId: BRUNO_MEMBER_ID });
        yield* grantShare({ conversationId, memberId: FABIA_MEMBER_ID });
        yield* seedParticipant({
          conversationId,
          memberId: FABIA_MEMBER_ID,
          sharedAt: SEEDED_PARTICIPATION_AT,
          sharedReplyAt: SEEDED_PARTICIPATION_AT,
        });
        yield* grantShare({ conversationId, memberId: AUSTIN_MEMBER_ID });
        yield* seedParticipant({
          conversationId,
          memberId: AUSTIN_MEMBER_ID,
          sharedAt: SEEDED_PARTICIPATION_AT,
        });

        yield* runMutator(aiClientMutators.enqueueMessage, {
          args: {
            conversationId,
            id: createId(),
            content: validParagraphContent,
            position: "a1",
          },
          ctx: brunoContext,
        });

        expect(
          yield* participationAt({ conversationId, memberId: FABIA_MEMBER_ID }),
        ).toBeGreaterThan(SEEDED_PARTICIPATION_AT.getTime());
        expect(
          yield* participationAt({ conversationId, memberId: AUSTIN_MEMBER_ID }),
        ).toStrictEqual(SEEDED_PARTICIPATION_AT.getTime());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "stamps the reply when a shared member queues their first message",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* seedParticipant({ conversationId, memberId: BRUNO_MEMBER_ID });
        yield* grantShare({ conversationId, memberId: AUSTIN_MEMBER_ID });
        yield* seedParticipant({
          conversationId,
          memberId: AUSTIN_MEMBER_ID,
          sharedAt: SEEDED_PARTICIPATION_AT,
        });

        yield* runMutator(aiClientMutators.enqueueMessage, {
          args: {
            conversationId,
            id: createId(),
            content: validParagraphContent,
            position: "a1",
          },
          ctx: austinContext,
        });

        const replier = yield* participantRow({ conversationId, memberId: AUSTIN_MEMBER_ID });

        expect(replier.sharedReplyAt?.getTime()).toBeGreaterThan(SEEDED_PARTICIPATION_AT.getTime());
        expect(replier.lastParticipatedAt.getTime()).toStrictEqual(
          replier.sharedReplyAt?.getTime(),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves every row alone when only the agent wrote",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* seedParticipant({ conversationId: turn.conversationId, memberId: BRUNO_MEMBER_ID });
        yield* grantShare({ conversationId: turn.conversationId, memberId: FABIA_MEMBER_ID });
        yield* seedParticipant({
          conversationId: turn.conversationId,
          memberId: FABIA_MEMBER_ID,
          sharedAt: SEEDED_PARTICIPATION_AT,
          sharedReplyAt: SEEDED_PARTICIPATION_AT,
        });

        yield* db.memberAgentConversation.update({
          where: { id: turn.conversationId },
          data: { lastRespondedAt: new Date(), lastRespondedById: BRUNO_MEMBER_ID },
        });

        expect(
          yield* participationAt({
            conversationId: turn.conversationId,
            memberId: FABIA_MEMBER_ID,
          }),
        ).toStrictEqual(SEEDED_PARTICIPATION_AT.getTime());
        expect(
          yield* participationAt({
            conversationId: turn.conversationId,
            memberId: BRUNO_MEMBER_ID,
          }),
        ).toStrictEqual(SEEDED_PARTICIPATION_AT.getTime());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] ai sharing send path", () => {
  it.effect(
    "lets a grantee send, records participation, and flips the multi-participant flag",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const participantId = createId();

        yield* grantShare({ conversationId, memberId: FABIA_MEMBER_ID });

        const result = yield* runMutator(aiClientMutators.startGeneration, {
          args: { ...startGenerationArgs(conversationId), participantId },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id: conversationId }, include: { state: true } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.hasMultipleParticipants).toBe(true);
        expect(conversation.state?.generationRequestedById).toBe(FABIA_MEMBER_ID);

        const participant = yield* db.memberAgentConversationParticipant.findFirst({
          where: { conversationId, memberId: FABIA_MEMBER_ID },
        });

        expect(participant?.id).toBe(participantId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the flag false for owner sends and bumps participation on repeat sends",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const participantId = createId();

        yield* runMutator(aiClientMutators.startGeneration, {
          args: { ...startGenerationArgs(conversationId), participantId },
          ctx: brunoContext,
        });

        const first = yield* db.memberAgentConversationParticipant
          .findFirst({ where: { conversationId, memberId: BRUNO_MEMBER_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        yield* setTurnState(conversationId, { generationRequestedAt: null });
        yield* runMutator(aiClientMutators.startGeneration, {
          args: { ...startGenerationArgs(conversationId), participantId: createId() },
          ctx: brunoContext,
        });

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id: conversationId }, include: { state: true } })
          .pipe(Effect.andThen(Option.fromNullable));
        const second = yield* db.memberAgentConversationParticipant
          .findFirst({ where: { conversationId, memberId: BRUNO_MEMBER_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.hasMultipleParticipants).toBe(false);
        expect(conversation.state?.generationRequestedById).toBe(BRUNO_MEMBER_ID);
        expect(conversation.state?.eventCount).toBe(4);
        expect(conversation.lastMessageAt).toStrictEqual(SEEDED_LAST_MESSAGE_AT);
        expect(second.id).toBe(first.id);
        expect(second.lastParticipatedAt.getTime()).toBeGreaterThanOrEqual(
          first.lastParticipatedAt.getTime(),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects sends from non-grantees and read-tier grantees",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* grantShare({
          conversationId,
          memberId: FABIA_MEMBER_ID,
          permission: "read",
        });

        const readTier = yield* runMutator(aiClientMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: fabiaContext,
        }).pipe(Effect.exit);
        const bystander = yield* runMutator(aiClientMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: austinContext,
        }).pipe(Effect.exit);

        const rejection = Exit.fail(
          new NotAllowedException({ message: "You don't have access to this conversation." }),
        );

        expect(readTier).toStrictEqual(rejection);
        expect(bystander).toStrictEqual(rejection);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "restricts edits to the author",
    Effect.fn(
      function* () {
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* grantShare({ conversationId: turn.conversationId, memberId: FABIA_MEMBER_ID });

        const result = yield* runMutator(aiClientMutators.editUserMessage, {
          args: {
            conversationId: turn.conversationId,
            userMessageId: turn.userMessageId,
            content: validParagraphContent,
          },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Only the author can edit this message." })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "blocks rewrites once another participant replied after the target",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);
        const fabiaMessageId = createId();
        const fabiaEventId = createUlid(Date.now() + 60_000);

        yield* grantShare({ conversationId: turn.conversationId, memberId: FABIA_MEMBER_ID });
        yield* db.memberAgentConversationUserMessage.create({
          data: {
            id: fabiaMessageId,
            conversationId: turn.conversationId,
            authorId: FABIA_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        yield* db.memberAgentConversationEvent.create({
          data: {
            id: fabiaEventId,
            conversationId: turn.conversationId,
            sortPath: fabiaEventId,
            userMessageId: fabiaMessageId,
          },
        });

        const blockedEdit = yield* runMutator(aiClientMutators.editUserMessage, {
          args: {
            conversationId: turn.conversationId,
            userMessageId: turn.userMessageId,
            content: validParagraphContent,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);
        const blockedRegenerate = yield* runMutator(aiClientMutators.regenerateAssistantMessage, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);
        const ownTailEdit = yield* runMutator(aiClientMutators.editUserMessage, {
          args: {
            conversationId: turn.conversationId,
            userMessageId: fabiaMessageId,
            content: validParagraphContent,
          },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        const rejection = Exit.fail(
          new NotAllowedException({
            message: "Another participant has replied after this message.",
          }),
        );

        expect(blockedEdit).toStrictEqual(rejection);
        expect(blockedRegenerate).toStrictEqual(rejection);
        expect(ownTailEdit).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps rename and delete owner-only under sharing",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* grantShare({ conversationId, memberId: FABIA_MEMBER_ID });

        const rename = yield* runMutator(aiClientMutators.conversationTitle, {
          args: { id: conversationId, title: "Fabia's title" },
          ctx: fabiaContext,
        }).pipe(Effect.exit);
        const remove = yield* runMutator(aiClientMutators.deleteConversation, {
          args: { id: conversationId },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(rename).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(remove).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const lockAgent = Effect.fn("test.lockAgent")(function* (
  conversationId: string,
  conversationType: ConversationType,
) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.update({
    where: { id: conversationId },
    data: { conversationType },
  });
});

const notAllowed = (message: string) => ({ _tag: "NotAllowedException", message });

describe("[zero.client] ai agent lock", () => {
  it.effect(
    "records the requested agent on a created conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        const result = yield* runMutator(aiClientMutators.createConversation, {
          args: {
            id,
            conversationType: "claudeCode",
            modelProvider: "AnthropicClaudeCode",
            modelId: "claude-opus-4",
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id },
        });

        expect(conversation.conversationType).toBe("claudeCode");
        expect(conversation.modelProvider).toBe("AnthropicClaudeCode");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to create a harness conversation on another provider's model",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        const failure = yield* runMutator(aiClientMutators.createConversation, {
          args: {
            id,
            conversationType: "codex",
            modelProvider: "AnthropicClaudeCode",
            modelId: "claude-opus-4",
          },
          ctx: brunoContext,
        }).pipe(Effect.flip);

        expect(failure).toMatchObject(
          notAllowed("A codex conversation cannot run AnthropicClaudeCode models."),
        );
        expect(yield* db.memberAgentConversation.findUnique({ where: { id } })).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "records the requested agent on a first send",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = createId();

        const result = yield* runMutator(aiClientMutators.startGeneration, {
          args: { ...startGenerationArgs(conversationId), conversationType: "codex" },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
        });

        expect(conversation.conversationType).toBe("codex");
        expect(conversation.modelProvider).toBe("OpenAICodex");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a first send whose model the requested agent cannot run",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = createId();

        const failure = yield* runMutator(aiClientMutators.startGeneration, {
          args: { ...startGenerationArgs(conversationId), conversationType: "claudeCode" },
          ctx: brunoContext,
        }).pipe(Effect.flip);

        expect(failure).toMatchObject(
          notAllowed("A claudeCode conversation cannot run OpenAICodex models."),
        );
        expect(
          yield* db.memberAgentConversation.findUnique({ where: { id: conversationId } }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a Claude Code conversation locked to its agent and provider on later sends",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* lockAgent(conversationId, "claudeCode");

        const openAiModel = yield* runMutator(aiClientMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        }).pipe(Effect.flip);
        const otherAgent = yield* runMutator(aiClientMutators.startGeneration, {
          args: {
            ...startGenerationArgs(conversationId),
            conversationType: "codex",
            modelProvider: "AnthropicClaudeCode",
            modelId: "claude-opus-4",
          },
          ctx: brunoContext,
        }).pipe(Effect.flip);
        const anthropicModel = yield* runMutator(aiClientMutators.startGeneration, {
          args: {
            ...startGenerationArgs(conversationId),
            conversationType: "claudeCode",
            modelProvider: "AnthropicClaudeCode",
            modelId: "claude-opus-4",
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(openAiModel).toMatchObject(
          notAllowed("A claudeCode conversation cannot run OpenAICodex models."),
        );
        expect(otherAgent).toMatchObject(
          notAllowed("This conversation is locked to claudeCode and cannot switch to codex."),
        );
        expect(anthropicModel).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
          include: { state: true },
        });

        expect(conversation.conversationType).toBe("claudeCode");
        expect(conversation.modelProvider).toBe("AnthropicClaudeCode");
        expect(conversation.state?.eventCount).toBe(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a Reintersect conversation switch providers freely",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        const send = yield* runMutator(aiClientMutators.startGeneration, {
          args: {
            ...startGenerationArgs(conversationId),
            modelProvider: "AnthropicClaudeCode",
            modelId: "claude-opus-4",
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);
        const toOpenAi = yield* runMutator(aiClientMutators.setConversationModel, {
          args: { id: conversationId, modelProvider: "OpenAICodex", modelId: "gpt-5.5" },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(send).toStrictEqual(Exit.succeed(undefined));
        expect(toOpenAi).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
        });

        expect(conversation.conversationType).toBe("reintersect");
        expect(conversation.modelProvider).toBe("OpenAICodex");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to set a model the locked agent cannot run",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* lockAgent(id, "codex");

        const refused = yield* runMutator(aiClientMutators.setConversationModel, {
          args: { id, modelProvider: "AnthropicClaudeCode", modelId: "claude-opus-4" },
          ctx: brunoContext,
        }).pipe(Effect.flip);
        const allowed = yield* runMutator(aiClientMutators.setConversationModel, {
          args: { id, modelProvider: "OpenAICodex", modelId: "gpt-5.5" },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(refused).toMatchObject(
          notAllowed("A codex conversation cannot run AnthropicClaudeCode models."),
        );
        expect(allowed).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id },
        });

        expect(conversation.modelProvider).toBe("OpenAICodex");
        expect(conversation.modelId).toBe("gpt-5.5");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to regenerate or edit in a harness conversation but still continues the turn",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn(BRUNO_MEMBER_ID);

        yield* lockAgent(turn.conversationId, "claudeCode");

        const regenerate = yield* runMutator(aiClientMutators.regenerateAssistantMessage, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
          },
          ctx: brunoContext,
        }).pipe(Effect.flip);
        const edit = yield* runMutator(aiClientMutators.editUserMessage, {
          args: {
            conversationId: turn.conversationId,
            userMessageId: turn.userMessageId,
            content: validParagraphContent,
          },
          ctx: brunoContext,
        }).pipe(Effect.flip);
        const resume = yield* runMutator(aiClientMutators.continueGeneration, {
          args: {
            conversationId: turn.conversationId,
            assistantMessageId: turn.assistantMessageId,
            streamId: createId(),
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(regenerate).toMatchObject(
          notAllowed("A claudeCode conversation does not support regenerate."),
        );
        expect(edit).toMatchObject(notAllowed("A claudeCode conversation does not support edit."));
        expect(resume).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.memberAgentConversationEvent.count({
            where: { conversationId: turn.conversationId },
          }),
        ).toBe(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "copies a Reintersect conversation and refuses to copy a harness one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const reintersectId = yield* seedConversation(BRUNO_MEMBER_ID);
        const codexId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* lockAgent(codexId, "codex");
        yield* setTurnState(reintersectId, { eventCount: 5, messageCount: 4, hasError: true });

        const copyArgs = (sourceConversationId: string) => ({
          sourceConversationId,
          newConversationId: createId(),
          participantId: createId(),
          readStateId: createId(),
        });
        const reintersectCopy = copyArgs(reintersectId);
        const codexCopy = copyArgs(codexId);

        const copied = yield* runMutator(aiClientMutators.copyConversation, {
          args: reintersectCopy,
          ctx: brunoContext,
        }).pipe(Effect.exit);
        const refused = yield* runMutator(aiClientMutators.copyConversation, {
          args: codexCopy,
          ctx: brunoContext,
        }).pipe(Effect.flip);

        expect(copied).toStrictEqual(Exit.succeed(undefined));
        expect(refused).toMatchObject(notAllowed("A codex conversation does not support copy."));

        const copy = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: reintersectCopy.newConversationId },
          include: { state: true },
        });

        expect(copy.conversationType).toBe("reintersect");
        expect(copy.copiedFromId).toBe(reintersectId);
        expect(copy.state).toMatchObject({ eventCount: 5, messageCount: 4, hasError: false });
        expect(
          yield* db.memberAgentConversation.findUnique({
            where: { id: codexCopy.newConversationId },
          }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
