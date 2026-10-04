import type {
  ArchiveMessageDraft,
  ArchiveMessageKind,
  UnknownAuthor,
} from "@reintersect/chat-import";
import type {
  DiscordArchiveFile,
  DiscordConvertContext,
  DiscordDraftChannel,
  DiscordDraftThread,
  DiscordMessage,
  DiscordWindow,
} from "./types.ts";
import { archiveMessageId } from "@reintersect/chat-import/ids";
import { Array, Effect, Option, Order, pipe } from "effect";
import { convertDiscordMessage } from "#markdown/index";
import { discordFileRefs, discordFileSkipReason } from "./files.ts";
import { classifyDiscordMessage, DISCORD_MESSAGE_TYPES } from "./message.ts";
import { discordReactions } from "./reactions.ts";

interface PrepareDiscordMessagesOptions {
  readonly importId: string;
  readonly channel: DiscordDraftChannel;
  readonly thread: DiscordDraftThread | null;
  readonly messages: ReadonlyArray<DiscordMessage>;
  readonly context: DiscordConvertContext;
  readonly window: DiscordWindow | null;
  readonly keepBots: boolean;
  readonly maxFileBytes: number;
}

const isStarterPlaceholder = (message: DiscordMessage) =>
  message.type === DISCORD_MESSAGE_TYPES.threadStarter &&
  message.content.trim().length === 0 &&
  message.attachments.length === 0;

const isKept = (message: DiscordMessage, keepBots: boolean) => {
  const verdict = classifyDiscordMessage(message);

  return (verdict === "keep" || (verdict === "bot" && keepBots)) && !isStarterPlaceholder(message);
};

const messageKind = (message: DiscordMessage, thread: DiscordDraftThread | null) => {
  if (thread === null) return "message";

  return message.id === thread.starterMessageId ? "threadParent" : "threadReply";
};

const isInWindow = (message: DiscordMessage, window: DiscordWindow | null) =>
  window === null || (message.timestampMs >= window.startMs && message.timestampMs < window.endMs);

interface SelectedMessage {
  readonly message: DiscordMessage;
  readonly kind: ArchiveMessageKind;
  readonly outsideWindow: boolean;
}

interface SelectMessagesOptions {
  readonly messages: ReadonlyArray<DiscordMessage>;
  readonly thread: DiscordDraftThread | null;
  readonly window: DiscordWindow | null;
  readonly keepBots: boolean;
}

const selectMessages = ({ messages, thread, window, keepBots }: SelectMessagesOptions) => {
  const kept = Array.map(
    Array.filter(messages, (message) => isKept(message, keepBots)),
    (message): SelectedMessage => ({
      message,
      kind: messageKind(message, thread),
      outsideWindow: !isInWindow(message, window),
    }),
  );
  const hasReplyInWindow = Array.some(
    kept,
    (entry) => entry.kind === "threadReply" && !entry.outsideWindow,
  );

  return Array.filter(
    kept,
    (entry) => !entry.outsideWindow || (entry.kind === "threadParent" && hasReplyInWindow),
  );
};

const unknownAuthor = (message: DiscordMessage): UnknownAuthor => ({
  sourceUserId: message.author.id,
  teamId: null,
  displayName: message.author.displayName || message.author.username,
  username: message.author.username || null,
  realName: "",
  avatarUrl: message.author.avatarUrl,
  isBot: message.author.isBot || message.isWebhook,
});

const optionalDate = (ms: number | null) => (ms === null ? null : new Date(ms));

export const prepareDiscordMessages = Effect.fn("discordExport.prepareMessages")(function* ({
  importId,
  channel,
  thread,
  messages,
  context,
  window,
  keepBots,
  maxFileBytes,
}: PrepareDiscordMessagesOptions) {
  const selected = selectMessages({ messages, thread, window, keepBots });

  const converted = yield* Effect.forEach(selected, (entry) =>
    Effect.map(convertDiscordMessage(entry.message, context), (content) => ({
      ...entry,
      ...content,
    })),
  );

  const replyTimes = pipe(
    selected,
    Array.filter((entry) => entry.kind === "threadReply"),
    Array.map((entry) => entry.message.timestampMs),
  );
  const latestReplyAt = Array.match(replyTimes, {
    onEmpty: () => null,
    onNonEmpty: (times) => new Date(Array.max(times, Order.number)),
  });

  const prepared = Array.map(converted, ({ message, kind, outsideWindow, content, plainText }) => {
    const isParent = kind === "threadParent";
    const draft: ArchiveMessageDraft = {
      id: archiveMessageId({
        importId,
        sourceChannelId: channel.sourceChannelId,
        sourceMessageId: message.id,
      }),
      importId,
      sourceChannelId: channel.sourceChannelId,
      sourceChannelName: channel.name,
      sourceMessageId: message.id,
      sourceThreadId: thread?.id ?? null,
      replyToSourceMessageId:
        message.type === DISCORD_MESSAGE_TYPES.reply ? message.referencedMessageId : null,
      threadTitle: isParent ? (thread?.name ?? null) : null,
      kind,
      authorSourceUserId: message.author.id,
      content: Option.getOrNull(content),
      plainText,
      reactions: discordReactions(message.reactions),
      replyCount: isParent ? replyTimes.length : 0,
      latestReplyAt: isParent ? latestReplyAt : null,
      editedAt: optionalDate(message.editedTimestampMs),
      pinned: message.pinned,
      outsideWindow,
      createdAt: new Date(message.timestampMs),
    };

    const files = Array.map(
      discordFileRefs(message),
      (ref): DiscordArchiveFile => ({
        ...ref,
        messageId: draft.id,
        messageAt: draft.createdAt,
        skipReason: Option.getOrNull(discordFileSkipReason(ref, { maxBytes: maxFileBytes })),
      }),
    );

    return { draft, files };
  });

  const unknownAuthors = pipe(
    selected,
    Array.filter(({ message }) => !context.people.has(message.author.id)),
    Array.map(({ message }) => unknownAuthor(message)),
    Array.dedupeWith((left, right) => left.sourceUserId === right.sourceUserId),
  );

  return {
    drafts: Array.map(prepared, ({ draft }) => draft),
    files: Array.flatMap(prepared, ({ files }) => files),
    unknownAuthors,
  };
});
