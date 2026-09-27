import type { DocumentSummaryPart } from "#jobs/summarizeDocument/types";
import { Array, Option, pipe } from "effect";
import {
  DOCUMENT_SHORT_SUMMARY_MAX_WORDS,
  DOCUMENT_SUMMARY_WORDS,
} from "#assets/documentSummary.prompt";
import { utf8ByteLength } from "#assets/textCap";
import { TINY_DOCUMENT_SUMMARY_BYTES } from "#jobs/summarizeDocument/input";

const WHITESPACE_RUN = /\s+/gu;
const PART_SEPARATOR = "\n";

const normalise = (text: string) => text.replace(WHITESPACE_RUN, " ").trim();

const clipWords = (text: string, maxWords: number) => {
  const words = text.split(" ");

  return words.length <= maxWords ? text : `${Array.join(Array.take(words, maxWords), " ")}…`;
};

export const localDocumentSummary = (parts: ReadonlyArray<DocumentSummaryPart>) => {
  const text = pipe(
    parts,
    Array.map((part) => part.text),
    Array.join(PART_SEPARATOR),
  );

  if (utf8ByteLength(text) > TINY_DOCUMENT_SUMMARY_BYTES) return Option.none();

  const firstLine = pipe(
    text.split(PART_SEPARATOR),
    Array.map(normalise),
    Array.findFirst((line) => line.length > 0),
    Option.getOrElse(() => ""),
  );

  return Option.some({
    model: null,
    shortSummary: clipWords(firstLine, DOCUMENT_SHORT_SUMMARY_MAX_WORDS),
    summary: clipWords(normalise(text), DOCUMENT_SUMMARY_WORDS.max),
  });
};
