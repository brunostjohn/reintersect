import type {
  ReintersectDocument,
  ReintersectJsonObject,
  ReintersectJsonValue,
} from "@reintersect/api";
import type { TextMatch } from "./types";
import { ReintersectEmojiCharacters } from "@reintersect/api/server";
import { Array, HashMap, Option, pipe } from "effect";
import emojiRegex from "emoji-regex";
import { splitTextAtMatches } from "./documentText";

const EMOJI_PRESENTATION_SELECTOR = "\uFE0F";
const TEXT_PRESENTATION_SELECTOR = "\uFE0E";
const REINTERSECT_EMOJI_REGEX = emojiRegex();

const normalizeCharacter = (character: string) =>
  character.replaceAll(EMOJI_PRESENTATION_SELECTOR, "");

const emojiByNormalizedCharacter = pipe(
  ReintersectEmojiCharacters,
  Array.map(([name, character]) => [normalizeCharacter(character), { character, name }] as const),
  HashMap.fromIterable,
);

const emojiCharacterMatch = (text: string, match: RegExpMatchArray) => {
  const [matched] = match;
  const { index } = match;
  if (index === undefined) return Option.none<TextMatch<string>>();

  const trailing = text.slice(index + matched.length, index + matched.length + 1);
  if (trailing === TEXT_PRESENTATION_SELECTOR) return Option.none<TextMatch<string>>();

  const character =
    trailing === EMOJI_PRESENTATION_SELECTOR ? `${matched}${EMOJI_PRESENTATION_SELECTOR}` : matched;

  return pipe(
    HashMap.get(emojiByNormalizedCharacter, normalizeCharacter(character)),
    Option.filter(({ character: canonical }) =>
      canonical.includes(EMOJI_PRESENTATION_SELECTOR)
        ? character === canonical
        : normalizeCharacter(character) === canonical,
    ),
    Option.map(({ name }): TextMatch<string> => ({ index, length: character.length, value: name })),
  );
};

export const emojiCharacterSegments = (text: string) =>
  splitTextAtMatches(
    text,
    pipe(
      text.matchAll(REINTERSECT_EMOJI_REGEX),
      Array.fromIterable,
      Array.filterMap((match) => emojiCharacterMatch(text, match)),
    ),
  );

const emojiNode = (node: ReintersectJsonObject, name: string): ReintersectJsonObject => ({
  ...(Object.hasOwn(node, "marks") ? { marks: node.marks } : {}),
  attrs: { name },
  type: "emoji",
});

const normalizeTextNode = (node: ReintersectJsonObject, text: string) =>
  Array.map(
    emojiCharacterSegments(text),
    (segment): ReintersectJsonObject =>
      segment.kind === "text" ? { ...node, text: segment.text } : emojiNode(node, segment.value),
  );

const isJsonObject = (value: ReintersectJsonValue): value is ReintersectJsonObject =>
  typeof value === "object" && value !== null && !globalThis.Array.isArray(value);

const normalizeNode = (
  node: ReintersectJsonObject,
  insideCodeBlock: boolean,
): ReadonlyArray<ReintersectJsonObject> => {
  if (!insideCodeBlock && node.type === "text" && typeof node.text === "string") {
    return normalizeTextNode(node, node.text);
  }

  const nestedCodeBlock = insideCodeBlock || node.type === "codeBlock";
  const content = globalThis.Array.isArray(node.content)
    ? pipe(
        node.content,
        Array.flatMap((child) =>
          isJsonObject(child) ? normalizeNode(child, nestedCodeBlock) : [child],
        ),
      )
    : undefined;

  return [
    {
      ...node,
      ...(content === undefined ? {} : { content }),
    },
  ];
};

export const normalizeDocumentEmojis = (document: ReintersectDocument) =>
  pipe(
    normalizeNode(document, false),
    Array.head,
    Option.getOrElse(() => document),
  );
