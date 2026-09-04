import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { FileMutationResult } from "#ai/tools/coding/schemas";
import type { FileOptions } from "./codingWorkspaceTypes";
import { createId } from "@paralleldrive/cuid2";
import { Effect, Option } from "effect";
import {
  CodingActionableError,
  CodingEnvironmentUnavailableError,
  CodingPathRejectedError,
} from "#ai/tools/coding/errors";
import {
  AGENT_ATTACHMENTS_MOUNT_PATH,
  CodingWorkspaceAttachments,
} from "#services/codingWorkspaceAttachments";
import { environmentFailure, fileChangeSet, hash, shellQuote } from "./codingWorkspaceHelpers";
import { repositoryPath } from "./codingWorkspaceRepositories";
import { sandbox as codingSandbox } from "./codingWorkspaceSandbox";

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

const pathNotFound = (
  located: Effect.Effect.Success<ReturnType<typeof repositoryPath>>,
  path: string,
) =>
  suggestSimilarPaths({
    sandbox: located.sandbox,
    localPath: located.repo.localPath,
    relative: located.relative,
  }).pipe(
    Effect.flatMap((similarPaths) =>
      Effect.fail(
        new CodingActionableError({
          code: "PATH_NOT_FOUND",
          path,
          message: "The file was not found.",
          similarPaths,
          suggestedRecovery:
            similarPaths === undefined
              ? "List or search the repository to find the current path."
              : "Use one of the similar paths or list the directory to confirm the current path.",
        }),
      ),
    ),
  );

const rejectSymlinkMutation = Effect.fn("codingWorkspace.rejectSymlinkMutation")(function* (
  located: Effect.Effect.Success<ReturnType<typeof repositoryPath>>,
) {
  if (located.canonical === located.absolute) return;

  return yield* new CodingActionableError({
    code: "INVALID_PATH",
    path: located.relative,
    message: "Symbolic links can't be edited here.",
    suggestedRecovery: "Edit the canonical repository file directly.",
  });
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
            suggestedRecovery: "Choose an accessible repository path.",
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

interface AttachmentPathOptions {
  readonly path: string;
}

export const attachmentPath = Effect.fn("codingWorkspace.attachmentPath")(function* (
  options: AttachmentPathOptions,
) {
  const attachments = yield* Effect.serviceOption(CodingWorkspaceAttachments);

  if (Option.isNone(attachments)) {
    return yield* new CodingActionableError({
      code: "PATH_NOT_FOUND",
      path: options.path,
      message: "Attached files are only available inside a coding environment.",
      suggestedRecovery: "Continue without the file, or ask for it to be sent again.",
    });
  }

  const { wrapper } = yield* codingSandbox();
  const resolved = yield* wrapper
    .executeCommand({ command: `realpath -m -- ${shellQuote(options.path)}` })
    .pipe(environmentFailure("check an attachment path"));
  if (resolved.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't check an attachment path.",
    });
  }
  const canonical = resolved.stdout.trim();

  if (!canonical.startsWith(`${AGENT_ATTACHMENTS_MOUNT_PATH}/`)) {
    return yield* new CodingPathRejectedError({
      path: options.path,
      message: "The path resolves outside the mounted attachments.",
    });
  }

  return {
    sandbox: wrapper,
    absolute: canonical,
    canonical,
    relative: canonical.slice(AGENT_ATTACHMENTS_MOUNT_PATH.length + 1),
  };
});

export const readFile = Effect.fn("codingWorkspace.readFile")(function* (options: FileOptions) {
  const located = yield* repositoryPath(options);
  yield* rejectSymlinkMutation(located);
  const content = yield* readMutationTarget(located.sandbox, located.absolute, options.path).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => pathNotFound(located, options.path),
        onSome: Effect.succeed,
      }),
    ),
  );

  return { content, relative: located.relative, hash: hash(content) };
});

export const writeFile = Effect.fn("codingWorkspace.writeFile")(function* (
  options: FileOptions & {
    readonly content: string;
    readonly expectedHash?: string;
    readonly createOnly?: boolean;
    readonly operation?: "create" | "edit";
  },
) {
  const located = yield* repositoryPath(options);
  yield* rejectSymlinkMutation(located);
  const before = yield* readMutationTarget(located.sandbox, located.absolute, options.path);

  if (options.createOnly && Option.isSome(before)) {
    return yield* new CodingActionableError({
      code: "FILE_ALREADY_EXISTS",
      path: options.path,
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
      path: options.path,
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
      root: located.repo.localPath,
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
        path: located.relative,
        expectedHash: Option.getOrUndefined(beforeHash),
        currentHash: Option.getOrUndefined(liveHash),
      });
    }
    yield* located.sandbox.writeFile({ path: located.absolute, content: options.content });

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
  const located = yield* repositoryPath(options);
  yield* rejectSymlinkMutation(located);
  const current = yield* readMutationTarget(located.sandbox, located.absolute, options.path).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => pathNotFound(located, options.path),
        onSome: Effect.succeed,
      }),
    ),
  );
  const currentHash = hash(current);
  if (currentHash !== options.expectedHash) {
    return yield* new CodingActionableError({
      code: "STALE_FILE",
      path: options.path,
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
      root: located.repo.localPath,
      beforeRoot,
      afterRoot,
      beforeContent: Option.some(current),
      afterContent: Option.none(),
      operation: "delete",
    });
    const live = yield* readOptionalFile(located.sandbox, located.absolute);
    if (Option.isNone(live) || hash(live.value) !== currentHash) {
      return yield* staleFile({
        path: located.relative,
        expectedHash: currentHash,
        currentHash: Option.isSome(live) ? hash(live.value) : undefined,
      });
    }
    yield* located.sandbox.deleteFile({ path: located.absolute, recursive: false });

    return result;
  }).pipe(
    Effect.ensuring(
      located.sandbox
        .executeCommand({ command: `rm -rf -- ${shellQuote(temporaryRoot)}` })
        .pipe(Effect.ignore),
    ),
  );
});
