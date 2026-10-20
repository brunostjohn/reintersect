import { Effect, Match, Schema } from "effect";
import { rawMessageId } from "#ai/tools/conversationAccess";
import { InvalidConversationMessageCursorError } from "#ai/tools/conversationReplies";
import { EntityId } from "#ai/tools/lib";

export const ConversationPosition = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("start", "latest").annotations({
      description: "Read the first or most recent messages.",
    }),
  }).annotations({ description: "Read from a conversation boundary." }),
  Schema.Struct({
    kind: Schema.Literal("around", "before", "after").annotations({
      description: "Center on this message, read strictly before it, or read strictly after it.",
    }),
    messageId: Schema.propertySignature(EntityId).annotations({
      description: "A message ID in this conversation, from a search hit or a previous read.",
    }),
  }).annotations({ description: "Read relative to a message in the conversation." }),
);

export interface ConversationPageOptions {
  readonly conversationId: string;
  readonly position: typeof ConversationPosition.Type;
  readonly limit?: number;
}

interface MessagePageOptions extends ConversationPageOptions {
  readonly ids: ReadonlyArray<string>;
}

export const conversationMessagePage = Effect.fn("ai.ReadConversation.messagePage")(function* ({
  ids,
  conversationId,
  position,
  limit = 20,
}: MessagePageOptions) {
  const index = "messageId" in position ? ids.indexOf(rawMessageId(position.messageId)) : -1;

  if ("messageId" in position && index < 0) {
    const guidance =
      "The message is not in this conversation or is not accessible. Use a message ID or a position returned by this conversation.";

    return yield* new InvalidConversationMessageCursorError({
      conversationId,
      cursor: position.messageId,
      guidance,
      message: guidance,
    });
  }

  const start = Match.value(position).pipe(
    Match.when({ kind: "start" }, () => 0),
    Match.when({ kind: "latest" }, () => Math.max(0, ids.length - limit)),
    Match.when({ kind: "before" }, () => Math.max(0, index - limit)),
    Match.when({ kind: "after" }, () => index + 1),
    Match.when({ kind: "around" }, () =>
      Math.min(Math.max(0, index - Math.floor(limit / 2)), Math.max(0, ids.length - limit)),
    ),
    Match.exhaustive,
  );
  const end = position.kind === "before" ? index : Math.min(ids.length, start + limit);

  const previous = Match.value(start).pipe(
    Match.when(0, () => null),
    Match.when(ids.length, () => ({ kind: "latest" as const })),
    Match.orElse(() => ({ kind: "before" as const, messageId: ids[start] })),
  );
  const next = Match.value(end).pipe(
    Match.when(ids.length, () => null),
    Match.when(0, () => ({ kind: "start" as const })),
    Match.orElse(() => ({ kind: "after" as const, messageId: ids[end - 1] })),
  );

  return { start, end, previous, next };
});
