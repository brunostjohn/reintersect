import type {
  ConnectViewChatAnchorRow,
  ConnectViewChatCallRow,
  ConnectViewChatMessageRow,
  ConnectViewChatReplyTarget,
  ConnectViewChatRow,
  ConnectViewResources,
} from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ViewConversationActivity, ViewStreamConversation } from "./viewChatConversations";
import type { ViewReplyTarget } from "./viewChatTargets";
import type { ViewStreamEntry, ViewStreamMessage } from "./viewChatWindow";
import type { ViewContext } from "./viewContext";
import {
  CONNECT_VIEW_CHAT_EXCERPT_LENGTH,
  CONNECT_VIEW_CHAT_SNIPPET_LENGTH,
} from "@reintersect/effect/schema";
import { DateTime, HashMap, Match, Option, Order, pipe, Record } from "effect";
import { isGifDocument, viewText, withoutUploads } from "./viewChatContent";
import { referencedFileIds } from "./viewFiles";
import { wholeItemReactions } from "./viewReactions";
import { viewFileIds } from "./viewResources";
import { optionalDateTime, toViewAuthor } from "./viewSummary";

export interface ViewChatLookups {
  readonly context: ViewContext;
  readonly contents: HashMap.HashMap<string, JSONContent>;
  readonly targets: HashMap.HashMap<string, ViewReplyTarget>;
  readonly conversations: HashMap.HashMap<string, ViewStreamConversation>;
  readonly activity: HashMap.HashMap<string, ViewConversationActivity>;
  readonly resources: ConnectViewResources;
}

const messagePath = (context: ViewContext, messageId: string) =>
  Option.getOrElse(context.links.messagePath(messageId), () => "");

export const replyTargetId = ({
  replyToMessageId,
  repliesToId,
}: Pick<ViewStreamMessage, "replyToMessageId" | "repliesToId">) =>
  Option.orElse(Option.fromNullable(replyToMessageId), () => Option.fromNullable(repliesToId));

const replyTarget = (message: ViewStreamMessage, { context, targets }: ViewChatLookups) =>
  pipe(
    replyTargetId(message),
    Option.map((targetId) =>
      Option.match(HashMap.get(targets, targetId), {
        onNone: (): ConnectViewChatReplyTarget => ({ kind: "unavailable" }),
        onSome: ({ author, content }): ConnectViewChatReplyTarget => ({
          kind: "message",
          messageId: targetId,
          viewerPath: messagePath(context, targetId),
          author: toViewAuthor({ author, context }),
          snippet: viewText({ document: content, maxLength: CONNECT_VIEW_CHAT_SNIPPET_LENGTH }),
          attachmentCount: referencedFileIds(content).length,
        }),
      }),
    ),
    Option.getOrNull,
  );

const conversationLabel = (postId: string | null, { conversations }: ViewChatLookups) =>
  pipe(
    Option.fromNullable(postId),
    Option.flatMap((id) => HashMap.get(conversations, id)),
    Option.map(({ label }) => label),
  );

interface MessageRowOptions {
  readonly entry: ViewStreamEntry;
  readonly message: ViewStreamMessage;
  readonly lookups: ViewChatLookups;
}

const messageRow = ({ entry, message, lookups }: MessageRowOptions) =>
  Option.map(HashMap.get(lookups.contents, message.id), (content) => {
    const { context, resources } = lookups;

    return {
      kind: "message",
      id: entry.id,
      createdAt: DateTime.unsafeMake(message.saidAt ?? message.createdAt),
      messageId: message.id,
      viewerPath: messagePath(context, message.id),
      author: toViewAuthor({ author: message.author, context }),
      content: withoutUploads(content),
      gif: isGifDocument(content),
      editedAt: optionalDateTime(message.editedAt),
      replyTo: replyTarget(message, lookups),
      conversation: Option.getOrNull(conversationLabel(message.postId, lookups)),
      reactions: wholeItemReactions(message.reactions),
      fileIds: viewFileIds({ content, files: resources.files }),
    } satisfies ConnectViewChatMessageRow;
  });

interface EntryRowOptions {
  readonly entry: ViewStreamEntry;
  readonly lookups: ViewChatLookups;
}

const anchorRow = ({ entry, lookups }: EntryRowOptions) =>
  pipe(
    Option.fromNullable(entry.postId),
    Option.flatMap((postId) => HashMap.get(lookups.conversations, postId)),
    Option.bindTo("conversation"),
    Option.bind("document", ({ conversation }) =>
      HashMap.get(lookups.contents, conversation.post.id),
    ),
    Option.map(({ conversation: { post, label }, document }) => {
      const activity = HashMap.get(lookups.activity, post.id);
      const latest = Option.flatMap(activity, ({ latest: replied }) => replied);

      return {
        kind: "conversation",
        id: entry.id,
        createdAt: DateTime.unsafeMake(entry.createdAt),
        conversation: label,
        author: toViewAuthor({ author: post.author, context: lookups.context }),
        excerpt: viewText({ document, maxLength: CONNECT_VIEW_CHAT_EXCERPT_LENGTH }),
        replyCount: Option.match(activity, { onNone: () => 0, onSome: ({ count }) => count }),
        lastActivityAt: DateTime.unsafeMake(
          Option.match(latest, {
            onNone: () => post.createdAt,
            onSome: (replied) => Order.max(Order.Date)(post.createdAt, replied),
          }),
        ),
      } satisfies ConnectViewChatAnchorRow;
    }),
  );

const callRow = ({ entry, lookups }: EntryRowOptions) =>
  pipe(
    Option.fromNullable(entry.callId),
    Option.filter((callId) => Record.has(lookups.resources.calls, callId)),
    Option.map(
      (callId) =>
        ({
          kind: "call",
          id: entry.id,
          createdAt: DateTime.unsafeMake(entry.createdAt),
          callId,
          conversation: Option.getOrNull(conversationLabel(entry.call?.postId ?? null, lookups)),
        }) satisfies ConnectViewChatCallRow,
    ),
  );

export const toViewChatRow = ({ entry, lookups }: EntryRowOptions) =>
  Match.value(entry.kind).pipe(
    Match.withReturnType<Option.Option<ConnectViewChatRow>>(),
    Match.when("message", () =>
      Option.flatMap(Option.fromNullable(entry.message), (message) =>
        messageRow({ entry, message, lookups }),
      ),
    ),
    Match.when("conversation", () => anchorRow({ entry, lookups })),
    Match.when("call", () => callRow({ entry, lookups })),
    Match.exhaustive,
  );
