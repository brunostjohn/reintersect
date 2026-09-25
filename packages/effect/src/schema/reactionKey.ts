import { Match, ParseResult, Schema } from "effect";

export const CUSTOM_REACTION_KEY_PREFIX = "custom:";

export const UnicodeReactionKey = Schema.TaggedStruct("unicode", { emoji: Schema.NonEmptyString });

export const CustomReactionKey = Schema.TaggedStruct("custom", {
  customEmojiId: Schema.NonEmptyString,
});

export const ReactionKey = Schema.Union(UnicodeReactionKey, CustomReactionKey).annotations({
  identifier: "ReactionKey",
  description: "A reaction's emoji: a Unicode emoji or a workspace custom emoji by id.",
});

export type ReactionKey = typeof ReactionKey.Type;

export type ReactionEmojiKind = "standard" | "custom";

export const customReactionKey = (customEmojiId: string) =>
  `${CUSTOM_REACTION_KEY_PREFIX}${customEmojiId}`;

export const ReactionKeyFromString = Schema.transformOrFail(Schema.String, ReactionKey, {
  strict: true,
  decode: (value, _, ast) =>
    Match.value(value).pipe(
      Match.when("", () =>
        ParseResult.fail(new ParseResult.Type(ast, value, "A reaction key cannot be empty")),
      ),
      Match.when(CUSTOM_REACTION_KEY_PREFIX, () =>
        ParseResult.fail(
          new ParseResult.Type(ast, value, "A custom reaction key must name a custom emoji id"),
        ),
      ),
      Match.when(
        (candidate) => candidate.startsWith(CUSTOM_REACTION_KEY_PREFIX),
        (candidate) =>
          ParseResult.succeed({
            _tag: "custom" as const,
            customEmojiId: candidate.slice(CUSTOM_REACTION_KEY_PREFIX.length),
          }),
      ),
      Match.orElse((emoji) => ParseResult.succeed({ _tag: "unicode" as const, emoji })),
    ),
  encode: (key) =>
    ParseResult.succeed(
      Match.value(key).pipe(
        Match.tag("unicode", ({ emoji }) => emoji),
        Match.tag("custom", ({ customEmojiId }) => customReactionKey(customEmojiId)),
        Match.exhaustive,
      ),
    ),
});

export const decodeReactionKey = Schema.decodeSync(ReactionKeyFromString);

export const encodeReactionKey = Schema.encodeSync(ReactionKeyFromString);

export const reactionEmojiKind = (key: ReactionKey): ReactionEmojiKind =>
  Match.value(key).pipe(
    Match.tag("unicode", () => "standard" as const),
    Match.tag("custom", () => "custom" as const),
    Match.exhaustive,
  );
