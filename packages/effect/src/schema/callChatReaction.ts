import { Either, Match, Schema } from "effect";
import { ReactionKeyFromString } from "./reactionKey";

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export const CALL_CHAT_REACTION_EMOJI_MAX_LENGTH = 16;

const CUSTOM_EMOJI_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const decodeReactionKeyEither = Schema.decodeEither(ReactionKeyFromString);

const isSingleEmoji = (emoji: string) =>
  emoji.length <= CALL_CHAT_REACTION_EMOJI_MAX_LENGTH &&
  /^\p{Extended_Pictographic}/u.test(emoji) &&
  [...graphemes.segment(emoji)].length === 1;

const isCallChatReactionKey = (value: string) =>
  Either.match(decodeReactionKeyEither(value), {
    onLeft: () => false,
    onRight: (key) =>
      Match.value(key).pipe(
        Match.tag("unicode", ({ emoji }) => isSingleEmoji(emoji)),
        Match.tag("custom", ({ customEmojiId }) => CUSTOM_EMOJI_ID_PATTERN.test(customEmojiId)),
        Match.exhaustive,
      ),
  });

export const CallChatReactionEmoji = Schema.Trim.pipe(
  Schema.minLength(1),
  Schema.filter(
    (value) => isCallChatReactionKey(value) || "Expected one emoji or a custom emoji key",
  ),
  Schema.brand("CallChatReactionEmoji"),
);

export type CallChatReactionEmoji = typeof CallChatReactionEmoji.Type;

export const CallChatReactionAction = Schema.Literal("added", "removed");

export type CallChatReactionAction = typeof CallChatReactionAction.Type;

export const CallChatReactionSummary = Schema.Struct({
  emoji: Schema.String,
  count: Schema.Number,
  identities: Schema.Array(Schema.String),
});

export type CallChatReactionSummary = typeof CallChatReactionSummary.Type;

export const CallChatCustomEmoji = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  image: Schema.String,
  imageTransformedAt: Schema.NullOr(Schema.Number),
  animated: Schema.Boolean,
  deleted: Schema.Boolean,
});

export type CallChatCustomEmoji = typeof CallChatCustomEmoji.Type;
