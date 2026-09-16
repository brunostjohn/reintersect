import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { FileMutationResult } from "#ai/tools/coding/schemas";
import type { FileOptions } from "./codingWorkspaceTypes";
import { posix } from "node:path";
import { createId } from "@paralleldrive/cuid2";
import { Effect, Option } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { fileChangeSet, hash, shellQuote, visibleRuntimeText } from "./codingWorkspaceHelpers";
import { filePath, regularFileSize } from "./codingWorkspacePaths";
import { markRepositoryTouched } from "./codingWorkspaceRepositoryResolution";

const SIMILAR_PATH_LIMIT = 5;
const SIBLING_PATH_LIMIT = 10;
const SIMILAR_PATHS_SCRIPT = [
  'cd "$1" || exit 0',
  `matches=$(find . \\( -name .git -o -name node_modules \\) -prune -o -name "$2" -print 2>/dev/null | head -n ${SIMILAR_PATH_LIMIT})`,
  'if [ -n "$matches" ]; then printf "%s\\n" "$matches"; exit 0; fi',
  'dir="$3"',
  'while [ "$dir" != "." ] && [ ! -d "$dir" ]; do dir=$(dirname "$dir"); done',
  `ls -1A -- "$dir" 2>/dev/null | head -n ${SIBLING_PATH_LIMIT} | while IFS= read -r entry; do printf "%s/%s\\n" "$dir" "$entry"; done`,
].join("\n");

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
      command: `bash -c ${shellQuote(SIMILAR_PATHS_SCRIPT)} similar-paths ${shellQuote(localPath)} ${shellQuote(basename)} ${shellQuote(relative)}`,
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

export const suggestSimilarDisplayPaths = (
  located: Effect.Effect.Success<ReturnType<typeof filePath>>,
) =>
  suggestSimilarPaths({
    sandbox: located.sandbox,
    localPath: located.root,
    relative: located.relative,
  }).pipe(
    Effect.map((suggestions) =>
      suggestions?.map((suggestion) => visibleRuntimeText(posix.resolve(located.root, suggestion))),
    ),
  );

const pathNotFound = (located: Effect.Effect.Success<ReturnType<typeof filePath>>) =>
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
              ? "List or search the sandbox to find the current path."
              : "Use one of the similar paths or list the directory to confirm the current path.",
        }),
      ),
    ),
  );

const rejectSymlinkMutation = Effect.fn("codingWorkspace.rejectSymlinkMutation")(function* (
  located: Effect.Effect.Success<ReturnType<typeof filePath>>,
) {
  if (located.canonical === located.absolute) return;

  return yield* new CodingActionableError({
    code: "INVALID_PATH",
    path: located.display,
    message: "Symbolic links can't be edited here.",
    suggestedRecovery: "Edit the canonical sandbox file directly.",
  });
});

const checkMutationTarget = Effect.fn("codingWorkspace.checkMutationTarget")(function* (
  located: Effect.Effect.Success<ReturnType<typeof filePath>>,
) {
  const bytes = yield* regularFileSize(located).pipe(
    Effect.catchTag("CodingActionableError", (error) =>
      error.code === "PATH_NOT_FOUND" ? Effect.succeed(0) : Effect.fail(error),
    ),
  );
  if (bytes > 20 * 1024 * 1024) {
    return yield* new CodingActionableError({
      code: "OUTPUT_LIMIT_EXCEEDED",
      message: "This file is too large for the text editing tools.",
      suggestedRecovery: "Use a command suited to the file format and size.",
    });
  }
});

const readOptionalFile = (sandbox: VercelSandboxInstance, path: string) =>
  sandbox.readFile({ path }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("VercelSandboxFileNotFoundError", () => Effect.succeed(Option.none())),
  );

const readMutationTarget = (sandbox: VercelSandboxInstance, path: string, displayPath: string) =>
  sandbox.readFile({ path }).pipe(
    Effect.map(Option.some),
    Effect.catchTags({
      VercelSandboxFileNotFoundError: () => Effect.succeed(Option.none<string>()),
      VercelSandboxNotDirectoryError: () =>
        Effect.fail(
          new CodingActionableError({
            code: "NOT_A_DIRECTORY",
            path: displayPath,
            message: "Part of this path isn't a directory.",
            suggestedRecovery: "List the nearest existing directory and correct the path.",
          }),
        ),
      VercelSandboxPermissionDeniedError: () =>
        Effect.fail(
          new CodingActionableError({
            code: "PERMISSION_DENIED",
            path: displayPath,
            message: "The file couldn't be opened.",
            suggestedRecovery: "Choose an accessible sandbox path.",
          }),
        ),
    }),
  );

