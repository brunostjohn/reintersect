import { Array, HashSet, Option, pipe } from "effect";

const SAFE_SCHEMES = HashSet.make("http", "https", "mailto", "tel");

const hasControlCharacter = (value: string) =>
  pipe(
    value,
    Array.fromIterable,
    Array.some((character) => {
      const code = character.charCodeAt(0);

      return code < 32 || code === 127;
    }),
  );

export const isSafeLink = (href: string) => {
  const normalizedHref = href.trim();

  if (
    hasControlCharacter(normalizedHref) ||
    normalizedHref.startsWith("//") ||
    normalizedHref.includes("\\")
  ) {
    return false;
  }

  return pipe(
    Option.fromNullable(/^([A-Za-z][A-Za-z0-9+.-]*):/.exec(normalizedHref)?.[1]),
    Option.map((scheme) => scheme.toLowerCase()),
    Option.match({
      onNone: () => true,
      onSome: (scheme) => HashSet.has(SAFE_SCHEMES, scheme),
    }),
  );
};
