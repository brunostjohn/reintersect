import type { ConvertPerson } from "@reintersect/chat-import";
import type { JSONContent } from "@tiptap/core";
import type { ConvertedInbound, InboundMessage } from "#connect/slack/types";
import { convertMessage, SlackExportMessageSchema } from "@reintersect/slack-export";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Match, Option, Predicate, pipe, Schema, String } from "effect";
import { promotedTitleText, validTitleDocument } from "#chatImport/promotionContent";
import { contentHash } from "#connect/transform";
import { ConnectApplyRowTerminalError } from "#connect/types";

const USER_MENTION = /<@([UW][A-Z0-9]+)(?:\|[^>]*)?>/g;

const ATTACHMENT_NODE_TYPES: ReadonlyArray<string> = ["image", "file"];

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
  } satisfies ConvertedInbound;
});

const titleText = (plainText: string, createdAt: Date) =>
  promotedTitleText({ id: "", content: null, plainText, createdAt, provider: "slack" });

export const provisionalTitle = (plainText: string, createdAt: Date) => {
  const firstSentence = titleText(plainText, createdAt);

  return validTitleDocument(firstSentence).pipe(
    Effect.as(firstSentence),
    Effect.orElseSucceed(() => titleText("", createdAt)),
  );
};

export const conversationTitle = (text: string) =>
  validTitleDocument(text).pipe(
    Effect.catchTag(
      "ParseError",
      () => new ConnectApplyRowTerminalError({ code: "invalid_title" }),
    ),
  );

export const attachmentNodes = (document: JSONContent) =>
  Array.filter(document.content ?? [], ({ type }) =>
    Array.contains(ATTACHMENT_NODE_TYPES, type ?? ""),
  );

const plainParagraphs = (plainText: string) =>
  pipe(
    plainText.split(/\n+/),
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
    Array.map((line) => paragraphNode([textNode(line)])),
  );

const nonEmptyDocument = (nodes: ReadonlyArray<JSONContent>) =>
  documentNode(
    Array.match(nodes, { onEmpty: () => [paragraphNode()], onNonEmpty: (content) => content }),
  );

export interface MessageDocumentOptions {
  readonly type: "posts" | "comments";
  readonly converted: ConvertedInbound;
  readonly attachments: ReadonlyArray<JSONContent>;
}

export const messageDocument = ({ type, converted, attachments }: MessageDocumentOptions) =>
  validateTiptapDocument({
    type,
    document: nonEmptyDocument([...converted.body, ...attachments]),
  }).pipe(
    Effect.orElse(() =>
      validateTiptapDocument({
        type,
        document: nonEmptyDocument([...plainParagraphs(converted.plainText), ...attachments]),
      }),
    ),
    Effect.catchTag("ParseError", () =>
      Effect.succeed(nonEmptyDocument(plainParagraphs(converted.plainText))),
    ),
  );
