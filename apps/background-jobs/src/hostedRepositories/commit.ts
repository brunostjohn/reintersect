import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { HostedGitOperation } from "./errors";
import type {
  CommitHostedCheckoutOptions,
  HostedCommitIdentity,
  HostedFolderOptions,
  PrepareHostedCheckoutOptions,
  StartHostedCheckoutOptions,
} from "./types";
import { hostedRepositoryRemoteUrl } from "@reintersect/effect/services";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Duration, Effect, Option, pipe, String } from "effect";
import { EMPTY_TREE_SHA } from "#services/codingWorkspaceEmptyRepository";
import { ISOLATED_GIT } from "#services/codingWorkspaceGitIsolation";
import { shellQuote } from "#services/codingWorkspaceHelpers";
import { assertNoSecretFiles, assertNoSecretPaths } from "#services/codingWorkspaceStaging";
import {
  HOSTED_AGENT_IDENTITY,
  HOSTED_GIT_OUTPUT_LIMIT,
  HOSTED_GIT_TIMEOUT,
  HOSTED_LOCAL_GIT_PATH,
  HOSTED_REPOSITORY_CONFIG_KEY,
} from "./constants";
import {
  HostedRepositoryCheckoutRefusedError,
  HostedRepositoryGitError,
  HostedRepositoryPushRejectedError,
} from "./errors";

const ORIGIN_URL_KEY = "remote.origin.url";
const ORIGIN_FETCH_KEY = "remote.origin.fetch";
const ORIGIN_FETCH = "+refs/heads/*:refs/remotes/origin/*";

const LOCAL_GIT_ENVIRONMENT = {
  PATH: HOSTED_LOCAL_GIT_PATH,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_TERMINAL_PROMPT: "0",
  GIT_CONFIG_COUNT: "2",
  GIT_CONFIG_KEY_0: "core.hooksPath",
  GIT_CONFIG_VALUE_0: "/dev/null",
  GIT_CONFIG_KEY_1: "core.fsmonitor",
  GIT_CONFIG_VALUE_1: "false",
};

interface RunLocalGitOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repositoryId: string;
  readonly operation: HostedGitOperation;
  readonly args: ReadonlyArray<string>;
  readonly environment?: Readonly<Record<string, string>>;
}

const runLocalGit = Effect.fn("hostedRepositories.localGit")(function* (
  options: RunLocalGitOptions,
) {
  const result = yield* options.sandbox
    .runCommand({
      command: ISOLATED_GIT,
      args: options.args,
      environment: { ...LOCAL_GIT_ENVIRONMENT, ...options.environment },
      timeoutMs: Duration.toMillis(HOSTED_GIT_TIMEOUT),
    })
    .pipe(
      Effect.mapError(
        () =>
          new HostedRepositoryGitError({
            repositoryId: options.repositoryId,
            operation: options.operation,
            message: "The sandbox couldn't run git for this folder",
          }),
      ),
    );

  return {
    exitCode: result.exitCode,
    stdout: result.stdout,
    output: redactSecrets(result.output).slice(-HOSTED_GIT_OUTPUT_LIMIT),
  };
});

const runLocalGitOrFail = (options: RunLocalGitOptions) =>
  runLocalGit(options).pipe(
    Effect.filterOrFail(
      ({ exitCode }) => exitCode === 0,
      ({ output }) =>
        new HostedRepositoryGitError({
          repositoryId: options.repositoryId,
          operation: options.operation,
          message: `git couldn't ${options.operation} this folder`,
          output,
        }),
    ),
  );

const trimmedOutput = ({ exitCode, stdout }: { exitCode: number; stdout: string }) =>
  Option.liftPredicate(String.trim(stdout), (value) => exitCode === 0 && String.isNonEmpty(value));

interface ReadConfigOptions extends HostedFolderOptions {
  readonly key: string;
}

