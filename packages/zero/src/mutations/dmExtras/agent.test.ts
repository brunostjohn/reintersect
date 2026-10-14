import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { BRUNO_CTX, createAllDbsLayer, runMutator, runTransaction } from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { type InsertDmAgentMessageArgsSchema, insertDmAgentMessage } from "#mutations/index";

type AgentArgs = typeof InsertDmAgentMessageArgsSchema.Type;

const AT = Date.UTC(2026, 9, 11, 9);

const text = (value: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

interface SeedDmOptions {
  readonly fromMemberId: string;
  readonly toMemberId: string;
}

const seedDm = Effect.fn("test.seedDm")(function* ({ fromMemberId, toMemberId }: SeedDmOptions) {
  const db = yield* PrismaService;

  const message = yield* db.memberChatMessage.create({
    data: {
      fromMemberId,
      toMemberId,
      content: text("@Reintersect when are we both free?"),
      createdAt: new Date(AT),
    },
  });

  return message.id;
});

const seedConversations = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberChatConversation.createMany({
    data: [
      {
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: FABIA_MEMBER_ID,
        unreadCount: 2,
        messageCount: 5,
        eventCount: 5,
      },
      {
        fromMemberId: FABIA_MEMBER_ID,
        toMemberId: BRUNO_MEMBER_ID,
        unreadCount: 0,
        messageCount: 5,
        eventCount: 5,
      },
    ],
  });
});

const agentArgs = (overrides: Partial<AgentArgs> = {}): AgentArgs => ({
  id: createId(),
  turnId: "turn-thursday",
  fromMemberId: BRUNO_MEMBER_ID,
  toMemberId: FABIA_MEMBER_ID,
  content: text("You are both free Thursday at 10"),
  replyToMessageId: null,
  conversationId: createId(),
  reverseConversationId: createId(),
  ...overrides,
});

const insert = (args: AgentArgs) => runMutator(insertDmAgentMessage, { args, ctx: BRUNO_CTX });

const findMessage = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.memberChatMessage.findUnique({ where: { id } }));

const conversation = (fromMemberId: string, toMemberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatConversation.findUniqueOrThrow({
      where: { fromMemberId_toMemberId: { fromMemberId, toMemberId } },
      select: { unreadCount: true, messageCount: true, eventCount: true },
    }),
  );

describe("[zero.system] insertDmAgentMessage", () => {
  it.effect(
    "writes an agent reply in the pair, counted on both sides and unread only for the partner",
    Effect.fn(
      function* () {
        const sourceId = yield* seedDm({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });
        const args = agentArgs({ replyToMessageId: sourceId });

        yield* seedConversations;
        yield* insert(args);

        expect(yield* findMessage(args.id)).toMatchObject({
          kind: "agent",
          systemData: { type: "agent", turnId: "turn-thursday" },
          replyToMessageId: sourceId,
          callId: null,
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          content: text("You are both free Thursday at 10"),
        });
        expect(yield* conversation(BRUNO_MEMBER_ID, FABIA_MEMBER_ID)).toEqual({
          unreadCount: 3,
          messageCount: 6,
          eventCount: 6,
        });
        expect(yield* conversation(FABIA_MEMBER_ID, BRUNO_MEMBER_ID)).toEqual({
          unreadCount: 0,
          messageCount: 6,
          eventCount: 6,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes the row once for a repeated id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const args = agentArgs();

        yield* seedConversations;
        yield* insert(args);

        const repeated = yield* runTransaction(
          insertDmAgentMessage.effect({ args, ctx: BRUNO_CTX }),
        );

        expect(repeated).toBe(args.id);
        expect(yield* db.memberChatMessage.count({ where: { id: args.id } })).toBe(1);
        expect(yield* conversation(BRUNO_MEMBER_ID, FABIA_MEMBER_ID)).toEqual({
          unreadCount: 3,
          messageCount: 6,
          eventCount: 6,
        });
        expect(yield* conversation(FABIA_MEMBER_ID, BRUNO_MEMBER_ID)).toEqual({
          unreadCount: 0,
          messageCount: 6,
          eventCount: 6,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a pair of one person",
    Effect.fn(
      function* () {
        const args = agentArgs({ toMemberId: BRUNO_MEMBER_ID });

        const result = yield* insert(args).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Reintersect answers between two people" })),
        );
        expect(yield* findMessage(args.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a reply to a message from another pair",
    Effect.fn(
      function* () {
        const elsewhere = yield* seedDm({
          fromMemberId: AUSTIN_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });
        const args = agentArgs({ replyToMessageId: elsewhere });

        const result = yield* insert(args).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* findMessage(args.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
