import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";
import { Array, Option, String } from "effect";

const INITIALS_LIMIT = 2;

export const firstLetter = (text: string) =>
  Option.getOrElse(Array.head(Array.fromIterable(text.trim())), () => "").toUpperCase();

export const personInitials = (name: string) =>
  Array.join(
    Array.map(
      Array.take(Array.filter(name.split(/\s+/u), String.isNonEmpty), INITIALS_LIMIT),
      firstLetter,
    ),
    "",
  );

export const paletteColor = (seed: string) =>
  getColor(DEFAULT_COLORS, stringHash(seed) % DEFAULT_COLORS.length);
