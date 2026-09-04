import { posix } from "node:path";
import { Effect, Match } from "effect";
import { CodingActionableError, CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { environmentFailure, runtimeSandboxText, shellQuote } from "./codingWorkspaceHelpers";
import { repository } from "./codingWorkspaceRepositories";
import { sandbox as codingSandbox } from "./codingWorkspaceSandbox";
import { type FileOptions, SANDBOX_WORKSPACE_DIR } from "./codingWorkspaceTypes";

export const filePath = Effect.fn("codingWorkspace.filePath")(function* (options: FileOptions) {
  if (options.path.includes("\0")) {
    return yield* new CodingActionableError({
      code: "INVALID_PATH",
      message: "A file path cannot contain a null character.",
      suggestedRecovery: "Use a valid sandbox file path.",
    });
  }

  const requested = runtimeSandboxText(options.path);
  const opened = yield* !posix.isAbsolute(requested) && options.repositoryId !== undefined
    ? repository({ repositoryId: options.repositoryId }).pipe(
        Effect.map(({ sandbox, repo }) => ({ sandbox, root: repo.localPath })),
      )
    : codingSandbox().pipe(
        Effect.map(({ wrapper }) => ({ sandbox: wrapper, root: SANDBOX_WORKSPACE_DIR })),
      );
  const absolute = posix.resolve(opened.root, requested);
  const resolved = yield* opened.sandbox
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
  const relative = posix.relative(opened.root, absolute);

  return {
    ...opened,
    absolute,
    canonical,
    relative:
      posix.isAbsolute(requested) || relative.startsWith("../") ? absolute : relative || ".",
  };
});

export const regularFileSize = Effect.fn("codingWorkspace.regularFileSize")(function* (
  located: Effect.Effect.Success<ReturnType<typeof filePath>>,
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
    return bytes;

  const code = Match.value(result.exitCode).pipe(
    Match.when(2, () => "PATH_NOT_FOUND" as const),
    Match.when(4, () => "PERMISSION_DENIED" as const),
    Match.orElse(() => "UNSUPPORTED_MEDIA" as const),
  );
  return yield* new CodingActionableError({
    code,
    message: "The path must identify an accessible regular file.",
    suggestedRecovery:
      "List the parent directory and choose a regular file. Devices, pipes, and directories cannot be read as files.",
  });
});
