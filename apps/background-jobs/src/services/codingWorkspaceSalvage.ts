import { Array, Effect, Option } from "effect";
import { CodingCommitRejectedError } from "#ai/tools/coding/errors";
import { commit } from "./codingWorkspaceGit";
import {
  conversationRepositories,
  publicationState,
  runningForegroundCommands,
} from "./codingWorkspacePublicationState";
import { repository } from "./codingWorkspaceRepositoryResolution";
import { submitDraftPullRequest } from "./codingWorkspaceSubmit";

const SALVAGE_COMMIT = "chore(agent): preserve unfinished changes";
const SALVAGE_BODY =
  "## Summary\n\nThe turn ended before this work was finished. This pull request keeps the commits that existed at that point so nothing is lost.\n\n## Status\n\nNothing here has been checked. Review the changes, then finish or close this pull request.";

export const assertRepositoriesPublished = Effect.fn("codingWorkspace.assertRepositoriesPublished")(
  function* (repositoryIds: ReadonlyArray<string>) {
    const running = yield* runningForegroundCommands(repositoryIds);
    if (running > 0) {
      return yield* new CodingCommitRejectedError({
        message: "Foreground commands must finish before this turn can end.",
      });
    }

    yield* Effect.forEach(
      repositoryIds,
      (repositoryId) =>
        repository({ repositoryId }).pipe(
          Effect.flatMap(publicationState),
          Effect.filterOrFail(
            ({ current }) => current,
            () =>
              new CodingCommitRejectedError({
                message: "Commit the changes and open a draft pull request before ending the turn.",
              }),
          ),
        ),
      { concurrency: 1, discard: true },
    );
  },
);

export const assertOpenedRepositoriesPublished = conversationRepositories.pipe(
  Effect.flatMap((rows) =>
    assertRepositoriesPublished(
      Array.dedupe(Array.map(rows, ({ githubRepositoryId }) => githubRepositoryId)),
    ),
  ),
  Effect.withSpan("codingWorkspace.assertOpenedRepositoriesPublished"),
);

interface PublishSalvagedRepositoryOptions {
  readonly repositoryId: string;
  readonly baseSha: string;
  readonly branchName: string | null;
}

const publishSalvagedRepository = Effect.fn("codingWorkspace.publishSalvagedRepository")(function* (
  options: PublishSalvagedRepositoryOptions,
) {
  const opened = yield* repository({ repositoryId: options.repositoryId });
  const status = yield* opened.sandbox.executeCommand({
    cwd: opened.repo.localPath,
    command: "git status --porcelain",
  });
  if (status.exitCode !== 0) {
    return yield* new CodingCommitRejectedError({
      message:
        "The coding environment couldn't check the repository while preserving unfinished work.",
    });
  }
  if (status.stdout.trim() !== "") {
    yield* commit({ repositoryId: options.repositoryId, message: SALVAGE_COMMIT });
  }

  const headRevision = yield* opened.sandbox.executeCommand({
    cwd: opened.repo.localPath,
    command: "git rev-parse HEAD",
  });
  if (headRevision.exitCode !== 0) {
    return yield* new CodingCommitRejectedError({
      message:
        "The coding environment couldn't read the repository revision while preserving unfinished work.",
    });
  }
  const head = headRevision.stdout.trim();
  if (head === options.baseSha) return;

  yield* submitDraftPullRequest({
    repositoryId: options.repositoryId,
    title:
      options.branchName === null
        ? "Unfinished work from an agent turn that ended early"
        : `Unfinished work on ${options.branchName}`,
    body: SALVAGE_BODY,
    salvage: true,
  });
});

export const salvage = Effect.gen(function* () {
  const repositories = yield* conversationRepositories;

  const salvageable = Array.filterMap(repositories, (stored) =>
    Option.map(Option.fromNullable(stored.baseSha), (baseSha) => ({
      repositoryId: stored.githubRepositoryId,
      baseSha,
      branchName: stored.branchName,
    })),
  );

  yield* Effect.forEach(
    salvageable,
    (stored) =>
      publishSalvagedRepository(stored).pipe(
        Effect.catchAllCause(() =>
          Effect.logWarning("Failed to publish coding work").pipe(
            Effect.annotateLogs({ repositoryId: stored.repositoryId }),
          ),
        ),
      ),
    { concurrency: 1, discard: true },
  );
}).pipe(Effect.withSpan("codingWorkspace.salvage"));
