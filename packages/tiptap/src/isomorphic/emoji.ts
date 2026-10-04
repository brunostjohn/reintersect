import { Array, HashMap, Option, Predicate, pipe } from "effect";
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

export const emojiVersionSample = (version: number) => HashMap.get(emojiVersionSamples(), version);
