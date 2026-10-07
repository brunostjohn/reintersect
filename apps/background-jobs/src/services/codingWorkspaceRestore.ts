import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import type { RepositoryCredentialOptions } from "./githubCodingTypes";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect } from "effect";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { repositoryGitUrl, runIsolatedGit } from "./codingWorkspaceGitIsolation";
import { environmentFailure, shellQuote } from "./codingWorkspaceHelpers";
import { cloneWithReadCredential, withReadCredential } from "./codingWorkspaceReadCredential";
import { REPOSITORIES_PATH, repositoryCredential } from "./codingWorkspaceRepositoryClone";

interface RestoreTaskBranchOptions {
  readonly wrapper: VercelSandboxInstance;
  readonly credential: RepositoryCredentialOptions;
  readonly fullName: string;
  readonly localPath: string;
  readonly branch: string;
  readonly defaultBranch: string;
}

const restoreTaskBranch = Effect.fn("codingWorkspace.restoreTaskBranch")(function* ({
  wrapper,
  credential,
  fullName,
  localPath,
  branch,
  defaultBranch,
}: RestoreTaskBranchOptions) {
  const url = repositoryGitUrl(fullName);
  const fetched = yield* branch === defaultBranch
    ? Effect.succeed({ exitCode: 1 })
    : withReadCredential(credential, (header) =>
        runIsolatedGit({
          sandbox: wrapper,
          cwd: localPath,
          url,
          header,
          args: [
            "fetch",
            "--no-tags",
            "--recurse-submodules=no",
            "--depth=1",
            url,
            `refs/heads/${branch}`,
          ],
        }).pipe(environmentFailure("restore the branch for this task")),
      );
  const fetchedTip =
    fetched.exitCode === 0 ? `git checkout -B ${shellQuote(branch)} FETCH_HEAD || ` : "";
  const restored = yield* wrapper
    .executeCommand({
      cwd: localPath,
      command: `${fetchedTip}git checkout -B ${shellQuote(branch)}`,
    })
    .pipe(environmentFailure("restore the branch for this task"));
  if (restored.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't restore the branch for this task.",
    });
  }
});

interface RestoreRepositoriesOptions {
  readonly sandboxId: string;
  readonly wrapper: VercelSandboxInstance;
  readonly setup: CodingWorkspaceSetup;
}

export const restoreRepositories = Effect.fn("codingWorkspace.restoreRepositories")(function* ({
  sandboxId,
  wrapper,
  setup,
}: RestoreRepositoriesOptions) {
  const db = yield* PrismaService;
  const github = yield* GithubCoding;
  const { orgId } = yield* CurrentUser;

  const repositories = yield* db.memberAgentConversationCodingRepository.findMany({
    where: { sandboxId },
  });

  yield* Effect.forEach(
    repositories,
    (repository) =>
      Effect.gen(function* () {
        const access = yield* github.accessRepository({
          orgId,
          repositoryId: repository.githubRepositoryId,
        });
        const localPath = `${REPOSITORIES_PATH}/${repository.owner}-${repository.name}`;
        const branch = repository.branchName;
        const cleared = yield* wrapper.executeCommand({
          command: `rm -rf -- ${shellQuote(localPath)}`,
        });
        if (cleared.exitCode !== 0) {
          return yield* new CodingEnvironmentUnavailableError({
            message: "The coding environment couldn't clear a repository before restoring it.",
          });
        }
        const credential = repositoryCredential(access);
        const fullName = `${repository.owner}/${repository.name}`;
        const cloned = yield* cloneWithReadCredential({
          sandbox: wrapper,
          credential,
          fullName,
          branch: repository.defaultBranch,
          path: localPath,
        });
        if (cloned.exitCode !== 0) {
          return yield* new CodingEnvironmentUnavailableError({
            message: "The coding environment couldn't clone a repository again.",
          });
        }
        yield* setup
          .prepare({
            repositoryId: repository.githubRepositoryId,
            repositoryPath: localPath,
            sandbox: wrapper,
            workspaceId: orgId,
          })
          .pipe(environmentFailure("set up a restored repository"));
        if (branch !== null) {
          yield* restoreTaskBranch({
            wrapper,
            credential,
            fullName,
            localPath,
            branch,
            defaultBranch: repository.defaultBranch,
          });
        }
        const sanitizedRemote = yield* wrapper.executeCommand({
          cwd: localPath,
          command: `git remote set-url origin ${shellQuote(repositoryGitUrl(fullName))}`,
        });
        if (sanitizedRemote.exitCode !== 0) {
          return yield* new CodingEnvironmentUnavailableError({
            message: "The coding environment couldn't reset the repository's GitHub remote.",
          });
        }
        yield* db.memberAgentConversationCodingRepository.update({
          where: { id: repository.id },
          data: { localPath },
        });
      }),
    { concurrency: 2, discard: true },
  );
});