const rewriteSnapshotPatch = (patch: string, before: string, after: string) =>
  patch
    .replaceAll(`a/${before.replace(/^\/+/, "")}/`, "a/")
    .replaceAll(`a/${after.replace(/^\/+/, "")}/`, "a/")
    .replaceAll(`b/${before.replace(/^\/+/, "")}/`, "b/")
    .replaceAll(`b/${after.replace(/^\/+/, "")}/`, "b/");

interface SingleFileDiffOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly root: string;
  readonly beforeRoot: string;
  readonly afterRoot: string;
  readonly beforeContent: Option.Option<string>;
  readonly afterContent: Option.Option<string>;
  readonly operation: FileMutationResult["operation"];
}

const singleFileDiff = Effect.fn("codingWorkspace.singleFileDiff")(function* (
  options: SingleFileDiffOptions,
) {
  const result = yield* options.sandbox.executeCommand({
    cwd: options.root,
    command: `git diff --no-index --binary --src-prefix=a/ --dst-prefix=b/ -- ${shellQuote(options.beforeRoot)} ${shellQuote(options.afterRoot)}`,
  });
  const changeSet = fileChangeSet(
    rewriteSnapshotPatch(result.stdout, options.beforeRoot, options.afterRoot),
  );
  const changes = changeSet.changes.map((change) => ({
    ...change,
    beforeHash: Option.isSome(options.beforeContent)
      ? hash(options.beforeContent.value)
      : undefined,
    afterHash: Option.isSome(options.afterContent) ? hash(options.afterContent.value) : undefined,
  }));

  return {
    operation: options.operation,
    changes,
    summary: changeSet.summary,
  } satisfies FileMutationResult;
});

const staleFile = (options: {
  readonly path: string;
  readonly expectedHash?: string;
  readonly currentHash?: string;
}) =>
  new CodingActionableError({
    code: "STALE_FILE",
    path: options.path,
    message: "The file changed while this edit was being prepared.",
    expectedHash: options.expectedHash,
    currentHash: options.currentHash,
    suggestedRecovery: "Reconcile the current file and retry with its current hash.",
  });

export const readFile = Effect.fn("codingWorkspace.readFile")(function* (options: FileOptions) {
  const located = yield* filePath(options);
  const bytes = yield* regularFileSize(located);
  if (bytes > 20 * 1024 * 1024) {
    return yield* new CodingActionableError({
      code: "OUTPUT_LIMIT_EXCEEDED",
      message: "This file is too large to read as text in one operation.",
      suggestedRecovery: "Use a command to extract the relevant portion into a smaller file.",
    });
  }
  const content = yield* readMutationTarget(
    located.sandbox,
    located.absolute,
    located.display,
  ).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => pathNotFound(located),
        onSome: Effect.succeed,
      }),
    ),
  );

  return { content, display: located.display, hash: hash(content) };
});