const readConfig = ({ path, key, ...git }: ReadConfigOptions) =>
  runLocalGit({ ...git, operation: "inspect", args: ["-C", path, "config", "--get", key] }).pipe(
    Effect.map(trimmedOutput),
  );

export const localHeadOf = ({ path, ...git }: HostedFolderOptions) =>
  runLocalGit({
    ...git,
    operation: "inspect",
    args: ["-C", path, "rev-parse", "--verify", "--quiet", "HEAD^{commit}"],
  }).pipe(Effect.map(trimmedOutput));

const openFolder = Effect.fn("hostedRepositories.openFolder")(function* ({
  sandbox,
  repositoryId,
  path,
  branch,
}: StartHostedCheckoutOptions) {
  const git = { sandbox, repositoryId };

  const folder = yield* sandbox.executeCommand({ command: `test -d ${shellQuote(path)}` }).pipe(
    Effect.mapError(
      () =>
        new HostedRepositoryGitError({
          repositoryId,
          operation: "inspect",
          message: "The sandbox couldn't read the folder",
        }),
    ),
  );

  if (folder.exitCode !== 0) {
    return yield* new HostedRepositoryCheckoutRefusedError({
      repositoryId,
      reason: "missing-folder",
      message: `There is no folder at ${path}`,
    });
  }

  const gitDir = yield* runLocalGit({
    ...git,
    operation: "inspect",
    args: ["-C", path, "rev-parse", "--git-dir"],
  });

  yield* runLocalGitOrFail({
    ...git,
    operation: "commit",
    args: ["init", "-b", branch, path],
  }).pipe(Effect.unless(() => gitDir.exitCode === 0 && String.trim(gitDir.stdout) === ".git"));

  const marked = yield* readConfig({ ...git, path, key: HOSTED_REPOSITORY_CONFIG_KEY });
  const origin = yield* readConfig({ ...git, path, key: ORIGIN_URL_KEY });

  return { marked, origin };
});

export const startHostedCheckout = Effect.fn("hostedRepositories.startCheckout")(function* (
  options: StartHostedCheckoutOptions,
) {
  const { marked, origin } = yield* openFolder(options);

  if (Option.isSome(marked) || Option.isSome(origin)) {
    return yield* new HostedRepositoryCheckoutRefusedError({
      repositoryId: options.repositoryId,
      reason: "checkout-mismatch",
      message: `${options.path} is already a clone of a repository; push there instead`,
    });
  }
});

export const markHostedCheckout = Effect.fn("hostedRepositories.markCheckout")(function* ({
  sandbox,
  repository,
  path,
}: PrepareHostedCheckoutOptions) {
  yield* Effect.forEach(
    [
      [HOSTED_REPOSITORY_CONFIG_KEY, repository.id],
      [ORIGIN_URL_KEY, hostedRepositoryRemoteUrl(repository.location)],
      [ORIGIN_FETCH_KEY, ORIGIN_FETCH],
    ] as const,
    ([key, value]) =>
      runLocalGitOrFail({
        sandbox,
        repositoryId: repository.id,
        operation: "commit",
        args: ["-C", path, "config", key, value],
      }),
    { discard: true },
  );
});

export const prepareHostedCheckout = Effect.fn("hostedRepositories.prepareCheckout")(function* (
  options: PrepareHostedCheckoutOptions,
) {
  const { repository, path } = options;
  const mismatch = (message: string) =>
    new HostedRepositoryCheckoutRefusedError({
      repositoryId: repository.id,
      reason: "checkout-mismatch",
      message,
    });

  const { marked, origin } = yield* openFolder({
    sandbox: options.sandbox,
    repositoryId: repository.id,
    path,
    branch: repository.defaultBranch,
  });

  if (Option.isSome(marked) && marked.value !== repository.id) {
    return yield* mismatch(`${path} is a clone of another repository`);
  }
  if (Option.isSome(marked)) return;
  if (Option.exists(origin, (url) => url !== hostedRepositoryRemoteUrl(repository.location))) {
    return yield* mismatch(`${path} already pushes to another remote`);
  }

  yield* markHostedCheckout(options);
});

