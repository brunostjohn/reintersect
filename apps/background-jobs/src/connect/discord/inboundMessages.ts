import type { JSONContent } from "@tiptap/core";
import type {
  ChatConvertedInbound,
  ChatPlacementInput,
  ChatStagedAttachment,
} from "#connect/chat/types";
import type { ApplyContext } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { placeInboundMessage } from "#connect/messages/placement";
import { writeInboundMessage } from "#connect/messages/write";

const snowflake = Option.liftThrowable((id: string) => BigInt(id));

export const advanceDiscordCursor = Effect.fn("connect.discord.advanceCursor")(function* (
  peerId: string,
  messageId: string,
) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer.findUnique({
    where: { id: peerId },
    select: { chatCursorMessageId: true },
  });
  const cursor = Option.flatMap(Option.fromNullable(peer?.chatCursorMessageId), snowflake);
  const ahead = Option.exists(snowflake(messageId), (id) =>
    Option.match(cursor, { onNone: () => true, onSome: (current) => id > current }),
  );

  yield* db.teamConnectionPeer
    .update({
      where: { id: peerId },
      data: { chatCursorMessageId: messageId },
      select: { id: true },
    })
    .pipe(Effect.when(() => ahead));
});

export interface WriteDiscordChatMessageOptions {
  readonly context: ApplyContext;
  readonly input: ChatPlacementInput;
  readonly createdAt: Date;
  readonly authorActorId: string;
  readonly converted: ChatConvertedInbound;
  readonly staged: ReadonlyArray<ChatStagedAttachment>;
  readonly standIn: JSONContent;
}

export const writeDiscordChatMessage = Effect.fn("connect.discord.writeChatMessage")(function* ({
  context,
  input,
  ...write
}: WriteDiscordChatMessageOptions) {
  const { connection, sourcePeer } = context;
  const placement = yield* placeInboundMessage({
    connectionId: connection.id,
    peerId: sourcePeer.id,
    message: {
      messageId: input.messageId,
      threadId: input.threadId,
      referenceId: input.referenceId,
      opensThreadId: Option.map(input.opens, ({ threadId }) => threadId),
    },
  });

  yield* advanceDiscordCursor(sourcePeer.id, input.messageId);

  return yield* writeInboundMessage({ context, placement, ...write });
});
