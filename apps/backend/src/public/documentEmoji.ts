import type {
  ReintersectDocument,
  ReintersectJsonObject,
  ReintersectJsonValue,
} from "@reintersect/api";
import type { DocumentEmojiTextState, NormalizedDocumentEmojiMatch } from "@/public/types";
import { ReintersectEmojiCharacters } from "@reintersect/api/server";
import { Array, HashMap, Option, pipe } from "effect";
import emojiRegex from "emoji-regex";

const EMOJI_PRESENTATION_SELECTOR = "\uFE0F";
const TEXT_PRESENTATION_SELECTOR = "\uFE0E";
const REINTERSECT_EMOJI_REGEX = emojiRegex();
const INITIAL_DOCUMENT_EMOJI_STATE: DocumentEmojiTextState = { cursor: 0, nodes: [] };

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
  if (index === undefined) return Option.none<NormalizedDocumentEmojiMatch>();

  const trailing = text.slice(index + matched.length, index + matched.length + 1);
  if (trailing === TEXT_PRESENTATION_SELECTOR) {
    return Option.none<NormalizedDocumentEmojiMatch>();
  }

  const character =
    trailing === EMOJI_PRESENTATION_SELECTOR ? `${matched}${EMOJI_PRESENTATION_SELECTOR}` : matched;

  return pipe(
    HashMap.get(emojiByNormalizedCharacter, normalizeCharacter(character)),
    Option.filter(({ character: canonical }) =>
      canonical.includes(EMOJI_PRESENTATION_SELECTOR)
        ? character === canonical
        : normalizeCharacter(character) === canonical,
    ),
    Option.map(({ name }) => ({ character, index, name })),
  );
};

const textNode = (node: ReintersectJsonObject, text: string) =>
  text.length === 0 ? [] : [{ ...node, text }];

const emojiNode = (node: ReintersectJsonObject, name: string): ReintersectJsonObject => ({
  ...(Object.hasOwn(node, "marks") ? { marks: node.marks } : {}),
  attrs: { name },
  type: "emoji",
});

const normalizeTextNode = (node: ReintersectJsonObject, text: string) => {
  const matches = pipe(
    text.matchAll(REINTERSECT_EMOJI_REGEX),
    Array.fromIterable,
    Array.filterMap((match) => normalizedMatch(text, match)),
  );
  const state = pipe(
    matches,
    Array.reduce(INITIAL_DOCUMENT_EMOJI_STATE, (current, match) => ({
      cursor: match.index + match.character.length,
      nodes: pipe(
        current.nodes,
        Array.appendAll(textNode(node, text.slice(current.cursor, match.index))),
        Array.append(emojiNode(node, match.name)),
      ),
    })),
  );

  return pipe(state.nodes, Array.appendAll(textNode(node, text.slice(state.cursor))));
};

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
