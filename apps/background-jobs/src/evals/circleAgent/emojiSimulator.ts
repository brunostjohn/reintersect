import type { CircleAgentEvalCustomEmoji, CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Either, Option, pipe, Schema, String } from "effect";
import { LOOKUP_EMOJI_TEXT_ONLY_NOTE } from "#ai/tools/lookupEmoji";
import { customEmojiId, customEmojiNamed } from "#evals/circleAgent/room";

const ListEmojisArgs = Schema.Struct({
  names: Schema.optional(Schema.Array(Schema.String)),
  query: Schema.optional(Schema.String),
});

const LookupEmojiArgs = Schema.Struct({ emojis: Schema.Array(Schema.String) });

const SHORTCODE_COLONS = /^:+|:+$/g;

const CUSTOM_ID_PREFIX = /^(?:custom:)?emoji-/;

const bareName = (reference: string) =>
  String.toLowerCase(
    String.trim(reference).replace(SHORTCODE_COLONS, "").replace(CUSTOM_ID_PREFIX, ""),
  );

const WORKSPACE_SOURCE = { kind: "workspace" as const };

const listed = ({ name, aliases, meaning }: CircleAgentEvalCustomEmoji) => ({
  name,
  aliases,
  meaning,
  source: WORKSPACE_SOURCE,
  animated: false,
});

const matchesQuery = (emoji: CircleAgentEvalCustomEmoji, query: string) =>
  Array.some([emoji.name, ...emoji.aliases, emoji.meaning ?? ""], (text) =>
    String.toLowerCase(text).includes(String.toLowerCase(query)),
  );

export const simulateListEmojis = (input: CircleAgentEvalInput, args: unknown) => {
  const { names, query } = Schema.decodeUnknownOption(ListEmojisArgs)(args).pipe(
    Option.getOrElse((): typeof ListEmojisArgs.Type => ({})),
  );
  const matching = Array.filter(
    input.customEmoji,
    (emoji) => query === undefined || matchesQuery(emoji, query),
  );

  return Option.match(Option.fromNullable(names), {
    onNone: () => ({ emoji: Array.map(matching, listed), unknown: [], truncated: false }),
    onSome: (wanted) => {
      const requested = Array.dedupe(Array.map(wanted, bareName));

      return {
        emoji: pipe(
          Array.filterMap(requested, (name) => customEmojiNamed(input, name)),
          Array.dedupeWith((left, right) => left.name === right.name),
          Array.map(listed),
        ),
        unknown: Array.filter(requested, (name) => Option.isNone(customEmojiNamed(input, name))),
        truncated: false,
      };
    },
  });
};

export const simulateLookupEmoji = (input: CircleAgentEvalInput, args: unknown) => {
  const references = Option.match(Schema.decodeUnknownOption(LookupEmojiArgs)(args), {
    onNone: () => [],
    onSome: ({ emojis }) => Array.dedupe(emojis),
  });
  const [notFound, results] = Array.partitionMap(references, (reference) =>
    Option.match(customEmojiNamed(input, bareName(reference)), {
      onNone: () => Either.left(reference),
      onSome: ({ name, aliases, meaning }) =>
        Either.right({
          reference,
          id: customEmojiId(name),
          name,
          aliases,
          description: meaning,
          describedBy: meaning === null ? ("none" as const) : ("team" as const),
          animated: false,
          source: WORKSPACE_SOURCE,
          removed: false,
          delivery: "text" as const,
          note: LOOKUP_EMOJI_TEXT_ONLY_NOTE,
        }),
    }),
  );

  return Array.match(results, {
    onEmpty: () => Option.none(),
    onNonEmpty: (found) => Option.some({ results: found, notFound }),
  });
};
