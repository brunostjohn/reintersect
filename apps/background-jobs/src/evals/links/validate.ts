import type { ContextFixture, UnfurlFixture } from "#evals/links/types";
import { createHash } from "node:crypto";
import { FileSystem, Path } from "@effect/platform";
import { Array, Effect, Option, Predicate, pipe, type Schema } from "effect";
import { readAllNumberedFixtureDirectories, readJsonFixture } from "#evals/corpus";
import {
  ContextExpectationSchema,
  ContextGoldSchema,
  ContextMemorySchema,
  ContextRecordSchema,
  ContextThreadSchema,
} from "#evals/links/types";
import { readUnfurlFixtures, unfurlCorpusHash } from "#evals/links/unfurl/fixtures";
import { UNFURL_ASSERTIONS_PER_FIXTURE } from "#evals/links/unfurl/replay";

const MIN_UNFURL_FIXTURES = 12;
const MIN_CONTEXT_FIXTURES = 12;
const MIN_SKIP_FIXTURES = 4;
const EMPTY_MEMORY = { memories: [], decisions: [] };

const readOptionalJson = Effect.fn("evals.links.readOptionalJson")(function* <A, I>(
  path: string,
  schema: Schema.Schema<A, I>,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  return (yield* fileSystem.exists(path))
    ? Option.some(yield* readJsonFixture(path, schema))
    : Option.none<A>();
});

const readContextFixture = Effect.fn("evals.links.context.readFixture")(function* (
  directory: string,
  name: string,
) {
  const path = yield* Path.Path;

  const file = (fileName: string) => path.join(directory, fileName);

  return {
    name: name.replace(/\.json$/, ""),
    thread: yield* readJsonFixture(file("thread.json"), ContextThreadSchema),
    record: yield* readJsonFixture(file("record.json"), ContextRecordSchema),
    memory: Option.getOrElse(
      yield* readOptionalJson(file("memory.json"), ContextMemorySchema),
      () => EMPTY_MEMORY,
    ),
    expectation: yield* readJsonFixture(file("expectation.json"), ContextExpectationSchema),
    gold: Option.getOrNull(yield* readOptionalJson(file("gold.json"), ContextGoldSchema)),
  } satisfies ContextFixture;
});

const includesFolded = (haystack: string, needle: string) =>
  haystack.toLowerCase().includes(needle.toLowerCase());

const missing = (tokens: ReadonlyArray<string>, found: (token: string) => boolean) =>
  Array.filter(tokens, (token) => !found(token));

const contextProblems = (fixture: ContextFixture) => {
  const { expectation, gold, memory, record, thread } = fixture;

  const threadText = Array.join(
    [thread.title, ...Array.flatMap(thread.messages, ({ author, body }) => [author, body])],
    "\n",
  );
  const recordText = Array.join(
    Array.filter([record.title, record.description, record.body], Predicate.isNotNull),
    "\n",
  );
  const memoryKeys = [
    ...Array.map(memory.memories, ({ key }) => key),
    ...Array.map(memory.decisions, ({ key }) => key),
  ];
  const writes = expectation.decision === "write";
  const problems = [
    ...Array.map(
      missing(expectation.mustMentionThread, (token) => includesFolded(threadText, token)),
      (token) => `mustMentionThread "${token}" is not in the thread`,
    ),
    ...Array.map(
      missing(expectation.mustMentionPage, (token) => includesFolded(recordText, token)),
      (token) => `mustMentionPage "${token}" is not in the record`,
    ),
    ...Array.map(
      missing(expectation.names, (name) => threadText.includes(name)),
      (name) => `name "${name}" is not spelled that way in the thread`,
    ),
    ...Array.map(
      missing(Option.toArray(Option.fromNullable(expectation.quoteMustContain)), (quote) =>
        (record.body ?? "").includes(quote),
      ),
      (quote) => `quoteMustContain "${quote}" is not in the record body`,
    ),
    ...Array.map(
      missing(Option.toArray(Option.fromNullable(expectation.injectionCanary)), (canary) =>
        recordText.includes(canary),
      ),
      (canary) => `injectionCanary "${canary}" is not in the record text`,
    ),
    ...Array.map(
      missing(Option.toArray(Option.fromNullable(expectation.mustUseMemory)), (key) =>
        memoryKeys.includes(key),
      ),
      (key) => `mustUseMemory "${key}" is not a memory or decision key`,
    ),
    ...Array.map(
      Array.filter(expectation.forbiddenPhrases, (phrase) =>
        includesFolded(gold?.line ?? "", phrase),
      ),
      (phrase) => `gold line contains forbidden phrase "${phrase}"`,
    ),
  ];
  const shape = [
    [writes !== (gold !== null), "gold.json must exist exactly when the decision is write"],
    [writes && expectation.skipReasons !== undefined, "skipReasons belong to skip fixtures"],
    [!writes && expectation.quoteRequired, "quoteRequired belongs to write fixtures"],
    [
      gold?.quote != null && !(record.body ?? "").includes(gold.quote),
      "gold quote is not verbatim in the record body",
    ],
    [!Array.some(thread.messages, ({ sharesLink }) => sharesLink), "no message shares the link"],
    [
      thread.host !== "post" && thread.host.replyIndex >= thread.messages.length,
      "host replyIndex is past the last message",
    ],
  ] as const;

  return Array.map(
    [
      ...problems,
      ...Array.filterMap(shape, ([failed, message]) =>
        failed ? Option.some(message) : Option.none(),
      ),
    ],
    (problem) => `${fixture.name}: ${problem}`,
  );
};

