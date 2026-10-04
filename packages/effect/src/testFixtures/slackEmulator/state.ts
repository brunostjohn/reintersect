import type { TokenMap } from "@emulators/core";
import type { SlackMessage, SlackStore } from "@emulators/slack";
import type { EmulatedSlackMessage } from "#testFixtures/slackEmulator/types";
import { Array, Effect, Option, Order, pipe } from "effect";

const byTs = Order.mapInput(Order.string, ({ ts }: SlackMessage) => ts);

const isTopLevel = ({ ts, thread_ts }: SlackMessage) => thread_ts === undefined || thread_ts === ts;

export const toEmulatedMessage = (message: SlackMessage) =>
  ({
    ts: message.ts,
    threadTs: Option.fromNullable(message.thread_ts),
    user: message.user,
    text: message.text,
    subtype: Option.fromNullable(message.subtype),
    blocks: message.blocks ?? [],
    username: Option.fromNullable(message.username),
    iconUrl: Option.fromNullable(message.icon_url),
    replyBroadcast: message.reply_broadcast ?? false,
    unfurlLinks: Option.fromNullable(message.unfurl_links),
    unfurlMedia: Option.fromNullable(message.unfurl_media),
    edited: message.edited !== undefined,
    reactions: Array.map(message.reactions, ({ name, users }) => ({ name, users })),
    fileIds: Array.map(message.files ?? [], ({ file_id }) => file_id),
  }) satisfies EmulatedSlackMessage;

export const makeSlackState = (slack: SlackStore, tokenMap: TokenMap) => {
  const channelMessages = (channel: string) =>
    Array.sort(slack.messages.findBy("channel_id", channel), byTs);

  return {
    history: (channel: string) =>
      Effect.sync(() =>
        pipe(channelMessages(channel), Array.filter(isTopLevel), Array.map(toEmulatedMessage)),
      ),
    thread: (channel: string, ts: string) =>
      Effect.sync(() =>
        pipe(
          channelMessages(channel),
          Array.filter((message) => message.ts === ts || message.thread_ts === ts),
          Array.map(toEmulatedMessage),
        ),
      ),
    message: (channel: string, ts: string) =>
      Effect.sync(() =>
        pipe(
          channelMessages(channel),
          Array.findFirst((message) => message.ts === ts),
          Option.map(toEmulatedMessage),
        ),
      ),
    pins: (channel: string) =>
      Effect.sync(() =>
        Array.map(slack.pins.findBy("channel_id", channel), ({ message_ts }) => message_ts),
      ),
    members: (channel: string) =>
      Effect.sync(() =>
        Option.match(Option.fromNullable(slack.channels.findOneBy("channel_id", channel)), {
          onNone: () => Array.empty<string>(),
          onSome: ({ members }) => members,
        }),
      ),
    tokenActive: (token: string) =>
      Effect.sync(
        () =>
          tokenMap.has(token) ||
          Option.isSome(Option.fromNullable(slack.tokens.findOneBy("token", token))),
      ),
  };
};
