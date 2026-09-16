import type { PullRequestStatusResult } from "#ai/tools/coding/schemas";
import type { RepositoryOptions } from "./codingWorkspaceTypes";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { storedPullRequestState } from "./codingWorkspaceHelpers";
import { repository } from "./codingWorkspaceRepositoryResolution";

interface CheckPullRequestOptions extends RepositoryOptions {
  readonly pullRequestNumber?: number;
}

export const checkPullRequest = Effect.fn("codingWorkspace.checkPullRequest")(function* (
  options: CheckPullRequestOptions,
) {
  const db = yield* PrismaService;
  const github = yield* GithubCoding;
  const currentUser = yield* CurrentUser;

  const opened = yield* repository(options);
  const target = Option.fromNullable(options.pullRequestNumber).pipe(
    Option.orElse(() => Option.fromNullable(opened.repo.pullRequestNumber)),
  );
  const pullRequestNumber = yield* Option.match(target, {
    onNone: () =>
      Effect.fail(
        new CodingActionableError({
          code: "NO_PULL_REQUEST",
          message:
            "No draft pull request exists for this repository yet. Pass pullRequestNumber to inspect another pull request.",
          suggestedRecovery:
            "Commit the changes and open the draft pull request, then check again.",
        }),
      ),
    onSome: Effect.succeed,
  });
  const status = yield* github.readPullRequest({
    orgId: currentUser.orgId,
    repositoryId: opened.repo.githubRepositoryId,
    pullRequestNumber,
  });
  const ownPullRequest = opened.repo.pullRequestNumber === status.number;
  const localHeadPublished = yield* Effect.if(ownPullRequest, {
    onTrue: () =>
      opened.sandbox
        .executeCommand({ cwd: opened.repo.localPath, command: "git rev-parse HEAD" })
        .pipe(
          Effect.map(
            (head) =>
              head.exitCode === 0 && opened.repo.publishedSourceHeadSha === head.stdout.trim(),
          ),
        ),
    onFalse: () => Effect.succeed(false),
  });
  const recordedState = storedPullRequestState(status);

  yield* db.memberAgentConversationCodingRepository
    .updateMany({
      where: { id: opened.repo.id, pullRequestState: { not: recordedState } },
      data: { pullRequestState: recordedState },
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", () =>
        Effect.logWarning("Could not store the pull request state").pipe(
          Effect.annotateLogs({
            repositoryId: opened.repo.githubRepositoryId,
            pullRequestNumber,
          }),
        ),
      ),
      Effect.when(() => ownPullRequest),
    );

  return { ...status, localHeadPublished, ownPullRequest } satisfies PullRequestStatusResult;
});
