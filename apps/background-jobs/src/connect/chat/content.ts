import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ChatConvertedInbound } from "#connect/chat/types";
import {
  documentNode,
  isEmptyContent,
  paragraphNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, pipe, String } from "effect";
import { promotedTitleText, validTitleDocument } from "#chatImport/promotionContent";
import { ConnectApplyRowTerminalError } from "#connect/types";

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

const plainParagraphs = (plainText: string) =>
  pipe(
    plainText.split(/\n+/),
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
    Array.map((line) => paragraphNode([textNode(line)])),
  );

const isLine = (node: JSONContent) => node.type === "paragraph";

export interface MessageDocumentOptions {
  readonly type: "posts" | "comments";
  readonly converted: ChatConvertedInbound;
  readonly attachments: ReadonlyArray<JSONContent>;
  readonly standIn: JSONContent;
}

export const messageDocument = ({
  type,
  converted,
  attachments,
  standIn,
}: MessageDocumentOptions) => {
  const readable = (nodes: ReadonlyArray<JSONContent>) => {
    const document = documentNode(nodes);

    return isEmptyContent(document) ? documentNode([standIn]) : document;
  };
  const plain = plainParagraphs(converted.plainText);

  return validateTiptapDocument({
    type,
    document: readable([...converted.body, ...attachments]),
  }).pipe(
    Effect.orElse(() =>
      validateTiptapDocument({ type, document: readable([...plain, ...attachments]) }),
    ),
    Effect.catchTag("ParseError", () =>
      Effect.succeed(readable([...plain, ...Array.filter(attachments, isLine)])),
    ),
  );
};
