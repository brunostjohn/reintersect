import type { CallChatCustomEmoji } from "#schema/callChatReaction";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { ReactionKeyFromString } from "#schema/reactionKey";
import { CALL_CHAT_BODY_CUSTOM_EMOJI_LIMIT } from "./constants";

interface ChatBodyNode {
  readonly type?: string;
  readonly attrs?: { readonly [key: string]: unknown };
  readonly content?: ReadonlyArray<ChatBodyNode>;
}

const ChatBodyNode: Schema.Schema<ChatBodyNode> = Schema.Struct({
  type: Schema.optional(Schema.String),
  attrs: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
  content: Schema.optional(Schema.Array(Schema.suspend(() => ChatBodyNode))),
});

const decodeChatBody = Schema.decodeUnknownOption(Schema.parseJson(ChatBodyNode));

const decodeCustomEmojiId = Schema.decodeUnknownOption(Schema.NonEmptyString);

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

export const CALL_CHAT_CUSTOM_EMOJI_SELECT = {
  id: true,
  name: true,
  image: true,
  imageTransformedAt: true,
  imageAnimated: true,
  deletedAt: true,
} as const;

interface CustomEmojiLegendRow {
  readonly id: string;
  readonly name: string;
  readonly image: string;
  readonly imageTransformedAt: Date | null;
  readonly imageAnimated: boolean | null;
  readonly deletedAt: Date | null;
}

export const toCallChatCustomEmoji = (row: CustomEmojiLegendRow): CallChatCustomEmoji => ({
  id: row.id,
  name: row.name,
  image: row.image,
  imageTransformedAt: row.imageTransformedAt?.getTime() ?? null,
  animated: row.imageAnimated === true,
  deleted: row.deletedAt !== null,
});

const nodeCustomEmojiIds = (node: ChatBodyNode): ReadonlyArray<string> => [
  ...(node.type === "customEmoji" ? Option.toArray(decodeCustomEmojiId(node.attrs?.id)) : []),
  ...Array.flatMap(node.content ?? [], nodeCustomEmojiIds),
];

export const chatBodyCustomEmojiIds = (body: string) =>
  Option.match(decodeChatBody(body), {
    onNone: () => Array.empty<string>(),
    onSome: (node) =>
      Array.take(Array.dedupe(nodeCustomEmojiIds(node)), CALL_CHAT_BODY_CUSTOM_EMOJI_LIMIT),
  });

export const reactionCustomEmojiId = (emoji: string) =>
  Option.flatMap(decodeReactionKey(emoji), (key) =>
    key._tag === "custom" ? Option.some(key.customEmojiId) : Option.none(),
  );

export interface ChatCustomEmojiSource {
  readonly body: string;
  readonly reactions: ReadonlyArray<{ readonly emoji: string }>;
}

export const chatMessageCustomEmojiIds = ({ body, reactions }: ChatCustomEmojiSource) =>
  Array.dedupe([
    ...chatBodyCustomEmojiIds(body),
    ...Array.filterMap(reactions, ({ emoji }) => reactionCustomEmojiId(emoji)),
  ]);

export type ChatCustomEmojiLegend = HashMap.HashMap<string, CallChatCustomEmoji>;

export interface ResolveChatCustomEmojiOptions {
  readonly callId: string;
  readonly messages: ReadonlyArray<ChatCustomEmojiSource>;
}

export const resolveChatCustomEmoji = Effect.fn("calls.resolveChatCustomEmoji")(function* ({
  callId,
  messages,
}: ResolveChatCustomEmojiOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(Array.flatMap(messages, chatMessageCustomEmojiIds));

  if (Array.isEmptyReadonlyArray(ids)) return HashMap.empty<string, CallChatCustomEmoji>();

  const rows = yield* db.customEmoji.findMany({
    where: { id: { in: [...ids] }, organization: { calls: { some: { id: callId } } } },
    select: CALL_CHAT_CUSTOM_EMOJI_SELECT,
  });

  return HashMap.fromIterable(Array.map(rows, (row) => [row.id, toCallChatCustomEmoji(row)]));
});

export const legendForMessage = (legend: ChatCustomEmojiLegend, message: ChatCustomEmojiSource) =>
  Array.filterMap(chatMessageCustomEmojiIds(message), (id) => HashMap.get(legend, id));
