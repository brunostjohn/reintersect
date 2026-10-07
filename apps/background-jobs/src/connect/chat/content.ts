import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ChatConvertedInbound } from "#connect/chat/types";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, pipe, String } from "effect";
import { promotedTitleText, validTitleDocument } from "#chatImport/promotionContent";
import { ConnectApplyRowTerminalError } from "#connect/types";

const ATTACHMENT_NODE_TYPES: ReadonlyArray<string> = ["image", "file"];

export interface ProvisionalChatTitleOptions {
  readonly provider: ConnectChatProvider;
  readonly plainText: string;
  readonly createdAt: Date;
}

export const provisionalChatTitle = ({
  provider,
  plainText,
  createdAt,
}: ProvisionalChatTitleOptions) => {
  const titleText = (text: string) =>
    promotedTitleText({ id: "", content: null, plainText: text, createdAt, provider });
  const firstSentence = titleText(plainText);

  return validTitleDocument(firstSentence).pipe(
    Effect.as(firstSentence),
    Effect.orElseSucceed(() => titleText("")),
  );
};

export const conversationTitle = (text: string) =>
  validTitleDocument(text).pipe(
    Effect.catchTag(
      "ParseError",
      () => new ConnectApplyRowTerminalError({ code: "invalid_title" }),
    ),
  );

export const attachmentNodes = (document: JSONContent) =>
  Array.filter(document.content ?? [], ({ type }) =>
    Array.contains(ATTACHMENT_NODE_TYPES, type ?? ""),
  );

const plainParagraphs = (plainText: string) =>
  pipe(
    plainText.split(/\n+/),
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
    Array.map((line) => paragraphNode([textNode(line)])),
  );

const nonEmptyDocument = (nodes: ReadonlyArray<JSONContent>) =>
  documentNode(
    Array.match(nodes, { onEmpty: () => [paragraphNode()], onNonEmpty: (content) => content }),
  );

export interface MessageDocumentOptions {
  readonly type: "posts" | "comments";
  readonly converted: ChatConvertedInbound;
  readonly attachments: ReadonlyArray<JSONContent>;
}

export const messageDocument = ({ type, converted, attachments }: MessageDocumentOptions) =>
  validateTiptapDocument({
    type,
    document: nonEmptyDocument([...converted.body, ...attachments]),
  }).pipe(
    Effect.orElse(() =>
      validateTiptapDocument({
        type,
        document: nonEmptyDocument([...plainParagraphs(converted.plainText), ...attachments]),
      }),
    ),
    Effect.catchTag("ParseError", () =>
      Effect.succeed(nonEmptyDocument(plainParagraphs(converted.plainText))),
    ),
  );
