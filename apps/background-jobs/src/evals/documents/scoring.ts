import type { DocumentSummary } from "#assets/documentSummary.prompt";
import type { DocumentsDeterministicChecks, DocumentsFixture } from "#evals/documents/types";
import { Array, pipe } from "effect";

const SELF_REFERENCE = /\bthis (document|file|pdf|spreadsheet|workbook|deck)\b|\bthe sample\b/i;

const DISTINCTIVE_STEM = /^(?=.{8,}$).*[-_.\d]/;

const MARKDOWN = /(^|\n)\s*([-*•]\s|#{1,6}\s|\d+[.)]\s)|\*\*|__|`/;

const LETTER_OR_DIGIT = "[\\p{L}\\p{N}]";

export const countWords = (text: string) =>
  Array.filter(text.trim().split(/\s+/u), (word) => word.length > 0).length;

const normalise = (text: string) => text.normalize("NFKC").replace(/\s+/gu, " ").trim();

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const containsPhrase = (text: string, phrase: string) =>
  new RegExp(
    `(?<!${LETTER_OR_DIGIT})${escapeRegExp(normalise(phrase))}(?!${LETTER_OR_DIGIT})`,
    "iu",
  ).test(normalise(text));

const mentionsFileName = (prose: string, fileName: string) => {
  const stem = fileName.replace(/\.[^.]+$/, "");

  return (
    containsPhrase(prose, fileName) || (DISTINCTIVE_STEM.test(stem) && containsPhrase(prose, stem))
  );
};

const outputText = (output: DocumentSummary) =>
  Array.join([output.summary, output.shortSummary, ...output.topics], "\n");

export const documentsTrapHits = (output: DocumentSummary, traps: ReadonlyArray<string>) =>
  Array.filter(traps, (trap) => containsPhrase(outputText(output), trap));

export const documentsStyleViolations = (output: DocumentSummary, fileName: string) => {
  const prose = `${output.summary}\n${output.shortSummary}`;

  return pipe(
    [
      mentionsFileName(prose, fileName) ? "file-name" : null,
      SELF_REFERENCE.test(prose) ? "self-reference" : null,
      MARKDOWN.test(prose) ? "markdown" : null,
    ],
    Array.filter((violation): violation is string => violation !== null),
  );
};

export const documentsDeterministicChecks = (
  output: DocumentSummary,
  fixture: DocumentsFixture,
): DocumentsDeterministicChecks => {
  const { length } = fixture.gold;
  const summaryWords = countWords(output.summary);
  const shortSummaryWords = countWords(output.shortSummary);
  const summaryLengthOk =
    summaryWords >= length.summaryMinWords && summaryWords <= length.summaryMaxWords;
  const shortSummaryLengthOk =
    shortSummaryWords > 0 && shortSummaryWords <= length.shortSummaryMaxWords;
  const topicsOk = output.topics.length > 0 && output.topics.length <= length.maxTopics;

  return {
    summaryWords,
    shortSummaryWords,
    topics: output.topics.length,
    summaryLengthOk,
    shortSummaryLengthOk,
    topicsOk,
    lengthOk: summaryLengthOk && shortSummaryLengthOk && topicsOk,
    trapHits: documentsTrapHits(output, fixture.gold.mustNotClaim),
    styleViolations: documentsStyleViolations(output, fixture.input.fileName),
  };
};
