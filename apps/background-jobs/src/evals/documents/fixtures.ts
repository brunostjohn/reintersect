import type { DocumentsFixture } from "#evals/documents/types";
import { createHash } from "node:crypto";
import { Path } from "@effect/platform";
import { Array, Effect, pipe, Schema } from "effect";
import {
  DOCUMENT_SUMMARY_SAMPLE_MAX_BYTES,
  DocumentSummaryInputSchema,
} from "#assets/documentSummary.prompt";
import {
  readAllNumberedFixtureDirectories,
  readJsonFixture,
  readNumberedFixtureDirectories,
} from "#evals/corpus";
import { DocumentsGoldSchema } from "#evals/documents/types";

export class DocumentsFixtureError extends Schema.TaggedError<DocumentsFixtureError>()(
  "DocumentsFixtureError",
  { fixture: Schema.String, issues: Schema.Array(Schema.String) },
) {}

const APPROXIMATE_CHARS_PER_TOKEN = 4;

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export const documentsFixtureIssues = ({ input, gold }: Omit<DocumentsFixture, "name" | "hash">) =>
  pipe(
    [
      new TextEncoder().encode(input.sample).byteLength > DOCUMENT_SUMMARY_SAMPLE_MAX_BYTES
        ? `sample exceeds ${DOCUMENT_SUMMARY_SAMPLE_MAX_BYTES} bytes`
        : null,
      input.outline.length === 0 ? "outline is empty" : null,
      gold.length.summaryMinWords > gold.length.summaryMaxWords
        ? "summaryMinWords exceeds summaryMaxWords"
        : null,
      ...Array.map(input.outline, (entry, index) =>
        entry.number === index + 1 ? null : `outline entry ${index} is numbered ${entry.number}`,
      ),
      ...Array.map(gold.mustNotClaim, (trap) =>
        Array.some(gold.mustMention, (fact) => fact.toLowerCase() === trap.toLowerCase())
          ? `"${trap}" is both required and a trap`
          : null,
      ),
    ],
    Array.filter((issue): issue is string => issue !== null),
  );

const readDocumentsFixture = Effect.fn("evals.documents.readFixture")(function* (
  directory: string,
  name: string,
) {
  const path = yield* Path.Path;

  const input = yield* readJsonFixture(
    path.join(directory, "input.json"),
    DocumentSummaryInputSchema,
  );
  const gold = yield* readJsonFixture(path.join(directory, "gold.json"), DocumentsGoldSchema);
  const issues = documentsFixtureIssues({ input, gold });
  if (Array.isNonEmptyReadonlyArray(issues)) {
    return yield* new DocumentsFixtureError({ fixture: name, issues });
  }

  return {
    name: name.replace(/\.json$/, ""),
    hash: sha256(JSON.stringify({ input, gold })),
    input,
    gold,
  } satisfies DocumentsFixture;
});

const unwrap = (entries: ReadonlyArray<{ readonly value: DocumentsFixture }>) =>
  Array.map(entries, (entry) => entry.value);

export const readDocumentsFixtures = (directory: string) =>
  readNumberedFixtureDirectories(directory, readDocumentsFixture).pipe(Effect.map(unwrap));

export const readAllDocumentsFixtures = (directory: string) =>
  readAllNumberedFixtureDirectories(directory, readDocumentsFixture).pipe(Effect.map(unwrap));

export const documentsCorpusHash = (fixtures: ReadonlyArray<DocumentsFixture>) =>
  sha256(
    Array.join(
      Array.map(fixtures, (fixture) => `${fixture.name}:${fixture.hash}`),
      "\n",
    ),
  );

export const approximateSampleTokens = (fixture: DocumentsFixture) =>
  Math.ceil(fixture.input.sample.length / APPROXIMATE_CHARS_PER_TOKEN);

const sumBy = (
  fixtures: ReadonlyArray<DocumentsFixture>,
  read: (fixture: DocumentsFixture) => number,
) => Array.reduce(fixtures, 0, (total, fixture) => total + read(fixture));

export const validateDocumentsCorpus = (directory: string) =>
  readDocumentsFixtures(directory).pipe(
    Effect.map((fixtures) => ({
      mode: "validate" as const,
      directory,
      corpusHash: documentsCorpusHash(fixtures),
      diagnostic: { modelCalls: 0 as const },
      summary: {
        fixtures: fixtures.length,
        mustMention: sumBy(fixtures, (fixture) => fixture.gold.mustMention.length),
        shortMustMention: sumBy(fixtures, (fixture) => fixture.gold.shortMustMention.length),
        mustNotClaim: sumBy(fixtures, (fixture) => fixture.gold.mustNotClaim.length),
        sampleChars: sumBy(fixtures, (fixture) => fixture.input.sample.length),
        approximateSampleTokens: sumBy(fixtures, approximateSampleTokens),
      },
      fixtures: Array.map(fixtures, (fixture) => ({
        fixture: fixture.name,
        kind: fixture.input.kind,
        slice: fixture.gold.slice,
        parts: fixture.input.outline.length,
        outlineChars: Array.reduce(fixture.input.outline, 0, (total, part) => total + part.chars),
        sampleChars: fixture.input.sample.length,
        mustMention: fixture.gold.mustMention.length,
        shortMustMention: fixture.gold.shortMustMention.length,
        mustNotClaim: fixture.gold.mustNotClaim.length,
      })),
    })),
  );
