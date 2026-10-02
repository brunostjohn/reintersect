import type {
  AgentSystemEventPayload,
  ConversationType,
  ModelProvider,
} from "@reintersect/database";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { clampSortPath, createUlid } from "@reintersect/database/ulid";
import { Clock, Effect } from "effect";

export interface SeedHarnessConversationOptions {
  readonly conversationId: string;
  readonly conversationType: ConversationType;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
}

export const seedHarnessConversation = Effect.fn("test.seedHarnessConversation")(function* ({
  conversationId,
  conversationType,
  modelProvider,
  modelId,
}: SeedHarnessConversationOptions) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Harness conversation",
      conversationType,
      modelProvider,
      modelId,
    },
  });
});

const nextSortPath = (conversationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const last = yield* db.memberAgentConversationEvent.findFirst({
      where: { conversationId, parentId: null },
      orderBy: { sortPath: "desc" },
      select: { sortPath: true },
    });

    return clampSortPath({
      candidate: createUlid(now),
      lastSortPath: last?.sortPath ?? null,
      nowMs: now,
    });
  });

export interface AppendUserMessageOptions {
  readonly conversationId: string;
  readonly text: string;
  readonly authorId?: string;
}

export const appendUserMessage = Effect.fn("test.appendUserMessage")(function* ({
  conversationId,
  text,
  authorId = BRUNO_MEMBER_ID,
}: AppendUserMessageOptions) {
  const db = yield* PrismaService;

  const userMessageId = createId();
  const sortPath = yield* nextSortPath(conversationId);

  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: userMessageId,
      conversationId,
      authorId,
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text }] }],
      },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: sortPath, conversationId, sortPath, userMessageId },
  });

  return sortPath;
});

export interface AppendSystemEventOptions {
  readonly conversationId: string;
  readonly kind: string;
  readonly data: AgentSystemEventPayload;
}

export const appendSystemEvent = Effect.fn("test.appendSystemEvent")(function* ({
  conversationId,
  kind,
  data,
}: AppendSystemEventOptions) {
  const db = yield* PrismaService;

  const sortPath = yield* nextSortPath(conversationId);
  const systemEvent = yield* db.memberAgentConversationSystemEvent.create({
    data: { conversationId, kind, data },
  });

  yield* db.memberAgentConversationEvent.create({
    data: { id: sortPath, conversationId, sortPath, systemEventId: systemEvent.id },
  });

  return sortPath;
});
