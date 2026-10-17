import type { RemoteHead, VercelSandboxInstance } from "@reintersect/effect/services";
import type { HostedGitOperation } from "./errors";
import type { HostedGitRemote } from "./types";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Duration, Effect, Match, Option, pipe, String } from "effect";
import { ISOLATED_GIT, isolatedGitEnvironment } from "#services/codingWorkspaceGitIsolation";
import {
  HOSTED_GIT_LOW_SPEED_BYTES_PER_SECOND,
  HOSTED_GIT_LOW_SPEED_SECONDS,
  HOSTED_GIT_OUTPUT_LIMIT,
  HOSTED_GIT_TIMEOUT,
  HOSTED_REPOSITORY_CONFIG_KEY,
} from "./constants";
import { HostedRepositoryGitError, HostedRepositoryPushRejectedError } from "./errors";

const HEADS_PREFIX = "refs/heads/";
const WORKFLOWS_REJECTED = /workflows?` permission|create or update workflow/iu;
const RULES_REJECTED = /GH006|GH013|protected branch|rule violations?/iu;
const MOVED_REJECTED = /stale info|fetch first|non-fast-forward/iu;

export interface RunHostedGitOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repositoryId: string;
  readonly operation: HostedGitOperation;
  readonly remote: HostedGitRemote;
  readonly args: ReadonlyArray<string>;
  readonly cwd?: string;
}

export const hostedGitEnvironment = (remote: HostedGitRemote) =>
  isolatedGitEnvironment({
    url: remote.url,
    header: remote.header,
    settings: [
      [`http.${remote.url}.lowSpeedLimit`, HOSTED_GIT_LOW_SPEED_BYTES_PER_SECOND],
      [`http.${remote.url}.lowSpeedTime`, HOSTED_GIT_LOW_SPEED_SECONDS],
    ],
  });

export const runHostedGit = Effect.fn("hostedRepositories.git")(function* (
  options: RunHostedGitOptions,
) {
  yield* Effect.annotateCurrentSpan({
    "hosted_repository.id": options.repositoryId,
    "hosted_repository.git": options.operation,
  });

  const result = yield* options.sandbox
    .runCommand({
      command: ISOLATED_GIT,
      args: options.args,
      cwd: options.cwd,
      environment: hostedGitEnvironment(options.remote),
      timeoutMs: Duration.toMillis(HOSTED_GIT_TIMEOUT),
    })
    .pipe(
      Effect.mapError(
        () =>
          new HostedRepositoryGitError({
            repositoryId: options.repositoryId,
            operation: options.operation,
            message: "The sandbox couldn't run git for this repository",
          }),
      ),
    );

  return {
    exitCode: result.exitCode,
    stdout: result.stdout,
    output: redactSecrets(result.output, options.remote.sensitiveValues).slice(
      -HOSTED_GIT_OUTPUT_LIMIT,
    ),
  };
});

export const runHostedGitOrFail = (options: RunHostedGitOptions) =>
  runHostedGit(options).pipe(
    Effect.filterOrFail(
      ({ exitCode }) => exitCode === 0,
      ({ output }) =>
        new HostedRepositoryGitError({
          repositoryId: options.repositoryId,
          operation: options.operation,
          message: `git couldn't ${options.operation} this repository`,
          output,
        }),
    ),
  );

export const parseRemoteHeads = (stdout: string) =>
  pipe(
    String.split(stdout, "\n"),
    Array.filterMap((line) => {
      const [sha = "", ref = ""] = String.split(String.trim(line), /\s+/u);

      return Option.liftPredicate(
        { sha, ref },
        () => String.isNonEmpty(sha) && ref.startsWith(HEADS_PREFIX),
      );
    }),
  ) satisfies ReadonlyArray<RemoteHead>;

export const branchHead = (heads: ReadonlyArray<RemoteHead>, branch: string) =>
  Array.findFirst(heads, ({ ref }) => ref === `${HEADS_PREFIX}${branch}`).pipe(
    Option.map(({ sha }) => sha),
  );

type RemoteGitOptions = Omit<RunHostedGitOptions, "operation" | "args" | "cwd">;

export const listRemoteHeads = (options: RemoteGitOptions) =>
  runHostedGitOrFail({
    ...options,
    operation: "inspect",
    args: ["ls-remote", "--heads", options.remote.url],
  }).pipe(Effect.map(({ stdout }) => parseRemoteHeads(stdout)));

interface LocalGitOptions extends RemoteGitOptions {
  readonly path: string;
}

export const localHead = ({ path, ...options }: LocalGitOptions) =>
  runHostedGit({
    ...options,
    operation: "inspect",
    args: ["-C", path, "rev-parse", "--verify", "--quiet", "HEAD^{commit}"],
  }).pipe(
    Effect.map(({ exitCode, stdout }) =>
      Option.liftPredicate(String.trim(stdout), (sha) => exitCode === 0 && String.isNonEmpty(sha)),
    ),
  );

export const checkoutRepositoryId = ({ path, ...options }: LocalGitOptions) =>
  runHostedGit({
    ...options,
    operation: "inspect",
    args: ["-C", path, "config", "--get", HOSTED_REPOSITORY_CONFIG_KEY],
  }).pipe(
    Effect.map(({ exitCode, stdout }) =>
      Option.liftPredicate(String.trim(stdout), (id) => exitCode === 0 && String.isNonEmpty(id)),
    ),
  );

interface PushArgumentsOptions {
  readonly url: string;
  readonly branch: string;
  readonly bootstrap: boolean;
}

export const hostedPushArguments = ({ url, branch, bootstrap }: PushArgumentsOptions) => [
  "push",
  "--no-verify",
  "--no-follow-tags",
  "--recurse-submodules=no",
  "--porcelain",
  ...(bootstrap ? [`--force-with-lease=${HEADS_PREFIX}${branch}:`] : []),
  url,
  `HEAD:${HEADS_PREFIX}${branch}`,
];

interface PushRejectionOptions {
  readonly repositoryId: string;
  readonly branch: string;
  readonly output: string;
}

export const hostedPushRejection = ({ repositoryId, branch, output }: PushRejectionOptions) =>
  Match.value(output).pipe(
    Match.when(
      (text) => WORKFLOWS_REJECTED.test(text),
      () =>
        new HostedRepositoryPushRejectedError({
          repositoryId,
          reason: "workflows-permission",
          message: `GitHub refused workflow file changes on ${branch}`,
          output,
        }),
    ),
    Match.when(
      (text) => RULES_REJECTED.test(text),
      () =>
        new HostedRepositoryPushRejectedError({
          repositoryId,
          reason: "protected-branch",
          message: `A rule on ${branch} rejected the push`,
          output,
        }),
    ),
    Match.when(
      (text) => MOVED_REJECTED.test(text),
      () =>
        new HostedRepositoryPushRejectedError({
          repositoryId,
          reason: "moved",
          message: `${branch} changed on the remote; pull, then push again`,
          output,
        }),
    ),
    Match.orElse(
      () =>
        new HostedRepositoryPushRejectedError({
          repositoryId,
          reason: "rejected",
          message: `The remote refused the push to ${branch}`,
          output,
        }),
    ),
  );
