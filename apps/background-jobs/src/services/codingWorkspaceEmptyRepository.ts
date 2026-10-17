import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { RepositoryCredentialOptions } from "./githubCodingTypes";
import { Effect } from "effect";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { repositoryGitUrl, runIsolatedGit } from "./codingWorkspaceGitIsolation";
import { environmentFailure, shellQuote } from "./codingWorkspaceHelpers";
import { cloneWithReadCredential, withReadCredential } from "./codingWorkspaceReadCredential";

export const EMPTY_TREE_SHA = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

type UnbornRepository = Pick<
  MemberAgentConversationCodingRepository,
  "baseSha" | "branchName" | "defaultBranch"
>;

export const workingBranch = (repository: UnbornRepository) =>
  repository.baseSha === null
    ? repository.defaultBranch
    : (repository.branchName ?? repository.defaultBranch);

const laterWork = (branchName: string | null) =>
  branchName === null
    ? ""
    : ` After that, later work in this conversation continues on ${branchName} with a draft pull request.`;

export const emptyRepositoryField = (repository: UnbornRepository) =>
  repository.baseSha === null
    ? {
        emptyRepository: `This repository has no commits yet. Commit your work on ${repository.defaultBranch}, then call SubmitDraftPullRequest: it pushes your first commit to create ${repository.defaultBranch} instead of opening a pull request, because there is no branch to merge into yet.${laterWork(repository.branchName)}`,
      }
    : {};

interface CheckoutRepositoryOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly credential: RepositoryCredentialOptions;
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly path: string;
}

const remoteHasBranches = Effect.fn("codingWorkspace.remoteHasBranches")(function* ({
  sandbox,
  credential,
  fullName,
}: CheckoutRepositoryOptions) {
  const url = repositoryGitUrl(fullName);

  const listed = yield* withReadCredential(credential, (header) =>
    runIsolatedGit({ sandbox, url, header, args: ["ls-remote", "--heads", url] }).pipe(
      environmentFailure("check whether the repository has any branches"),
    ),
  );
  if (listed.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't check whether the repository has any branches.",
    });
  }

  return listed.stdout.trim() !== "";
});

const initializeCheckout = Effect.fn("codingWorkspace.initializeEmptyCheckout")(function* ({
  sandbox,
  fullName,
  defaultBranch,
  path,
}: CheckoutRepositoryOptions) {
  const initialized = yield* sandbox
    .executeCommand({
      command: `git init --quiet --initial-branch=${shellQuote(defaultBranch)} ${shellQuote(path)} && git -C ${shellQuote(path)} remote add origin ${shellQuote(repositoryGitUrl(fullName))}`,
    })
    .pipe(environmentFailure("start a checkout for the empty repository"));
  if (initialized.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't start a checkout for the empty repository.",
    });
  }
});

export const checkoutRepository = Effect.fn("codingWorkspace.checkoutRepository")(function* (
  options: CheckoutRepositoryOptions,
) {
  const cloned = yield* cloneWithReadCredential({
    sandbox: options.sandbox,
    credential: options.credential,
    fullName: options.fullName,
    branch: options.defaultBranch,
    path: options.path,
  });
  if (cloned.exitCode === 0) return { empty: false };

  const populated = yield* remoteHasBranches(options);
  if (populated) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't clone the repository.",
    });
  }

  yield* initializeCheckout(options);

  return { empty: true };
});
