import type {
  ArchiveMessageDraft,
  ArchiveMessageKind,
  ConvertContext,
  ImportWindow,
  UnknownAuthor,
} from "@reintersect/chat-import";
import type { DayFileChannel, PreparedDayFile } from "./types.ts";
import { isInWindow } from "@reintersect/chat-import";
import { archiveMessageId } from "@reintersect/chat-import/ids";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { convertMessage, convertReactions } from "./convert";
import { ExportDecodeError } from "./errors.ts";
import { extractFileRefs } from "./files.ts";
import { classifyMessage, isBotMessage, messageAuthorId } from "./messages.ts";
import {
  decodeJsonArray,
  issuePaths,
  type SlackExportMessage,
  SlackExportMessageSchema,
} from "./schema.ts";
import { tsToMs } from "./window.ts";

interface DecodeDayFileOptions {
  readonly entryName: string;
  readonly bytes: Uint8Array;
}

export const decodeDayFile = ({ entryName, bytes }: DecodeDayFileOptions) =>
  decodeJsonArray(SlackExportMessageSchema, new TextDecoder().decode(bytes)).pipe(
    Effect.map(({ values, invalidCount }) => ({ messages: values, invalidCount })),
    Effect.catchTag("ParseError", (error) =>
      Effect.fail(
        new ExportDecodeError({
          entryName,
          message: `Day file is not a JSON array (${issuePaths(error) || "root"})`,
        }),
      ),
    ),
  );

interface PrepareDayFileOptions {
  readonly importId: string;
  readonly channel: DayFileChannel;
  readonly messages: ReadonlyArray<SlackExportMessage>;
  readonly window: ImportWindow;
  readonly ctx: ConvertContext;
  readonly includeOutsideWindow?: ReadonlySet<string>;
  readonly keepBots?: boolean;
  readonly ignoreWindow?: boolean;
}

interface SelectedMessage {
  readonly message: SlackExportMessage;
  readonly kind: ArchiveMessageKind;
  readonly createdAtMs: number;
  readonly outsideWindow: boolean;
}

const optionalDate = (ts: string | null | undefined) =>
  pipe(
    Option.fromNullable(ts),
    Option.filter((value) => value.length > 0),
    Option.map((value) => new Date(tsToMs(value))),
    Option.getOrNull,
  );

const unknownAuthor = (message: SlackExportMessage, sourceUserId: string): UnknownAuthor => {
  const { user_profile: profile, bot_profile: bot } = message;
  const teamId = message.user_team || profile?.team || null;

  if (isBotMessage(message)) {
    return {
      sourceUserId,
      teamId,
      displayName: bot?.name || message.username || profile?.real_name || "Slack app",
      username: null,
      realName: "",
      avatarUrl: bot?.icons?.image_72 ?? profile?.image_72 ?? null,
      isBot: true,
    };
  }

  return {
    sourceUserId,
    teamId,
    displayName: profile?.display_name || profile?.real_name || profile?.name || "Slack user",
    username: null,
    realName: profile?.real_name || "",
    avatarUrl: profile?.image_72 ?? null,
    isBot: false,
  };
};

export const prepareDayFile = Effect.fn("slackExport.prepareDayFile")(function* ({
  importId,
  channel,
  messages,
  window,
  ctx,
  includeOutsideWindow = new Set(),
  keepBots = false,
  ignoreWindow = false,
}: PrepareDayFileOptions) {
  const pinnedTs = HashSet.fromIterable(channel.pinnedMessageIds ?? []);

  const selected = Array.filterMap(messages, (message) =>
    Option.flatMap(
      classifyMessage(message, { keepBots }),
      (kind): Option.Option<SelectedMessage> => {
        const createdAtMs = tsToMs(message.ts);
        const inWindow = ignoreWindow || isInWindow(createdAtMs, window);

        return Option.some({ message, kind, createdAtMs, outsideWindow: !inWindow }).pipe(
          Option.filter(() => inWindow || includeOutsideWindow.has(message.ts)),
        );
      },
    ),
  );

  const converted = yield* Effect.forEach(selected, (entry) =>
    Effect.map(convertMessage(entry.message, ctx), (content) => ({ ...entry, ...content })),
  );

  const prepared = Array.map(
    converted,
    ({ message, kind, createdAtMs, outsideWindow, content, plainText }) => {
      const draft: ArchiveMessageDraft = {
        id: archiveMessageId({
          importId,
          sourceChannelId: channel.sourceChannelId,
          sourceMessageId: message.ts,
        }),
        importId,
        sourceChannelId: channel.sourceChannelId,
        sourceChannelName: channel.name,
        sourceMessageId: message.ts,
        sourceThreadId: message.thread_ts ?? null,
        replyToSourceMessageId: null,
        threadTitle: null,
        kind,
        authorSourceUserId: Option.getOrNull(messageAuthorId(message)),
        content: Option.getOrNull(content),
        plainText,
        reactions: convertReactions(message.reactions),
        replyCount: message.reply_count ?? 0,
        latestReplyAt: optionalDate(message.latest_reply),
        editedAt: optionalDate(message.edited?.ts),
        pinned:
          HashSet.has(pinnedTs, message.ts) ||
          (message.pinned_to ?? []).includes(channel.sourceChannelId),
        outsideWindow,
        createdAt: new Date(createdAtMs),
      };

      const files = Array.map(extractFileRefs(message), (ref) => ({
        ...ref,
        messageId: draft.id,
        messageAt: draft.createdAt,
      }));

      return { draft, files };
    },
  );

  const drafts = Array.map(prepared, ({ draft }) => draft);
  const files = Array.flatMap(prepared, (entry) => entry.files);

  const unknownAuthors = pipe(
    selected,
    Array.filterMap(({ message }) =>
      pipe(
        messageAuthorId(message),
        Option.filter((sourceUserId) => !ctx.people.has(sourceUserId)),
        Option.map((sourceUserId) => unknownAuthor(message, sourceUserId)),
      ),
    ),
    Array.dedupeWith((left, right) => left.sourceUserId === right.sourceUserId),
  );

  return { drafts, files, unknownAuthors } satisfies PreparedDayFile;
});
