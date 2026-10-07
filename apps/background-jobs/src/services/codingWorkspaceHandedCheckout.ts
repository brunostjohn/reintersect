import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { RepositoryAccess } from "./codingWorkspaceRepositoryClone";
import type { HandedBranch } from "./codingWorkspaceTypes";
import { Array, Effect } from "effect";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { repositoryGitUrl, runIsolatedGit } from "./codingWorkspaceGitIsolation";
import { environmentFailure, visibleErrorMessage } from "./codingWorkspaceHelpers";
import { runGit, trackBranch } from "./codingWorkspacePushGit";
import { withReadCredential } from "./codingWorkspaceReadCredential";
import { repositoryCredential } from "./codingWorkspaceRepositoryClone";

const HANDED_HISTORY_DEPTH = "--depth=200";
const HANDED_HISTORY_STEPS = ["--deepen=1000", "--deepen=5000", "--unshallow"];
const FAILURE_OUTPUT_LIMIT = 500;

interface CheckoutFailureOptions {
  readonly action: string;
  readonly branch: string;
  readonly output: string;
}

const checkoutFailure = ({ action, branch, output }: CheckoutFailureOptions) =>
  new CodingEnvironmentUnavailableError({
    message: `The coding environment couldn't ${action} ${branch}: ${visibleErrorMessage(output).slice(-FAILURE_OUTPUT_LIMIT)}`,
  });

export interface CheckoutHandedBranchOptions {
  readonly access: RepositoryAccess;
  readonly handed: HandedBranch;
  readonly localPath: string;
  readonly wrapper: VercelSandboxInstance;
}

export const checkoutHandedBranch = Effect.fn("codingWorkspace.checkoutHandedBranch")(function* ({
  access,
  handed,
  localPath,
  wrapper,
}: CheckoutHandedBranchOptions) {
  const repository = { sandbox: wrapper, localPath };
  const url = repositoryGitUrl(access.repository.fullName);
  const refspecs = Array.map(
    [handed.branch, access.repository.defaultBranch],
    (branch) => `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
  );
  const connected = runGit(repository, {
    args: ["merge-base", `refs/remotes/origin/${access.repository.defaultBranch}`, handed.tip],
  }).pipe(Effect.map(({ exitCode }) => exitCode === 0));

  yield* withReadCredential(repositoryCredential(access), (header) => {
    const fetchHistory = (history: string) =>
      runIsolatedGit({
        sandbox: wrapper,
        cwd: localPath,
        url,
        header,
        args: [
          "fetch",
          "--no-tags",
          "--recurse-submodules=no",
          "--no-auto-maintenance",
          history,
          url,
          ...refspecs,
        ],
      }).pipe(
        environmentFailure("fetch the branch to continue"),
        Effect.filterOrFail(
          ({ exitCode }) => exitCode === 0,
          ({ output }) => checkoutFailure({ action: "fetch", branch: handed.branch, output }),
        ),
      );

    return fetchHistory(HANDED_HISTORY_DEPTH).pipe(
      Effect.zipRight(
        Effect.forEach(
          HANDED_HISTORY_STEPS,
          (step) => fetchHistory(step).pipe(Effect.unlessEffect(connected)),
          { discard: true },
        ),
      ),
    );
  });

  yield* trackBranch(repository, handed.branch);

  const checkedOut = yield* runGit(repository, {
    args: ["checkout", "-B", handed.branch, handed.tip],
  });
  if (checkedOut.exitCode !== 0) {
    return yield* checkoutFailure({
      action: "check out",
      branch: handed.branch,
      output: checkedOut.output,
    });
  }

  yield* runGit(repository, {
    args: ["branch", `--set-upstream-to=origin/${handed.branch}`, handed.branch],
  });
});
