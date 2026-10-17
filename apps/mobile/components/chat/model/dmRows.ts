import type { MemberChatMessageKind } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import type { DmMessageSource, DmRowContext } from "./dmSources";
import type { ChatMessageRow, ChatRow, InlineReplyTarget } from "./types";
import { plainTextFromContent, UPLOAD_NODE_TYPES } from "@reintersect/tiptap/isomorphic";
import { Array, Option, Order, Predicate, pipe } from "effect";
import { groupDirectReactions } from "./directReactions";
import { dmAuthor, isAppMessage } from "./dmSources";
import { dmSystemRow } from "./dmSystemRows";
import { contentText, isGifContent, messageContent, trayItems, uploadOrder } from "./rowContent";

const UPLOAD_TYPES: ReadonlySet<string> = new Set(UPLOAD_NODE_TYPES);

const isLinkedUpload = (node: JSONContent, linked: ReadonlySet<string>) =>
  UPLOAD_TYPES.has(node.type ?? "") &&
  pipe(
    Option.fromNullable(node.attrs?.id),
    Option.filter(Predicate.isString),
    Option.exists((id) => linked.has(id)),
  );

const withoutLinkedUploads = (node: JSONContent, linked: ReadonlySet<string>): JSONContent =>
  node.content === undefined
    ? node
    : {
        ...node,
        content: Array.filterMap(node.content, (child) =>
          isLinkedUpload(child, linked)
            ? Option.none()
            : Option.some(withoutLinkedUploads(child, linked)),
        ),
      };

const dmReplyTarget = (message: DmMessageSource, viewerId: string) =>
  pipe(
    Option.fromNullable(message.replyToMessageId),
    Option.map((messageId) =>
      Option.match(Option.fromNullable(message.replyToMessage), {
        onNone: (): InlineReplyTarget => ({ kind: "unavailable", messageId }),
        onSome: (reply): InlineReplyTarget => ({
          kind: "message",
          messageId,
          streamEntryId: reply.id,
          author: dmAuthor({ ...reply, viewerId }),
          snippet: contentText(reply.content),
          attachmentCount: uploadOrder(messageContent(reply.content)).length,
        }),
      }),
    ),
    Option.getOrNull,
  );

export const dmMessageRow = (
  message: DmMessageSource,
  { viewerId }: DmRowContext,
): ChatMessageRow => {
  const content = messageContent(message.content);
  const body = withoutLinkedUploads(
    content,
    new Set(Array.map(message.attachments, ({ id }) => id)),
  );

  return {
    kind: "message",
    entryId: message.id,
    messageId: message.id,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
    editedAt: message.editedAt,
    author: dmAuthor({ ...message, viewerId }),
    content: body,
    sourceContent: content,
    plainText: plainTextFromContent(body),
    isGif: isGifContent(content),
    replyTo: dmReplyTarget(message, viewerId),
    attachments: trayItems({ attachments: message.attachments, content }),
    reactions: groupDirectReactions(message),
    filing: { kind: "direct" },
    conversation: null,
    proactive: null,
    hint: null,
    run: null,
    integrationBlocks: message.integrationBlocks,
  };
};

export const isMemberMessage = ({ author }: ChatMessageRow) => author.identity.kind === "member";

const MESSAGE_KINDS: ReadonlySet<MemberChatMessageKind> = new Set(["message", "agent"]);

const isMessageRow = (message: DmMessageSource) =>
  MESSAGE_KINDS.has(message.kind) || isAppMessage(message);

export const dmChatRow = (message: DmMessageSource, context: DmRowContext): ChatRow =>
  isMessageRow(message) ? dmMessageRow(message, context) : dmSystemRow(message, context);

const chronological = Order.combine(
  Order.mapInput(Order.number, ({ createdAt }: DmMessageSource) => createdAt),
  Order.mapInput(Order.string, ({ id }: DmMessageSource) => id),
);

export const dmChatRows = (messages: ReadonlyArray<DmMessageSource>, context: DmRowContext) =>
  Array.map(Array.sort(messages, chronological), (message) => dmChatRow(message, context));
