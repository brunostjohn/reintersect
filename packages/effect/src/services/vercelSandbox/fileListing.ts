import type {
  VercelSandboxCommandResult,
  VercelSandboxFileInfo,
  VercelSandboxFileListing,
  VercelSandboxListFilesOptions,
} from "./types";
import { posix } from "node:path";
import { Array, Effect, Match, Order, pipe, Schema, String } from "effect";
import {
  VercelSandboxFileNotFoundError,
  VercelSandboxNotDirectoryError,
  VercelSandboxOperationFailedError,
  VercelSandboxPermissionDeniedError,
} from "./errors";

const LIST_OPERATION = "filesystem.list";
const NOT_FOUND_EXIT_CODE = 2;
const NOT_DIRECTORY_EXIT_CODE = 3;
const PERMISSION_DENIED_EXIT_CODE = 4;
const SIGPIPE_EXIT_CODE = 141;
const DEFAULT_LISTING_LIMIT = 100_000;
export const LIST_FILES_SCRIPT_PATH = "/opt/reintersect/runtime/list-files.sh";

export const fileListingCommand = ({
  depth = 1,
  path: directory,
  prune = [],
  include = [],
  exclude = [],
  limit = DEFAULT_LISTING_LIMIT,
  respectGitIgnore = false,
}: VercelSandboxListFilesOptions) => ({
  args: [
    LIST_FILES_SCRIPT_PATH,
    directory,
    Math.max(1, depth).toString(),
    (Math.max(1, limit) + 1).toString(),
    respectGitIgnore.toString(),
    prune.length.toString(),
    ...prune,
    include.length.toString(),
    ...include,
    exclude.length.toString(),
    ...exclude,
  ],
  command: "/bin/bash",
});

const OctalMode = Schema.transform(Schema.String, Schema.NonNegativeInt, {
  strict: true,
  decode: (mode) => Number.parseInt(mode, 8),
  encode: (mode) => mode.toString(8),
});

const FileRecord = Schema.TemplateLiteralParser(
  Schema.Literal("b", "c", "d", "D", "f", "l", "p", "s", "U"),
  "\t",
  OctalMode,
  "\t",
  Schema.NumberFromString,
  "\t",
  Schema.String,
);

const byPath = Order.mapInput(Order.string, (entry: VercelSandboxFileInfo) => entry.path);

interface DecodeFileListingOptions {
  readonly directory: string;
  readonly limit?: number;
  readonly resourceId: string;
  readonly result: VercelSandboxCommandResult;
}

export const decodeFileListing = Effect.fn("vercelSandbox.decodeFileListing")(function* ({
  directory,
  limit = DEFAULT_LISTING_LIMIT,
  resourceId,
  result,
}: DecodeFileListingOptions) {
  const fields = { operation: LIST_OPERATION, resourceId };

  yield* Match.value(result.exitCode).pipe(
    Match.when(0, () => Effect.void),
    Match.when(SIGPIPE_EXIT_CODE, () => Effect.void),
    Match.when(NOT_FOUND_EXIT_CODE, () =>
      Effect.fail(
        new VercelSandboxFileNotFoundError({
          ...fields,
          message: "The sandbox directory was not found",
        }),
      ),
    ),
    Match.when(NOT_DIRECTORY_EXIT_CODE, () =>
      Effect.fail(
        new VercelSandboxNotDirectoryError({
          ...fields,
          message: "The sandbox path is not a directory",
        }),
      ),
    ),
    Match.when(PERMISSION_DENIED_EXIT_CODE, () =>
      Effect.fail(
        new VercelSandboxPermissionDeniedError({
          ...fields,
          message: "The sandbox path could not be accessed",
        }),
      ),
    ),
    Match.orElse(() =>
      Effect.fail(
        new VercelSandboxOperationFailedError({
          ...fields,
          message: "The sandbox directory listing failed",
        }),
      ),
    ),
  );

  const records = pipe(result.stdout, String.split("\0"), Array.filter(String.isNonEmpty));
  const kept = Math.max(1, limit);
  const entries = yield* Effect.forEach(records.slice(0, kept), (record) =>
    Schema.decodeUnknown(FileRecord)(record).pipe(
      Effect.map(
        ([type, , mode, , size, , relative]): VercelSandboxFileInfo => ({
          isDirectory: type === "d",
          isSymbolicLink: type === "l",
          mode,
          name: posix.basename(relative),
          path: posix.join(directory, relative),
          size,
        }),
      ),
    ),
  ).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(
        new VercelSandboxOperationFailedError({
          ...fields,
          message: "The sandbox directory listing could not be parsed",
        }),
      ),
    ),
  );

  return {
    entries: Array.sort(entries, byPath),
    truncated: records.length > kept,
  } satisfies VercelSandboxFileListing;
});
