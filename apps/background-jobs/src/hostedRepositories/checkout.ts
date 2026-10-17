import type {
  HostedCheckoutOptions,
  HostedCloneResult,
  HostedPullResult,
  HostedPushResult,
} from "./types";
import { HostedPushPlan, HostedRepositories, planHostedPush } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { withHostedRepositoryAccess } from "./access";
import { assertNoSecretCommits } from "./commit";
import { HOSTED_REPOSITORY_CONFIG_KEY } from "./constants";
import { HostedRepositoryGitError, HostedRepositoryPushRefusedError } from "./errors";
import {
  branchHead,
  checkoutRepositoryId,
  hostedPushArguments,
  hostedPushRejection,
  listRemoteHeads,
  localHead,
  runHostedGit,
  runHostedGitOrFail,
} from "./git";

const PUSH_REFUSALS = {
  inactive: "This repository is moving or retired, so it can't receive pushes",
  "not-empty": "The remote already has branches, so the first push can't create its default branch",
  "branch-missing": "The remote lost its default branch; nothing was pushed",
  "no-commits": "There is no commit to push yet",
} as const;

export const cloneHostedRepository = Effect.fn("hostedRepositories.clone")(function* ({
  sandbox,
  repository,
  path,
}: HostedCheckoutOptions) {
  const branch = repository.defaultBranch;

  return yield* withHostedRepositoryAccess({ sandbox, repository, access: "read" }, (remote) =>
    Effect.gen(function* () {
      const git = { sandbox, repositoryId: repository.id, remote };

      const marked = yield* checkoutRepositoryId({ ...git, path });

      if (Option.contains(marked, repository.id)) {
        const headSha = yield* localHead({ ...git, path });

        return { status: "already-cloned", path, branch, headSha } satisfies HostedCloneResult;
      }

      const heads = yield* listRemoteHeads(git);
      const remoteHead = branchHead(heads, branch);

      if (Option.isNone(remoteHead) && Array.isNonEmptyReadonlyArray(heads)) {
        return yield* new HostedRepositoryGitError({
          repositoryId: repository.id,
          operation: "clone",
          message: `The remote has branches but no ${branch}`,
        });
      }

      yield* Effect.if(Option.isSome(remoteHead), {
        onTrue: () =>
          runHostedGitOrFail({
            ...git,
            operation: "clone",
            args: ["clone", "--branch", branch, "--", remote.url, path],
          }),
        onFalse: () =>
          runHostedGitOrFail({
            ...git,
            operation: "clone",
            args: ["init", "-b", branch, path],
          }).pipe(
            Effect.zipRight(
              runHostedGitOrFail({
                ...git,
                operation: "clone",
                args: ["-C", path, "remote", "add", "origin", remote.url],
              }),
            ),
          ),
      });
      yield* runHostedGitOrFail({
        ...git,
        operation: "clone",
        args: ["-C", path, "config", HOSTED_REPOSITORY_CONFIG_KEY, repository.id],
      });

      return {
        status: Option.isSome(remoteHead) ? "cloned" : "initialized-empty",
        path,
        branch,
        headSha: remoteHead,
      } satisfies HostedCloneResult;
    }),
  );
});

