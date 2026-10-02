import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Array, Effect } from "effect";
import { createAllDbsLayer } from "#__test__/index";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { agentTaskOutput, agentTaskParts } from "#routes/chatTaskChunks";

const TEST_LAYER = createAllDbsLayer({ seed: true });

const OUTPUT_CHUNKS = 40;

const paidAs = (memberId: string, userId: string) =>
  new Paid({
    paid: true,
    org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
    member: {
      id: memberId,
      role: "member",
      userId,
      organizationId: REINTERSECT_ORG_ID,
      createdAt: new Date(0),
    },
    session: { userId, activeOrganizationId: REINTERSECT_ORG_ID },
    user: { id: userId, email: `${userId}@example.com` },
  });

const OWNER = paidAs(BRUNO_MEMBER_ID, BRUNO_USER_ID);
const SHARED_READER = paidAs(FABIA_MEMBER_ID, FABIA_USER_ID);
const OUTSIDER = paidAs(AUSTIN_MEMBER_ID, AUSTIN_USER_ID);

const seedTask = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
      sharedWithMembers: { create: { memberId: FABIA_MEMBER_ID, permission: "read" } },
    },
    select: { id: true },
  });
  const other = yield* db.memberAgentConversation.create({
    data: { memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID },
    select: { id: true },
  });
  const task = yield* db.memberAgentConversationTask.create({
    data: {
      conversationId: conversation.id,
      toolCallId: "toolu_a",
      kind: "Subagent",
      description: "Survey the repository",
      startedAt: new Date(),
      partChunks: {
        create: Array.map(Array.range(1, 3), (cursor) => ({
          cursor,
          parts: [{ type: "text", text: `Part ${cursor}`, state: "done" }],
        })),
      },
      outputChunks: {
        create: Array.map(Array.range(1, OUTPUT_CHUNKS), (cursor) => ({
          cursor,
          stream: "Stdout" as const,
          content: `line ${cursor}\n`,
        })),
      },
    },
    select: { id: true },
  });

  return { conversationId: conversation.id, otherConversationId: other.id, taskId: task.id };
});

describe("chat task chunks", () => {
  it.effect("pages subagent parts after the cursor for the conversation's owner", () =>
    Effect.gen(function* () {
      const { conversationId, taskId } = yield* seedTask;

      const first = yield* agentTaskParts({ conversationId, taskId, afterCursor: 0 });
      const rest = yield* agentTaskParts({ conversationId, taskId, afterCursor: 1 });

      expect(first).toStrictEqual({
        chunks: [1, 2, 3].map((cursor) => ({
          cursor,
          parts: [{ type: "text", text: `Part ${cursor}`, state: "done" }],
        })),
        cursor: 3,
        hasMore: false,
      });
      expect(rest.chunks.map(({ cursor }) => cursor)).toStrictEqual([2, 3]);
      expect(rest.cursor).toBe(3);
    }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(TEST_LAYER)),
  );

  it.effect("pages command output for a member the conversation is shared with", () =>
    Effect.gen(function* () {
      const { conversationId, taskId } = yield* seedTask;

      const first = yield* agentTaskOutput({ conversationId, taskId, afterCursor: 0 });
      const second = yield* agentTaskOutput({ conversationId, taskId, afterCursor: first.cursor });
      const done = yield* agentTaskOutput({ conversationId, taskId, afterCursor: second.cursor });

      expect(first.chunks).toHaveLength(32);
      expect(first.chunks[0]).toStrictEqual({ cursor: 1, stream: "Stdout", content: "line 1\n" });
      expect(first).toMatchObject({ cursor: 32, hasMore: true });
      expect(second.chunks.map(({ cursor }) => cursor)).toStrictEqual(Array.range(33, 40));
      expect(second).toMatchObject({ cursor: 40, hasMore: false });
      expect(done).toStrictEqual({ chunks: [], cursor: 40, hasMore: false });
    }).pipe(Effect.provideService(CurrentPaid, SHARED_READER), Effect.provide(TEST_LAYER)),
  );

  it.effect("hides a task from a member who cannot read the conversation", () =>
    Effect.gen(function* () {
      const { conversationId, taskId } = yield* seedTask;

      const parts = yield* agentTaskParts({ conversationId, taskId, afterCursor: 0 }).pipe(
        Effect.flip,
      );
      const output = yield* agentTaskOutput({ conversationId, taskId, afterCursor: 0 }).pipe(
        Effect.flip,
      );

      expect(parts._tag).toBe("NotFoundError");
      expect(output._tag).toBe("NotFoundError");
    }).pipe(Effect.provideService(CurrentPaid, OUTSIDER), Effect.provide(TEST_LAYER)),
  );

  it.effect("hides a task requested through another conversation", () =>
    Effect.gen(function* () {
      const { otherConversationId, taskId } = yield* seedTask;

      const error = yield* agentTaskParts({
        conversationId: otherConversationId,
        taskId,
        afterCursor: 0,
      }).pipe(Effect.flip);

      expect(error._tag).toBe("NotFoundError");
    }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(TEST_LAYER)),
  );
});
