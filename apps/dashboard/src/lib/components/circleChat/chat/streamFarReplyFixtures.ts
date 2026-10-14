import type { FakeStreamRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { Array } from "effect";
import { STREAM_STORY_ROWS, streamMessageIdOf } from "./streamStoryFixtures";

const ORIGINAL_ID = streamMessageIdOf("m03");
const REPLY_ID = streamMessageIdOf("m80");

const original = STREAM_STORY_ROWS.find((row) => row.messageId === ORIGINAL_ID);

const replyingFarUp = (row: FakeStreamRow): FakeStreamRow =>
  row.messageId !== REPLY_ID || row.message === undefined || original?.message === undefined
    ? row
    : {
        ...row,
        message: {
          ...row.message,
          replyToMessageId: original.message.id,
          replyToMessage: {
            id: original.message.id,
            content: original.message.content,
            createdAt: original.message.createdAt,
            authorId: original.message.authorId,
            author: original.message.author,
            streamEntry: { id: original.id },
          },
        },
      };

export const STREAM_FAR_REPLY_ROWS = Array.map(STREAM_STORY_ROWS, replyingFarUp);

export const FAR_REPLY = { from: "m80", to: "m03" } as const;