export const pullHostedRepository = Effect.fn("hostedRepositories.pull")(function* ({
  sandbox,
  repository,
  path,
}: HostedCheckoutOptions) {
  const branch = repository.defaultBranch;

  return yield* withHostedRepositoryAccess({ sandbox, repository, access: "read" }, (remote) =>
    Effect.gen(function* () {
      const git = { sandbox, repositoryId: repository.id, remote };

      const heads = yield* listRemoteHeads(git);
      const before = yield* localHead({ ...git, path });
      const remoteSha = branchHead(heads, branch);

      if (Option.isNone(remoteSha)) {
        return { status: "remote-empty", headSha: before, remoteSha } satisfies HostedPullResult;
      }
      if (Option.contains(before, remoteSha.value)) {
        return { status: "up-to-date", headSha: before, remoteSha } satisfies HostedPullResult;
      }

      yield* runHostedGitOrFail({
        ...git,
        operation: "pull",
        args: [
          "-C",
          path,
          "fetch",
          "--no-tags",
          remote.url,
          `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
        ],
      });

      const ancestor = yield* Effect.if(Option.isSome(before), {
        onTrue: () =>
          runHostedGit({
            ...git,
            operation: "pull",
            args: [
              "-C",
              path,
              "merge-base",
              "--is-ancestor",
              "HEAD",
              `refs/remotes/origin/${branch}`,
            ],
          }).pipe(Effect.map(({ exitCode }) => exitCode === 0)),
        onFalse: () => Effect.succeed(true),
      });

      if (!ancestor) {
        return { status: "diverged", headSha: before, remoteSha } satisfies HostedPullResult;
      }

      yield* runHostedGitOrFail({
        ...git,
        operation: "pull",
        args: ["-C", path, "merge", "--ff-only", `refs/remotes/origin/${branch}`],
      });

      const after = yield* localHead({ ...git, path });

      return { status: "fast-forwarded", headSha: after, remoteSha } satisfies HostedPullResult;
    }),
  );
});

export const pushHostedRepository = Effect.fn("hostedRepositories.push")(function* ({
  sandbox,
  repository,
  path,
}: HostedCheckoutOptions) {
  const repositories = yield* HostedRepositories;

  const refused = (reason: keyof typeof PUSH_REFUSALS) =>
    new HostedRepositoryPushRefusedError({
      repositoryId: repository.id,
      reason,
      message: PUSH_REFUSALS[reason],
    });

  return yield* withHostedRepositoryAccess({ sandbox, repository, access: "write" }, (remote) =>
    Effect.gen(function* () {
      const git = { sandbox, repositoryId: repository.id, remote };

      const head = yield* localHead({ ...git, path }).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.fail(refused("no-commits")),
            onSome: Effect.succeed,
          }),
        ),
      );
      const remoteHeads = yield* listRemoteHeads(git);
      const plan = planHostedPush({ repository, remoteHeads });

      yield* Effect.annotateCurrentSpan("hosted_repository.push_plan", plan._tag);

      const push = (branch: string, base: Option.Option<string>) => {
        const bootstrap = Option.isNone(base);

        return assertNoSecretCommits({ sandbox, repositoryId: repository.id, path, base }).pipe(
          Effect.zipRight(
            runHostedGit({
              ...git,
              operation: "push",
              args: hostedPushArguments({ url: remote.url, branch, bootstrap }),
              cwd: path,
            }),
          ),
          Effect.filterOrFail(
            ({ exitCode }) => exitCode === 0,
            ({ output }) => hostedPushRejection({ repositoryId: repository.id, branch, output }),
          ),
          Effect.zipRight(repositories.recordPush({ repository, headSha: head, bootstrap })),
          Effect.map(
            (recorded) =>
              ({ status: "pushed", headSha: head, bootstrap, recorded }) satisfies HostedPushResult,
          ),
        );
      };

      return yield* HostedPushPlan.$match(plan, {
        Refused: ({ reason }) => Effect.fail(refused(reason)),
        Bootstrap: ({ branch }) => push(branch, Option.none()),
        FastForward: ({ branch, remoteHead }) =>
          Effect.if(remoteHead === head, {
            onTrue: () =>
              repositories.recordPush({ repository, headSha: head, bootstrap: false }).pipe(
                Effect.map(
                  (recorded) =>
                    ({
                      status: "up-to-date",
                      headSha: head,
                      bootstrap: false,
                      recorded,
                    }) satisfies HostedPushResult,
                ),
              ),
            onFalse: () => push(branch, Option.some(remoteHead)),
          }),
      });
    }),
  );
});
