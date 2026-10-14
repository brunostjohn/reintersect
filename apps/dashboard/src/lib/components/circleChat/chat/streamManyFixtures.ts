import type { MessageSource } from "$lib/components/circleChat/rowSources";
import type { FakeStreamRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { Array, Option, Order } from "effect";
import { entryIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
import { STREAM_STORY_ROWS } from "./streamStoryFixtures";

const DAY = 86_400_000;
const CYCLES = 6;

interface Repeat {
  readonly cycle: number;
}

const idIn = (id: string, { cycle }: Repeat) => `${id}.r${cycle}`;

const timeIn = (time: number, { cycle }: Repeat) => time - cycle * DAY;

const entryIn = (messageId: string, createdAt: number, repeat: Repeat) =>
  entryIdOf(timeIn(createdAt, repeat), idIn(messageId, repeat));

const repeatedMessage = (message: MessageSource, repeat: Repeat): MessageSource => ({
  ...message,
  id: idIn(message.id, repeat),
  createdAt: timeIn(message.createdAt, repeat),
  editedAt: message.editedAt === null ? null : timeIn(message.editedAt, repeat),
  replyToMessageId:
    message.replyToMessageId === null ? null : idIn(message.replyToMessageId, repeat),
  reactions: Array.map(message.reactions, (reaction) => ({
    ...reaction,
    id: idIn(reaction.id, repeat),
  })),
  replyToMessage:
    message.replyToMessage === undefined
      ? undefined
      : {
          ...message.replyToMessage,
          id: idIn(message.replyToMessage.id, repeat),
          createdAt: timeIn(message.replyToMessage.createdAt, repeat),
          streamEntry: {
            id: entryIn(message.replyToMessage.id, message.replyToMessage.createdAt, repeat),
          },
        },
});

const repeatedRows = (repeat: Repeat) =>
  Array.filterMap(STREAM_STORY_ROWS, (row) => {
    if (row.message === undefined || row.messageId === null) return Option.none();

    return Option.some<FakeStreamRow>({
      ...row,
      id: entryIn(row.messageId, row.createdAt, repeat),
      messageId: idIn(row.messageId, repeat),
      createdAt: timeIn(row.createdAt, repeat),
      message: repeatedMessage(row.message, repeat),
    });
  });

const byId = Order.mapInput(Order.string, ({ id }: FakeStreamRow) => id);

export const STREAM_MANY_ROWS = Array.sort(
  [
    ...STREAM_STORY_ROWS,
    ...Array.flatMap(Array.range(1, CYCLES - 1), (cycle) => repeatedRows({ cycle })),
  ],
  byId,
);
