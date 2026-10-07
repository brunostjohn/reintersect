import type { UIMessage } from "ai";
import type { WorkspaceConfigurationPullRequestResult } from "#ai/tools/coding/schemas";
import type { GithubPublishCommit } from "./githubCodingGitData";
import type { RepositoryCredentialOptions } from "./githubCodingTypes";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
} from "@reintersect/database/agentTranscript/prisma";
import { MultiChoiceOutput } from "@reintersect/effect/schema";
import {
  AnalyticsService,
  CurrentUser,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Duration, Effect, Option, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError, CodingCommitRejectedError } from "#ai/tools/coding/errors";
import {
  serializeWorkspaceConfiguration,
  WORKSPACE_CONFIGURATION_FILENAME,
  type WorkspaceConfiguration,
} from "#services/codingWorkspaceConfiguration";
import { GithubCoding } from "#services/githubCoding";
import { commitAttributionProperties } from "./codingCommitAnalytics";
import { attributedCommitCommand, resolveCommitAttribution } from "./codingCommitAttribution";
import {
  fileChangeSet,
  hash,
  shellQuote,
  storedPullRequestState,
  visibleErrorMessage,
} from "./codingWorkspaceHelpers";
import { unpublishedCommits } from "./codingWorkspacePublication";
import { cloneWithReadCredential } from "./codingWorkspaceReadCredential";
import { sandbox } from "./codingWorkspaceSandbox";
import { withAgentAttribution } from "./codingWorkspaceSubmit";
import { type RepositoryOptions, SANDBOX_WORKSPACE_DIR } from "./codingWorkspaceTypes";

const WORKSPACE_CONFIGURATION_COMMIT = "chore(agent): configure workspace setup";

export const WORKSPACE_CONFIGURATION_APPROVAL_REPLY = "Open the pull request";

export const workspaceConfigurationApprovalQuestion = (repository: string) =>
  `Add a setup file to ${repository} and open a pull request?`;

const decodeMultiChoiceOutput = Schema.decodeUnknownOption(MultiChoiceOutput);

export const workspaceConfigurationApproved = (message: UIMessage, repository: string) =>
  message.parts.some(
    (part) =>
      part.type === "tool-multiChoice" &&
      "state" in part &&
      part.state === "output-available" &&
      "output" in part &&
      Option.match(decodeMultiChoiceOutput(part.output), {
        onNone: () => false,
        onSome: ({ answers }) =>
          answers.some(
            (answer) =>
              answer.selected === "reply" &&
              answer.question === workspaceConfigurationApprovalQuestion(repository) &&
              answer.reply === WORKSPACE_CONFIGURATION_APPROVAL_REPLY,
          ),
      }),
  );

export const latestWorkspaceConfigurationApproval = Effect.fn(
  "codingWorkspace.latestConfigurationApproval",
)(function* (conversationId: string, repository: string) {
  const db = yield* PrismaService;

  const latest = yield* db.memberAgentConversationEvent.findFirst({
    where: { conversationId, parentId: null, assistantMessageId: { not: null } },
    orderBy: { sortPath: "desc" },
    select: { assistantMessage: { include: assistantTranscriptInclude } },
  });

  return yield* Option.match(Option.fromNullable(latest?.assistantMessage), {
    onNone: () => Effect.succeed(false),
    onSome: (row) =>
      Effect.orDie(assembleAssistantMessageRow(row)).pipe(
        Effect.map((message) => workspaceConfigurationApproved(message, repository)),
      ),
  });
});

interface WorkspaceConfigurationPullRequestOptions extends RepositoryOptions {
  readonly repositoryId: string;
  readonly configuration: WorkspaceConfiguration;
  readonly title: string;
  readonly description: string;
}

const cleanupConfigurationWorktree = Effect.fn("codingWorkspace.cleanupConfigurationWorktree")(
  function* (options: {
    readonly sandbox: VercelSandboxInstance;
    readonly sourcePath: string;
    readonly worktreePath: string;
  }) {
    yield* options.sandbox
      .executeCommand({
        command: `git -C ${shellQuote(options.sourcePath)} worktree remove --force -- ${shellQuote(options.worktreePath)}`,
        timeoutMs: 10_000,
      })
      .pipe(Effect.ignore);
    yield* Effect.all(
      [
        options.sandbox.deleteFile({ path: options.worktreePath, recursive: true }),
        options.sandbox.deleteFile({ path: options.sourcePath, recursive: true }),
      ],
      { concurrency: 2, discard: true },
    );
  },
);

