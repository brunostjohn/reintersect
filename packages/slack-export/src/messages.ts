import type { SlackExportMessage } from "./schema.ts";
import type { ArchiveMessageDraft, ArchiveMessageKind } from "./types.ts";
import { createHash } from "node:crypto";
import { Array, HashSet, Option, pipe } from "effect";

export const NOISE_SUBTYPES = [
  "channel_join",
  "channel_leave",
  "channel_topic",
  "channel_purpose",
  "channel_name",
  "channel_archive",
  "channel_unarchive",
  "channel_convert_to_private",
  "channel_posting_permissions",
  "group_join",
  "group_leave",
  "group_topic",
  "group_purpose",
  "group_name",
  "group_archive",
  "group_unarchive",
  "bot_add",
  "bot_remove",
  "pinned_item",
  "unpinned_item",
  "reminder_add",
  "huddle_thread",
  "sh_room_created",
  "joiner_notification",
  "joiner_notification_for_inviter",
  "tombstone",
  "message_changed",
  "message_deleted",
  "message_replied",
] as const;

const NOISE = HashSet.fromIterable<string>(NOISE_SUBTYPES);

const SLACKBOT_USER_ID = "USLACKBOT";

interface ClassifyMessageOptions {
  readonly keepBots?: boolean;
}

export const isBotMessage = (message: SlackExportMessage) =>
  message.subtype === "bot_message" || Boolean(message.bot_id) || Boolean(message.app_id);

const isKeptMessage = (message: SlackExportMessage, keepBots: boolean) =>
  message.user !== SLACKBOT_USER_ID &&
  !message.hidden &&
  !(message.subtype && HashSet.has(NOISE, message.subtype)) &&
  (isBotMessage(message) ? keepBots : Boolean(message.user));

const messageKind = (message: SlackExportMessage): ArchiveMessageKind => {
  if (message.subtype === "thread_broadcast") return "broadcast";
  if (message.thread_ts && message.thread_ts !== message.ts) return "threadReply";
  if ((message.reply_count ?? 0) > 0) return "threadParent";
  if (message.thread_ts === message.ts && (message.reply_users ?? []).length > 0) {
    return "threadParent";
  }

  return "message";
};

export const classifyMessage = (message: SlackExportMessage, options?: ClassifyMessageOptions) =>
  pipe(
    Option.some(message),
    Option.filter((value) => isKeptMessage(value, options?.keepBots ?? false)),
    Option.map(messageKind),
  );

export const messageAuthorId = (message: SlackExportMessage) =>
  pipe(
    Array.findFirst([message.user, message.bot_id, message.app_id], (id) => Boolean(id)),
    Option.flatMap(Option.fromNullable),
  );

interface ArchiveMessageIdOptions {
  readonly importId: string;
  readonly slackChannelId: string;
  readonly ts: string;
}

export const archiveMessageId = ({ importId, slackChannelId, ts }: ArchiveMessageIdOptions) =>
  `sam_${createHash("sha256").update(`${importId}/${slackChannelId}/${ts}`).digest("hex")}`;

interface DirectMessageIdOptions {
  readonly importId: string;
  readonly slackDmId: string;
  readonly ts: string;
}

export const directMessageId = ({ importId, slackDmId, ts }: DirectMessageIdOptions) =>
  `sdm_${createHash("sha256").update(`${importId}/${slackDmId}/${ts}`).digest("hex").slice(0, 24)}`;

export const missingThreadParents = (
  drafts: ReadonlyArray<ArchiveMessageDraft>,
  seenTs: ReadonlySet<string>,
) => {
  const draftTs = HashSet.fromIterable(Array.map(drafts, (draft) => draft.ts));

  return pipe(
    drafts,
    Array.filter((draft) => draft.kind === "threadReply" || draft.kind === "broadcast"),
    Array.filterMap((draft) => Option.fromNullable(draft.threadTs)),
    Array.filter((threadTs) => !(seenTs.has(threadTs) || HashSet.has(draftTs, threadTs))),
    Array.dedupe,
  );
};
