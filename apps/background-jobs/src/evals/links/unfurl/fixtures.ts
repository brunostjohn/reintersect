import type { UnfurlFixture } from "#evals/links/types";
import { createHash } from "node:crypto";
import { FileSystem, Path } from "@effect/platform";
import { Array, Effect } from "effect";
import { readAllNumberedFixtureDirectories, readJsonFixture } from "#evals/corpus";
import { UnfurlExpectedSchema, UnfurlRequestSchema } from "#evals/links/types";

const FIXTURE_SUFFIX = ".json";

const readUnfurlFixture = Effect.fn("evals.links.unfurl.readFixture")(function* (
  directory: string,
  name: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const page = yield* fileSystem.readFile(path.join(directory, "page.html"));
  const request = yield* readJsonFixture(path.join(directory, "request.json"), UnfurlRequestSchema);
  const expected = yield* readJsonFixture(
    path.join(directory, "expected.json"),
    UnfurlExpectedSchema,
  );

  return {
    name: name.slice(0, -FIXTURE_SUFFIX.length),
    page,
    request,
    expected,
  } satisfies UnfurlFixture;
});

export const readUnfurlFixtures = (directory: string) =>
  readAllNumberedFixtureDirectories(directory, readUnfurlFixture).pipe(
    Effect.map(Array.map(({ value }) => value)),
  );

export const unfurlCorpusHash = (fixtures: ReadonlyArray<UnfurlFixture>) =>
  createHash("sha256")
    .update(
      JSON.stringify(
        Array.map(fixtures, ({ expected, name, page, request }) => ({
          name,
          page: createHash("sha256").update(page).digest("hex"),
          request,
          expected,
        })),
      ),
    )
    .digest("hex");
