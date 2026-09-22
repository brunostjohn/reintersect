import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { FileOptions } from "./codingWorkspaceTypes";
import { posix } from "node:path";
import { redactSecrets } from "@reintersect/effect/utils";
import { Effect, Match, Option } from "effect";
import { CodingActionableError, CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { environmentFailure, shellQuote } from "./codingWorkspaceHelpers";
import { resolveWorkspacePath } from "./codingWorkspaceRepositoryResolution";
import { sandbox as codingSandbox } from "./codingWorkspaceSandbox";

const SIMILAR_PATHS_SCRIPT_PATH = "/opt/reintersect/runtime/similar-paths.sh";

export const filePath = Effect.fn("codingWorkspace.filePath")(function* (options: FileOptions) {
  if (options.path.includes("\0")) {
    return yield* new CodingActionableError({
      code: "INVALID_PATH",
      message: "A file path cannot contain a null character.",
      suggestedRecovery: "Use a valid sandbox file path.",
    });
  }

  const { row, wrapper } = yield* codingSandbox();

  const { absolute, root, repository } = yield* resolveWorkspacePath({
    sandboxId: row.id,
    requested: options.path,
  });
  const resolved = yield* wrapper
    .executeCommand({
      command: `realpath -m -- ${shellQuote(absolute)}`,
    })
    .pipe(environmentFailure("resolve a sandbox file path"));
  if (resolved.exitCode !== 0 || !resolved.stdout.trim().startsWith("/")) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The sandbox couldn't resolve this file path.",
    });
  }

  const canonical = resolved.stdout.trim();
  const relative = posix.relative(root, absolute);

  return {
    sandbox: wrapper,
    root,
    absolute,
    canonical,
    display: redactSecrets(absolute),
    repository,
    relative: relative.startsWith("../") ? absolute : relative || ".",
  };
});

export type LocatedFile = Effect.Effect.Success<ReturnType<typeof filePath>>;

interface SuggestSimilarPathsOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly localPath: string;
  readonly relative: string;
}

export const suggestSimilarPaths = Effect.fn("codingWorkspace.suggestSimilarPaths")(function* ({
  sandbox,
  localPath,
  relative,
}: SuggestSimilarPathsOptions) {
  const basename = relative.split("/").filter(Boolean).at(-1) ?? relative;
  const result = yield* sandbox
    .executeCommand({
      command: `bash ${SIMILAR_PATHS_SCRIPT_PATH} ${shellQuote(localPath)} ${shellQuote(basename)} ${shellQuote(relative)}`,
    })
    .pipe(Effect.option);
  const suggestions = Option.match(result, {
    onNone: () => [],
    onSome: ({ stdout }) =>
      Array.from(
        new Set(
          stdout
            .split("\n")
            .map((line) => line.replace(/^\.\//u, ""))
            .filter((line) => line !== "" && line !== relative),
        ),
      ),
  });

  return suggestions.length === 0 ? undefined : suggestions;
});

export const suggestSimilarDisplayPaths = (located: LocatedFile) =>
  suggestSimilarPaths({
    sandbox: located.sandbox,
    localPath: located.root,
    relative: located.relative,
  }).pipe(
    Effect.map((suggestions) =>
      suggestions?.map((suggestion) => redactSecrets(posix.resolve(located.root, suggestion))),
    ),
  );

export const pathNotFound = (located: LocatedFile) =>
  suggestSimilarDisplayPaths(located).pipe(
    Effect.flatMap((similarPaths) =>
      Effect.fail(
        new CodingActionableError({
          code: "PATH_NOT_FOUND",
          path: located.display,
          message: "The file was not found.",
          similarPaths,
          suggestedRecovery:
            similarPaths === undefined
              ? "List the parent directory to find the current path. Relative paths resolve against the only open repository's workDir, or /reintersect/sandbox when none or several are open."
              : "Use one of the similar paths or list the directory to confirm the current path.",
        }),
      ),
    ),
  );

export const statRegularFile = Effect.fn("codingWorkspace.statRegularFile")(function* (
  located: LocatedFile,
) {
  const quoted = shellQuote(located.absolute);
  const result = yield* located.sandbox
    .executeCommand({
      command: `[ -e ${quoted} ] || exit 2; [ -f ${quoted} ] || exit 3; [ -r ${quoted} ] || exit 4; stat -Lc %s -- ${quoted}`,
    })
    .pipe(environmentFailure("inspect a sandbox file"));
  const bytes = Number(result.stdout.trim());
  if (
    result.exitCode === 0 &&
    result.stdout.trim() !== "" &&
    Number.isSafeInteger(bytes) &&
    bytes >= 0
  )
    return Option.some(bytes);
  if (result.exitCode === 2) return Option.none<number>();

  const code = Match.value(result.exitCode).pipe(
    Match.when(4, () => "PERMISSION_DENIED" as const),
    Match.orElse(() => "UNSUPPORTED_MEDIA" as const),
  );
  return yield* new CodingActionableError({
    code,
    path: located.display,
    message: "The path must identify an accessible regular file.",
    suggestedRecovery:
      "List the parent directory and choose a regular file. Devices, pipes, and directories cannot be read as files.",
  });
});

export const regularFileSize = (located: LocatedFile) =>
  statRegularFile(located).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => pathNotFound(located),
        onSome: Effect.succeed,
      }),
    ),
  );
