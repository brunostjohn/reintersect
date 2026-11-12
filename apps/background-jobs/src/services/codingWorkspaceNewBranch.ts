import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { OpenRepositoryOptions } from "./codingWorkspaceTypes";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError, CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { repositoryGitUrl, runIsolatedGit } from "./codingWorkspaceGitIsolation";
import { environmentFailure, shellQuote } from "./codingWorkspaceHelpers";
import { publicationState } from "./codingWorkspacePublicationState";
import { withReadCredential } from "./codingWorkspaceReadCredential";
import { claimRepositoryBranch, repositoryCredential } from "./codingWorkspaceRepositoryClone";
import { GithubCoding } from "./githubCoding";

type NewBranchChoiceOptions = Pick<
  OpenRepositoryOptions,
  "startNewBranch" | "branchName" | "continueBranch" | "pullRequest"
>;

export const newBranchChoice = Effect.fn("codingWorkspace.newBranchChoice")(function* ({
  startNewBranch,
  branchName,
  continueBranch,
  pullRequest,
}: NewBranchChoiceOptions) {
  if (!startNewBranch) return Option.none<string>();
  if (continueBranch !== undefined || pullRequest !== undefined) {
    return yield* new CodingActionableError({
      code: "BRANCH_REJECTED",
      message: "Pass startNewBranch with branchName, not with continueBranch or pullRequest.",
      suggestedRecovery: "Choose new work or an existing branch to continue, not both.",
    });
  }
  if (branchName === undefined) {
    return yield* new CodingActionableError({
      code: "BRANCH_REJECTED",
      message: "Starting a new branch requires branchName.",
      suggestedRecovery: "Pass a semantic reintersect/ branchName for the separate change.",
    });
  }

  return Option.some(branchName);
});

interface SwitchToNewBranchOptions {
  readonly existing: MemberAgentConversationCodingRepository;
  readonly branchName: string;
  readonly wrapper: VercelSandboxInstance;
}

export const switchToNewBranch = Effect.fn("codingWorkspace.switchToNewBranch")(function* ({
  existing,
  branchName,
  wrapper,
}: SwitchToNewBranchOptions) {
  const db = yield* PrismaService;
  const github = yield* GithubCoding;
  const currentUser = yield* CurrentUser;
  const { conversationId } = yield* CodingConversationContext;

  if (existing.baseSha === null) {
    return yield* new CodingActionableError({
      code: "BRANCH_REJECTED",
      message: "The empty repository needs its first publication before starting another branch.",
      suggestedRecovery:
        "Commit the initial work and call SubmitDraftPullRequest to create the default branch first.",
    });
  }

  const setup = yield* db.memberAgentConversationTask.findFirst({
    where: { repositoryId: existing.id, kind: "RepositorySetup", state: "Running" },
    select: { id: true },
  });
  const commands = yield* db.memberAgentConversationCodingCommand.count({
    where: {
      sandboxId: existing.sandboxId,
      mode: "Foreground",
      state: { in: ["Queued", "Running"] },
      OR: [{ repositoryId: existing.id }, { repositoryId: null }],
    },
  });
  if (setup !== null || commands > 0) {
    return yield* new CodingActionableError({
      code: "BRANCH_REJECTED",
      message: "Repository work is still running, so its branch can't be changed yet.",
      suggestedRecovery:
        "Wait for repository setup and foreground commands to finish, then try again.",
    });
  }

  const { current } = yield* publicationState({ sandbox: wrapper, repo: existing });
  if (!current) {
    return yield* new CodingActionableError({
      code: "BRANCH_REJECTED",
      message: `${existing.branchName ?? "The current branch"} has work that isn't published yet.`,
      suggestedRecovery:
        "Commit and submit it with SubmitDraftPullRequest, or ask the person whether to drop it, before starting a new branch.",
    });
  }

  const access = yield* github.accessRepository({
    orgId: currentUser.orgId,
    repositoryId: existing.githubRepositoryId,
  });
  yield* github.assertBranchWritable({ repository: access.repository, branch: branchName });

  const url = repositoryGitUrl(access.repository.fullName);
  const startPoint = `refs/remotes/origin/${access.repository.defaultBranch}`;
  const fetched = yield* withReadCredential(repositoryCredential(access), (header) =>
    runIsolatedGit({
      sandbox: wrapper,
      cwd: existing.localPath,
      url,
      header,
      args: [
        "fetch",
        "--no-tags",
        "--recurse-submodules=no",
        "--no-auto-maintenance",
        url,
        `+refs/heads/${access.repository.defaultBranch}:${startPoint}`,
      ],
    }).pipe(environmentFailure("fetch the default branch for new work")),
  );
  if (fetched.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't fetch the latest default branch for new work.",
      suggestedRecovery:
        "The current branch is unchanged. Retry OpenRepository with startNewBranch.",
    });
  }

  const restore = wrapper
    .executeCommand({
      cwd: existing.localPath,
      command: `git -c core.hooksPath=/dev/null checkout ${shellQuote(existing.branchName ?? existing.defaultBranch)}`,
    })
    .pipe(
      environmentFailure("restore the previous branch after a failed switch"),
      Effect.filterOrFail(
        ({ exitCode }) => exitCode === 0,
        () =>
          new CodingEnvironmentUnavailableError({
            message:
              "The coding environment couldn't restore the previous branch after a failed switch.",
            suggestedRecovery:
              "Do not publish. Check Git's current branch and return to the previous branch before continuing.",
          }),
      ),
    );
  const claimed = yield* claimRepositoryBranch({
    access,
    branchName,
    bypassCache: existing.cacheBypassed,
    empty: false,
    localPath: existing.localPath,
    sandboxId: existing.sandboxId,
    wrapper,
    existing,
    startPoint,
  }).pipe(
    Effect.catchAll((failure) => restore.pipe(Effect.zipRight(Effect.fail(failure)))),
    Effect.uninterruptible,
  );

  yield* Effect.gen(function* () {
    const analytics = yield* AnalyticsService;

    yield* analytics.forSubject(currentUser).capture("agent_coding_branch_started", {
      conversation_id: conversationId,
      repository_id: existing.githubRepositoryId,
      previous_pull_request: existing.pullRequestNumber !== null,
    });
  }).pipe(Effect.catchAllCause(() => Effect.logWarning("Failed to record a new coding branch")));

  return claimed;
});