const serializeProposedConfiguration = Effect.fn("codingWorkspace.serializeProposedConfiguration")(
  (configuration: WorkspaceConfiguration) =>
    serializeWorkspaceConfiguration(configuration).pipe(
      Effect.catchTags({
        CodingWorkspaceConfigurationInvalidError: (error) =>
          Effect.fail(new CodingCommitRejectedError({ message: error.message })),
        CodingWorkspaceConfigurationTooLargeError: (error) =>
          Effect.fail(new CodingCommitRejectedError({ message: error.message })),
      }),
    ),
);

const prepareConfigurationWorktree = Effect.fn("codingWorkspace.prepareConfigurationWorktree")(
  function* (options: {
    readonly credential: RepositoryCredentialOptions;
    readonly baseSha: string;
    readonly defaultBranch: string;
    readonly repository: string;
    readonly sandbox: VercelSandboxInstance;
    readonly sourcePath: string;
    readonly worktreePath: string;
  }) {
    const cloned = yield* cloneWithReadCredential({
      sandbox: options.sandbox,
      credential: options.credential,
      fullName: options.repository,
      branch: options.defaultBranch,
      path: options.sourcePath,
    });
    if (cloned.exitCode !== 0) {
      return yield* new CodingCommitRejectedError({
        message: "The coding environment couldn't fetch the latest default branch.",
      });
    }

    const sanitizedRemote = yield* options.sandbox.executeCommand({
      cwd: options.sourcePath,
      command: `git remote set-url origin ${shellQuote(`https://github.com/${options.repository}.git`)}`,
    });
    if (sanitizedRemote.exitCode !== 0) {
      return yield* new CodingCommitRejectedError({
        message: "The coding environment couldn't secure the setup checkout.",
      });
    }

    const localBase = yield* options.sandbox.executeCommand({
      cwd: options.sourcePath,
      command: "git rev-parse HEAD",
    });
    if (localBase.exitCode !== 0 || localBase.stdout.trim() !== options.baseSha) {
      return yield* new CodingCommitRejectedError({
        message: "The default branch changed while this setup file was being prepared.",
        suggestedRecovery: "Try again.",
      });
    }

    const prepared = yield* options.sandbox.executeCommand({
      cwd: options.sourcePath,
      command: `git worktree add --detach -- ${shellQuote(options.worktreePath)} ${shellQuote(options.baseSha)}`,
    });
    if (prepared.exitCode !== 0) {
      return yield* new CodingCommitRejectedError({
        message: "The coding environment couldn't prepare the setup checkout.",
      });
    }
  },
);

const commitWorkspaceConfiguration = Effect.fn("codingWorkspace.commitWorkspaceConfiguration")(
  function* (options: {
    readonly reusePublished: boolean;
    readonly baseSha: string;
    readonly configuration: string;
    readonly sandbox: VercelSandboxInstance;
    readonly worktreePath: string;
  }) {
    yield* options.sandbox.writeFile({
      path: `${options.worktreePath}/${WORKSPACE_CONFIGURATION_FILENAME}`,
      content: options.configuration,
    });
    const status = yield* options.sandbox.executeCommand({
      cwd: options.worktreePath,
      command: "git status --porcelain=v1 --untracked-files=all",
    });

    if (
      status.exitCode !== 0 ||
      status.stdout.trim() !== `?? ${WORKSPACE_CONFIGURATION_FILENAME}`
    ) {
      return yield* new CodingCommitRejectedError({
        message: "Setup may add reintersect.toml and nothing else.",
      });
    }

    const intent = yield* options.sandbox.executeCommand({
      cwd: options.worktreePath,
      command: `git add --intent-to-add -- ${WORKSPACE_CONFIGURATION_FILENAME}`,
    });
    if (intent.exitCode !== 0) {
      return yield* new CodingCommitRejectedError({
        message: "The coding environment couldn't prepare the diff for reintersect.toml.",
      });
    }

    const visibleDiff = yield* options.sandbox.executeCommand({
      cwd: options.worktreePath,
      command: `git diff --no-ext-diff --binary -- ${WORKSPACE_CONFIGURATION_FILENAME}`,
    });
    if (visibleDiff.exitCode !== 0) {
      return yield* new CodingCommitRejectedError({
        message: "The coding environment couldn't read the diff for reintersect.toml.",
      });
    }

    const changes = fileChangeSet(visibleDiff.stdout);
    if (options.reusePublished) return changes;
    const attribution = yield* resolveCommitAttribution;
    const committed = yield* options.sandbox.executeCommand({
      cwd: options.worktreePath,
      command: `git add -- ${WORKSPACE_CONFIGURATION_FILENAME} && ${attributedCommitCommand({ message: WORKSPACE_CONFIGURATION_COMMIT, attribution })}`,
    });
    if (committed.exitCode !== 0) {
      return yield* new CodingActionableError({
        code: "COMMIT_FAILED",
        message: "The setup commit didn't complete.",
        context: visibleErrorMessage(committed.output),
        suggestedRecovery: "Fix what the output reports, then commit again.",
      });
    }

    const changedPaths = yield* options.sandbox.executeCommand({
      cwd: options.worktreePath,
      command: `git diff-tree --name-only --no-commit-id -r ${shellQuote(options.baseSha)} HEAD`,
    });
    if (
      changedPaths.exitCode !== 0 ||
      changedPaths.stdout.trim() !== WORKSPACE_CONFIGURATION_FILENAME
    ) {
      return yield* new CodingCommitRejectedError({
        message: "The setup commit changed files other than reintersect.toml.",
      });
    }

    return changes;
  },
);

