import { type UntrustedContentOptions, untrustedContent } from "@reintersect/effect/utils";
import { MEMORY_FACT_CHAR_CAP, MEMORY_PROFILE_CHAR_CAP } from "./memoryBudget";

const PROMPT_CONTEXT_VALUE_CHAR_CAP = 200;

const isControlCodePoint = (codePoint: number) =>
  codePoint < 32 || (codePoint >= 127 && codePoint <= 159);

const neutralizeControlCharacters = (value: string, keepNewlines: boolean) =>
  Array.from(value, (character) => {
    if (keepNewlines && character === "\n") return character;

    return isControlCodePoint(character.codePointAt(0) ?? 0) ? " " : character;
  }).join("");

const escapeMarkup = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const flattenedLine = (value: string, maxChars: number) =>
  neutralizeControlCharacters(value, false).replaceAll(/\s+/g, " ").trim().slice(0, maxChars);

const singleLine = (value: string, maxChars: number) =>
  escapeMarkup(flattenedLine(value, maxChars));

export const promptContextValue = (value: string) =>
  singleLine(value, PROMPT_CONTEXT_VALUE_CHAR_CAP);

export const promptMemoryText = (value: string) => singleLine(value, MEMORY_FACT_CHAR_CAP);

export const promptUntrustedMemoryText = ({ source, text }: UntrustedContentOptions) =>
  untrustedContent({ source, text: flattenedLine(text, MEMORY_FACT_CHAR_CAP) });

export const promptProfileText = (value: string) =>
  escapeMarkup(
    neutralizeControlCharacters(value, true)
      .replaceAll(/[^\S\n]+/g, " ")
      .replaceAll(/ ?\n ?/g, "\n")
      .replaceAll(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, MEMORY_PROFILE_CHAR_CAP),
  );
