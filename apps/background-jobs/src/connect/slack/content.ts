import type { ConvertPerson } from "@reintersect/chat-import";
import type { ChatConvertedInbound } from "#connect/chat/types";
import type { InboundMessage } from "#connect/slack/types";
import { convertMessage, SlackExportMessageSchema } from "@reintersect/slack-export";
import { Array, Effect, Match, Option, Predicate, Schema } from "effect";
import { contentHash } from "#connect/transform";
import { ConnectApplyRowTerminalError } from "#connect/types";

const USER_MENTION = /<@([UW][A-Z0-9]+)(?:\|[^>]*)?>/g;

const decodeExportMessage = Schema.decodeUnknown(SlackExportMessageSchema);

const blockUserIds = (value: unknown): ReadonlyArray<string> =>
  Match.value(value).pipe(
    Match.withReturnType<ReadonlyArray<string>>(),
    Match.when(Array.isArray, Array.flatMap(blockUserIds)),
    Match.when(Predicate.isRecord, (record) => [
      ...(record.type === "user" && Predicate.isString(record.user_id) ? [record.user_id] : []),
      ...Array.flatMap(Object.values(record), blockUserIds),
    ]),
    Match.orElse(() => []),
  );

export const mentionedUserIds = ({ text, blocks }: InboundMessage) =>
  Array.dedupe([
    ...Array.filterMap(Array.fromIterable(text.matchAll(USER_MENTION)), ([, id]) =>
      Option.fromNullable(id),
    ),
    ...blockUserIds(blocks),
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
