import { Array, HashMap, Option, Order, Predicate, pipe } from "effect";
import {
  STANDARD_EMOJI_FALLBACK_IMAGE_BASE,
  StandardEmojiCatalog,
} from "#isomorphic/standardEmojis.generated.ts";

export interface EmojiNodePresentation {
  readonly name: string;
  readonly character: string;
  readonly version: number;
  readonly fallbackImage: string | undefined;
}

interface LazyValue<A> {
  value?: A;
}

const lazily = <A>(build: () => A) => {
  const cache: LazyValue<A> = {};

  return () => (cache.value ??= build());
};

const standardEmojiNames = lazily(() => {
  const shortcodeEntries = Array.flatMap(StandardEmojiCatalog, ([name, , shortcodes]) =>
    Array.map(shortcodes, (shortcode) => [shortcode.toLowerCase(), name] as const),
  );
  const nameEntries = Array.map(
    StandardEmojiCatalog,
    ([name]) => [name.toLowerCase(), name] as const,
  );

  return HashMap.fromIterable([...shortcodeEntries, ...nameEntries]);
});

const standardEmojiCharacters = lazily(() => {
  const shortcodeEntries = Array.flatMap(StandardEmojiCatalog, ([, character, shortcodes]) =>
    Array.map(shortcodes, (shortcode) => [shortcode.toLowerCase(), character] as const),
  );
  const nameEntries = Array.map(
    StandardEmojiCatalog,
    ([name, character]) => [name.toLowerCase(), character] as const,
  );

  return HashMap.fromIterable([...shortcodeEntries, ...nameEntries]);
});

const emojiNodePresentations = lazily(() =>
  pipe(
    StandardEmojiCatalog,
    Array.flatMap(([name, character, shortcodes, version, fallbackImage]) => {
      const presentation: EmojiNodePresentation = {
        name,
        character,
        version,
        fallbackImage:
          fallbackImage === null
            ? undefined
            : `${STANDARD_EMOJI_FALLBACK_IMAGE_BASE}${fallbackImage}.png`,
      };

      return Array.map([name, ...shortcodes], (key) => [key, presentation] as const);
    }),
    Array.reverse,
    HashMap.fromIterable,
  ),
);

const emojiVersionSamples = lazily(() =>
  pipe(
    StandardEmojiCatalog,
    Array.map(([, character, , version]) => [version, character] as const),
    Array.reverse,
    HashMap.fromIterable,
  ),
);

const shortcodeCandidates = (name: string) => {
  const lowered = name.toLowerCase();

  return [lowered, lowered.replaceAll("-", "_"), lowered.replaceAll("_", "-")];
};

export const standardEmojiName = (shortcode: string) => {
  const names = standardEmojiNames();

  return pipe(
    shortcodeCandidates(shortcode),
    Array.findFirst((candidate) => HashMap.get(names, candidate)),
  );
};

export const isStandardEmojiShortcode = (name: string) => Option.isSome(standardEmojiName(name));

export const standardEmojiCharacter = (name: string) => {
  const characters = standardEmojiCharacters();

  return pipe(
    shortcodeCandidates(name),
    Array.findFirst((candidate) => HashMap.get(characters, candidate)),
  );
};

export const emojiNodePresentation = (name: unknown) =>
  pipe(
    Option.liftPredicate(name, Predicate.isString),
    Option.flatMap((key) => HashMap.get(emojiNodePresentations(), key)),
  );

export const emojiNodeCharacter = (name: unknown) =>
  Option.map(emojiNodePresentation(name), ({ character }) => character);

export const emojiNodeText = (name: unknown) =>
  Option.getOrElse(emojiNodeCharacter(name), () => `:${name}:`);

export const emojiVersionSample = (version: number) => HashMap.get(emojiVersionSamples(), version);

