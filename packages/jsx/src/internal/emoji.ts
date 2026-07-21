import type {
  CompiledNode,
  EmojiTextState,
  ErrorPath,
  NormalizedEmojiMatch,
} from "@/internal/types";
import { Array, HashMap, Option, pipe } from "effect";
import emojiRegex from "emoji-regex";
import { ReintersectEmojiCharacters } from "@/emojiCharacters.generated";

const EMOJI_PRESENTATION_SELECTOR = "\uFE0F";
const TEXT_PRESENTATION_SELECTOR = "\uFE0E";
const REINTERSECT_EMOJI_REGEX = emojiRegex();
const INITIAL_EMOJI_TEXT_STATE: EmojiTextState = { cursor: 0, nodes: [] };

const normalizeCharacter = (character: string) =>
  character.replaceAll(EMOJI_PRESENTATION_SELECTOR, "");

const emojiByNormalizedCharacter = pipe(
  ReintersectEmojiCharacters,
  Array.map(([name, character]) => [normalizeCharacter(character), { character, name }] as const),
  HashMap.fromIterable,
);

const normalizedMatch = (text: string, match: RegExpMatchArray) => {
  const [matched] = match;
  const { index } = match;
  if (index === undefined) return Option.none<NormalizedEmojiMatch>();

  const trailing = text.slice(index + matched.length, index + matched.length + 1);
  if (trailing === TEXT_PRESENTATION_SELECTOR) return Option.none<NormalizedEmojiMatch>();

  const character =
    trailing === EMOJI_PRESENTATION_SELECTOR ? `${matched}${EMOJI_PRESENTATION_SELECTOR}` : matched;
  const definition = HashMap.get(emojiByNormalizedCharacter, normalizeCharacter(character));

  return pipe(
    definition,
    Option.filter(({ character: canonical }) =>
      canonical.includes(EMOJI_PRESENTATION_SELECTOR)
        ? character === canonical
        : normalizeCharacter(character) === canonical,
    ),
    Option.map(({ name }) => ({ character, index, name })),
  );
};

const textNode = (text: string, path: ErrorPath): ReadonlyArray<CompiledNode> =>
  text.length === 0
    ? []
    : [{ category: "inline", name: "text", node: { text, type: "text" }, path }];

const emojiNode = (name: string, path: ErrorPath): CompiledNode => ({
  category: "inline",
  name: "emoji",
  node: { attrs: { name }, type: "emoji" },
  path,
});

export const compileEmojiText = (text: string, path: ErrorPath) => {
  const matches = pipe(
    text.matchAll(REINTERSECT_EMOJI_REGEX),
    Array.fromIterable,
    Array.filterMap((match) => normalizedMatch(text, match)),
  );
  const state = pipe(
    matches,
    Array.reduce(INITIAL_EMOJI_TEXT_STATE, (current, match) => ({
      cursor: match.index + match.character.length,
      nodes: pipe(
        current.nodes,
        Array.appendAll(textNode(text.slice(current.cursor, match.index), path)),
        Array.append(emojiNode(match.name, path)),
      ),
    })),
  );

  return pipe(state.nodes, Array.appendAll(textNode(text.slice(state.cursor), path)));
};
