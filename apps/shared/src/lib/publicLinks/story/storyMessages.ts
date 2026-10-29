import type { ViewerChatRowView } from "@reintersect/connect-svelte/types";
import type { JSONContent } from "@tiptap/core";
import type { PublicStoryMessageWire } from "./types";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Predicate } from "effect";

const isBlankParagraph = (node: JSONContent) =>
  node.type === "paragraph" && plainTextFromContent(node) === "";

const isGifBody = (content: JSONContent) =>
  Array.match(
    Array.filter(content.content ?? [], (node) => !isBlankParagraph(node)),
    {
      onEmpty: () => false,
      onNonEmpty: ([only, ...rest]) =>
        rest.length === 0 && only.type === "image" && !Predicate.isString(only.attrs?.id),
    },
  );

export const storyRunRows = (messages: ReadonlyArray<PublicStoryMessageWire>) =>
  Array.map(
    messages,
    (message) =>
      ({
        kind: "message",
        key: message.id,
        at: message.createdAt,
        message: {
          id: message.id,
          author: message.author,
          createdAt: message.createdAt,
          editedAt: null,
          content: message.content,
          fileIds: message.fileIds,
          gif: isGifBody(message.content),
          replyTo: null,
          reactions: [],
          cards: [],
          href: null,
        },
        conversation: null,
      }) satisfies ViewerChatRowView,
  );
