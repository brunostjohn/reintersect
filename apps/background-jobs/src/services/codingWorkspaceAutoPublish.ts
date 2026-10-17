import type { CodingPublishFailure, CodingToolFailure } from "#ai/tools/coding/errors";
import { Array, Effect, Match, Option } from "effect";
import { CodingPublishFailedError } from "#ai/tools/coding/errors";
import { commit } from "./codingWorkspaceGit";
import {
  conversationRepositories,
  publicationState,
  runningForegroundCommands,
} from "./codingWorkspacePublicationState";
import { pushRefusalReason } from "./codingWorkspacePushAnalytics";
import { repository } from "./codingWorkspaceRepositoryResolution";
import { submitDraftPullRequest } from "./codingWorkspaceSubmit";

const AUTO_PUBLISH_COMMIT = "chore(agent): save the changes left at the end of the turn";
const AUTO_PUBLISH_TITLE = "chore(agent): publish the work from this turn";
const AUTO_PUBLISH_BODY =
  "## Summary\n\nThe agent's turn ended with work that wasn't published yet, so Reintersect committed what was left and opened this draft.\n\n## Status\n\nRead the agent's reply in the conversation and review the commits before marking this ready.";
const PUBLISH_FAILED_MESSAGE = "The work from this turn couldn't be published.";
const TITLE_LIMIT = 256;

type PublishFailureCause = CodingToolFailure | { readonly _tag: string };

const failureDetails = Match.type<PublishFailureCause>().pipe(
  Match.tag("CodingActionableError", ({ code, message, path }) => ({
    message,
    file: code === "SECRET_FILES" ? Option.fromNullable(path) : Option.none<string>(),
  })),
  Match.tag(
    "CodingEnvironmentUnavailableError",
    "CodingRepositoryNotFoundError",
    "CodingPathRejectedError",
    "CodingCommandNotFoundError",
    "CodingBranchRejectedError",
    "CodingProtectedBranchError",
    "CodingCommitRejectedError",
    "CodingGithubUnavailableError",
    ({ message }) => ({ message, file: Option.none<string>() }),
  ),
  Match.orElse(() => ({ message: PUBLISH_FAILED_MESSAGE, file: Option.none<string>() })),
);

const submitFailureReason = (error: PublishFailureCause) =>
  Match.value(pushRefusalReason(error)).pipe(
    Match.when("secret_files", (): CodingPublishFailure => "commit_failed"),
    Match.orElse((reason): CodingPublishFailure => reason),
  );

interface PublishFailureOptions {
  readonly reason: CodingPublishFailure;
  readonly repository: string;
}

const publishFailure =
  ({ reason, repository: fullName }: PublishFailureOptions) =>
  (error: PublishFailureCause) => {
    const { message, file } = failureDetails(error);

    return new CodingPublishFailedError({
      reason,
      repository: fullName,
      file: Option.getOrUndefined(file),
      message,
    });
  };

export type AutoPublishedRepository =
  | {
      readonly repository: string;
      readonly number: number;
      readonly url: string;
      readonly status: "created" | "updated" | "recreated";
      readonly committed: boolean;
    }
  | {
      readonly repository: string;
      readonly branch: string;
      readonly url: string;
      readonly status: "initialCommit";
      readonly committed: boolean;
    };

const publishRepository = Effect.fn("codingWorkspace.autoPublishRepository")(function* (
  repositoryId: string,
) {
  const opened = yield* repository({ repositoryId });
  const fullName = `${opened.repo.owner}/${opened.repo.name}`;

  const { dirty, current } = yield* publicationState(opened);
  if (current) return Option.none<AutoPublishedRepository>();

  yield* commit({ repositoryId, message: AUTO_PUBLISH_COMMIT }).pipe(
    Effect.when(() => dirty),
    Effect.mapError(publishFailure({ reason: "commit_failed", repository: fullName })),
  );

  const subject = yield* opened.sandbox.executeCommand({
    cwd: opened.repo.localPath,
    command: "git log -1 --format=%s",
  });
  const title =
    subject.exitCode === 0 && subject.stdout.trim() !== ""
      ? subject.stdout.trim()
      : AUTO_PUBLISH_TITLE;
  const submitted = yield* submitDraftPullRequest({
    repositoryId,
    title: title.slice(0, TITLE_LIMIT),
    body: AUTO_PUBLISH_BODY,
    autoPublished: true,
  }).pipe(
    Effect.mapError((error) =>
      publishFailure({ reason: submitFailureReason(error), repository: fullName })(error),
    ),
  );

  return Option.some<AutoPublishedRepository>(
    submitted.status === "initialCommit"
      ? {
          repository: submitted.repository,
          branch: submitted.branch,
          url: submitted.url,
          status: submitted.status,
          committed: dirty,
        }
      : {
          repository: submitted.repository,
          number: submitted.number,
          url: submitted.url,
          status: submitted.status,
          committed: dirty,
        },
  );
});

export const publishOpenedRepositories = Effect.gen(function* () {
  const opened = yield* conversationRepositories;

  const repositoryIds = Array.dedupe(Array.map(opened, (row) => row.githubRepositoryId));
  const running = yield* runningForegroundCommands(repositoryIds);
  if (running > 0) {
    return yield* new CodingPublishFailedError({
      reason: "commands_running",
      message: "Foreground commands were still running, so the turn's work wasn't published.",
    });
  }

  const published = yield* Effect.forEach(repositoryIds, publishRepository, { concurrency: 1 });

  return Array.getSomes(published);
}).pipe(Effect.withSpan("codingWorkspace.publishOpenedRepositories"));
