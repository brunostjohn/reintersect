import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  ModelProvider,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  runZQL,
} from "#__test__/index";
import { type StartDmAgentRunArgsSchema, startDmAgentRun } from "#mutations/index";
import { aiQueries } from "#queries/ai";

type RunArgs = typeof StartDmAgentRunArgsSchema.Type;

const AT = Date.UTC(2026, 9, 12, 9);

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
      content: text("@Reintersect go through the launch notes and write them up"),
      createdAt: new Date(AT),
    },
  });

  return message.id;
});

const runArgs = (directMessageId: string, overrides: Partial<RunArgs> = {}): RunArgs => ({
  conversationId: createId(),
  directMessageId,
  partnerMemberId: FABIA_MEMBER_ID,
  title: "Write up the launch notes",
  ownerParticipantId: createId(),
  partnerParticipantId: createId(),
  shareId: createId(),
  request: {
    messageId: createId(),
    eventId: createUlid(AT),
    content: text("Write up the launch notes."),
  },
  answer: { messageId: createId(), eventId: createUlid(AT + 1) },
  startedAt: AT,
  conversationType: "reintersect",
  modelProvider: ModelProvider.AnthropicClaudeCode,
  modelId: "claude-opus-5-5",
  ...overrides,
});

const start = (args: RunArgs) => runMutator(startDmAgentRun, { args, ctx: BRUNO_CTX });

const previewFor = (ctx: typeof BRUNO_CTX, id: string) =>
  runZQL(aiQueries.executionPreview.fn({ args: { id }, ctx }));

describe("[zero.system] startDmAgentRun", () => {
  it.effect(
    "starts a run chat owned by the asker and shared with the other person only",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const sourceId = yield* seedDm({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });
        const args = runArgs(sourceId);

        yield* start(args);

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: args.conversationId },
          include: {
            state: true,
            participants: { orderBy: { memberId: "asc" } },
            sharedWithMembers: true,
            sharedWithCircles: true,
            userMessages: true,
            assistantMessages: true,
          },
        });

        expect(conversation).toMatchObject({
          memberId: BRUNO_MEMBER_ID,
          purpose: "execute",
          conversationType: "reintersect",
          initiatedFromPostId: null,
          initiatedFromDirectMessageId: sourceId,
          title: "Write up the launch notes",
          state: {
            generationRequestedById: BRUNO_MEMBER_ID,
            hasError: false,
            eventCount: 2,
            messageCount: 2,
          },
        });
        expect(conversation.participants.map(({ memberId }) => memberId).sort()).toStrictEqual(
          [BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort(),
        );
        expect(conversation.sharedWithMembers).toMatchObject([
          { memberId: FABIA_MEMBER_ID, permission: "readWrite", grantedById: BRUNO_MEMBER_ID },
        ]);
        expect(conversation.sharedWithCircles).toStrictEqual([]);
        expect(conversation.userMessages).toMatchObject([
          { id: args.request.messageId, authorId: BRUNO_MEMBER_ID },
        ]);
        expect(conversation.assistantMessages).toMatchObject([{ id: args.answer.messageId }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "shows the run to the two people and to nobody else",
    Effect.fn(
      function* () {
        const sourceId = yield* seedDm({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });
        const args = runArgs(sourceId);

        yield* start(args);

        const forBruno = yield* previewFor(BRUNO_CTX, args.conversationId);
        const forFabia = yield* previewFor(FABIA_CTX, args.conversationId);
        const forAustin = yield* previewFor(AUSTIN_CTX, args.conversationId);

        expect(forBruno).toMatchObject({
          id: args.conversationId,
          initiatedFromDirectMessageId: sourceId,
          initiatedFromPostId: null,
        });
        expect(forFabia).toMatchObject({ id: args.conversationId });
        expect(forAustin).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "starts the run once for a repeated id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const sourceId = yield* seedDm({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });
        const args = runArgs(sourceId);

        yield* start(args);
        yield* start({ ...args, shareId: createId(), ownerParticipantId: createId() });

        expect(
          yield* db.memberAgentConversationParticipant.count({
            where: { conversationId: args.conversationId },
          }),
        ).toBe(2);
        expect(
          yield* db.sharedMemberToMemberAgentConversation.count({
            where: { conversationId: args.conversationId },
          }),
        ).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a message from another direct conversation, and a run with oneself",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const otherPairMessageId = yield* seedDm({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: AUSTIN_MEMBER_ID,
        });
        const wrongPair = runArgs(otherPairMessageId);
        const alone = runArgs(otherPairMessageId, { partnerMemberId: BRUNO_MEMBER_ID });

        const outside = yield* start(wrongPair).pipe(Effect.exit);
        const self = yield* start(alone).pipe(Effect.exit);

        expect(Exit.isFailure(outside)).toBe(true);
        expect(Exit.isFailure(self)).toBe(true);
        expect(
          yield* db.memberAgentConversation.count({
            where: { id: { in: [wrongPair.conversationId, alone.conversationId] } },
          }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
