import type { FileOptions } from "./codingWorkspaceTypes";
import { posix } from "node:path";
import { Effect, Match } from "effect";
import { CodingActionableError, CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { environmentFailure, shellQuote, visibleRuntimeText } from "./codingWorkspaceHelpers";
import { resolveWorkspacePath } from "./codingWorkspaceRepositoryResolution";
import { sandbox as codingSandbox } from "./codingWorkspaceSandbox";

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
    display: visibleRuntimeText(absolute),
    repository,
    relative: relative.startsWith("../") ? absolute : relative || ".",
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
