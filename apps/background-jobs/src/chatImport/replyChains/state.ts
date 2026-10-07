import type {
  ChainChannel,
  ChainChannelKind,
  ChainMessageDetail,
  ChainRow,
  ReplyChain,
} from "#chatImport/replyChains/types";
import { Array, HashMap, Option } from "effect";
import {
  REPLY_CHAIN_STATE_HEAD_MESSAGES,
  REPLY_CHAIN_STATE_MESSAGE_MAX_CHARS,
  REPLY_CHAIN_STATE_TAIL_MESSAGES,
} from "#chatImport/replyChains/questions";

const CHANNEL_KINDS: Readonly<Record<ChainChannelKind, string>> = {
  text: "text channel",
  announcement: "announcement channel",
  forum: "forum",
  media: "media channel",
  voice: "voice channel chat",
  stage: "stage channel chat",
  privateThread: "private thread",
};

const THREAD_STARTER = "thread_starter";

const UNKNOWN_DETAIL: ChainMessageDetail = { author: "Unknown", text: "", attachments: 0 };

const clip = (text: string) =>
  text.length <= REPLY_CHAIN_STATE_MESSAGE_MAX_CHARS
    ? text
    : `${text.slice(0, REPLY_CHAIN_STATE_MESSAGE_MAX_CHARS - 1)}…`;

const attachmentNote = (attachments: number) => {
  if (attachments === 0) return "";

  return attachments === 1 ? " [1 attachment]" : ` [${attachments} attachments]`;
};

const messageText = ({ text, attachments }: ChainMessageDetail) =>
  `${clip(text.trim())}${attachmentNote(attachments)}`.trim();

const keptMembers = (members: ReadonlyArray<ChainRow>) =>
  members.length <= REPLY_CHAIN_STATE_HEAD_MESSAGES + REPLY_CHAIN_STATE_TAIL_MESSAGES
    ? members
    : [
        ...Array.take(members, REPLY_CHAIN_STATE_HEAD_MESSAGES),
        ...Array.takeRight(members, REPLY_CHAIN_STATE_TAIL_MESSAGES),
      ];

export const stateRowIds = ({ members, threadStarter }: ReplyChain) =>
  Array.map([...keptMembers(members), ...Option.toArray(threadStarter)], ({ id }) => id);

export interface ReplyChainStateOptions {
  readonly channel: ChainChannel;
  readonly chain: ReplyChain;
  readonly details: HashMap.HashMap<string, ChainMessageDetail>;
}

export const replyChainState = ({ channel, chain, details }: ReplyChainStateOptions) => {
  const detailOf = (row: ChainRow) =>
    Option.getOrElse(HashMap.get(details, row.id), () => UNKNOWN_DETAIL);
  const positions = HashMap.fromIterable(
    Array.map(chain.members, (row, index) => [row.sourceMessageId, index + 1] as const),
  );
  const replyTo = (row: ChainRow, index: number) =>
    index === 0 && Option.isSome(chain.threadStarter)
      ? THREAD_STARTER
      : Option.getOrNull(
          Option.flatMap(Option.fromNullable(row.replyToSourceMessageId), (id) =>
            HashMap.get(positions, id),
          ),
        );
  const entries = Array.map(chain.members, (row, index) => ({
    position: index + 1,
    author: detailOf(row).author,
    text: messageText(detailOf(row)),
    reply_to: replyTo(row, index),
  }));
  const kept = REPLY_CHAIN_STATE_HEAD_MESSAGES + REPLY_CHAIN_STATE_TAIL_MESSAGES;
  const messages =
    entries.length <= kept
      ? entries
      : [
          ...Array.take(entries, REPLY_CHAIN_STATE_HEAD_MESSAGES),
          { skipped_messages: entries.length - kept },
          ...Array.takeRight(entries, REPLY_CHAIN_STATE_TAIL_MESSAGES),
        ];
  const base = {
    channel: {
      name: channel.name,
      kind: CHANNEL_KINDS[channel.kind],
      category: channel.categoryName,
    },
    messages,
  };

  return Option.match(chain.threadStarter, {
    onNone: () => base,
    onSome: (starter) => ({
      ...base,
      thread_starter: { author: detailOf(starter).author, text: messageText(detailOf(starter)) },
    }),
  });
};

export type ReplyChainState = ReturnType<typeof replyChainState>;
