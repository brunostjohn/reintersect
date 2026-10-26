import type { ConvertPerson } from "@reintersect/chat-import";
import type { InboundLines } from "#connect/chat/standInInbound";
import type { ChatConvertedInbound } from "#connect/chat/types";
import type { InboundMessage, SlackOrigin } from "#connect/slack/types";
import { m } from "@reintersect/copy/messages";
import { convertMessage, SlackExportMessageSchema } from "@reintersect/slack-export";
import { Array, Effect, Match, Option, Predicate, Schema } from "effect";
import { noticeLine } from "#connect/chat/standInInbound";
import { slackPermalink, slackTeamDomain } from "#connect/slack/permalinks";
import { contentHash } from "#connect/transform";
import { ConnectApplyRowTerminalError } from "#connect/types";

const USER_MENTION = /<@([UW][A-Z0-9]+)(?:\|[^>]*)?>/g;

const USER_GROUP_MENTION = /<!subteam\^(S[A-Z0-9]+)(?:\|[^>]*)?>/g;

const decodeExportMessage = Schema.decodeUnknown(SlackExportMessageSchema);

interface BlockMention {
  readonly type: string;
  readonly key: string;
}

const blockIds =
  ({ type, key }: BlockMention) =>
  (value: unknown): ReadonlyArray<string> =>
    Match.value(value).pipe(
      Match.withReturnType<ReadonlyArray<string>>(),
      Match.when(Array.isArray, Array.flatMap(blockIds({ type, key }))),
      Match.when(Predicate.isRecord, (record) => [
        ...(record.type === type && Predicate.isString(record[key]) ? [record[key]] : []),
        ...Array.flatMap(Object.values(record), blockIds({ type, key })),
      ]),
      Match.orElse(() => []),
    );

const textIds = (text: string, pattern: RegExp) =>
  Array.filterMap(Array.fromIterable(text.matchAll(pattern)), ([, id]) => Option.fromNullable(id));

export const mentionedUserIds = ({ text, blocks }: InboundMessage) =>
  Array.dedupe([
    ...textIds(text, USER_MENTION),
    ...blockIds({ type: "user", key: "user_id" })(blocks),
  ]);

export const mentionedUserGroupIds = ({ text, blocks }: InboundMessage) =>
  Array.dedupe([
    ...textIds(text, USER_GROUP_MENTION),
    ...blockIds({ type: "usergroup", key: "usergroup_id" })(blocks),
  ]);

export interface ConvertInboundOptions {
  readonly message: InboundMessage;
  readonly people: ReadonlyMap<string, ConvertPerson>;
  readonly channel: { readonly id: string; readonly name: string };
}

export const convertInbound = Effect.fn("connect.slack.convert")(function* ({
  message,
  people,
  channel,
}: ConvertInboundOptions) {
  const { ts, text, user, blocks } = message;
  const exported = yield* decodeExportMessage({ ts, text, user, blocks }).pipe(
    Effect.orElse(() => decodeExportMessage({ ts, text, user })),
    Effect.catchTag(
      "ParseError",
      () => new ConnectApplyRowTerminalError({ code: "invalid_slack_message" }),
    ),
  );
  const converted = yield* convertMessage(exported, {
    people,
    channels: new Map([[channel.id, { name: channel.name }]]),
  });
  const body = Option.match(converted.content, {
    onNone: () => [],
    onSome: (document) => document.content ?? [],
  });

  return {
    body,
    plainText: converted.plainText,
    hash: contentHash(body),
  } satisfies ChatConvertedInbound;
});

export const slackStandIn = (messageUrl: Option.Option<string>) =>
  noticeLine({
    sentence: m.connect_slack_inbound_unshowable(),
    action: m.connect_slack_inbound_open(),
    href: messageUrl,
  });

export const slackInboundLines = Effect.fn("connect.slack.inboundLines")(function* (
  { channelId, installation }: Pick<SlackOrigin, "channelId" | "installation">,
  { ts, threadTs }: Pick<InboundMessage, "ts" | "threadTs">,
) {
  const domain = yield* slackTeamDomain(installation.id);
  const originUrl = Option.map(domain, (found) =>
    slackPermalink({ domain: found, channelId, ts, threadTs }),
  );

  return { originUrl, standIn: slackStandIn(originUrl) } satisfies InboundLines;
});
