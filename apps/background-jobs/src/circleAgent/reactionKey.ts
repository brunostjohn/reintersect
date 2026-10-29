import { customReactionKey } from "@reintersect/effect/schema";
import { standardEmojiCharacter, standardEmojiPresentation } from "@reintersect/tiptap/isomorphic";
import { Array, Option, String } from "effect";

export interface ReactableCustomEmoji {
  readonly id: string;
  readonly name: string;
  readonly aliases: ReadonlyArray<string>;
}

export interface ReactionKeyForOptions {
  readonly usable: ReadonlyArray<ReactableCustomEmoji>;
  readonly input: string;
}

const SINGLE_EMOJI =
  /^\p{Extended_Pictographic}(?:\u{FE0F}|\u{20E3}|[\u{1F3FB}-\u{1F3FF}]|\u{200D}\p{Extended_Pictographic}\u{FE0F}?)*$/u;

const SHORTCODE_WRAPPER = /^:+|:+$/g;

const customKey = (usable: ReadonlyArray<ReactableCustomEmoji>, name: string) =>
  Option.map(
    Array.findFirst(usable, (emoji) => emoji.name === name || Array.contains(emoji.aliases, name)),
    ({ id }) => customReactionKey(id),
  );

export const reactionKeyFor = ({ usable, input }: ReactionKeyForOptions) => {
  const trimmed = String.trim(input);

  if (SINGLE_EMOJI.test(trimmed)) {
    return Option.orElse(standardEmojiPresentation(trimmed), () => Option.some(trimmed));
  }

  const name = String.toLowerCase(trimmed.replace(SHORTCODE_WRAPPER, ""));

  return Option.orElse(customKey(usable, name), () => standardEmojiCharacter(name));
};
