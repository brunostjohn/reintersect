import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { InitialCommitResult } from "#ai/tools/coding/schemas";
import type { PushedCommit, PushRepository } from "./codingWorkspacePushTypes";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option } from "effect";
import {
  CodingActionableError,
  CodingCommitRejectedError,
  CodingEnvironmentUnavailableError,
} from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { resolveCommitAttribution } from "./codingCommitAttribution";
import { EMPTY_TREE_SHA } from "./codingWorkspaceEmptyRepository";
import {
  captureBranchPushed,
  captureBranchPushRefused,
  pushRefusalReason,
} from "./codingWorkspacePushAnalytics";
import { assertAttributed } from "./codingWorkspacePushChecks";
import { pushWithCredential } from "./codingWorkspacePushCredential";
import {
  addedFiles,
  newCommits,
  readHead,
  recordRemoteHead,
  runGit,
  touchesWorkflows,
  trackBranch,
} from "./codingWorkspacePushGit";
import { markRepositoryTouched } from "./codingWorkspaceRepositoryResolution";
import { assertNoSecretPaths } from "./codingWorkspaceStaging";

const SHORT_SHA_LENGTH = 12;

type InitialRepository = Pick<
  MemberAgentConversationCodingRepository,
  "id" | "githubRepositoryId" | "localPath" | "branchName"
>;

export interface PushInitialCommitOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repo: InitialRepository;
  readonly autoPublished: boolean;
}

interface DefaultBranchTakenOptions {
  readonly fullName: string;
  readonly branch: string;
  readonly remoteHead: string;
}

const defaultBranchTaken = ({ fullName, branch, remoteHead }: DefaultBranchTakenOptions) =>
  new CodingActionableError({
    code: "BRANCH_MOVED",
    message: `${branch} already exists in ${fullName} on GitHub, so this push can't be the repository's first commit.`,
    context: `GitHub has ${remoteHead.slice(0, SHORT_SHA_LENGTH)} at the tip of ${branch}.`,
    suggestedRecovery: `Someone else pushed to the repository after you opened it. Run git fetch origin ${branch}, rebase your commits onto origin/${branch}, and submit again: your work then goes to the task branch with a draft pull request.`,
  });

interface InitialCommitNoteOptions {
  readonly branch: string;
  readonly taskBranch: string | null;
  readonly pushed: boolean;
}

const initialCommitNote = ({ branch, taskBranch, pushed }: InitialCommitNoteOptions) =>
  [
    pushed
      ? `Pushed your work to ${branch}, which created the branch on GitHub.`
      : `GitHub's ${branch} already holds this work, so nothing new was pushed.`,
    "The repository had no branch to open a pull request against, so this work has no pull request and the title and body weren't used.",
    ...(taskBranch === null
      ? []
      : [
          `Later work continues on ${taskBranch}: commit there and call SubmitDraftPullRequest to open a draft pull request into ${branch}.`,
        ]),
  ].join(" ");

interface PushFirstCommitsOptions {
  readonly local: PushRepository;
  readonly commits: ReadonlyArray<PushedCommit>;
  readonly head: string;
  readonly fullName: string;
  readonly installationId: string;
  readonly repositoryId: string;
  readonly branch: string;
}

const pushFirstCommits = Effect.fn("codingWorkspace.pushFirstCommits")(function* (
  options: PushFirstCommitsOptions,
) {
  const resolved = yield* resolveCommitAttribution;

  yield* assertAttributed({
    commits: options.commits,
    attribution: {
      agent: resolved.committer,
      participants: [resolved.author, ...resolved.coAuthors],
    },
    carried: HashSet.empty(),
  });

  const added = yield* addedFiles(options.local, { head: options.head, exclusions: [] });

  yield* assertNoSecretPaths(Array.map(added, ({ path }) => path));

  const workflows = yield* touchesWorkflows(options.local, {
    head: options.head,
    exclusions: [],
    range: [EMPTY_TREE_SHA, options.head],
  });

  yield* Effect.annotateCurrentSpan({ "coding.push.commits": options.commits.length });
  yield* pushWithCredential({
    repository: options.local,
    fullName: options.fullName,
    installationId: options.installationId,
    repositoryId: options.repositoryId,
    branch: options.branch,
    source: options.head,
    expected: "",
    workflows,
  });

  return workflows;
});

