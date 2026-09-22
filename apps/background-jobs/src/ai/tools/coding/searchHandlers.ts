import type { Tool } from "@effect/ai";
import type { LocatedFile } from "#services/codingWorkspacePaths";
import type { SearchFiles } from "./tools";
import { posix } from "node:path";
import { redactSecrets } from "@reintersect/effect/utils";
import { Effect, Match } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { shellQuote } from "#services/codingWorkspaceHelpers";
import { suggestSimilarDisplayPaths } from "#services/codingWorkspacePaths";
import { STDERR_CONTEXT_LIMIT } from "./common";
import { CodingActionableError } from "./errors";
import { LISTING_PRUNED_DIRECTORIES } from "./fileHandlers";

const SEARCH_OUTPUT_CHAR_LIMIT = 32_000;
const DEFAULT_SEARCH_LIMIT = 100;
const SEARCH_FILES_SCRIPT_PATH = "/opt/reintersect/runtime/search-files.sh";

const searchCommand = (input: Tool.Parameters<typeof SearchFiles>, located: LocatedFile) => {
  const path = located.relative;
  const args = [
    path,
    input.query,
    path.startsWith("/") ? path : located.root,
    String(input.includeIgnored === true),
    String(input.limit ?? DEFAULT_SEARCH_LIMIT),
    String(SEARCH_OUTPUT_CHAR_LIMIT + 1),
    input.glob ?? "",
    String(LISTING_PRUNED_DIRECTORIES.length),
    ...LISTING_PRUNED_DIRECTORIES,
  ];

  return `bash ${SEARCH_FILES_SCRIPT_PATH} ${args.map(shellQuote).join(" ")}`;
};

interface SearchFailureOptions {
  readonly located: LocatedFile;
  readonly exitCode: number;
  readonly stderr: string;
}

const searchFailure = Effect.fn("ai.searchFailure")(function* ({
  located,
  exitCode,
  stderr,
}: SearchFailureOptions) {
  if (exitCode === 3) {
    const similarPaths = yield* suggestSimilarDisplayPaths(located);

    return yield* new CodingActionableError({
      code: "PATH_NOT_FOUND",
      path: located.display,
      message: "The search path was not found.",
      similarPaths,
      suggestedRecovery: "List the nearest existing directory and correct the search path.",
    });
  }

  return yield* Match.value(exitCode).pipe(
    Match.when(
      4,
      () =>
        new CodingActionableError({
          code: "PERMISSION_DENIED",
          path: located.display,
          message: "The search path couldn't be read.",
          suggestedRecovery: "Choose an accessible sandbox path.",
        }),
    ),
    Match.when(
      5,
      () =>
        new CodingActionableError({
          code: "NOT_A_DIRECTORY",
          path: located.display,
          message: "The search path is neither a directory nor a regular file.",
          suggestedRecovery: "Search a directory or a regular file instead.",
        }),
    ),
    Match.orElse(
      () =>
        new CodingActionableError({
          code: "SEARCH_FAILED",
          path: located.display,
          message: "The search could not run.",
          context: redactSecrets(stderr.slice(-STDERR_CONTEXT_LIMIT)),
          suggestedRecovery:
            "Check the query regex and glob syntax, then search again with a corrected pattern.",
        }),
    ),
  );
});

export const SearchFilesLive = Effect.fn("ai.SearchFilesLive")(function* (
  input: Tool.Parameters<typeof SearchFiles>,
) {
  const workspace = yield* CodingWorkspace;
  const located = yield* workspace.filePath({ path: input.path ?? "." });
  const result = yield* located.sandbox.executeCommand({
    cwd: located.root,
    command: searchCommand(input, located),
  });
  if (result.exitCode > 1 && result.exitCode !== 141) {
    return yield* searchFailure({ located, exitCode: result.exitCode, stderr: result.stderr });
  }

  const matches = result.stdout
    .slice(0, SEARCH_OUTPUT_CHAR_LIMIT)
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      const match = /^(.+?):(\d+):(.*)$/.exec(line);
      if (match === null) return [];

      return [
        {
          path: redactSecrets(posix.resolve(located.root, match[1])),
          line: Number(match[2]),
          text: match[3],
        },
      ];
    });

  return {
    matches,
    truncated:
      result.stdout.length > SEARCH_OUTPUT_CHAR_LIMIT ||
      matches.length >= (input.limit ?? DEFAULT_SEARCH_LIMIT) ||
      matches.some(({ text }) => text.includes("[... omitted end of long line]")),
  };
});
