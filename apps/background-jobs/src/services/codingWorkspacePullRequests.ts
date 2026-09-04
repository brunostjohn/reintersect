import type { PullRequestStatusResult } from "#ai/tools/coding/schemas";
import type { RepositoryOptions } from "./codingWorkspaceTypes";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { repository } from "./codingWorkspaceRepositories";

export const checkPullRequest = Effect.fn("codingWorkspace.checkPullRequest")(function* (
  options: RepositoryOptions,
) {
  const github = yield* GithubCoding;
  const currentUser = yield* CurrentUser;

  const opened = yield* repository(options);
  if (opened.repo.pullRequestNumber === null) {
    return yield* new CodingActionableError({
      code: "NO_PULL_REQUEST",
      message: "No draft pull request exists for this repository yet.",
      suggestedRecovery: "Commit the changes and open the draft pull request, then check again.",
    });
  }
  const status = yield* github.readPullRequest({
    orgId: currentUser.orgId,
    repositoryId: options.repositoryId,
    pullRequestNumber: opened.repo.pullRequestNumber,
  });
  const head = yield* opened.sandbox.executeCommand({
    cwd: opened.repo.localPath,
    command: "git rev-parse HEAD",
  });
  const localHeadPublished =
    head.exitCode === 0 && opened.repo.publishedSourceHeadSha === head.stdout.trim();

  return { ...status, localHeadPublished } satisfies PullRequestStatusResult;
});