export const emojiNameToNative = (name: string | null | undefined) =>
  pipe(
    Option.fromNullable(name),
    Option.filter((value) => value.length > 0),
    Option.match({
      onNone: () => "",
      onSome: (value) => Option.getOrElse(standardEmojiCharacter(value), () => `:${value}:`),
    }),
  );

export const emojiNameToNativeStrict = (name: string) =>
  Option.getOrUndefined(standardEmojiCharacter(name));

const emojiNamesByCharacter = lazily(() =>
  pipe(
    StandardEmojiCatalog,
    Array.map(([name, character]) => [character, name] as const),
    Array.reverse,
    HashMap.fromIterable,
  ),
);

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const LONGEST_FIRST = Order.reverse(Order.mapInput(Order.number, (value: string) => value.length));

const emojiAlternation = lazily(() =>
  pipe(
    StandardEmojiCatalog,
    Array.map(([, character]) => character),
    Array.dedupe,
    Array.sort(LONGEST_FIRST),
    Array.map(escapeRegExp),
    (alternatives) => new RegExp(alternatives.join("|"), "gu"),
  ),
);

export const emojiCharToName = (character: string) =>
  Option.getOrUndefined(HashMap.get(emojiNamesByCharacter(), character));

const EMOJI_PRESENTATION_SELECTOR = "\uFE0F";

const withoutEmojiPresentation = (character: string) =>
  character.replaceAll(EMOJI_PRESENTATION_SELECTOR, "");

const standardEmojiCharactersByBase = lazily(() =>
  pipe(
    StandardEmojiCatalog,
    Array.map(([, character]) => [withoutEmojiPresentation(character), character] as const),
    Array.reverse,
    HashMap.fromIterable,
  ),
);

export const standardEmojiPresentation = (character: string) =>
  HashMap.get(standardEmojiCharactersByBase(), withoutEmojiPresentation(character));

const SEQUENCE_CODE_POINTS = new Set([0x20_0d, 0xfe_0e, 0xfe_0f, 0x20_e3]);

const isSequenceCodePoint = (codePoint: number | undefined) =>
  codePoint !== undefined &&
  (SEQUENCE_CODE_POINTS.has(codePoint) || (codePoint >= 0x1_f3_fb && codePoint <= 0x1_f3_ff));

interface MidSequenceOptions {
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly previousEnd: number;
}

const isMidSequence = ({ text, start, end, previousEnd }: MidSequenceOptions) => {
  if (isSequenceCodePoint(text.codePointAt(end))) return true;
  if (start === 0 || start === previousEnd) return false;
  const beforeLow = text.codePointAt(start - 1);
  const beforeHigh = start >= 2 ? text.codePointAt(start - 2) : undefined;

  return (
    isSequenceCodePoint(beforeLow) ||
    (beforeHigh !== undefined && beforeHigh > 0xff_ff && isSequenceCodePoint(beforeHigh))
  );
};

export type EmojiTextSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "emoji"; readonly name: string };

interface SplitState {
  readonly segments: readonly EmojiTextSegment[];
  readonly consumedUpTo: number;
}

const textSegment = (text: string): readonly EmojiTextSegment[] =>
  text.length > 0 ? [{ kind: "text", text }] : [];

export const splitTextByEmoji = (text: string): EmojiTextSegment[] => {
  const { segments, consumedUpTo } = [...text.matchAll(emojiAlternation())].reduce<SplitState>(
    (state, match) => {
      const name = emojiCharToName(match[0]);
      const index = match.index ?? 0;
      const end = index + match[0].length;
      if (
        name === undefined ||
        index < state.consumedUpTo ||
        isMidSequence({ text, start: index, end, previousEnd: state.consumedUpTo })
      ) {
        return state;
      }

      return {
        segments: [
          ...state.segments,
          ...textSegment(text.slice(state.consumedUpTo, index)),
          { kind: "emoji", name },
        ],
        consumedUpTo: end,
      };
    },
    { segments: [], consumedUpTo: 0 },
  );

  return [...segments, ...textSegment(text.slice(consumedUpTo))];
};
