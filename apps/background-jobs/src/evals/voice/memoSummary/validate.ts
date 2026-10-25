import type { NamedMemoSummaryFixture } from "./fixture.ts";
import { VoiceMemoItemKindSchema } from "@reintersect/voice";
import { Array, Console, Effect, pipe, Record, Schema } from "effect";
import { CHARS_PER_TOKEN } from "#evals/structuring/frontier/estimate";
import { expectedKinds, MEMO_SUMMARY_SLICES, readMemoSummaryFixtures } from "./fixture.ts";
import { prepareMemoSummary } from "./input.ts";
import { memoSummaryFixtureProblems } from "./problems.ts";

export class MemoSummaryFixtureError extends Schema.TaggedError<MemoSummaryFixtureError>()(
  "MemoSummaryFixtureError",
  { message: Schema.String },
) {}

const tokensOf = (text: string) => Math.ceil(text.length / CHARS_PER_TOKEN);

export const memoSummaryCorpusSummary = (fixtures: ReadonlyArray<NamedMemoSummaryFixture>) => {
  const prepared = Array.map(fixtures, ({ value }) => prepareMemoSummary(value));
  const modelPath = Array.filter(prepared, ({ short }) => !short);
  const required = Array.filter(
    Array.flatMap(fixtures, ({ value }) => value.expected.items),
    (item) => !item.optional,
  );

  return {
    fixtures: fixtures.length,
    shortFixtures: prepared.length - modelPath.length,
    bySlice: Record.fromEntries(
      Array.map(
        MEMO_SUMMARY_SLICES,
        (slice) =>
          [slice, Array.filter(fixtures, ({ value }) => value.slice === slice).length] as const,
      ),
    ),
    requiredItemsByKind: Record.fromEntries(
      Array.map(
        VoiceMemoItemKindSchema.literals,
        (kind) =>
          [
            kind,
            Array.filter(required, (item) => expectedKinds(item).includes(kind)).length,
          ] as const,
      ),
    ),
    openItems: Array.reduce(fixtures, 0, (sum, { value }) => sum + value.open.length),
    expectedResolved: Array.reduce(
      fixtures,
      0,
      (sum, { value }) => sum + value.expected.resolved.length,
    ),
    openWithoutResolution: Array.filter(
      fixtures,
      ({ value }) =>
        Array.isNonEmptyReadonlyArray(value.open) && value.expected.resolved.length === 0,
    ).length,
    promptTokensPerRun: Array.reduce(
      modelPath,
      0,
      (sum, { request }) => sum + tokensOf(request.system) + tokensOf(request.prompt),
    ),
  };
};

export const validateMemoSummaryCorpus = Effect.fn("evals.voice.memoSummary.validate")(function* (
  directory: string,
) {
  const fixtures = yield* readMemoSummaryFixtures(directory);
  const problems = pipe(
    fixtures,
    Array.map(({ name, value }) => ({
      fixture: name,
      problems: memoSummaryFixtureProblems(value),
    })),
    Array.filter(({ problems: found }) => found.length > 0),
  );

  yield* Console.log(
    JSON.stringify(
      {
        mode: "memo-summary validate",
        directory,
        diagnostic: { modelCalls: 0 },
        summary: memoSummaryCorpusSummary(fixtures),
        fixtures: Array.map(fixtures, ({ name, value }) => {
          const { short, words, candidates, request } = prepareMemoSummary(value);

          return {
            fixture: name,
            slice: value.slice,
            short,
            words,
            openCandidates: candidates.length,
            promptTokens: short ? 0 : tokensOf(request.system) + tokensOf(request.prompt),
          };
        }),
        problems,
      },
      null,
      2,
    ),
  );

  if (Array.isNonEmptyReadonlyArray(problems)) {
    return yield* new MemoSummaryFixtureError({
      message: `${problems.length} memo summary fixtures have problems; see the list above`,
    });
  }
});
