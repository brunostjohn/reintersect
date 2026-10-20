import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import {
  BRUNO_MEMBER_ID,
  brunoContext,
  createAllDbsLayer,
  seedConversation,
} from "@reintersect/zero/test";
import { Effect } from "effect";
import { assert } from "vitest";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { ReadConversationLive } from "./readConversation";

const CREATED_AT = new Date("2026-09-01T10:00:00.000Z");
const ids = ["reader-01", "reader-02", "reader-03", "reader-04", "reader-05", "reader-06"];

const seedMessages = Effect.gen(function* () {
  const db = yield* PrismaService;
  const conversationId = yield* seedConversation({
    memberId: BRUNO_MEMBER_ID,
    lastMessageAt: CREATED_AT,
  });
  yield* Effect.forEach(ids, (id, index) =>
    index % 2 === 0
      ? db.memberAgentConversationUserMessage
          .create({
            data: {
              id,
              conversationId,
              authorId: BRUNO_MEMBER_ID,
              createdAt: CREATED_AT,
              content: {
                type: "doc",
                content: [{ type: "paragraph", content: [{ type: "text", text: id }] }],
              },
            },
          })
          .pipe(Effect.asVoid)
      : db.memberAgentConversationAssistantMessage
          .create({
            data: {
              id,
              conversationId,
              createdAt: CREATED_AT,
              message: { id, role: "assistant", parts: [] },
            },
          })
          .pipe(Effect.asVoid),
  );
  return conversationId;
});

const dependencies = <A, E, R>(program: Effect.Effect<A, E, R>) =>
  program.pipe(
    Effect.provide([createAllDbsLayer({ seed: true }), MemorySchedulingNoop]),
    Effect.provideService(CurrentUser, brunoContext),
    Effect.provideService(AnalyticsService, {
      forSubject: () => ({ capture: () => Effect.void }),
    } as never),
  );

describe("ReadConversation agent database pagination", () => {
  it.effect("pages mixed roles at tied timestamps without gaps and centers near the end", () =>
    Effect.gen(function* () {
      const conversationId = yield* seedMessages;
      const first = yield* ReadConversationLive({
        conversationId,
        position: { kind: "start" },
        limit: 2,
      });
      expect(first.messageCount).toBe(6);
      expect(first.messages.map(({ id }) => id)).toEqual(ids.slice(0, 2));
      assert(first.next);
      const second = yield* ReadConversationLive({
        conversationId,
        position: first.next,
        limit: 2,
      });
      expect(second.messages.map(({ id }) => id)).toEqual(ids.slice(2, 4));
      assert(second.next);
      const third = yield* ReadConversationLive({
        conversationId,
        position: second.next,
        limit: 2,
      });
      expect(third.messages.map(({ id }) => id)).toEqual(ids.slice(4));
      expect(third.next).toBeNull();
      assert(third.previous);
      const previous = yield* ReadConversationLive({
        conversationId,
        position: third.previous,
        limit: 2,
      });
      expect(previous.messages.map(({ id }) => id)).toEqual(ids.slice(2, 4));
      const latest = yield* ReadConversationLive({
        conversationId,
        position: { kind: "latest" },
        limit: 2,
      });
      expect(latest.messages.map(({ id }) => id)).toEqual(ids.slice(4));
      const around = yield* ReadConversationLive({
        conversationId,
        position: { kind: "around", messageId: "agent_reader-06" },
        limit: 3,
      });
      expect(around.messages.map(({ id }) => id)).toEqual(ids.slice(3));
      expect(around.next).toBeNull();
      const before = yield* ReadConversationLive({
        conversationId,
        position: { kind: "before", messageId: ids[0] },
        limit: 2,
      });
      expect(before.messages).toEqual([]);
      expect(before.previous).toBeNull();
      expect(before.next).toEqual({ kind: "start" });
      const after = yield* ReadConversationLive({
        conversationId,
        position: { kind: "after", messageId: ids[5] },
        limit: 2,
      });
      expect(after.messages).toEqual([]);
      expect(after.next).toBeNull();
      expect(after.previous).toEqual({ kind: "latest" });
      const other = yield* seedConversation({
        memberId: BRUNO_MEMBER_ID,
        lastMessageAt: CREATED_AT,
      });
      const error = yield* ReadConversationLive({
        conversationId: other,
        position: { kind: "around", messageId: ids[0] },
      }).pipe(Effect.flip);
      expect(error._tag).toBe("InvalidConversationMessageCursorError");
    }).pipe(dependencies),
  );

  it.effect(
    "returns uploaded tray attachments for both roles and excludes pending or deleted files",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedMessages;
        yield* Effect.forEach(["Uploaded", "Pending", "Deleted"] as const, (status, position) =>
          Effect.forEach(["person", "agent"] as const, (role) =>
            db.fileUpload.create({
              data: {
                id: `reader-${role}-${status}`,
                memberId: BRUNO_MEMBER_ID,
                agentConversationId: conversationId,
                fileName: `${role}.png`,
                mimeType: "image/png",
                fileSize: 42,
                bucket: "test",
                objectUrl: "test",
                status,
                agentConversationAttachment: {
                  create: {
                    position,
                    ...(role === "person"
                      ? { userMessageId: ids[0] }
                      : { assistantMessageId: ids[1] }),
                  },
                },
              },
            }),
          ),
        );
        const page = yield* ReadConversationLive({
          conversationId,
          position: { kind: "start" },
          limit: 2,
        });
        expect(page.messages.map(({ role, attachments }) => ({ role, attachments }))).toEqual([
          {
            role: "person",
            attachments: [
              {
                assetId: "reader-person-Uploaded",
                fileName: "person.png",
                mediaCategory: "image",
                fileSize: 42,
              },
            ],
          },
          {
            role: "agent",
            attachments: [
              {
                assetId: "reader-agent-Uploaded",
                fileName: "agent.png",
                mediaCategory: "image",
                fileSize: 42,
              },
            ],
          },
        ]);
      }).pipe(dependencies),
  );
});