interface AssertNoSecretCommitsOptions extends HostedFolderOptions {
  readonly base: Option.Option<string>;
}

export const assertNoSecretCommits = Effect.fn("hostedRepositories.assertNoSecretCommits")(
  function* ({ base, path, ...git }: AssertNoSecretCommitsOptions) {
    const diff = yield* runLocalGit({
      ...git,
      operation: "inspect",
      args: [
        "-C",
        path,
        "diff",
        "--name-only",
        "-z",
        "--no-renames",
        "--diff-filter=d",
        Option.getOrElse(base, () => EMPTY_TREE_SHA),
        "HEAD",
      ],
    });

    if (diff.exitCode !== 0) {
      return yield* Option.match(base, {
        onNone: () =>
          Effect.fail(
            new HostedRepositoryGitError({
              repositoryId: git.repositoryId,
              operation: "inspect",
              message: "git couldn't list the files this push adds",
              output: diff.output,
            }),
          ),
        onSome: () =>
          Effect.fail(
            new HostedRepositoryPushRejectedError({
              repositoryId: git.repositoryId,
              reason: "moved",
              message: "The remote has commits this clone doesn't have; pull, then push again",
              output: diff.output,
            }),
          ),
      });
    }

    const added = pipe(diff.stdout, String.split("\0"), Array.filter(String.isNonEmpty));

    yield* assertNoSecretPaths(added).pipe(
      Effect.catchTag("CodingActionableError", (error) =>
        Effect.fail(
          new HostedRepositoryCheckoutRefusedError({
            repositoryId: git.repositoryId,
            reason: "secret-files",
            message: error.message,
          }),
        ),
      ),
    );
  },
);

const agentTrailer = `Co-authored-by: ${HOSTED_AGENT_IDENTITY.name} <${HOSTED_AGENT_IDENTITY.email}>`;

const commitMessage = (message: string, author: HostedCommitIdentity) =>
  author.email === HOSTED_AGENT_IDENTITY.email
    ? message.trim()
    : `${message.trim()}\n\n${agentTrailer}`;

export const commitHostedCheckout = Effect.fn("hostedRepositories.commitCheckout")(function* ({
  sandbox,
  repositoryId,
  path,
  message,
  author,
}: CommitHostedCheckoutOptions) {
  const git = { sandbox, repositoryId, operation: "commit" } as const;
  const commitFailure = (reason: string, output?: string) =>
    new HostedRepositoryGitError({ repositoryId, operation: "commit", message: reason, output });

  yield* assertNoSecretFiles({ sandbox, localPath: path }).pipe(
    Effect.catchTags({
      CodingActionableError: (error) =>
        Effect.fail(
          new HostedRepositoryCheckoutRefusedError({
            repositoryId,
            reason: "secret-files",
            message: error.message,
          }),
        ),
      CodingEnvironmentUnavailableError: (error) => Effect.fail(commitFailure(error.message)),
    }),
  );
  yield* runLocalGitOrFail({ ...git, args: ["-C", path, "add", "-A"] });

  const staged = yield* runLocalGit({ ...git, args: ["-C", path, "diff", "--cached", "--quiet"] });

  if (staged.exitCode === 0) return false;
  if (staged.exitCode !== 1) {
    return yield* commitFailure("git couldn't read the staged changes", staged.output);
  }

  yield* runLocalGitOrFail({
    ...git,
    args: ["-C", path, "commit", "--no-verify", "--quiet", "-m", commitMessage(message, author)],
    environment: {
      GIT_AUTHOR_NAME: author.name,
      GIT_AUTHOR_EMAIL: author.email,
      GIT_COMMITTER_NAME: HOSTED_AGENT_IDENTITY.name,
      GIT_COMMITTER_EMAIL: HOSTED_AGENT_IDENTITY.email,
    },
  });

  return true;
});
