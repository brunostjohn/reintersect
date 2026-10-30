import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, HashSet, Option, Order } from "effect";
import { isChatMode } from "#chatImport/chatMode";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { runImportFollowUps } from "#chatImport/structure/complete";
import { STRUCTURE_WEEK, STRUCTURE_WINDOW } from "#chatImport/structure/constants";
import { loadStructureScope } from "#chatImport/structure/spans";
import { encodeStructureState, initialStructureState } from "#chatImport/structure/state";
import { structuringSettings } from "#circleChat/config";

interface ActiveCircle {
  readonly teamId: string;
  readonly newestAt: Date;
}

const byNewest = Order.combine(
  Order.reverse(Order.mapInput(Order.Date, ({ newestAt }: ActiveCircle) => newestAt)),
  Order.mapInput(Order.string, ({ teamId }: ActiveCircle) => teamId),
);

const messagesIn = (rows: ReadonlyArray<{ readonly messages: number }>) =>
  Array.reduce(rows, 0, (total, { messages }) => total + messages);

export const startStructureBackfill = Effect.fn("chatImport.structure.start")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const structuring = yield* structuringSettings;
  const chatImport = yield* db.chatImport.findUnique({ where: { id: importId } });

  if (chatImport === null || !isChatMode(chatImport) || chatImport.structureStatus !== "idle") {
    return false;
  }

  const scope = Option.filter(
    yield* loadStructureScope(importId),
    (found) =>
      Array.isNonEmptyReadonlyArray(found.spans) ||
      Array.isNonEmptyReadonlyArray(found.conversations),
  );
  const allowed =
    structuring.visibility === "visible" && HashSet.has(structuring.sources, chatImport.provider);
  const order = Option.match(scope, {
    onNone: () => Array.empty<string>(),
    onSome: (found) =>
      Array.dedupe(
        Array.map(
          Array.sort([...found.spans, ...found.conversations], byNewest),
          ({ teamId }) => teamId,
        ),
      ),
  });

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.structure.allowed": allowed,
    "chat_import.structure.has_history": Option.isSome(scope),
  });

  if (!allowed || Option.isNone(scope)) {
    yield* runImportFollowUps({ chatImport, circles: order });
    yield* db.chatImport.updateMany({
      where: { id: importId, structureStatus: "idle" },
      data: { structureStatus: "skipped" },
    });

    return false;
  }

  const { anchorAtMs, spans, conversations } = scope.value;
  const now = new Date(yield* Clock.currentTimeMillis);
  const state = initialStructureState({
    anchorAtMs,
    oldestAtMs: Array.reduce(spans, anchorAtMs, (oldest, { oldestAt }) =>
      Math.min(oldest, oldestAt.getTime()),
    ),
    order,
    maxWeeks: Math.ceil(Duration.toMillis(STRUCTURE_WINDOW) / Duration.toMillis(STRUCTURE_WEEK)),
    cards: Array.map(conversations, ({ teamId, postId }) => ({ teamId, postId })),
  });
  const filedMessages = messagesIn(conversations);

  yield* Effect.annotateCurrentSpan({
    "chat_import.structure.circles": order.length,
    "chat_import.structure.filed_conversations": conversations.length,
  });

  const claimed = yield* db.chatImport.updateMany({
    where: { id: importId, structureStatus: "idle" },
    data: {
      structureStatus: "queued",
      structureSpentUsd: 0,
      structureMessagesTotal: messagesIn(spans) + filedMessages,
      structureMessagesDone: filedMessages,
      structureConversations: conversations.length,
      structureStep: 0,
      structureStartedAt: now,
      structureCompletedAt: null,
    },
  });

  if (claimed.count === 0) return false;

  yield* db.chatImportPrivate.upsert({
    where: { importId },
    create: { importId, structureState: encodeStructureState(state) },
    update: { structureState: encodeStructureState(state) },
  });
  yield* scheduling.structure({ importId, step: 0 });

  return true;
});
