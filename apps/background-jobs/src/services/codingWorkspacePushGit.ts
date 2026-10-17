import type { PushRepository } from "./codingWorkspacePushTypes";
import { Array, Effect, Option, pipe } from "effect";
import { CodingCommitRejectedError } from "#ai/tools/coding/errors";
import { ISOLATED_GIT } from "./codingWorkspaceGitIsolation";
import { environmentFailure } from "./codingWorkspaceHelpers";

const WORKFLOWS_PATH = ".github/workflows";
const COMMIT_FIELDS = ["%H", "%P", "%an", "%ae", "%aI", "%cn", "%ce", "%cI", "%B"];
const COMMIT_FORMAT = COMMIT_FIELDS.join("%x00");
const COMMIT_MARKER = "\u0001";

interface GitOptions {
  readonly args: ReadonlyArray<string>;
}

export const runGit = Effect.fn("codingWorkspace.runGit")(
  (repository: PushRepository, { args }: GitOptions) =>
    repository.sandbox
      .runCommand({ command: ISOLATED_GIT, cwd: repository.localPath, args })
      .pipe(environmentFailure("run Git in the repository")),
);

const lines = (output: string) =>
  output
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const gitFailure = (message: string) => new CodingCommitRejectedError({ message });

export const readHead = Effect.fn("codingWorkspace.readPushHead")(function* (
  repository: PushRepository,
) {
  const head = yield* runGit(repository, { args: ["rev-parse", "--verify", "HEAD^{commit}"] });
  if (head.exitCode !== 0) {
    return yield* gitFailure("The coding environment couldn't read the current revision.");
  }

  return head.stdout.trim();
});

export const presentCommits = Effect.fn("codingWorkspace.presentPushCommits")(function* (
  repository: PushRepository,
  shas: ReadonlyArray<string>,
) {
  const listed = yield* runGit(repository, {
    args: ["rev-list", "--no-walk", "--ignore-missing", ...Array.dedupe(shas), "--"],
  });
  if (listed.exitCode !== 0) {
    return yield* gitFailure("The coding environment couldn't check which commits it already has.");
  }

  return Array.intersection(Array.dedupe(shas), lines(listed.stdout));
});

interface AncestryOptions {
  readonly ancestor: string;
  readonly descendant: string;
}

export const isAncestor = Effect.fn("codingWorkspace.isPushAncestor")(function* (
  repository: PushRepository,
  { ancestor, descendant }: AncestryOptions,
) {
  const checked = yield* runGit(repository, {
    args: ["merge-base", "--is-ancestor", ancestor, descendant],
  });
  if (checked.exitCode === 0) return true;
  if (checked.exitCode === 1) return false;

  return yield* gitFailure("The coding environment couldn't compare this branch with GitHub.");
});

const pushedCommit = ([
  sha = "",
  parents = "",
  authorName = "",
  authorEmail = "",
  authorDate = "",
  committerName = "",
  committerEmail = "",
  committerDate = "",
  body = "",
]: ReadonlyArray<string>) => ({
  sha,
  parents: parents.split(" ").filter(Boolean),
  message: body.endsWith("\n") ? body.slice(0, -1) : body,
  author: { name: authorName, email: authorEmail, date: authorDate },
  committer: { name: committerName, email: committerEmail, date: committerDate },
});

interface CommitRangeOptions {
  readonly head: string;
  readonly exclusions: ReadonlyArray<string>;
}

export const newCommits = Effect.fn("codingWorkspace.newPushCommits")(function* (
  repository: PushRepository,
  { head, exclusions }: CommitRangeOptions,
) {
  const logged = yield* runGit(repository, {
    args: [
      "log",
      "-z",
      "--reverse",
      `--format=${COMMIT_FORMAT}`,
      head,
      "--not",
      ...exclusions,
      "--",
    ],
  });
  if (logged.exitCode !== 0) {
    return yield* gitFailure("The coding environment couldn't list the commits that need pushing.");
  }

  return pipe(
    Array.chunksOf(logged.stdout.split("\0"), COMMIT_FIELDS.length),
    Array.filter((fields) => fields.length === COMMIT_FIELDS.length),
    Array.map(pushedCommit),
  );
});

export const addedFiles = Effect.fn("codingWorkspace.pushAddedFiles")(function* (
  repository: PushRepository,
  { head, exclusions }: CommitRangeOptions,
) {
  const logged = yield* runGit(repository, {
    args: [
      "log",
      "-z",
      "--diff-filter=A",
      "--name-only",
      "--root",
      "--format=%x01%H",
      head,
      "--not",
      ...exclusions,
      "--",
    ],
  });
  if (logged.exitCode !== 0) {
    return yield* gitFailure("The coding environment couldn't list the files this push adds.");
  }

  return pipe(
    logged.stdout.split(COMMIT_MARKER),
    Array.flatMap((section) => {
      const [sha = "", ...paths] = section.split("\0");

      return pipe(
        paths,
        Array.map((path) => path.replace(/^\n/u, "")),
        Array.filter((path) => path !== ""),
        Array.map((path) => ({ sha, path })),
      );
    }),
  );
});

interface WorkflowChangeOptions extends CommitRangeOptions {
  readonly range: ReadonlyArray<string>;
}

export const touchesWorkflows = Effect.fn("codingWorkspace.pushTouchesWorkflows")(function* (
  repository: PushRepository,
  { head, range, exclusions }: WorkflowChangeOptions,
) {
  const changed = yield* runGit(repository, {
    args: ["diff", "--name-only", ...range, "--", WORKFLOWS_PATH],
  });
  const committed = yield* runGit(repository, {
    args: ["log", "--format=%H", head, "--not", ...exclusions, "--", WORKFLOWS_PATH],
  });
  if (changed.exitCode !== 0 || committed.exitCode !== 0) {
    return yield* gitFailure(
      "The coding environment couldn't check which files this push changes.",
    );
  }

  return !Array.isEmptyReadonlyArray([...lines(changed.stdout), ...lines(committed.stdout)]);
});

export const trackBranch = Effect.fn("codingWorkspace.trackPushBranch")(function* (
  repository: PushRepository,
  branch: string,
) {
  const refspec = `+refs/heads/${branch}:refs/remotes/origin/${branch}`;

  const configured = yield* runGit(repository, {
    args: ["config", "--get-all", "remote.origin.fetch"],
  });
  if (Array.contains(lines(configured.stdout), refspec)) return;

  yield* runGit(repository, { args: ["config", "--add", "remote.origin.fetch", refspec] });
});

interface RecordRemoteHeadOptions {
  readonly branch: string;
  readonly sha: Option.Option<string>;
}

export const recordRemoteHead = Effect.fn("codingWorkspace.recordPushRemoteHead")(
  (repository: PushRepository, { branch, sha }: RecordRemoteHeadOptions) =>
    runGit(repository, {
      args: Option.match(sha, {
        onNone: () => ["update-ref", "-d", `refs/remotes/origin/${branch}`],
        onSome: (value) => ["update-ref", `refs/remotes/origin/${branch}`, value],
      }),
    }).pipe(
      Effect.asVoid,
      Effect.catchTag("CodingEnvironmentUnavailableError", (error) =>
        Effect.logWarning("Could not record the remote branch in the coding environment", {
          message: error.message,
        }),
      ),
    ),
);
