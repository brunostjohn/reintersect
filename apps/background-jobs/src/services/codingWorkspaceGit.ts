import type { CommitResult } from "#ai/tools/coding/schemas";
import type { RepositoryOptions } from "./codingWorkspaceTypes";
import { Clock, Effect, Match } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { COMMIT_FILE_LIMIT } from "#ai/tools/coding/schemas";
import { attributedCommitCommand, resolveCommitAttribution } from "./codingCommitAttribution";
import { visibleErrorMessage } from "./codingWorkspaceHelpers";
import { CONVENTIONAL_COMMIT_PATTERN } from "./codingWorkspacePublication";
import { markRepositoryTouched, repository } from "./codingWorkspaceRepositoryResolution";
import { assertNoSecretFiles } from "./codingWorkspaceStaging";

const HOOK_OUTPUT_LIMIT = 16 * 1024;

const BRACED_RENAME = /^(.*)\{([^{}]*) => ([^{}]*)\}(.*)$/u;

const joinedRenamePath = (segments: ReadonlyArray<string>) =>
  segments.join("").replaceAll("//", "/").replace(/^\//u, "");

const changePaths = (field: string) => {
  const braced = BRACED_RENAME.exec(field);
  if (braced !== null) {
    const [, prefix, before, after, suffix] = braced;

    return {
      path: joinedRenamePath([prefix, after, suffix]),
      previousPath: joinedRenamePath([prefix, before, suffix]),
    };
  }
  const [previous, renamed] = field.split(" => ");

  return renamed === undefined
    ? { path: field, previousPath: undefined }
    : { path: renamed, previousPath: previous };
};

const changeStatus = (line: string) =>
  Match.value(line.charAt(0)).pipe(
    Match.when("A", () => "created" as const),
    Match.when("D", () => "deleted" as const),
    Match.when("R", () => "renamed" as const),
    Match.orElse(() => "modified" as const),
  );

const commitIdentity = (options: {
  readonly line: string;
  readonly fallbackTime: number;
  readonly author: { readonly name: string; readonly email: string };
}) => {
  const trimmed = options.line.trim();
  const parts = trimmed.split("\t");
  const [sha, name, email, committedAt] = parts;

  return parts.length === 4
    ? { sha, author: { name, email }, committedAt }
    : {
        sha: trimmed,
        author: options.author,
        committedAt: new Date(options.fallbackTime).toISOString(),
      };
};

const commitFailure = (output: string) => {
  if (/nothing to commit|no changes added to commit/iu.test(output)) {
    return {
      code: "NOTHING_TO_COMMIT",
      message: "There is nothing to commit.",
      suggestedRecovery: "Check Git status and make a change before committing.",
    } as const;
  }
  if (/author identity unknown|please tell me who you are/iu.test(output)) {
    return {
      code: "GIT_IDENTITY_MISSING",
      message: "Git has no author set for this repository.",
      suggestedRecovery: "Open the repository again, then commit.",
    } as const;
  }
  if (/pre-commit|commit-msg|hook|husky|lefthook/iu.test(output)) {
    return {
      code: "GIT_HOOK_FAILED",
      message: "A Git hook blocked the commit.",
      suggestedRecovery: "Fix what the hook reported, then commit again.",
    } as const;
  }

  return {
    code: "COMMIT_FAILED",
    message: "The commit didn't complete.",
    suggestedRecovery: "Fix what the output above reports, then commit again.",
  } as const;
};

export const commit = Effect.fn("codingWorkspace.commit")(function* (
  options: RepositoryOptions & { readonly message: string },
) {
  if (!CONVENTIONAL_COMMIT_PATTERN.test(options.message) || /[\r\n]/.test(options.message)) {
    return yield* new CodingActionableError({
      code: "INVALID_COMMIT_MESSAGE",
      message: "Commit messages must start with a type and a short summary.",
      suggestedRecovery:
        "Write it as type(scope): summary, like fix(search): handle empty queries.",
    });
  }
  const opened = yield* repository(options);
  const attribution = yield* resolveCommitAttribution;

  yield* assertNoSecretFiles({ sandbox: opened.sandbox, localPath: opened.repo.localPath });

  const staged = yield* opened.sandbox.executeCommand({
    cwd: opened.repo.localPath,
    command: "git add -A",
  });
  if (staged.exitCode !== 0) {
    return yield* new CodingActionableError({
      code: "COMMIT_FAILED",
      message: "Couldn't stage the changes for this commit.",
      context: visibleErrorMessage(staged.output),
      suggestedRecovery: "Check Git status, resolve what blocks staging, then commit again.",
    });
  }
  const committed = yield* opened.sandbox.executeCommand({
    cwd: opened.repo.localPath,
    command: attributedCommitCommand({ message: options.message, attribution }),
  });
  if (committed.exitCode !== 0) {
    const output = visibleErrorMessage(committed.output);

    return yield* new CodingActionableError({ ...commitFailure(output), context: output });
  }
  const revision = yield* opened.sandbox.executeCommand({
    cwd: opened.repo.localPath,
    command: "git show -s --format=%H%x09%an%x09%ae%x09%aI HEAD",
  });
  if (revision.exitCode !== 0) {
    return yield* new CodingActionableError({
      code: "COMMIT_FAILED",
      message: "The commit was made, but its revision couldn't be read.",
      suggestedRecovery: "Check Git status and HEAD before committing again.",
    });
  }
  const identity = commitIdentity({
    line: revision.stdout,
    fallbackTime: yield* Clock.currentTimeMillis,
    author: attribution.author,
  });
  const statistics = yield* opened.sandbox.executeCommand({
    cwd: opened.repo.localPath,
    command: "git show --numstat -M --format= HEAD",
  });
  const statuses = yield* opened.sandbox.executeCommand({
    cwd: opened.repo.localPath,
    command: "git show --name-status -M --format= HEAD",
  });
  const statusLines = statuses.stdout.split("\n").filter(Boolean);
  const changes = statistics.stdout
    .split("\n")
    .filter(Boolean)
    .map((line, index) => {
      const [added, deleted, ...rest] = line.split("\t");

      return {
        ...changePaths(rest.join("\t")),
        status: changeStatus(statusLines[index] ?? ""),
        additions: Number(added) || 0,
        deletions: Number(deleted) || 0,
        binary: added === "-" && deleted === "-",
      };
    });
  const totals = changes.reduce(
    (current, change) => ({
      additions: current.additions + change.additions,
      deletions: current.deletions + change.deletions,
    }),
    { additions: 0, deletions: 0 },
  );

  yield* markRepositoryTouched(opened.repo.githubRepositoryId);

  return {
    repository: `${opened.repo.owner}/${opened.repo.name}`,
    sha: identity.sha,
    message: options.message,
    author: {
      name: identity.author.name,
      email: identity.author.email,
      login: attribution.author.login,
      avatarUrl: attribution.author.avatarUrl,
    },
    committedAt: identity.committedAt,
    filesChanged: changes.length,
    additions: totals.additions,
    deletions: totals.deletions,
    files: changes.slice(0, COMMIT_FILE_LIMIT),
    filesTruncated: changes.length > COMMIT_FILE_LIMIT,
    hookOutput: committed.output.slice(0, HOOK_OUTPUT_LIMIT) || undefined,
    hookOutputTruncated: committed.output.length > HOOK_OUTPUT_LIMIT,
  } satisfies CommitResult;
});