export const writeFile = Effect.fn("codingWorkspace.writeFile")(function* (
  options: FileOptions & {
    readonly content: string;
    readonly expectedHash?: string;
    readonly createOnly?: boolean;
    readonly operation?: "create" | "edit";
  },
) {
  const located = yield* filePath(options);
  yield* rejectSymlinkMutation(located);
  yield* checkMutationTarget(located);
  const before = yield* readMutationTarget(located.sandbox, located.absolute, located.display);

  if (options.createOnly && Option.isSome(before)) {
    return yield* new CodingActionableError({
      code: "FILE_ALREADY_EXISTS",
      path: located.display,
      message: "The file already exists.",
      currentHash: hash(before.value),
      suggestedRecovery: "Read the existing file and edit it instead.",
    });
  }
  if (
    options.expectedHash !== undefined &&
    (Option.isNone(before) || hash(before.value) !== options.expectedHash)
  ) {
    return yield* new CodingActionableError({
      code: "STALE_FILE",
      path: located.display,
      message: "The file changed since it was read.",
      expectedHash: options.expectedHash,
      currentHash: Option.isSome(before) ? hash(before.value) : undefined,
      suggestedRecovery: "Reconcile the current file and retry with its current hash.",
    });
  }

  const temporaryRoot = `/tmp/reintersect-mutation-${createId()}`;
  const beforeRoot = `${temporaryRoot}/before`;
  const afterRoot = `${temporaryRoot}/after`;
  const relativeDirectory = located.relative.includes("/")
    ? `/${located.relative.slice(0, located.relative.lastIndexOf("/"))}`
    : "";
  const liveParent = located.absolute.slice(0, located.absolute.lastIndexOf("/"));

  return yield* Effect.gen(function* () {
    yield* located.sandbox.executeCommand({
      command: `mkdir -p -- ${shellQuote(`${beforeRoot}${relativeDirectory}`)} ${shellQuote(`${afterRoot}${relativeDirectory}`)} ${shellQuote(liveParent)}`,
    });
    yield* located.sandbox.writeFiles([
      ...Option.match(before, {
        onNone: () => [],
        onSome: (content) => [{ path: `${beforeRoot}/${located.relative}`, content }],
      }),
      { path: `${afterRoot}/${located.relative}`, content: options.content },
    ]);
    const result = yield* singleFileDiff({
      sandbox: located.sandbox,
      root: located.root,
      beforeRoot,
      afterRoot,
      beforeContent: before,
      afterContent: Option.some(options.content),
      operation: options.operation ?? (options.createOnly ? "create" : "edit"),
    });
    const live = yield* readOptionalFile(located.sandbox, located.absolute);
    const beforeHash = Option.map(before, hash);
    const liveHash = Option.map(live, hash);
    if (Option.getOrUndefined(beforeHash) !== Option.getOrUndefined(liveHash)) {
      return yield* staleFile({
        path: located.display,
        expectedHash: Option.getOrUndefined(beforeHash),
        currentHash: Option.getOrUndefined(liveHash),
      });
    }
    yield* located.sandbox.writeFile({ path: located.absolute, content: options.content });
    yield* Option.match(located.repository, {
      onNone: () => Effect.void,
      onSome: (repo) => markRepositoryTouched(repo.githubRepositoryId),
    });

    return result;
  }).pipe(
    Effect.ensuring(
      located.sandbox
        .executeCommand({ command: `rm -rf -- ${shellQuote(temporaryRoot)}` })
        .pipe(Effect.ignore),
    ),
  );
});

export const deleteFile = Effect.fn("codingWorkspace.deleteFile")(function* (
  options: FileOptions & { readonly expectedHash: string },
) {
  const located = yield* filePath(options);
  yield* rejectSymlinkMutation(located);
  yield* checkMutationTarget(located);
  const current = yield* readMutationTarget(
    located.sandbox,
    located.absolute,
    located.display,
  ).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => pathNotFound(located),
        onSome: Effect.succeed,
      }),
    ),
  );
  const currentHash = hash(current);
  if (currentHash !== options.expectedHash) {
    return yield* new CodingActionableError({
      code: "STALE_FILE",
      path: located.display,
      message: "The file changed since it was read.",
      expectedHash: options.expectedHash,
      currentHash,
      suggestedRecovery: "Reconcile the current file and retry with its current hash.",
    });
  }

  const temporaryRoot = `/tmp/reintersect-mutation-${createId()}`;
  const beforeRoot = `${temporaryRoot}/before`;
  const afterRoot = `${temporaryRoot}/after`;
  const relativeDirectory = located.relative.includes("/")
    ? `/${located.relative.slice(0, located.relative.lastIndexOf("/"))}`
    : "";

  return yield* Effect.gen(function* () {
    yield* located.sandbox.executeCommand({
      command: `mkdir -p -- ${shellQuote(`${beforeRoot}${relativeDirectory}`)} ${shellQuote(afterRoot)}`,
    });
    yield* located.sandbox.writeFiles([
      { path: `${beforeRoot}/${located.relative}`, content: current },
    ]);
    const result = yield* singleFileDiff({
      sandbox: located.sandbox,
      root: located.root,
      beforeRoot,
      afterRoot,
      beforeContent: Option.some(current),
      afterContent: Option.none(),
      operation: "delete",
    });
    const live = yield* readOptionalFile(located.sandbox, located.absolute);
    if (Option.isNone(live) || hash(live.value) !== currentHash) {
      return yield* staleFile({
        path: located.display,
        expectedHash: currentHash,
        currentHash: Option.isSome(live) ? hash(live.value) : undefined,
      });
    }
    yield* located.sandbox.deleteFile({ path: located.absolute, recursive: false });
    yield* Option.match(located.repository, {
      onNone: () => Effect.void,
      onSome: (repo) => markRepositoryTouched(repo.githubRepositoryId),
    });

    return result;
  }).pipe(
    Effect.ensuring(
      located.sandbox
        .executeCommand({ command: `rm -rf -- ${shellQuote(temporaryRoot)}` })
        .pipe(Effect.ignore),
    ),
  );
});
