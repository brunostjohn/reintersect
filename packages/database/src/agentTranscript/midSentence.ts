import { Array, Option, pipe, String } from "effect";

const LEADING_WORD = /^[\p{L}\p{N}]+/u;

const UPPERCASE_LETTER = /\p{Lu}/u;

const FIRST_PERSON = /^I(?![\p{L}\p{N}])/u;

const NAME_SEPARATORS = /[^\p{L}\p{N}]/gu;

const comparableName = (name: string) => name.replace(NAME_SEPARATORS, "").toLowerCase();

const keepsCapital = (text: string, word: string, properNouns: ReadonlyArray<string>) =>
  UPPERCASE_LETTER.test(word.slice(1)) ||
  FIRST_PERSON.test(text) ||
  Array.some(properNouns, (name) => comparableName(name) === comparableName(word));

export const midSentence = (text: string, properNouns: ReadonlyArray<string> = []) =>
  pipe(
    Option.fromNullable(LEADING_WORD.exec(text)?.[0]),
    Option.filter((word) => !keepsCapital(text, word, properNouns)),
    Option.match({ onNone: () => text, onSome: () => String.uncapitalize(text) }),
  );