interface CaptureConfigurationPullRequestOptions {
  readonly commits: ReadonlyArray<GithubPublishCommit>;
  readonly branchName: string;
  readonly conversationId: string;
  readonly pullRequestNumber: number;
  readonly pullRequestUrl: string;
  readonly repositoryFullName: string;
  readonly repositoryId: string;
}

const captureConfigurationPullRequest = Effect.fn(
  "codingWorkspace.captureConfigurationPullRequest",
)(
  function* (options: CaptureConfigurationPullRequestOptions) {
    const analytics = yield* AnalyticsService;
    const { memberId, orgId, userId } = yield* CurrentUser;

    yield* analytics
      .forSubject({ memberId, orgId, userId })
      .capture("agent_coding_configuration_pull_request_opened", {
        ...commitAttributionProperties(options.commits),
        conversation_id: options.conversationId,
        pull_request_number: options.pullRequestNumber,
        repository_id: options.repositoryId,
        $insert_id: `config-pr-${options.repositoryId}-${options.pullRequestNumber}`,
      });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Failed to record analytics for a configuration pull request", { cause }),
  ),
);

export const submitWorkspaceConfigurationPullRequest = Effect.fn(
  "codingWorkspace.submitWorkspaceConfigurationPullRequest",
)(function* (options: WorkspaceConfigurationPullRequestOptions) {
  const db = yield* PrismaService;
  const github = yield* GithubCoding;
  const currentUser = yield* CurrentUser;
  const { conversationId, triggeringUserMessageId } = yield* CodingConversationContext;

  const configuration = yield* serializeProposedConfiguration(options.configuration);

  const triggeringMessage = yield* triggeringUserMessageId === undefined
    ? Effect.succeed(null)
    : db.memberAgentConversationUserMessage.findFirst({
        where: {
          id: triggeringUserMessageId,
          conversationId,
          authorId: currentUser.memberId,
        },
        select: { id: true },
      });
  if (triggeringMessage === null) {
    return yield* new CodingCommitRejectedError({
      message: "This only runs in a turn started by your own message.",
    });
  }

  const remoteBase = yield* github.inspectDefaultBranch({
    orgId: currentUser.orgId,
    repositoryId: options.repositoryId,
  });

  const approved = yield* latestWorkspaceConfigurationApproval(
    conversationId,
    remoteBase.repository.fullName,
  );
  if (!approved) {
    return yield* new CodingCommitRejectedError({
      message: "This needs approval before it can run.",
      suggestedRecovery: `Ask "${workspaceConfigurationApprovalQuestion(remoteBase.repository.fullName)}" with an "${WORKSPACE_CONFIGURATION_APPROVAL_REPLY}" reply, then run this again once it is chosen.`,
    });
  }
  if (remoteBase.configurationPresent) {
    return {
      status: "alreadyConfigured",
      repository: remoteBase.repository.fullName,
    } satisfies WorkspaceConfigurationPullRequestResult;
  }
  const { row, wrapper } = yield* sandbox();

  const record = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRawUnsafe(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0)) IS NULL AS acquired",
        options.repositoryId,
      );
      const existing = yield* db.memberAgentConversationCodingConfigurationPullRequest.findUnique({
        where: {
          sandboxId_githubRepositoryId: {
            sandboxId: row.id,
            githubRepositoryId: options.repositoryId,
          },
        },
      });
      if (existing !== null) return existing;

      const occupiedConfigurationBranches =
        yield* db.memberAgentConversationCodingConfigurationPullRequest.findMany({
          where: { githubRepositoryId: options.repositoryId },
          select: { branchName: true },
        });
      const branchName = yield* github.selectConfigurationBranch({
        orgId: currentUser.orgId,
        repositoryId: options.repositoryId,
        excludedBranches: occupiedConfigurationBranches.map(
          ({ branchName: occupiedBranch }) => occupiedBranch,
        ),
      });

      return yield* db.memberAgentConversationCodingConfigurationPullRequest.create({
        data: {
          sandboxId: row.id,
          githubRepositoryId: options.repositoryId,
          branchName,
          baseSha: remoteBase.baseSha,
          configurationHash: hash(configuration),
        },
      });
    }),
  );
  const { branchName } = record;
  const identifier = createId();
  const configurationRoot = `${SANDBOX_WORKSPACE_DIR}/.reintersect/configuration-${hash(options.repositoryId).slice(0, 32)}`;
  const sourcePath = `${configurationRoot}-source-${identifier}`;
  const worktreePath = `${configurationRoot}-worktree-${identifier}`;

  return yield* Effect.acquireUseRelease(
    Effect.succeed({ sourcePath, worktreePath }),
    () =>
      Effect.gen(function* () {
        yield* prepareConfigurationWorktree({
          credential: {
            installationId: remoteBase.installationId,
            repositoryId: remoteBase.repository.repositoryId,
          },
          baseSha: remoteBase.baseSha,
          defaultBranch: remoteBase.repository.defaultBranch,
          repository: remoteBase.repository.fullName,
          sandbox: wrapper,
          sourcePath,
          worktreePath,
        });
        const reusePublished =
          record.publishedHeadSha !== null && record.configurationHash === hash(configuration);
        const changes = yield* commitWorkspaceConfiguration({
          reusePublished,
          baseSha: remoteBase.baseSha,
          configuration,
          sandbox: wrapper,
          worktreePath,
        });

        const currentBase = yield* github.inspectDefaultBranch({
          orgId: currentUser.orgId,
          repositoryId: options.repositoryId,
        });
        if (currentBase.configurationPresent) {
          return {
            status: "alreadyConfigured",
            repository: currentBase.repository.fullName,
          } satisfies WorkspaceConfigurationPullRequestResult;
        }
        if (currentBase.baseSha !== remoteBase.baseSha) {
          return yield* new CodingCommitRejectedError({
            message: "The default branch changed while this setup file was being prepared.",
            suggestedRecovery: "Try again.",
          });
        }

        const commits = yield* reusePublished
          ? Effect.succeed([])
          : unpublishedCommits({
              publishedSha: currentBase.baseSha,
              localPath: worktreePath,
              sandbox: wrapper,
            });
        const publication = github.publishBranch({
          orgId: currentUser.orgId,
          repository: currentBase.repository,
          branch: branchName,
          baseSha: currentBase.baseSha,
          publishedHeadSha: record.publishedHeadSha,
          preserveExistingCommitAttribution: true,
          commits,
        });
        const publishedHeadSha = yield* record.publishedHeadSha === null
          ? publication.pipe(
              Effect.tapError(() =>
                db.memberAgentConversationCodingConfigurationPullRequest
                  .deleteMany({ where: { id: record.id, publishedHeadSha: null } })
                  .pipe(Effect.ignore),
              ),
            )
          : publication;
        yield* db.memberAgentConversationCodingConfigurationPullRequest.update({
          where: { id: record.id },
          data: {
            baseSha: currentBase.baseSha,
            publishedHeadSha,
            configurationHash: hash(configuration),
          },
        });
        const pullRequest = yield* github.submitDraftPullRequest({
          orgId: currentUser.orgId,
          repository: currentBase.repository,
          branch: branchName,
          title: options.title,
          body: withAgentAttribution({ body: options.description, conversationId }),
          pullRequestNumber: record.pullRequestNumber,
          publishedHeadSha,
        });
        yield* db.memberAgentConversationCodingConfigurationPullRequest.update({
          where: { id: record.id },
          data: {
            pullRequestNumber: pullRequest.number,
            pullRequestUrl: pullRequest.url,
            pullRequestState: storedPullRequestState(pullRequest),
          },
        });
        yield* captureConfigurationPullRequest({
          commits,
          branchName,
          conversationId,
          pullRequestNumber: pullRequest.number,
          pullRequestUrl: pullRequest.url,
          repositoryFullName: pullRequest.repository,
          repositoryId: options.repositoryId,
        });

        return {
          status: pullRequest.status,
          repository: pullRequest.repository,
          changes,
          pullRequest: {
            repository: pullRequest.repository,
            number: pullRequest.number,
            title: pullRequest.title,
            url: pullRequest.url,
            draft: pullRequest.draft,
            state: pullRequest.state,
            branch: pullRequest.branch,
            author: pullRequest.author,
            status: pullRequest.status,
            previousNumber: pullRequest.previousNumber,
          },
        } satisfies WorkspaceConfigurationPullRequestResult;
      }),
    () =>
      cleanupConfigurationWorktree({ sandbox: wrapper, sourcePath, worktreePath }).pipe(
        Effect.timeout(Duration.seconds(15)),
        Effect.catchAll(() =>
          Effect.logWarning("Failed to remove a workspace configuration worktree").pipe(
            Effect.annotateLogs({ sourcePath }),
          ),
        ),
      ),
  );
});