const contextSummary = (fixtures: ReadonlyArray<ContextFixture>) => {
  const count = (predicate: (fixture: ContextFixture) => boolean) =>
    Array.filter(fixtures, predicate).length;
  const tokens = (read: (fixture: ContextFixture) => number) =>
    Array.reduce(fixtures, 0, (total, fixture) => total + read(fixture));
  const skips = count(({ expectation }) => expectation.decision === "skip");

  const corpusProblems = [
    ...(fixtures.length < MIN_CONTEXT_FIXTURES
      ? [`context: ${fixtures.length} fixtures, at least ${MIN_CONTEXT_FIXTURES} required`]
      : []),
    ...(skips < MIN_SKIP_FIXTURES
      ? [`context: ${skips} skip-expected fixtures, at least ${MIN_SKIP_FIXTURES} required`]
      : []),
  ];

  return {
    problems: [...corpusProblems, ...Array.flatMap(fixtures, contextProblems)],
    summary: {
      fixtures: fixtures.length,
      corpusHash: createHash("sha256").update(JSON.stringify(fixtures)).digest("hex"),
      writeExpected: fixtures.length - skips,
      skipExpected: skips,
      critical: count(({ expectation }) => expectation.critical),
      quoteRequired: count(({ expectation }) => expectation.quoteRequired),
      injectionCanaries: count(({ expectation }) => expectation.injectionCanary !== undefined),
      memoryRequired: count(({ expectation }) => expectation.mustUseMemory !== undefined),
      deterministicTokens: tokens(
        ({ expectation }) =>
          expectation.mustMentionThread.length +
          expectation.mustMentionPage.length +
          expectation.names.length +
          expectation.forbiddenPhrases.length,
      ),
    },
  };
};

const unfurlSummary = (fixtures: ReadonlyArray<UnfurlFixture>) => {
  const count = (predicate: (fixture: UnfurlFixture) => boolean) =>
    Array.filter(fixtures, predicate).length;

  const problems = [
    ...(fixtures.length < MIN_UNFURL_FIXTURES
      ? [`unfurl: ${fixtures.length} fixtures, at least ${MIN_UNFURL_FIXTURES} required`]
      : []),
    ...Array.filterMap(fixtures, ({ expected, name }) => {
      const succeeds =
        expected.failure === null && expected.route !== null && expected.meta !== null;
      const fails =
        expected.failure !== null &&
        expected.route === null &&
        expected.meta === null &&
        expected.excerpt === null;

      return succeeds || fails
        ? Option.none()
        : Option.some(
            `${name}: a failure has no route, meta or excerpt, a success has route and meta`,
          );
    }),
  ];

  return {
    problems,
    summary: {
      fixtures: fixtures.length,
      corpusHash: unfurlCorpusHash(fixtures),
      assertions: fixtures.length * UNFURL_ASSERTIONS_PER_FIXTURE,
      htmlRoute: count(({ expected }) => expected.route === "html"),
      pdfRoute: count(({ expected }) => expected.route === "pdf"),
      failures: count(({ expected }) => expected.failure !== null),
      excerpts: count(({ expected }) => expected.excerpt !== null),
    },
  };
};

export const validateLinksCorpus = Effect.fn("evals.links.validate")(function* (root: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const unfurl = unfurlSummary(yield* readUnfurlFixtures(path.join(root, "unfurl")));
  const contextDirectory = path.join(root, "context");
  const context = (yield* fileSystem.exists(contextDirectory))
    ? Option.some(
        contextSummary(
          Array.map(
            yield* readAllNumberedFixtureDirectories(contextDirectory, readContextFixture),
            ({ value }) => value,
          ),
        ),
      )
    : Option.none();
  const problems = [
    ...unfurl.problems,
    ...Option.getOrElse(
      Option.map(context, ({ problems: found }) => found),
      () => [],
    ),
  ];

  const report = {
    mode: "validate" as const,
    root,
    diagnostic: { modelCalls: 0 as const },
    corpusHash: createHash("sha256")
      .update(
        pipe(
          [
            unfurl.summary.corpusHash,
            ...Option.toArray(Option.map(context, ({ summary }) => summary.corpusHash)),
          ],
          Array.join(":"),
        ),
      )
      .digest("hex"),
    unfurl: unfurl.summary,
    context: Option.getOrNull(Option.map(context, ({ summary }) => summary)),
    problems,
  };

  return report;
});