const moveToTaskBranch = Effect.fn("codingWorkspace.moveToTaskBranch")(function* (
  local: PushRepository,
  taskBranch: string | null,
) {
  if (taskBranch === null) return;

  yield* runGit(local, { args: ["checkout", "-b", taskBranch] }).pipe(
    Effect.filterOrFail(
      ({ exitCode }) => exitCode === 0,
      () =>
        new CodingEnvironmentUnavailableError({
          message: "The coding environment couldn't move the checkout onto the task branch.",
        }),
    ),
    Effect.catchTag("CodingEnvironmentUnavailableError", (error) =>
      Effect.logWarning("Could not move the first commit's checkout onto the task branch", {
        message: error.message,
      }),
    ),
  );
});

const publishInitialCommit = Effect.fn("codingWorkspace.publishInitialCommit")(function* ({
  sandbox,
  repo,
}: PushInitialCommitOptions) {
  const db = yield* PrismaService;
  const github = yield* GithubCoding;
  const { orgId } = yield* CurrentUser;

  const local = { sandbox, localPath: repo.localPath };
  const head = yield* readHead(local).pipe(
    Effect.catchTag("CodingCommitRejectedError", () =>
      Effect.fail(
        new CodingCommitRejectedError({
          message: "This repository has no commits yet.",
          suggestedRecovery: "Commit your work with CommitChanges, then submit again.",
        }),
      ),
    ),
  );
  const target = yield* github.initialPushTarget({
    orgId,
    repositoryId: repo.githubRepositoryId,
  });
  const branch = target.repository.defaultBranch;
  const taken = Option.filter(target.remoteHead, (remote) => remote !== head);

  if (Option.isSome(taken)) {
    yield* db.memberAgentConversationCodingRepository.update({
      where: { id: repo.id },
      data: { baseSha: taken.value, defaultBranch: branch },
    });

    return yield* defaultBranchTaken({
      fullName: target.repository.fullName,
      branch,
      remoteHead: taken.value,
    });
  }

  const pushed = Option.isNone(target.remoteHead);
  const commits = yield* Effect.if(pushed, {
    onTrue: () => newCommits(local, { head, exclusions: [] }),
    onFalse: () => Effect.succeed<ReadonlyArray<PushedCommit>>([]),
  });
  const workflows = yield* Effect.if(pushed, {
    onTrue: () =>
      pushFirstCommits({
        local,
        commits,
        head,
        fullName: target.repository.fullName,
        installationId: target.installationId,
        repositoryId: target.repository.repositoryId,
        branch,
      }),
    onFalse: () => Effect.succeed(false),
  });

  yield* trackBranch(local, branch);
  yield* recordRemoteHead(local, { branch, sha: Option.some(head) });
  yield* moveToTaskBranch(local, repo.branchName);
  yield* db.memberAgentConversationCodingRepository.update({
    where: { id: repo.id },
    data: { baseSha: head, defaultBranch: branch },
  });
  yield* markRepositoryTouched(repo.githubRepositoryId);

  return {
    workflows,
    pushed,
    result: {
      status: "initialCommit" as const,
      repository: target.repository.fullName,
      branch,
      url: `https://github.com/${target.repository.fullName}`,
      headSha: head,
      commitsPushed: commits.length,
      note: initialCommitNote({ branch, taskBranch: repo.branchName, pushed }),
    } satisfies InitialCommitResult,
  };
});

export const pushInitialCommit = Effect.fn("codingWorkspace.pushInitialCommit")(function* (
  options: PushInitialCommitOptions,
) {
  const reported = {
    repository_id: options.repo.githubRepositoryId,
    auto_published: options.autoPublished,
    initial_commit: true,
  };

  return yield* publishInitialCommit(options).pipe(
    Effect.tap(({ result, workflows, pushed }) =>
      captureBranchPushed({
        ...reported,
        outcome: pushed ? "pushed" : "up_to_date",
        adopted: false,
        created: pushed,
        forced: false,
        handed: false,
        workflows,
        commits_pushed: result.commitsPushed,
      }),
    ),
    Effect.map(({ result }) => result),
    Effect.tapError((error) =>
      captureBranchPushRefused({ ...reported, reason: pushRefusalReason(error) }),
    ),
  );
});
